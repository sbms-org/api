# SBMS Roles and Permissions Matrix

> **Status:** Phase 1, Step 1.6 deliverable.
> **Sources:** PDF Table 2.4 and Table 3.31 via [`SBMS-REQUIREMENTS-EXTRACT.md`](./SBMS-REQUIREMENTS-EXTRACT.md) §3–§4 and §17; [`SCHEMA.md`](./SCHEMA.md) §3.2–§3.5 and §21; [`API-CONTRACT.md`](./API-CONTRACT.md) §3, §10, §17; [`DECISIONS.md`](./DECISIONS.md) ADR-003.
> **Nature of this document:** the authorization design of record. It defines the seven roles, the nineteen permissions, the exact role-permission-scope seed, object-level policies, and the authorization test obligations. No code or database is changed by this step.

---

## 1. Rules of This Document

| Rule | Consequence |
|---|---|
| The PDF is the only source of roles and permissions. | Exactly **7 roles** and **19 permission keys**. No `super_admin`, `admin`, `manager`, `finance`, `technician`, `customer` or `service_provider`. |
| RBAC is data-driven. | Authorization reads `user_roles` → `role_permissions` → `permissions`. It never reads a hardcoded role string or the legacy `users.role` column. |
| Deny by default. | A missing `role_permissions` row means no access. A missing grant is never treated as "allow". |
| Permission is necessary, not sufficient. | The route guard checks the permission and scope; the domain policy then checks ownership, party membership, assignment or delegation. |
| Scope is part of the grant. | The same permission can mean "own records" for one role and "any record" for another. |
| Administrators are powerful but not omnipotent. | `administrator` cannot decide consent on a client's behalf (`OQ-44`) and cannot bypass append-only history. |
| Multi-role is additive. | An account may hold several roles; authorization unions its active grants. The active role is for UI and audit and never narrows the union. |
| Every decision is auditable. | Role grants, revocations, admin reads of verification documents, and every privileged mutation emit an `activity_events` row. |
| No invented delegation. | `for_client` exists only where the PDF says a broker acts for a client. It never becomes a general impersonation mechanism. |

---

## 2. Role Catalog (exactly seven)

| # | Role code | PDF actor | How it is granted | Primary scope | Core capabilities | Explicitly not allowed |
|---|---|---|---|---|---|---|
| 1 | `client` | Client | Self-registration, phone/email verified, age ≥ 18 | Own records | Search, book, pay, review, consent decisions, issues/reports, chat, saved places, trip sharing, SOS, own reports | Confirm/decline, check-in, create posts, request consent, moderate, platform reports |
| 2 | `provider` | Individual provider | Self-registration plus verified provider profile; age ≥ 18 | Own provider record | Profile, services, availability, confirm/decline, check-in, work posts, consent requests, own earnings | Consent decisions, moderation, broker roster, platform configuration |
| 3 | `company_owner` | Company provider (owner) | Company creation; also requires an active `company_members` row with `member_role='owner'` | Team records (`company_id`) | Company profile, team services, team posts and review, confirm/decline and check-in for the company, team reports | Consent decisions, platform reports, moderation, configuration |
| 4 | `company_staff` | Company staff | Invitation accepted; `company_members.status='active'` | Team records plus assigned jobs | Team services/posts, confirm/decline and check-in **only when assigned**, team reports | Company settings, commission changes, consent decisions, moderation |
| 5 | `broker` | Broker | Self-registration plus broker verification; age ≥ 18 | Own roster and delegated client requests | Roster, client requests, suggestions, quotes, commission ledger, three-party chat | Booking for an unlinked client, consent decisions, accepting offers for a client, recording payments |
| 6 | `support_agent` | Support agent | Administrator invitation only | Platform queues, limited by policy | Issues and disputes, moderation, incident reports, read-only verification, redacted platform reports, filtered activity log | Consent decisions, platform configuration, payouts approval, role management |
| 7 | `administrator` | Administrator | Seeded bootstrap account; further grants by an existing administrator | Platform | Verification, user management, moderation, categories, meeting places, fees, settings, flags, localization, templates, platform reports, activity log | Consent decisions, impersonating a user, editing append-only history |

### 2.1 Role assignment constraints

- A user may hold any combination of roles except that `company_owner` and `company_staff` for the same company are mutually exclusive; an owner is not also staff of their own company.
- `company_owner` and `company_staff` grants must carry `user_roles.company_id` and a matching active `company_members` row.
- `support_agent` and `administrator` are never self-registered. The first administrator is created by the one-time `db:bootstrap-admin` operator command (`MIGRATION-PLAN.md` §6.8), not by a seed row; every later grant is an audited admin action.
- `provider` requires a `provider_profiles` row; `broker` requires a passed broker verification. The role grant may exist while verification is pending, but provider-comes operations stay blocked until level ≥ 1 (BR-18).
- Grants may expire (`user_roles.expires_at`). Expired grants are ignored immediately; no job is required for enforcement.
- Removing the last active `administrator` is rejected with `409 STATE_CONFLICT`. An administrator cannot remove their own last role.
- A user may hold `client` and `provider`, `client` and `broker`, or `provider` and `broker`. The acting context is explicit per request; money and consent actions always use the role that owns the record (`OQ-49`, `OQ-50`).

### 2.2 Legacy role mapping

The current `/api` `users.role` enum is a property-management artifact: `admin`, `owner`, `property_manager`, `tenant`. It is **not** an SBMS authorization input after the Phase 2 cutover.

