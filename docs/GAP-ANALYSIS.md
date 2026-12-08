# SBMS Gap Analysis

> **Status:** Phase 1, Step 1.3 deliverable.
> **Inputs:** [`SBMS-REQUIREMENTS-EXTRACT.md`](./SBMS-REQUIREMENTS-EXTRACT.md) (source of truth for features), [`CURRENT-STATE.md`](./CURRENT-STATE.md) (verified code audit), [`DECISIONS.md`](./DECISIONS.md) (ADR-001…ADR-007).
> **Question answered:** for every functional and non-functional requirement, what exists today, what is missing, and what must be built, adapted, replaced, or deferred?
> **No code is changed by this step.**
>
> **Revision-2 update (2026-12-04):** requirements are now taken from the revised 88-page Requirement Analysis and Design Report-1.pdf; see [`SBMS-REQUIREMENTS-EXTRACT.md`](./SBMS-REQUIREMENTS-EXTRACT.md) and [`REVISION-2-DELTA.md`](./REVISION-2-DELTA.md). References below to 7 roles, 19 permissions, 69 grants and 85 FRs are revision-1 history.
>
> **Update 2026-12-08:** the property-management API has been removed (ADR-004); the legacy columns in this analysis are historical.

---

## 1. Decision Baseline

| Topic | Decision | Effect on this analysis |
|---|---|---|
| Backend stack | **Express 5 + TypeScript + TypeORM + MySQL + Socket.IO** (`ADR-001`) | PDF NestJS/PostgreSQL/PostGIS/Redis/BullMQ are ignored. MySQL/Socket.IO equivalents are mandatory. |
| Clients | **All data through `/api/v1`; Supabase removed** (`ADR-002`) | Client work is a migration, not a configuration change. Planned for Phase 5. |
| Roles | **7 PDF roles, normalized RBAC** (`ADR-003`) | The 4-role property enum is replaced, not extended. |
| Legacy API | **Frozen behind `LEGACY_PM_ENABLED=false`** (`ADR-004`) | Legacy endpoints are not reused and not deleted in Phase 2. |
| Money | **Integer minor units (ETB cents)** (`ADR-005`) | Existing `decimal`/`double` money columns are not reused. |
| Schema | **Fresh `sbms` database; migrations are the only authority** (`ADR-006`, `ADR-007`) | No legacy baseline, no legacy/Supabase data import, no `synchronize`. |

**Consequence:** 74 of 85 FRs have no usable implementation and must be built. The remaining 11 are adaptations, replacements, or a deferral, and even those require substantial work.

---

## 2. Classification Legend and Summary

| Action | Meaning |
|---|---|
| **BUILD** | No usable code exists. New tables, module, routes, and tests. |
| **ADAPT** | An existing component or pattern is extended (notification fan-out, export plumbing, settings, audit). |
| **REPLACE** | Existing code occupies the same responsibility but is incompatible or insecure; it is superseded and frozen. |
| **DEFER** | PDF marks the capability optional/low priority; explicitly deferred with a recorded decision. |
| **REUSE** | Usable unchanged. *(No FR qualifies.)* |

### 2.1 Functional requirements

| Action | Count | FRs |
|---|---|---|
| BUILD | **74** | All except the 11 listed below |
| ADAPT | **5** | FREQ-66, FREQ-76, FREQ-77, FREQ-82, FREQ-83 |
| REPLACE | **5** | FREQ-1, FREQ-2, FREQ-3, FREQ-5, FREQ-81 |
| DEFER | **1** | FREQ-22 |
| **Total** | **85** | |

### 2.2 Priority mix

| Priority | Count | Notes |
|---|---|---|
| High | 56 | All High FRs are in scope for the pilot; none may be silently dropped. |
| Medium | 28 | Scheduled after the High path in the same waves. |
| Low | 1 | FREQ-22, deferred. |

### 2.3 Non-functional requirements

| Status | Count |
|---|---|
| GAP (no implementation) | 13 |
| PARTIAL (some capability, insufficient) | 3 |
| CLIENT (delivered in Phase 5) | 3 |
| OPS (deployment/process) | 3 |
| **Total** | **22** |

---

## 3. Functional Requirement Gap Register

Each row states the **current asset**, the **gap**, the **action**, and the **build wave** (§7).

