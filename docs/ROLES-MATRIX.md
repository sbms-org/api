# SBMS Roles and Permissions Matrix — Revision 2

> **Status:** authorization design of record (revision 2).
> **Source:** `ServiceBook Management(SBMS) Requirement Analysis and Design Report-1.pdf`, Table 2.4 (actors) and Table 3.31 (access control matrix), via [`SBMS-REQUIREMENTS-EXTRACT.md`](./SBMS-REQUIREMENTS-EXTRACT.md) §3, §11 and §13.
> **Supersedes:** [`ROLES-MATRIX-V1.md`](./ROLES-MATRIX-V1.md) (7 roles, 19 permissions, 69 grants).
> **Database seed:** migration `0020-revision2-rbac-verification`.
> **Nature:** this document defines exactly **4 roles**, **18 permissions** and **42 grants**. No other role or permission is valid.

---

## 1. Rules

| Rule | Consequence |
|---|---|
| The PDF is the only source of roles and permissions. | Exactly `client`, `provider`, `support_agent`, `administrator`. No `company_owner`, `company_staff`, `broker`, `super_admin`, `manager`, `finance` or `technician`. |
| RBAC is data-driven. | Authorization reads `user_roles → role_permissions → permissions`. It never reads a hardcoded role string or legacy `users.role`. |
| Deny by default. | A missing `role_permissions` row means no access. |
| Permission is necessary, not sufficient. | The route guard checks the permission and scope; the domain policy checks ownership, party membership or assignment. |
| Scope is part of the grant. | `own` means records the actor owns or is a party to; `any` means all records; `limited` means the read-only subset in §5. |
| Multi-role is additive. | An account may hold client and provider; authorization unions active grants. The active role is UI/audit context only. |
| Every privileged decision is auditable. | Role grants, verification decisions, moderation and consent decisions write `activity_events`. |
| Administrators are powerful but not omnipotent. | They cannot decide consent for a client, impersonate a user or edit append-only history. |

---

## 2. Role Catalog (exactly four)

| # | Role code | PDF actor | How granted | Scope | Core capabilities | Not allowed |
|---|---|---|---|---|---|---|
| 1 | `client` | Client | Self-registration, OTP verified | Own records | Search, book, check in/out, consent decisions, engage, issues/reports, own reports | Confirm/decline, create posts, request consent, moderate, platform reports, configure |
| 2 | `provider` | Individual provider | Self-registration plus verified profile; age ≥ 18 | Own provider records and own bookings | Profile, services, availability, confirm/decline, check in/out, work posts, consent requests, own reports. The consent-decision grant applies only when the account is the booking's client party (`OQ-06`). | Platform reports, moderation, configuration |
| 3 | `support_agent` | Support agent | Administrator invitation only | Platform queues, limited read-only | Issues, incident reports, moderation, hide comments, limited verification/reports/activity log | Booking, check-in, posts, consent, platform configuration |
| 4 | `administrator` | Administrator | Seeded bootstrap account; later grants by an existing administrator | Platform | Verification, moderation, categories, settings, feature flags, localization, platform reports, activity log, user management | Booking, confirm/decline, check-in, posts, consent decisions, impersonation |

### 2.1 Assignment constraints

- `support_agent` and `administrator` are never self-registered. The first administrator is created by the one-off `db:bootstrap-admin` operator command, not by a seed row.
- `provider` requires a `provider_profiles` row. The role may exist while verification is pending, but `provider_comes` stays blocked until verification level ≥ 1 (BR-18).
- Removing the last active administrator is rejected with `409 STATE_CONFLICT`.
- A user may hold `client` and `provider`. The acting context is explicit per request; consent decisions always use the role that is party to the booking.
- Retired role rows (`company_owner`, `company_staff`, `broker`) are deleted when unreferenced, or left with **no grants** so they are inert. They must not be assigned to new users.

### 2.2 Legacy role mapping

The legacy property-management `users.role` values are not SBMS authorization inputs after cutover.

| Legacy value | Revision-2 grant at import |
|---|---|
| `admin` | `administrator` |
| `owner` | `client` |
| `property_manager` | `client` |
| `tenant` | `client` |

The default deployment creates a fresh `sbms` schema and performs no automatic legacy backfill (ADR-006).

---