| Legacy value | SBMS grant at migration | Rationale |
|---|---|---|
| `admin` | `administrator` | Preserves platform access for the existing operator account. |
| `owner` | `client` | No property ownership concept exists in SBMS; no automatic company or provider role. |
| `property_manager` | `client` | Same; a property manager may later apply as provider or create a company. |
| `tenant` | `client` | Same; tenant becomes an ordinary client. |

Rules:

- The default v1 path creates a fresh SBMS database and performs **no** legacy user backfill (`ADR-006`). This table is the mapping any separately commissioned legacy-identity import must use; it is not an automatic migration.
- The backfill, if commissioned, inserts `user_roles` rows only. It never creates `provider_profiles`, `companies` or `broker_links` automatically.
- `users.role` may remain as a deprecated read-only projection during the transition but is never consulted by the SBMS authorization layer (`ADR-003`).
- Legacy property endpoints stay behind `LEGACY_PM_ENABLED` (`ADR-004`). Their guards may keep using the old column until they are retired; SBMS routers must not.
- Users who need provider, company, broker or support capabilities are onboarded explicitly and audited.

---

## 3. Permission Catalog (exactly nineteen)

These keys are a direct translation of PDF Table 3.31. Descriptions clarify the object type; they do not add features.

| # | Permission key | PDF row | What it authorizes | Record type the policy checks |
|---|---|---|---|---|
| 1 | `search_providers_browse_feed` | Search providers and browse the work feed | Read public discovery surfaces and save places | `provider_profiles`, `services`, `work_posts`, `saved_places`, `meeting_places` |
| 2 | `book_service` | Book a service | Create and manage a booking as the client, or through a delegated broker request | `bookings`, `recurring_bookings`, `waiting_list_entries`, `mode proposals`, `third_location_proposals` |
| 3 | `manage_profile_services` | Manage own profile and services | Edit profile, service areas, availability, services, packages, add-ons, media | `provider_profiles`, `services`, `service_*`, `provider_working_hours`, `schedule_exceptions`, `availability_slots`, `companies` |
| 4 | `confirm_decline_bookings` | Confirm or decline bookings | Accept, decline, no-show, reschedule, quote and respond as the provider side | `bookings`, `booking_offers` |
| 5 | `check_in_check_out` | Check in and check out | On-my-way, arrival/completion codes, live location, check-in | `bookings`, `check_ins`, `location_shares` |
| 6 | `create_work_posts` | Create work posts | Draft, edit, publish, hide, delete, comment moderation on own posts | `work_posts`, `work_post_media`, `post_engagements` |
| 7 | `request_consent` | Request consent | Request consent, freeze media version, create consent QR | `work_posts`, `consent_records`, consent QR tokens |
| 8 | `decide_withdraw_consent` | Decide on or withdraw consent | Grant, limit, decline, withdraw, or decide later | `consent_records` for the caller's own booking |
| 9 | `engage_posts` | Like, save, comment, follow | Like/save/comment/share, follow/favourite providers | `post_engagements`, `provider_follows` |
| 10 | `hide_comments` | Hide comments on own posts | Hide a comment on the actor's post or team post | `post_engagements` (comments) |
| 11 | `moderate_posts_comments` | Moderate posts and comments | Approve/reject flagged posts, hide comments, resolve content reports | `moderation_actions`, `work_posts`, `reports` |
| 12 | `manage_broker_roster_quotes` | Manage broker roster and quotes | Roster CRUD, accept client requests, suggest providers, build quotes | `broker_links`, `broker_requests`, `booking_offers` |
| 13 | `create_issues_reports` | Create issues and reports | Open an issue or incident report | `issues`, `reports` |
| 14 | `handle_issues_reports` | Handle issues and incident reports | Assign, reply, resolve, suspend, fine, blacklist | `issues`, `issue_messages`, `reports`, `risk_flags`, `user_suspensions`, `blacklist_entries` |
| 15 | `view_own_reports` | View own reports | Own insight dashboards, per-post performance, ledger, earnings, payout requests, report schedules | `report_summaries`, `ledger_entries`, `payouts`, `report_schedules` |
| 16 | `view_platform_reports` | View platform-wide reports | Platform totals, heat maps, platform exports | `report_summaries`, `report_schedules` |
| 17 | `verify_providers_brokers` | Verify providers and brokers | Review documents, approve/reject verification, grant/revoke badges | `verifications`, `provider_badges`, `provider_profiles` |
| 18 | `configure_platform_fees` | Configure platform and fees | Categories, meeting places, fee rules, settings, flags, templates, localization, user administration, payouts approval | `platform_settings`, `fee_rules`, `feature_flags`, `localization_strings`, `notification_templates`, `users`, `payouts` |
| 19 | `view_activity_log` | View activity log | Read the append-only audit log within the granted scope | `activity_events` |

**No other permission exists.** Adding one requires a new ADR and a PDF change; it cannot be introduced by a controller, a UI toggle, or a migration.

---

## 4. Role × Permission Matrix

Legend: `any` = all records of the type; `own` = records the actor owns or is a party to; `team` = records of the actor's company; `assigned` = only records assigned to the actor; `for_client` = a broker acting for a delegated client; `limited` = the static read-only subset in §6; `—` = no grant.