### 3.1 Identity, access and accounts

| FR | Pri | Current state | Gap to close | Action | Wave |
|---|---|---|---|---|---|
| FREQ-1 | H | Only `POST /auth/register-owner`; every account becomes `owner` with `status=PENDING` | No client/provider/broker account types, no email registration, no age/terms checks, no profile bootstrap | REPLACE | W1 |
| FREQ-2 | H | OTP is fixed to `123456`; `otp_expires` is written but never checked; no send limit | Real OTP generation, hashed storage, expiry, 3-per-10-min limit, attempt cap, delivery adapter | REPLACE | W1 |
| FREQ-3 | H | 7-day JWT, no refresh, no logout, no revocation, no device binding, no lockout | Access (15 min) + rotating refresh bound to device, `sessions` table, logout, 5-failure lockout | REPLACE | W1 |
| FREQ-4 | H | None — there is no password system | Forgot-password via OTP, reset token, invalidate sessions | BUILD | W1 |
| FREQ-5 | H | Single `User.role` MySQL enum with 4 property roles | `roles`/`permissions`/`role_permissions`/`user_roles`, multi-role, role switch, 7 canonical roles | REPLACE | W1 |
| FREQ-6 | M | None | `companies`, `company_members`, invite links, staff job assignment, company scoping | BUILD | W1 |
| FREQ-7 | M | None | `user_mfa`, TOTP enrolment, recovery codes, enforcement for provider/broker/admin | BUILD | W1 |

### 3.2 Provider profiles, verification and catalog

| FR | Pri | Current state | Gap to close | Action | Wave |
|---|---|---|---|---|---|
| FREQ-8 | H | `User` has `fullname`, address, city only | `provider_profiles`: bio, skills, languages, experience, certificates, public visibility | BUILD | W1 |
| FREQ-9 | H | No spatial columns anywhere | `service_areas` radius/polygon, default home area, allowed meeting modes | BUILD | W1 |
| FREQ-10 | H | None | `provider_schedules`, breaks, days off, travel buffers, slot generation | BUILD | W1 |
| FREQ-11 | H | Cloudinary upload adapter only | `verifications`, document metadata, admin review, levels 0–3, badges, private delivery | BUILD | W1 |
| FREQ-12 | H | None | Public profile projection with rating, badges, services, Work tab | BUILD | W1 |
| FREQ-13 | H | None | `services` CRUD, category, pricing model, duration, photos, allowed modes, deactivate | BUILD | W1 |
| FREQ-14 | M | None | Travel-fee bands, free radius, provider-comes-only validation | BUILD | W1 |
| FREQ-15 | M | None | `service_packages`, `service_addons`, recurring service templates | BUILD | W1 |
| FREQ-16 | M | Property admin only | `categories` tree, move/disable, listing moderation | BUILD | W1 |

### 3.3 Discovery, proximity and saved places

| FR | Pri | Current state | Gap to close | Action | Wave |
|---|---|---|---|---|---|
| FREQ-17 | H | No spatial index, no provider/service search | Near-me query with category, price, rating, availability-today, verified, mode filters; pagination | BUILD | W1 |
| FREQ-18 | H | None | Map + list parity, blended score L-1, deterministic ordering | BUILD | W1 |
| FREQ-19 | H | None | `saved_places` CRUD with ownership | BUILD | W1 |
| FREQ-20 | M | None | `provider_follows` with independent `is_favorite` flag | BUILD | W1 |
| FREQ-21 | H | None | Work feed ranked by distance, recency, engagement, reputation; visibility rules | BUILD | W3 |
| FREQ-22 | L | None | Natural-language request → filters | DEFER | — |

### 3.4 Booking engine and meeting logistics