## 3. Permission Catalog (exactly eighteen)

| # | Permission key | PDF row | Authorizes | Record type checked |
|---|---|---|---|---|
| 1 | `search_providers_browse_feed` | Search providers and browse the work feed | Read public discovery surfaces; save places | `provider_profiles`, `services`, `work_posts`, `saved_places`, `meeting_places` |
| 2 | `book_service` | Book a service | Create and manage a booking as the client | `bookings`, `recurring_bookings`, `waiting_list_entries`, mode and third-location proposals |
| 3 | `manage_profile_services` | Manage own profile and services | Edit profile, service area, availability, services, packages, add-ons, media | `provider_profiles`, `services`, `service_*`, `provider_working_hours`, `schedule_exceptions`, `availability_slots` |
| 4 | `confirm_decline_bookings` | Confirm or decline bookings | Accept, decline, no-show, reschedule, quote as the provider side | `bookings`, `booking_offers` |
| 5 | `check_in_check_out` | Check in and check out | On-my-way, arrival/completion codes, live location, check-in | `bookings`, `check_ins`, `check_in_codes`, `location_shares` |
| 6 | `create_work_posts` | Create work posts | Draft, edit, publish, hide, delete, comment moderation on own posts | `work_posts`, `work_post_media`, `post_engagements` |
| 7 | `request_consent` | Request consent | Request consent, freeze media version, create consent QR | `work_posts`, `consent_records`, consent QR tokens |
| 8 | `decide_withdraw_consent` | Decide on or withdraw consent | Grant, limit, decline, withdraw, decide later | `consent_records` for the caller's own booking |
| 9 | `engage_posts` | Like, save, comment, follow | Like/save/comment/share, follow/favorite providers | `post_engagements`, `provider_follows` |
| 10 | `hide_comments` | Hide comments on own posts | Hide a comment on the actor's post | `post_engagements` (comments) |
| 11 | `moderate_posts_comments` | Moderate posts and comments | Approve/reject flagged posts, hide comments, resolve content reports | `moderation_actions`, `work_posts`, `reports` |
| 12 | `create_issues_reports` | Create issues and reports | Open an issue or incident report | `issues`, `reports` |
| 13 | `handle_issues_reports` | Handle issues and incident reports | Assign, reply, resolve, dismiss, warn, suspend | `issues`, `issue_messages`, `reports`, `risk_flags`, `user_suspensions` |
| 14 | `view_own_reports` | View own reports | Own insight dashboards and per-post performance | `report_summaries`, `report_schedules`, `work_posts` |
| 15 | `view_platform_reports` | View platform-wide reports | Platform totals, heat maps, platform exports | `report_summaries`, `report_schedules` |
| 16 | `verify_providers` | Verify providers | Review documents, approve/reject verification, grant/revoke badges | `verifications`, `provider_badges`, `provider_profiles` |
| 17 | `configure_platform` | Configure platform | Categories, meeting places, settings, flags, templates, localization, user administration | `platform_settings`, `feature_flags`, `localization_strings`, `notification_templates`, `users`, `categories`, `meeting_places` |
| 18 | `view_activity_log` | View activity log | Read the append-only audit log within the granted scope | `activity_events` |

**No other permission exists.** Adding one requires a new ADR and a PDF change.

---

## 4. Role × Permission Matrix

Legend: `any` = all records; `own` = records the actor owns or is a party to; `limited` = static read-only subset in §5; `—` = no grant.

| # | Permission | client | provider | support_agent | administrator |
|---|---|---|---|---|---|
| 1 | `search_providers_browse_feed` | any | any | any | any |
| 2 | `book_service` | own | own | — | — |
| 3 | `manage_profile_services` | own | own | — | any |
| 4 | `confirm_decline_bookings` | — | own | — | — |
| 5 | `check_in_check_out` | own | own | — | — |
| 6 | `create_work_posts` | — | own | — | — |
| 7 | `request_consent` | — | own | — | — |
| 8 | `decide_withdraw_consent` | own | own | — | — |
| 9 | `engage_posts` | any | any | any | any |
| 10 | `hide_comments` | — | own | any | any |
| 11 | `moderate_posts_comments` | — | — | any | any |
| 12 | `create_issues_reports` | own | own | any | any |
| 13 | `handle_issues_reports` | — | — | any | any |
| 14 | `view_own_reports` | own | own | own | any |
| 15 | `view_platform_reports` | — | — | limited | any |
| 16 | `verify_providers` | — | — | limited | any |
| 17 | `configure_platform` | — | — | — | any |
| 18 | `view_activity_log` | — | — | limited | any |