| # | Permission | client | provider | company_owner | company_staff | broker | support_agent | administrator |
|---|---|---|---|---|---|---|---|---|
| 1 | `search_providers_browse_feed` | any | any | any | any | any | any | any |
| 2 | `book_service` | own | own | team | — | for_client | — | — |
| 3 | `manage_profile_services` | own | own | team | team | own | — | any |
| 4 | `confirm_decline_bookings` | — | own | team | assigned | — | — | — |
| 5 | `check_in_check_out` | — | own | team | assigned | — | — | — |
| 6 | `create_work_posts` | — | own | team | team | — | — | — |
| 7 | `request_consent` | — | own | team | team | — | — | — |
| 8 | `decide_withdraw_consent` | own | — | — | — | — | — | — |
| 9 | `engage_posts` | any | any | any | any | any | any | any |
| 10 | `hide_comments` | — | own | team | team | — | any | any |
| 11 | `moderate_posts_comments` | — | — | — | — | — | any | any |
| 12 | `manage_broker_roster_quotes` | — | — | — | — | own | — | any |
| 13 | `create_issues_reports` | own | own | own | own | own | any | any |
| 14 | `handle_issues_reports` | — | — | — | — | — | any | any |
| 15 | `view_own_reports` | own | own | team | team | own | own | any |
| 16 | `view_platform_reports` | — | — | — | — | — | limited | any |
| 17 | `verify_providers_brokers` | — | — | — | — | — | limited | any |
| 18 | `configure_platform_fees` | — | — | — | — | — | — | any |
| 19 | `view_activity_log` | — | — | — | — | — | limited | any |

### 4.1 Deviations from the literal PDF cells (explicit, not silent)

| Cell | PDF value | Seed value | Reason |
|---|---|---|---|
| Provider × `decide_withdraw_consent` | Own bookings | **No grant** | `OQ-06`: UC-16 and BR-11/BR-12 make consent the client's decision. The provider may request and read status only. |
| Administrator × `decide_withdraw_consent` | Not applicable (no admin column for consent) | **No grant** | `OQ-44`: an administrator cannot impersonate a client to grant or withdraw consent. |
| `company_owner` column | Does not exist in the PDF | Derived from the **Provider** column | `SCHEMA.md` §3.4: provider `own` becomes `team` for a company owner; provider `any` stays `any`. |
| Broker × `book_service` | For client | `for_client` | Matrix says "For client"; it is not a general `own` booking grant. |
| Support × limited rows | Limited | `limited` | `OQ-05`; quantified in §6 and still read-only. |

All other cells match Table 3.31 exactly. The 69 grants below are the complete seed; every other role-permission pair is absent.

---

## 5. Scope Semantics

### 5.1 Definitions

| Scope | Authorization test | List behaviour | Never means |
|---|---|---|---|
| `own` | The actor matches an owner field on the record (`client_id`, `provider_user_id`, `author_id`, `user_id`, `reporter_id`, `owner_id`, `sender_id`) or is a booking party. | Query is filtered by the owner field. | "Any record I can see publicly." |
| `team` | `user_roles.company_id` equals the record's `company_id`, the grant is company-scoped, and `company_members.status='active'`. | Filtered to the company. | Membership in another company, or a personal record with no `company_id`. |
| `assigned` | `bookings.assigned_staff_id = actor` (or the company job assignment for a gig). | Filtered to the actor's assignments. | All company bookings. |
| `for_client` | An accepted `broker_requests` row links the broker to the client, or `bookings.broker_id = actor` for that booking. | Filtered to delegated requests and brokered bookings. | Any client of the platform, a former client after the request closes, or a provider on the broker's roster. |
| `any` | No ownership restriction for the record type, still subject to field-level privacy, company isolation and append-only rules. | Unfiltered within the platform; admin tables use offset pagination. | Bypassing consent (`OQ-44`), impersonation, or reading secrets. |
| `limited` | The operation and fields are in the static allow-list in §6. | Filtered and redacted as specified. | A wildcard over the permission's normal surface. |

### 5.2 Scope combination

- A user may hold the same permission through several roles with different scopes. The effective grant is the **set** of scopes, not a single "highest" value.
- A request is authorized if **any** held scope satisfies the object policy. For list endpoints, the query is the union of the allowed filters, deduplicated by record id.
- `any` subsumes the other scopes for the same permission. `own` and `team` are not ordered: a personal record is not a team record, and a team record is not personal.
- A scope never widens another permission. Holding `check_in_check_out` (assigned) does not grant `book_service`.
- `x-scope` in the API contract is documentation of the narrowest intended grant, not an equality assertion. The runtime check uses the caller's grant set; an `any` grant satisfies every object policy. A shared route can therefore serve a broker (`own`) and an administrator (`any`).
- `for_client` never combines with `any`: a broker with `manage_broker_roster_quotes` (own) plus `book_service` (for_client) still cannot act for an unrelated client.
- Company-scoped grants are ignored if the membership is `invited`, `removed`, or belongs to a suspended company.

### 5.3 Active role

`POST /auth/role` switches the active role and records it in the session and JWT `role` claim. The active role:

- is displayed in the UI and written to `activity_events.actor_role`;
- must be a role the user actually holds and that is not expired;
- **does not narrow** the account's effective grants. A user holding `client` and `provider` who switches to `client` can still call provider endpoints, because the account holds the provider grant. This is deliberate: role switching is a UX convenience, not a security boundary.
- is used to disambiguate money and consent actions where the PDF attaches the action to a specific role. In those cases the object policy requires the record-side role regardless of the active claim (`OQ-49`, `OQ-50`).

### 5.4 Effective permission resolution