| FR | Pri | Current state | Gap to close | Action | Wave |
|---|---|---|---|---|---|
| FREQ-23 | H | None | Direct booking, slot hold, idempotency key, conflict response | BUILD | W2 |
| FREQ-24 | H | None; no offers table | Request + `booking_offers`, multiple offers, accept one, reject others | BUILD | W2 |
| FREQ-25 | H | **No transactions anywhere**; no exclusion constraint | Overlap check under `SELECT … FOR UPDATE`, travel-buffer widening, concurrency tests | BUILD | W2 |
| FREQ-26 | H | None | Exactly-one meeting mode, mode change by both-party agreement, remote-service exception (`OQ-20`) | BUILD | W2 |
| FREQ-27 | H | None | `meeting_places`, pin by mode, outside-area warning | BUILD | W2 |
| FREQ-28 | H | None | Reschedule/cancel windows, fee snapshot, both-party rules, status history | BUILD | W2 |
| FREQ-29 | M | None | `recurring_bookings`, `waiting_list_entries`, promotion job | BUILD | W2 |
| FREQ-30 | H | None | Provider/staff confirm/decline with ownership and slot lock | BUILD | W2 |
| FREQ-31 | H | `AuditLog` only, mutable and unused for bookings | `booking_status_history`, ordered timeline, party-only projection | BUILD | W2 |
| FREQ-32 | H | No maps/routing adapter | Midpoint L-3, public-place suggestions, fewer-than-3 fallback, safety filter | BUILD | W2 |
| FREQ-33 | H | None | `third_location_proposals`, propose/accept/counter, lock only on both confirm | BUILD | W2 |
| FREQ-34 | H | None | Distance/ETA adapter, navigation deep link, stale-route handling | BUILD | W2 |
| FREQ-35 | H | No realtime channel | `location_shares`, Socket.IO live stream, stop at check-in, no history exposure | BUILD | W2 |
| FREQ-36 | H | None | `check_ins`, hashed one-time codes/QR, expiry, 3 attempts, alert | BUILD | W2 |
| FREQ-37 | M | `node-cron` pattern exists | Late/no-show detection, grace period, notifications, outcome record | BUILD | W2 |

### 3.5 Work showcase and consent

| FR | Pri | Current state | Gap to close | Action | Wave |
|---|---|---|---|---|---|
| FREQ-38 | H | None | Ready-to-post query over completed bookings, 30-day window, admin extension | BUILD | W3 |
| FREQ-39 | H | Cloudinary upload adapter only | `work_posts` + media, 1–10 items, ≤3 videos, ≤60 s, processing status | BUILD | W3 |
| FREQ-40 | H | None | Caption, service tag, tags, neighbourhood area, cover, price range, Book action | BUILD | W3 |
| FREQ-41 | H | None | `consent_records`, frozen media version, client notification, QR fallback | BUILD | W3 |
| FREQ-42 | H | None | Allow / limited (blur, hide name, photos only) / decline / later; on-the-spot QR | BUILD | W3 |
| FREQ-43 | H | None | Withdraw consent, immediate unpublish, immutable record, ≤1-minute propagation | BUILD | W3 |
| FREQ-44 | H | None | Publish gate on granted consent; re-consent when media version changes | BUILD | W3 |
| FREQ-45 | H | None | Unsafe-content and duplicate checks, moderation queue, override | BUILD | W3 |
| FREQ-46 | H | None | Publish to profile, work feed, category feeds, search; index consistency | BUILD | W3 |
| FREQ-47 | H | None | Likes, saves, comments, shares, follow, message intent, book intent; uniqueness | BUILD | W3 |
| FREQ-48 | H | None | Edit caption, hide/delete post, hide comments, admin visibility | BUILD | W3 |
| FREQ-49 | M | None | Sample posts without booking; no verified badge; no identifiable client | BUILD | W3 |
| FREQ-50 | H | None | `source_post_id` attribution for bookings and messages, 7-day window | BUILD | W3 |
| FREQ-51 | M | None | Company owner review toggle, approve/reject staff posts | BUILD | W3 |

### 3.6 Broker management

| FR | Pri | Current state | Gap to close | Action | Wave |
|---|---|---|---|---|---|
| FREQ-52 | M | None | `broker_links` roster, commission rate, status | BUILD | W3 |
| FREQ-53 | M | None | Provider suggestions by skill, distance, rating, workload, availability | BUILD | W3 |
| FREQ-54 | M | None | Quote with markup or flat fee, configurable price visibility | BUILD | W3 |
| FREQ-55 | M | None | Three-party conversation, commission ledger on completion | BUILD | W3 |

### 3.7 Issues, hiring and feedback