Grant count: client 8 + provider 12 + support 10 + administrator 12 = **42**.

> **Consent decision (`OQ-06`).** Table 3.31 grants row 8 to both client and provider, which is why the provider row keeps the grant and the total stays at 42. The object policy in §6 narrows it: only `consent_records.client_id` may decide or withdraw. A provider calling `/consents/:id/decide` on a booking where they are the provider gets `403 FORBIDDEN`; an administrator gets the same. The grant never widens the object check.

### 4.1 Contract-level decisions

| ID | Resolution |
|---|---|
| `CQ-02` | Payouts, settlement, fees and invoicing are out of scope in revision 2. The payout routes remain only inside the default-off `SBMS_PAYMENTS_ENABLED` router; they are not part of the active contract and need no RBAC row. |
| `CQ-03` | `POST /job-posts` is open to any authenticated user. The "company provider" clause in FREQ-60 is retired with companies; the object policy still restricts edit/close to the poster. |
| `CQ-08` | The administrator console is authorized by `configure_platform` (any) because the PDF has no separate user-management row. Support's limited verification, report and activity access stays read-only under `verify_providers`, `view_platform_reports` and `view_activity_log`. |

---

## 5. Limited Scope for Support Agents

| Permission | Allowed | Not allowed |
|---|---|---|
| `view_platform_reports` | Aggregated totals, queue counts, SLA/aging, redacted views | Raw personal data, provider earnings, exports, configuration |
| `verify_providers` | Read the verification queue and documents | Final approve/reject, level grant, badges |
| `view_activity_log` | Events for issues, moderation and reports they handle | Login, role-change, configuration or platform-wide audit |

The administrator retains the final decision for verification, configuration and full audit access. Export (`POST /reports/insights/export`), verification approval/rejection and badge changes are administrator-only routes.

---

## 6. Object-Level Policies

| Object | Policy |
|---|---|
| Booking | Visible to the client, the provider user, the assigned provider staff (dormant) and platform support. Mutations require the party role that owns the action. |
| Consent record | Only the client of the source booking may decide/withdraw. The provider may request and read the decision. Administrators cannot decide. |
| Work post | Provider owns draft/publish/hide/delete. Client consent gates verified-job publication. Support/admin moderate. |
| Issue | Reporter and platform support. Internal notes are support-only. |
| Report | Reporter sees own; support/admin see the queue. |
| Verification | Provider sees own submission; support reads limited; administrator decides. |
| Activity event | Append-only; administrator reads all; support reads the limited subset. |
| Payment/ledger/payout | Out of scope in revision 2. No active route. |

---

## 7. Seed Contract

Migration `0020` is the only seed authority for revision 2. It must leave the database in this state:

- `roles`: exactly the four canonical rows (plus inert retired rows only when user data references them).
- `permissions`: exactly the eighteen keys above.
- `role_permissions`: exactly the 42 grants above.
- No grant for `company_owner`, `company_staff` or `broker`.
- No permission key `manage_broker_roster_quotes`, `verify_providers_brokers` or `configure_platform_fees`.

Verification query:

```sql
SELECT r.code, COUNT(*) AS grants
FROM role_permissions rp
JOIN roles r ON r.id = rp.role_id
GROUP BY r.code
ORDER BY r.code;
-- client 8, provider 12, support_agent 10, administrator 12
```

---

## 8. Authorization Test Obligations (deferred to the test phase)

1. Every route rejects an unauthenticated request with `401`.
2. Every route rejects an authenticated caller without the required permission with `403`.
3. Every object route rejects a non-party caller with `404` or `403` according to the contract.
4. Client cannot confirm/decline, create posts or request consent.
5. Provider cannot decide consent for a booking they are not a party to.
6. Support cannot configure the platform or grant verification.
7. Administrator cannot decide consent or book a service.
8. Retired roles grant nothing.
9. Multi-role union works: client + provider can act in both contexts.
10. Expired `user_roles` grants are ignored immediately.