```text
grants(user) =
  SELECT p.code, rp.scope, ur.company_id
  FROM user_roles ur
  JOIN role_permissions rp ON rp.role_id = ur.role_id
  JOIN permissions p ON p.id = rp.permission_id
  JOIN roles r ON r.id = ur.role_id
  WHERE ur.user_id = :user
    AND (ur.expires_at IS NULL OR ur.expires_at > UTC_TIMESTAMP(3))
    AND r.is_system = 1
    AND (ur.company_id IS NULL OR EXISTS (
          SELECT 1 FROM company_members cm
          WHERE cm.company_id = ur.company_id
            AND cm.user_id = ur.user_id
            AND cm.status = 'active'))
```

Then:

```text
authorize(permission, object, context):
  if account.status in ('suspended','banned'): deny ACCOUNT_SUSPENDED
  grants = effective_grants(user)[permission]
  if grants is empty: deny FORBIDDEN
  for grant in grants:
     if scope_allows(grant.scope, object, context): allow
  if object is private and caller is authenticated: deny NOT_FOUND
  deny FORBIDDEN
```

Rules:

- Permissions are **not** embedded in the access token. The token carries `sub`, `sid`, `role`, `roles`, `ver`, `jti`.
- `ver` is the user's authorization version. It increments on any change to `user_roles`, `role_permissions`, `company_members`, or account status.
- The resolved grant set is cached for at most **60 seconds** per user and version. A version mismatch forces a fresh read, so a revoked role stops working without waiting for the old access token to expire.
- A cache miss, database error, or unknown permission returns deny, never allow.
- Support's `limited` scope is resolved after the permission grant and can only subtract; it never expands.

---

## 6. Support `limited` Scope (static allow-list)

`OQ-05` leaves "Limited" unquantified. The conservative implementation is a fixed, read-only allow-list. It is code configuration, not a database table, so it cannot be widened accidentally by a data edit.

| Permission | Allowed | Denied |
|---|---|---|
| `verify_providers_brokers` | `GET /admin/verifications`, `GET /admin/verifications/:id`, signed document URLs for the assigned review item | Approve, reject, change levels, grant or revoke badges |
| `view_platform_reports` | Aggregate totals and heat maps at neighbourhood/grid level; no PII; no per-provider drill-down | Individual provider rows, exact coordinates, exports, scheduled delivery to support |
| `view_activity_log` | Events whose `action_type` is in `issue.*`, `report.*`, `moderation.*`, or `suspension.*` | Auth, role, finance, payout, configuration, consent, and verification-document events |
| `moderate_posts_comments` | Full moderation per matrix row 11: approve/reject flagged posts, hide comments | Permanent bans, fines, blacklist changes (those need `handle_issues_reports`, which support also holds at `any`; every action is audited) |
| `handle_issues_reports` | Full issue and incident handling per matrix row 14 | Changing platform settings, fee rules, or roles |

Additional controls:

- Support document views are logged with the reviewer id, verification id, and timestamp.
- Support cannot export a platform report; `POST /reports/insights/export` requires `view_platform_reports` at `any`, not `limited`.
- Support cannot suspend an administrator or change any role grant.
- The allow-list is asserted by `AUTHZ-LIMITED-*` tests; a code change requires review, and a policy change requires an ADR.

---

## 7. Object Policies by Resource Family

The route guard is the first gate; this table is the second, mandatory gate. "Party" means the client, provider user, assigned staff, broker, support or administrator explicitly attached to the record.

| Resource family | `own` match | `team` match | `assigned` match | `for_client` match | Extra rule |
|---|---|---|---|---|---|
| Profile and account | `users.id` | — | — | — | Public projection hides phone/email and exact address. |
| Provider profile, services, areas, hours | `provider_profiles.user_id` | `provider_profiles.company_id` | — | — | Company staff may edit team services; only the owner changes company settings. |
| Saved places | `saved_places.user_id` | — | — | — | No fixed cap is specified; abuse is handled by rate limits, not an invented limit. |
| Bookings | `client_id`, `provider_user_id` | `bookings.company_id` | `assigned_staff_id` | `bookings.broker_id` or accepted `broker_requests` | Address hidden until `confirmed`; payment recording excludes brokers. |
| Offers | Booking party | Booking company | Booking assignee | Booking broker | Broker margin hidden unless the caller is that broker or an administrator. |
| Work posts | `work_posts.provider_user_id` | `work_posts.company_id` | — | — | Drafts/consent-pending are owner/team only; published posts are public. |
| Consent records | `consent_records.client_id` for decisions | — | — | — | Provider may read status for own booking; no admin decision (`OQ-06`, `OQ-44`). |
| Engagements and follows | `post_engagements.user_id`, `provider_follows.user_id` | — | — | — | A blocked user cannot engage with the blocker. |
| Issues | `reporter_id` | Company issues | `assignee_id` | — | Internal notes only with `handle_issues_reports`; support sees assigned queue. |
| Reports and moderation | `reporter_id` | Company reports | — | — | Support/administrator queues; internal evidence never in client projections. |
| Payments and invoices | Booking parties | Booking company | Booking assignee | — | Broker sees only their commission; client sees total; provider sees split. |
| Ledger, earnings, payouts | `owner_id` | Company owner/ledger | — | — | Payout approval is administrator-only until `OQ-23` resolves. |
| Conversations | Participant row | — | — | — | Support only if explicitly added; outsider receives `404`. |
| Notifications and devices | `user_id` | — | — | — | Never readable by another user, including an administrator. |
| Verifications and badges | `verifications.user_id` | Company members | — | — | Documents via short-lived signed URLs for owner and reviewer only. |
| Companies and members | `companies.owner_id` | `company_members` | — | — | Owner/manager may change roster; staff cannot. |
| Job posts, applications, agreements | Poster/applicant ids | Poster company | — | — | Applicant identity follows privacy policy; agreement visible to both parties. |
| SOS events | `sos_events.user_id` | — | — | — | Trusted contacts and support/administrator only; location never public. |
| Activity log | — | — | — | — | `view_activity_log` scope; support filtered as in §6. |