| FR | Pri | Current state | Gap to close | Action | Wave |
|---|---|---|---|---|---|
| FREQ-56 | H | None | `issues` for booking/platform, attachments, booking timeline link, duplicate link | BUILD | W3 |
| FREQ-57 | H | None | Support replies, internal notes, outcome (resolved/refund/warning/suspension) | BUILD | W3 |
| FREQ-58 | M | None | `kb_articles`, search, suggestions while typing | BUILD | W3 |
| FREQ-59 | M | Cron pattern exists | SLA targets, due time, 80% reminder, escalation, configurable | BUILD | W3 |
| FREQ-60 | M | None | `job_posts`, `applications`, shortlist, interviews, `agreements` | BUILD | W3 |
| FREQ-61 | H | None | `reviews`, completed-booking gate, one per party, 14-day window | BUILD | W3 |
| FREQ-62 | M | None | Auto survey after booking/issue, custom surveys, responses | BUILD | W3 |
| FREQ-63 | M | None | Aggregated scores and verified-job badge rules (`OQ-19`) | BUILD | W3 |

### 3.8 Communication and notifications

| FR | Pri | Current state | Gap to close | Action | Wave |
|---|---|---|---|---|---|
| FREQ-64 | H | No websocket; notification services only | `conversations`, participants, messages, photo/voice, read receipts, Socket.IO delivery | BUILD | W4 |
| FREQ-65 | H | None | `contact_share_consents`, masking until mutual agreement, revoke | BUILD | W4 |
| FREQ-66 | H | `UnifiedNotificationService` fans out in-app/push/email/SMS stub; FCM and SMTP adapters work | Add Telegram, per-type preferences, quiet hours JSON, critical bypass, delivery status | ADAPT | W4 |

### 3.9 Payments, invoicing and ledger

| FR | Pri | Current state | Gap to close | Action | Wave |
|---|---|---|---|---|---|
| FREQ-67 | H | Rent-shaped `Payment`/`Receipt`; no gateway adapter | Booking payments, cash confirmation, sandbox mobile-money adapter, idempotency | BUILD | W2 |
| FREQ-68 | M | `pdfkit` present; no invoice entity | Deposits, partial payments, receipts, `invoices`, PDF generation | BUILD | W2 |
| FREQ-69 | M | None | Integer fee/commission split, earnings ledger, payout requests/approval | BUILD | W2 |
| FREQ-70 | M | None | Refund/partial refund linked to issue outcome, ledger reversal | BUILD | W2 |

### 3.10 Trust, safety and risk

| FR | Pri | Current state | Gap to close | Action | Wave |
|---|---|---|---|---|---|
| FREQ-71 | H | None | `trusted_contacts`, trip-detail sharing, revoke | BUILD | W4 |
| FREQ-72 | H | Notification adapters exist | `sos_events`, location payload, alert trusted contact + support, resolve | BUILD | W4 |
| FREQ-73 | H | None | `user_blocks`, `reports`, feed/chat suppression | BUILD | W4 |
| FREQ-74 | M | None | `risk_flags`, `user_suspensions`, `blacklist_entries`, rule evaluation, audit | BUILD | W4 |

### 3.11 Reporting

| FR | Pri | Current state | Gap to close | Action | Wave |
|---|---|---|---|---|---|
| FREQ-75 | H | `AnalyticsService`/`ReportService` are property-specific | Role-scoped insight reports with date/category/provider/location/mode filters | BUILD | W4 |
| FREQ-76 | H | `exceljs` + `pdfkit` export plumbing works | PDF/CSV exports and a printable single-booking report from SBMS data | ADAPT | W4 |
| FREQ-77 | M | `node-cron` + SMTP + report service exist | Scheduled reports by email/Telegram, cancel, run history | ADAPT | W4 |
| FREQ-78 | H | None | Incident report types, status tracking, safety priority queue | BUILD | W4 |
| FREQ-79 | H | None | Per-post views, likes, saves, comments, shares, messages, bookings | BUILD | W4 |
| FREQ-80 | M | Admin charts are property-specific | Platform totals, supply/demand heat maps at neighbourhood/grid level | BUILD | W4 |

### 3.12 Administration, localization and offline