### 7.1 Field-level rules that override scope

Even `any` does not expose:

- phone numbers, except to the user, an active `contact_share_consents` grant, or an administrator acting on a report;
- exact addresses or coordinates before a booking is `confirmed`, and never for public lists;
- verification documents, consent media, or private message attachments as public URLs;
- password hashes, OTPs, MFA secrets, recovery codes, refresh token hashes;
- broker margin to the client, provider earnings split to the client, or internal issue notes to the reporter;
- `activity_events` internals, risk evidence, or blacklist hashes.

### 7.2 Suspension and verification gates

| Gate | Behaviour |
|---|---|
| Account `suspended` or `banned` | Every protected operation returns `403 ACCOUNT_SUSPENDED`, except logout, appeal/issue creation, and data export. |
| Provider `verification_level < 1` | `provider_comes` service activation and booking creation return `403 PROVIDER_NOT_VERIFIED` (BR-18). `client_goes`, `third_location` and remote services remain available. |
| Company `suspended` or `closed` | Team grants do not resolve; staff see `404` for company resources. |
| Broker not verified | Roster and client-request endpoints return `403 FORBIDDEN`; existing bookings keep their commission snapshot. |
| Expired `user_roles` grant | Ignored immediately; the next request sees the reduced grant set. |
| Last administrator | Role removal, suspension, or deletion returns `409 STATE_CONFLICT`. |

---

## 8. Company Scoping

### 8.1 Membership model

`company_members` has `member_role ∈ {owner, manager, staff}` and `status ∈ {invited, active, removed}`. This is a **company-internal designation**, not a platform role and not a new permission set.

| Company member role | Platform role expected | Team capability |
|---|---|---|
| `owner` | `company_owner` | Full team profile, services, posts, bookings, reports, roster and settings |
| `manager` | `company_staff` | Team services/posts and team reports; confirm/check-in for assigned jobs; no settings or commission changes |
| `staff` | `company_staff` | Team posts and assigned jobs; no team-wide booking management |

### 8.2 Rules

- `company_owner` must be the `companies.owner_id` and an active `company_members` owner row. A mismatch is a data-integrity error and resolves to deny.
- `company_staff` grants require an active membership. Removing the membership immediately invalidates team and assigned scopes.
- Company staff may create team posts; if company review is enabled, the post waits for an owner/manager decision before consent/publish (FREQ-51).
- Company staff may confirm/decline and check in only when `bookings.assigned_staff_id` equals them. They cannot reassign another staff member's job.
- Company settings, commission rates, member roles, and company deletion are owner-only and require `manage_profile_services` with `team`.
- A company owner who also provides services personally must also hold `provider`; the `company_owner` grant alone is `team` and does not authorize a personal profile (`SCHEMA.md` §3.4).
- Invitations are `company_members` rows with `status='invited'` plus a signed, expiring token; accepting activates the membership and the `company_staff` grant in one transaction.
- Company membership changes bump the authorization version of every affected user.

---

## 9. Broker Delegation

`for_client` is the narrowest and most sensitive scope. It is never inferred from the broker roster alone.

| Action | Allowed when |
|---|---|
| See a client request | `broker_requests.broker_id = actor` and status is `requested`, `accepted`, `suggested` or `quoted` |
| Accept a request | The request is `requested`, targeted at the broker, and no other broker holds it |
| Suggest providers | The broker has accepted the request |
| Build a quote | The request is accepted/suggested/quoted; the quote creates or attaches to the booking with `broker_id = actor` |
| Manage a booking | `bookings.broker_id = actor`, or the booking was created from the broker's accepted request |
| See commission | `ledger_entries.owner_type='broker'` and `owner_id = actor`; the administrator sees all |
| Chat | The broker is a participant in the booking conversation |

Explicitly denied to brokers:

- accepting an offer on the client's behalf (the client accepts);
- granting, limiting or withdrawing consent;
- recording a payment or a refund;
- acting for a client with no accepted request or brokered booking;
- changing a commission rate retroactively;
- seeing the client's exact address before confirmation.

A broker may also hold `provider` (`OQ-49`). In that case the provider actions are authorized by the provider grant and the broker actions by the broker grant; the two are never merged into an implicit "any client" power.

---

## 10. Seed Data

### 10.1 Roles

| Code | Name | `is_system` |
|---|---|---|
| `client` | Client | 1 |
| `provider` | Provider | 1 |
| `company_owner` | Company owner | 1 |
| `company_staff` | Company staff | 1 |
| `broker` | Broker | 1 |
| `support_agent` | Support agent | 1 |
| `administrator` | Administrator | 1 |

Stable ids: `UUIDv5(SBMS_ROLE_NAMESPACE, code)` so re-seeding is deterministic and idempotent. The seed uses `INSERT … ON DUPLICATE KEY UPDATE` on `code`.

No user or `user_roles` row is seeded. The first administrator is created by the one-time `db:bootstrap-admin` command (`MIGRATION-PLAN.md` §6.8); every later grant is an audited admin action.