| FR | Pri | Current state | Gap to close | Action | Wave |
|---|---|---|---|---|---|
| FREQ-81 | H | Property admin console (`/admin/*`) | Verification queue, user management, moderation queues, suspension, role change | REPLACE | W4 |
| FREQ-82 | M | `SystemSettings` key/value + `NotificationTemplate` | Fee config, feature flags, localization strings, template management, audit | ADAPT | W4 |
| FREQ-83 | M | `AuditLog` is mutable and narrow | Append-only `activity_events`, sensitive-action coverage, scoped reads | ADAPT | W0 |
| FREQ-84 | H | No locale catalogs; only a timezone list | EN/AM catalogs, ETB/date formatting, missing-key fallback, localized templates | BUILD | W0/W5 |
| FREQ-85 | M | None | Mobile drafts, action queue, sync, conflict handling | BUILD | W5 |

---

## 4. Non-Functional Requirement Gap Register

| NFR | Requirement | Current state | Gap | Status | Wave |
|---|---|---|---|---|---|
| NFR-1 | 95% of API calls < 500 ms | No performance budget, no query review, controllers issue N+1 queries | Define budgets per endpoint; add indexes and query tests; measure | GAP | W0/W6 |
| NFR-2 | Near-me < 1 s, city-scale | No spatial columns or indexes | `POINT` + `SPATIAL INDEX` (or grid fallback); benchmark 5,000 providers | GAP | W1/W6 |
| NFR-3 | Feed first screen < 3 s | No feed, no thumbnails, public full-size media | Thumbnail derivatives, CDN, pagination, lazy media | GAP | W3 |
| NFR-4 | 500 concurrent users | No load test | JMeter/k6 scenario and environment; fix bottlenecks | OPS | W6 |
| NFR-5 | 99% availability, daily backup, restore < 4 h | No backup/restore process in repo | Documented runbook, automated backup, restore drill | OPS | W0/W6 |
| NFR-6 | Report totals match raw data exactly | No ledger, no report reconciliation | Integer ledger, reconciliation query, test fixtures | GAP | W2 |
| NFR-7 | HTTPS, Argon2/bcrypt, short-lived rotated tokens | bcrypt present; TLS expected at proxy; JWT lasts 7 days, no rotation | 15-min access + rotating refresh, secure transport enforcement, no plaintext secrets | PARTIAL | W1 |
| NFR-8 | Role + ownership on every route | Single role enum; inconsistent object checks; `buildingAccessMiddleware` unused | Deny-by-default policy layer, route metadata, ownership tests per role | GAP | W0/W1 |
| NFR-9 | Address hiding, live location only on trip, masked phones | None | Field-level projections, `location_shares` lifecycle, contact consent | GAP | W1/W2 |
| NFR-10 | Export and delete personal data, retain accountability records | None | Export job, deletion/anonymisation policy, retained-record rules (`OQ-35`) | GAP | W4 |
| NFR-11 | Withdrawn consent removes post within 1 minute | No consent model | Transactional unpublish + cache/index invalidation + test | GAP | W3 |
| NFR-12 | Device compression, 60 s video, transcoding, resumable uploads | 10 MB memory upload, no processing | Upload session, type/size/duration validation, worker transcode, derivatives | GAP | W3 |
| NFR-13 | SUS ≥ 70; booking ≤ 5 steps | Client UX is a different product | Usability test in Phase 5/6 | CLIENT | W5/W6 |
| NFR-14 | Contrast and 44 px touch targets | Not audited | Accessibility review and fixes | CLIENT | W5 |
| NFR-15 | Amharic + English; ETB/date formats | No i18n; English-only content | Locale catalogs, formatters, localized API errors/templates | GAP | W0/W5 |
| NFR-16 | Offline drafts/queue, compressed uploads, SMS/Telegram fallback | None | Mobile sync engine; critical notification fallback | GAP | W5 |
| NFR-17 | Location only on active trips, adaptive interval | None | Trip lifecycle + adaptive client interval | GAP | W2 |
| NFR-18 | Android 8+, modern browsers, 360 px responsive | Clients are pharmacy apps | Phase 5 client rebuild/review | CLIENT | W5 |
| NFR-19 | Stateless API, horizontal scaling, future service split | JWT is stateless, but cron runs per instance and Socket.IO has no shared adapter | Move jobs to DB worker; document single-realtime-instance limit; module boundaries | PARTIAL | W0 |
| NFR-20 | Modular code, lint, ≥70% unit coverage, OpenAPI | Layering exists; zero tests; hand-written stale Swagger; no generated client | Test harness, coverage gate, OpenAPI source of truth, generated clients | GAP | W0 |
| NFR-21 | Containerised, portable | No Dockerfile/Compose | Add Dockerfile + Compose; verify env parity | OPS | W0 |
| NFR-22 | Sensitive actions in activity log | `AuditLog` exists but is mutable and underused | Append-only `activity_events`, coverage list, scoped reads | PARTIAL | W0 |

---

## 5. Infrastructure Gap Register

These are cross-cutting enablers. Every one of them blocks multiple FRs, so they are built in W0 before domain work.

| ID | Gap | Why it blocks SBMS | Resolution | Wave |
|---|---|---|---|---|
| I-01 | No migration system; `**/migrations/**` is git-ignored; production `synchronize:false` | No reproducible schema, no rollback, no production upgrade path | Add TypeORM migration scripts, baseline, CI check; stop ignoring migrations; test up/down | W0 |
| I-02 | Zero database transactions | Booking overlap, consent+post unpublish, payment+ledger, issue+refund can partially commit | Unit-of-work helper, `dataSource.transaction`, repository pattern, failure-injection tests | W0 |
| I-03 | No spatial capability | FREQ-9, 17, 18, 32, 53; NFR-2 | `POINT`/`POLYGON` + `SPATIAL INDEX`, bounding-box + haversine fallback, benchmark | W0/W1 |
| I-04 | No realtime gateway | FREQ-35, 64, 66; NFR-14 (realtime latency) | Socket.IO server with auth handshake, rooms per booking/issue/conversation, event contracts | W0 |
| I-05 | Background work is in-process `node-cron` | Duplicate jobs per instance, no retry, no dead-letter; blocks SLA, no-show, payouts, reports | `jobs` table, worker process, locking, retries/backoff, admin visibility | W0 |
| I-06 | Public Cloudinary URLs; local `/files` route | Verification documents and consent media must be private with signed access | Storage interface, private bucket/ACL, short-lived signed URLs, virus/safety hook | W0 |
| I-07 | Zero tests | Mission requires unit + integration per endpoint; NFR-20 requires ≥70% | Jest + Supertest harness, MySQL test container, factories, auth fixtures, coverage gate | W0 |
| I-08 | Hand-written, stale Swagger; no contract tests | Clients must be generated from one contract and cannot drift | OpenAPI 3.1 as source of truth, validation in CI, generated typed clients | W0 |
| I-09 | Hardcoded JWT secret; env-name mismatches; no config validation | Security and deployability | Remove committed secret, single config module, startup validation, regenerate `.env.example` | W0 |
| I-10 | Logs only; no metrics/tracing | NFR-1/4/5 cannot be verified; incident response is blind | Request/job metrics, correlation IDs, health/readiness, dashboards | W0 |
| I-11 | No CI, no Docker | NFR-21 and regression safety | Pipeline: install → lint → build → test → migrate up/down → contract check; Dockerfile/Compose | W0 |
| I-12 | No RBAC/category/settings seeds | Every environment differs; tests are non-deterministic | Idempotent seeders from PDF Table 3.31 and category list | W0 |
| I-13 | MySQL overlap strategy undefined | FREQ-25 is a correctness-critical requirement | Locked-transaction algorithm, isolation level, index design, concurrency tests | W0/W2 |
| I-14 | No `utf8mb4`/collation decision | Amharic content and names | `utf8mb4_0900_ai_ci` (or equivalent) at database/table/column level | W0 |
| I-15 | Money as `decimal`/`double` | NFR-6 exactness | `BIGINT` minor units; integer split helpers; property tests | W0 |
| I-16 | Legacy tables share names with SBMS concepts | Reusing `payment`, `tenant`, `user` would corrupt semantics | New SBMS tables with distinct names; legacy isolated behind flag | W0 |

---

## 6. Client Gap and Supabase Removal

### 6.1 Current client inventory