### 10.2 Permissions

The nineteen codes in §3 are seeded in table order with `UUIDv5(SBMS_PERMISSION_NAMESPACE, code)`. No additional permission is allowed.

### 10.3 Role-permission grants (69 rows, the complete seed)

| Role | Permission | Scope | Source cell |
|---|---|---|---|
| `client` | `search_providers_browse_feed` | any | Client: Yes |
| `client` | `book_service` | own | Client: Yes |
| `client` | `manage_profile_services` | own | Client: Own |
| `client` | `decide_withdraw_consent` | own | Client: Own bookings |
| `client` | `engage_posts` | any | Client: Yes |
| `client` | `create_issues_reports` | own | Client: Yes |
| `client` | `view_own_reports` | own | Client: Yes |
| `provider` | `search_providers_browse_feed` | any | Provider: Yes |
| `provider` | `book_service` | own | Provider: Yes |
| `provider` | `manage_profile_services` | own | Provider: Own |
| `provider` | `confirm_decline_bookings` | own | Provider: Own |
| `provider` | `check_in_check_out` | own | Provider: Own |
| `provider` | `create_work_posts` | own | Provider: Own |
| `provider` | `request_consent` | own | Provider: Own |
| `provider` | `engage_posts` | any | Provider: Yes |
| `provider` | `hide_comments` | own | Provider: Own |
| `provider` | `create_issues_reports` | own | Provider: Yes |
| `provider` | `view_own_reports` | own | Provider: Yes |
| `company_owner` | `search_providers_browse_feed` | any | Provider column: Yes |
| `company_owner` | `book_service` | team | Provider column: Yes → team |
| `company_owner` | `manage_profile_services` | team | Provider: Own → team |
| `company_owner` | `confirm_decline_bookings` | team | Provider: Own → team |
| `company_owner` | `check_in_check_out` | team | Provider: Own → team |
| `company_owner` | `create_work_posts` | team | Provider: Own → team |
| `company_owner` | `request_consent` | team | Provider: Own → team |
| `company_owner` | `engage_posts` | any | Provider column: Yes |
| `company_owner` | `hide_comments` | team | Provider: Own → team |
| `company_owner` | `create_issues_reports` | own | Provider column: Yes |
| `company_owner` | `view_own_reports` | team | Provider: Yes → team |
| `company_staff` | `search_providers_browse_feed` | any | Company staff: Yes |
| `company_staff` | `manage_profile_services` | team | Company staff: Team |
| `company_staff` | `confirm_decline_bookings` | assigned | Company staff: Assigned |
| `company_staff` | `check_in_check_out` | assigned | Company staff: Assigned |
| `company_staff` | `create_work_posts` | team | Company staff: Team |
| `company_staff` | `request_consent` | team | Company staff: Team |
| `company_staff` | `engage_posts` | any | Company staff: Yes |
| `company_staff` | `hide_comments` | team | Company staff: Team |
| `company_staff` | `create_issues_reports` | own | Company staff: Yes |
| `company_staff` | `view_own_reports` | team | Company staff: Team |
| `broker` | `search_providers_browse_feed` | any | Broker: Yes |
| `broker` | `book_service` | for_client | Broker: For client |
| `broker` | `manage_profile_services` | own | Broker: Own |
| `broker` | `engage_posts` | any | Broker: Yes |
| `broker` | `manage_broker_roster_quotes` | own | Broker: Own |
| `broker` | `create_issues_reports` | own | Broker: Yes |
| `broker` | `view_own_reports` | own | Broker: Yes |
| `support_agent` | `search_providers_browse_feed` | any | Support: Yes |
| `support_agent` | `engage_posts` | any | Support: Yes |
| `support_agent` | `hide_comments` | any | Support: Any |
| `support_agent` | `moderate_posts_comments` | any | Support: Yes |
| `support_agent` | `create_issues_reports` | any | Support: Yes |
| `support_agent` | `handle_issues_reports` | any | Support: Yes |
| `support_agent` | `view_own_reports` | own | Support: Yes |
| `support_agent` | `view_platform_reports` | limited | Support: Limited |
| `support_agent` | `verify_providers_brokers` | limited | Support: Limited |
| `support_agent` | `view_activity_log` | limited | Support: Limited |
| `administrator` | `search_providers_browse_feed` | any | Admin: Yes |
| `administrator` | `manage_profile_services` | any | Admin: Any |
| `administrator` | `engage_posts` | any | Admin: Yes |
| `administrator` | `hide_comments` | any | Admin: Any |
| `administrator` | `moderate_posts_comments` | any | Admin: Yes |
| `administrator` | `manage_broker_roster_quotes` | any | Admin: Any |
| `administrator` | `create_issues_reports` | any | Admin: Yes |
| `administrator` | `handle_issues_reports` | any | Admin: Yes |
| `administrator` | `view_own_reports` | any | Admin: Yes |
| `administrator` | `view_platform_reports` | any | Admin: Yes |
| `administrator` | `verify_providers_brokers` | any | Admin: Yes |
| `administrator` | `configure_platform_fees` | any | Admin: Yes |
| `administrator` | `view_activity_log` | any | Admin: Yes |

### 10.4 Seed invariants checked at boot and in CI