| Client | Current domain | Supabase touchpoints | Target after migration |
|---|---|---|---|
| `admin/` | E-commerce/pharmacy admin (products, orders, promotions, sellers) | **23 source files**, `@supabase/supabase-js`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `services/supabase.js`, Prisma/`pg` schema artifacts | SBMS administration: verification queue, moderation, users, categories, fees/flags, reports, activity log |
| `web/` | E-commerce storefront (cart, checkout, Chapa) | **29 source files**, same Supabase env/config, `supabaseLogger.js` | SBMS client + provider web portal: search, booking, work feed, consent, chat, payments, reports |
| `mobile/` | Flutter pharmacy storefront | **53 files** referencing Supabase; Supabase init in `main.dart`; pharmacy/cart/order APIs | SBMS Android app: discovery, booking, check-in, work posts, consent, chat, SOS, offline queue |
| `landing/` | Vue pharmacy marketing site | None | SBMS marketing site (EN/AM), download, demo, privacy/terms |

### 6.2 What "remove Supabase" means concretely

Per client, in this order:

1. **Introduce the API client** generated from the OpenAPI contract; configure `API_BASE` only.
2. **Replace auth**: remove Supabase session handling; use `/auth` login, refresh, logout; store tokens securely.
3. **Replace each service module** (`products`, `orders`, `users`, `notifications`, `payments`, …) with the SBMS endpoint for the equivalent screen. Pharmacy modules with no SBMS equivalent are deleted with their screens.
4. **Delete Supabase artifacts** only after the replacement is verified: `services/supabase.js`, `VITE_SUPABASE_*`, `@supabase/supabase-js`, `supabaseLogger`, direct `pg`/Prisma access, `sql_schema.sql` and Prisma schema files used only for the old domain.
5. **Add CI guardrails**: fail on `@supabase`, `VITE_SUPABASE`, direct `pg`, or hardcoded API hosts.

### 6.3 Sequencing constraint

Supabase cannot be removed before the corresponding `/api` endpoints exist and are tested. The migration is therefore **per domain**, after W1–W4 deliver that domain's contract. Deleting the data layer first would leave the clients non-functional, which the mission forbids.

### 6.4 Non-negotiable rules for Phase 5

- No client reads MySQL directly.
- No client embeds authorization decisions; the API is authoritative.
- No client-specific endpoint variants; one contract for web, admin and mobile.
- The mobile app uses the same contract; platform differences are presentation only.
- Realtime uses Socket.IO with the same access token, not a second auth mechanism.

---

## 7. Build Order and Dependencies

The order is driven by hard dependencies: consent needs completed bookings; bookings need availability and payments; everything needs RBAC, migrations, and storage.

### W0 — Foundation (blocks everything)

Migrations and rollback, unit-of-work/transactions, config validation and secret removal, normalized RBAC + seeds, audit/activity log, storage interface + private signed URLs, Socket.IO skeleton with auth, DB-backed job runner, OpenAPI source + generated client pipeline, test harness/CI, spatial column strategy, integer money helpers, legacy flag, `utf8mb4`.

**Exit criteria:** `migrate:up`/`migrate:down` pass on an empty MySQL; RBAC seeds match Table 3.31; one end-to-end test proves auth + policy + transaction; CI is green; no secrets in the repo.

### W1 — Identity and supply

FREQ-1…20 minus feed; provider profiles, service areas, schedules, verification, services, categories, proximity search, saved places, follows.

**Exit criteria:** a provider can register, be verified, publish services and availability, and appear in a near-me search; a client can register and save a place; all routes have role + ownership tests; NFR-2 benchmark recorded.

### W2 — Booking, meeting and payments

FREQ-23…37, 67…70; offers, overlap control, meeting modes/places, third-location agreement, reschedule/cancel, check-in, no-show, cash/sandbox payment, invoices, ledger, refunds.

**Exit criteria:** concurrent booking test proves no double booking; full booking lifecycle test from request to settlement; ledger reconciles exactly; refund reverses correctly.

### W3 — Engagement

FREQ-21, 38…63; work posts, media, consent lifecycle, moderation, feed, engagement, attribution, broker, issues, hiring, reviews, surveys, badges.

**Exit criteria:** consent withdrawal unpublishes within one minute and retains the record; no post publishes without granted consent; broker commission ledger balances; issue SLA job fires.

### W4 — Operations and trust