| Invariant | Failure behaviour |
|---|---|
| Exactly 7 roles with the 7 codes | Boot fails in test/staging; production logs a fatal readiness error. |
| Exactly 19 permissions with the 19 codes | Same. |
| Exactly 69 role-permission rows | Same; a diff lists missing and extra rows. |
| No grant for `provider`/`company_*`/`broker`/`support`/`admin` on `decide_withdraw_consent` | CI fails. |
| No scope outside the six allowed values | Migration `CHECK` rejects. |
| Every `company_owner` or `company_staff` grant has a company-scoped `user_roles` row at grant time | Domain validation rejects the grant. |
| No role-permission row references a non-seeded role or permission | Foreign keys reject. |

---

## 11. Authorization Test Matrix

Every row below is a required automated test. Route tests may be table-driven; object-policy tests need fixtures.

### 11.1 Route-guard matrix (133 cases)

For each of the 19 permissions × 7 roles, assert:

- a user holding the grant reaches the handler (or gets the expected object-policy result);
- a user without the grant receives `403 FORBIDDEN` (never `200`, never `500`);
- an unauthenticated caller receives `401 UNAUTHENTICATED` for protected routes;
- the permission key in the route matches `API-CONTRACT.md` and the OpenAPI `x-permission` (drift test).

IDs: `AUTHZ-ROUTE-<permission>-<role>`; the 133-case table is generated from §4 so a matrix edit cannot silently skip a test.

### 11.2 Object-policy cases

| ID | Scenario | Expected |
|---|---|---|
| `AUTHZ-OBJ-001` | Client reads another client's booking | `404 NOT_FOUND` |
| `AUTHZ-OBJ-002` | Provider reads a booking not theirs and not assigned | `404 NOT_FOUND` |
| `AUTHZ-OBJ-003` | Assigned staff confirms their booking | `200` |
| `AUTHZ-OBJ-004` | Unassigned staff confirms a team booking | `403 FORBIDDEN` |
| `AUTHZ-OBJ-005` | Company owner confirms any company booking | `200` |
| `AUTHZ-OBJ-006` | Staff edits company settings | `403 FORBIDDEN` |
| `AUTHZ-OBJ-007` | Owner edits company settings | `200` |
| `AUTHZ-OBJ-008` | Provider reads a draft post of another provider | `404 NOT_FOUND` |
| `AUTHZ-OBJ-009` | Client reads a published post | `200` |
| `AUTHZ-OBJ-010` | Provider publishes a verified post without consent | `409 CONSENT_REQUIRED` |
| `AUTHZ-OBJ-011` | Provider changes media after consent | Consent resets; publish blocked |
| `AUTHZ-OBJ-012` | Client withdraws consent | New `revoked` row; post unpublished |
| `AUTHZ-OBJ-013` | Provider calls consent decide | `403 FORBIDDEN` |
| `AUTHZ-OBJ-014` | Administrator calls consent decide | `403 FORBIDDEN` |
| `AUTHZ-OBJ-015` | Reporter reads their issue | `200` |
| `AUTHZ-OBJ-016` | Outsider reads the issue | `404 NOT_FOUND` |
| `AUTHZ-OBJ-017` | Reporter reads internal notes | Field absent |
| `AUTHZ-OBJ-018` | Support reads internal notes | Field present |
| `AUTHZ-OBJ-019` | Provider reads another provider's ledger | `404 NOT_FOUND` |
| `AUTHZ-OBJ-020` | Client reads payment split | Total only |
| `AUTHZ-OBJ-021` | Provider reads own payment split | Split present |
| `AUTHZ-OBJ-022` | Broker reads client's payment split | Commission only |
| `AUTHZ-OBJ-023` | Outsider reads a conversation | `404 NOT_FOUND` |
| `AUTHZ-OBJ-024` | Non-participant sends a message | `404 NOT_FOUND` |
| `AUTHZ-OBJ-025` | Public reads a provider profile | Masked phone; no exact address |
| `AUTHZ-OBJ-026` | Public reads a verification document | `404 NOT_FOUND` |
| `AUTHZ-OBJ-027` | Reviewer reads a verification document | Signed URL, short TTL |
| `AUTHZ-OBJ-028` | Blocked user follows the blocker | `403 FORBIDDEN` |
| `AUTHZ-OBJ-029` | Suspended user calls a protected route | `403 ACCOUNT_SUSPENDED` |
| `AUTHZ-OBJ-030` | Suspended user creates an appeal issue | `201` |

### 11.3 Multi-role, company, broker and admin cases

| ID | Scenario | Expected |
|---|---|---|
| `AUTHZ-MULTI-001` | Client+provider switches active role to client, then confirms a booking as provider | `200`; active role does not narrow grants |
| `AUTHZ-MULTI-002` | Client+provider switches to a role they do not hold | `403 FORBIDDEN` |
| `AUTHZ-MULTI-003` | Revoked provider role: next request denied after version bump | `403 FORBIDDEN` |
| `AUTHZ-MULTI-004` | Expired company grant | Team resources invisible |
| `AUTHZ-MULTI-005` | Two roles grant the same permission at different scopes | Union applies; personal and team records both allowed |
| `AUTHZ-COMPANY-001` | Owner invites staff; staff accepts | Membership and grant created |
| `AUTHZ-COMPANY-002` | Staff reads team reports | `200` |
| `AUTHZ-COMPANY-003` | Staff confirms an unassigned team booking | `403 FORBIDDEN` |
| `AUTHZ-COMPANY-004` | Removed staff retains a valid access token | Next request denied after version bump |
| `AUTHZ-COMPANY-005` | Suspended company's staff | `404` for company resources |
| `AUTHZ-COMPANY-006` | Owner without a `provider` grant edits a personal profile | `403 FORBIDDEN`; must also hold `provider` |
| `AUTHZ-BROKER-001` | Broker creates a booking without a request or `broker_id` | `403 FORBIDDEN` |
| `AUTHZ-BROKER-002` | Broker acts on an accepted request | `200` |
| `AUTHZ-BROKER-003` | Broker acts after the request closes | `403 FORBIDDEN` |
| `AUTHZ-BROKER-004` | Broker accepts an offer | `403 FORBIDDEN` |
| `AUTHZ-BROKER-005` | Broker records a payment | `403 FORBIDDEN` |
| `AUTHZ-BROKER-006` | Broker reads commission ledger | Own rows only |
| `AUTHZ-ADMIN-001` | Admin verifies a provider | `200`; activity event written |
| `AUTHZ-ADMIN-002` | Admin grants a role | `200`; version bumped |
| `AUTHZ-ADMIN-003` | Admin removes the last administrator | `409 STATE_CONFLICT` |
| `AUTHZ-ADMIN-004` | Admin suspends a user | `200`; sessions revoked |
| `AUTHZ-ADMIN-005` | Admin reads another user's notifications | `403 FORBIDDEN` |
| `AUTHZ-LIMITED-001` | Support approves a verification | `403 FORBIDDEN` |
| `AUTHZ-LIMITED-002` | Support reads a verification queue item | `200`; audit row |
| `AUTHZ-LIMITED-003` | Support exports a platform report | `403 FORBIDDEN` |
| `AUTHZ-LIMITED-004` | Support reads a finance activity event | `404 NOT_FOUND` or filtered out |

### 11.4 Enforcement and drift tests

| ID | Check |
|---|---|
| `AUTHZ-DRIFT-001` | Every protected route declares exactly one `x-permission`; every declared permission exists in the seed. |
| `AUTHZ-DRIFT-002` | Every `x-scope` is one of the six scopes and is compatible with the seeded grant for at least one role. |
| `AUTHZ-DRIFT-003` | No controller hardcodes a role code for authorization; only permission keys and object policy are allowed. |
| `AUTHZ-DRIFT-004` | The 69-row seed diff equals §10.3 exactly. |
| `AUTHZ-DRIFT-005` | The legacy `users.role` column is read by zero SBMS routers. |
| `AUTHZ-CACHE-001` | Permission cache key includes `ver`; a version bump invalidates. |
| `AUTHZ-CACHE-002` | Cache/DB error denies access. |
| `AUTHZ-CACHE-003` | Access tokens contain no permission list. |
| `AUTHZ-AUDIT-001` | Every admin mutation, role grant, revocation, and document view writes an `activity_events` row. |
| `AUTHZ-AUDIT-002` | Support activity reads are filtered to the allow-list. |

**Total required cases:** 133 route cases + 30 object cases + 26 multi/company/broker/admin/limited cases + 10 drift/cache/audit cases = **199 authorization cases**. They must ship with the first RBAC implementation and run in CI on every migration.

---

## 12. Open Questions and Risks

| Ref | Issue | Current decision | Revisit |
|---|---|---|---|
| `OQ-05` | "Limited" is unquantified | Static read-only allow-list in §6 | If support needs write access, add an ADR and tests, not a silent grant |
| `OQ-06` | PDF grants consent decision to providers | Client-only; provider reads and requests | Product owner confirmation |
| `OQ-07` | Team/assigned are undefined | Company id for team; `assigned_staff_id` for assigned | Company pilot feedback |
| `OQ-23` / `CQ-02` | No payout permission row | Payout requests use `view_own_reports` (own); approval uses `configure_platform_fees` (admin) | Add a scoped grant only if the PDF changes |
| `CQ-03` | No gig-posting permission row | Any authenticated user may post; poster-only management | Review after pilot |
| `CQ-08` | No user-management row | Administrator console uses `configure_platform_fees` (any) | Confirm with product owner |
| `OQ-44` | Admin "Any" on profiles/comments | Admin cannot decide consent or impersonate | Confirm with product owner |
| `OQ-49` | Broker may also be a provider | Additive grants; no implicit client power | Confirm |
| `OQ-50` | Staff may also be a client | Additive grants; explicit acting context | Confirm |
| Single scope per role-permission | `role_permissions` has one scope per pair | `company_owner` is `team`; a personal profile needs the `provider` role too | If owners must have personal profiles without `provider`, change the PK to include scope in a future migration |
| `OQ-05` implementation | Static allow-list is code, not data | Deliberate: no accidental expansion | Admin UI for limited scopes is out of scope for v1 |
| Role expiry | `user_roles.expires_at` exists but no UI | Enforced at authorization; admin can set it through the API | Add expiry UI in Phase 4 |

---

## 13. Gate Status

| Gate 1 deliverable | Status |
|---|---|
| `SBMS-REQUIREMENTS-EXTRACT.md` | Complete |
| `CURRENT-STATE.md` | Complete |
| `GAP-ANALYSIS.md` | Complete |
| `DECISIONS.md` | Complete: ADR-001…ADR-007 |
| `SCHEMA.md` | Complete (84 tables after adding `broker_requests`) |
| `API-CONTRACT.md` | Complete (307 operations) |
| `ROLES-MATRIX.md` | **This document — complete** |
| `MIGRATION-PLAN.md` | Complete (Step 1.7) |

No code, migration, or database change is part of this step. Gate 1 design deliverables are complete; Phase 2 starts only after the entry checklist in `MIGRATION-PLAN.md` §14 is satisfied.