FREQ-64…66, 71…84; chat, contact masking, notifications, trusted contacts, SOS, blocking, risk flags, reports/exports/schedules, incidents, platform reports, admin console, settings, activity log, localization mechanism.

**Exit criteria:** realtime chat and location work across two clients; notification preferences and quiet hours respected; reports reconcile; admin actions audited; EN/AM switch works with fallback.

### W5 — Clients and offline

FREQ-85 plus ADR-002: rewrite `admin/`, `web/`, `mobile/`, `landing/` against `/api`; remove Supabase; implement offline drafts/queue; accessibility and responsive review.

**Exit criteria:** zero Supabase references in any client; all client data flows through `/api`; offline actions sync without duplication; accessibility and 360 px checks pass.

### W6 — Verification

NFR load/performance/security/usability evidence, restore drill, coverage report, OpenAPI publication, final acceptance against the 85 FRs and 22 NFRs.

---

## 8. Legacy Disposition (resolves CQ-01)

| Surface | Decision | Detail |
|---|---|---|
| `/auth/register-owner`, `/auth/send-otp`, `/auth/verify-otp` | Superseded | New auth endpoints replace them; old ones return `410` after the client cutover |
| `/buildings`, `/units`, `/tenants`, `/tenants/*` | Frozen | Not mounted when `LEGACY_PM_ENABLED=false` |
| `/owner`, `/pm`, `/owner-payment-methods` | Frozen | Same flag |
| `/admin/*` (property handlers) | Frozen | New admin module uses new paths; legacy handlers remain behind the flag |
| `/jobs/*` (rent jobs) | Disabled | Worker takes over; legacy routes unmounted |
| `/notification-preferences`, `/user` | Replaced/adapted | New preference model; old shape retired after client cutover |
| `/files/*` | Replaced | Private signed delivery replaces public disk serving |
| `/test/*` | Remove from production | Never mounted outside test |
| Property tables | Do not migrate | New SBMS tables; legacy tables dropped only after flag-off release |

**Deletion gate:** one release with the flag off, no reported consumer, and an explicit ADR update. Until then the code stays, unmounted.

---

## 9. What Must Not Happen

| Anti-pattern | Why it is rejected |
|---|---|
| Reusing `building`/`unit`/`tenant`/`payment` tables for SBMS concepts | Semantics collide; migrations and reports become ambiguous |
| Adding SBMS roles to `User.role` enum | Cannot express multi-role or scoped permissions (`OQ-02`) |
| Enforcing booking overlap only in application code without a transaction | Race condition under concurrent requests; fails FREQ-25 |
| Using PostGIS-specific SQL | Stack decision ADR-001; would not run on MySQL |
| Keeping Supabase "for reports" or "temporarily" | Two sources of truth, two authorization models, guaranteed drift |
| Publishing verification documents via public Cloudinary URLs | Privacy breach; violates NFR-9/NFR-10 and the PDF's private-storage rule |
| Shipping the OTP `123456` bypass | Account takeover |
| Deleting legacy endpoints before the flag-off release | Violates the mission's deprecation rule and may break an external consumer |
| Adding Redis/BullMQ to satisfy the PDF | ADR-001; use a DB-backed worker |

---

## 10. Acceptance Checklist (Step 1.3)

| Check | Result |
|---|---|
| Every FR (1…85) mapped to current state, gap, action, wave | ✅ 85/85 |
| Every NFR (1…22) mapped to current state and status | ✅ 22/22 |
| Classification totals reconcile | ✅ 74 BUILD + 5 ADAPT + 5 REPLACE + 1 DEFER = 85 |
| Priority totals reconcile | ✅ 56 H + 28 M + 1 L = 85 |
| Cross-cutting infrastructure gaps recorded | ✅ I-01…I-16 |
| Supabase removal scoped per client with ordering and guardrails | ✅ |
| `CQ-01` resolved | ✅ §8 |
| `OQ-03` resolved and recorded | ✅ `DECISIONS.md` ADR-001 |
| Build order has dependency rationale and exit criteria | ✅ W0…W6 |
| No code or schema changed in this step | ✅ |

---

*Phase 1 continues with `SCHEMA.md`, `API-CONTRACT.md`, `ROLES-MATRIX.md`, and `MIGRATION-PLAN.md`; all four are now complete.*
