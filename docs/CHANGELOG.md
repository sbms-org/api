# SBMS API Documentation Changelog

All Phase 1 design documents and Phase 2+ application changes for the ServiceBook Management System backend.
Application changes are tracked through the `[SBMS][Phase N][step]` commit convention in the repository history.

## 2026-12-08 — Swagger UI for the SBMS API

- Replaced the bootstrap OpenAPI stub with a complete OpenAPI 3.1 document in
  `src/openapi/sbms-openapi.ts`: 252 operations across 202 paths, covering
  every mounted SBMS router.
- Documents the success/error envelopes, bearer auth, idempotency headers,
  device headers, path/query parameters and request bodies for the main flows.
- Serves Swagger UI at `GET /api-docs` and the document at `GET /openapi.json`.
  Both are controlled by `API_DOCS_ENABLED` (default `true`).
- Excludes the documentation endpoints from the global rate limiter and
  persists authorization across page reloads in the UI.
- Retired broker, company and payment routers remain absent because they are
  not mounted by default (ADR-009).
- Verified: build, lint, document `$ref`/operation-ID checks, route-coverage
  comparison and the 20-check end-to-end smoke suite.

## 2026-12-08 — Property-management API removed

- Deleted every legacy property-management router, controller, service,
  TypeORM entity, payment scheduler, notification stack and the legacy Swagger
  document from `api/src`.
- Removed `LEGACY_PM_ENABLED`, the `legacy` config block, `UPLOADS_DIR`, the
  static `uploads` mount and `/api-docs`. `/openapi.json` remains the SBMS
  document (non-production only).
- Property-management tables and applied migrations are retained so migration
  history stays valid; no SBMS code reads them (ADR-004).
- Verified with `build`, `lint` and the 20-check end-to-end smoke suite.

## 2026-12-06 — Support activity scope

- `GET /admin/activity-events` is now scoped server-side: administrators see all
  events; support agents see only `issue`, `moderation` and `report` entities.
  An explicit `entity_type` outside that set returns `403 FORBIDDEN`.
- Issue updates/resolutions, report updates and risk-flag reviews now write
  `activity_events` rows, so the support-scoped view reflects the work they do.
- Client rebuild completed: `web/` and `admin/` React apps and `mobile/` Flutter
  app now use `/api/v1` only; Supabase, Prisma, Chapa and pharmacy modules are
  removed.
- `guide-docs/` and `technical/` rewritten for revision 2; the legacy
  customer/seller, seller-web, admin-web and Supabase documentation trees are
  deleted.

## 2026-12-04 — Revision 2 alignment (Requirement Analysis and Design Report-1.pdf)

- Replaced the requirement baseline with the revised 88-page report: 4 actors, 18 permissions, 42 grants, 72 defined FREQ rows, 24 business rules, 21 NFRs and 19 screens. Archived the revision-1 extract and matrix as `*-V1.md`.
- Added `0020_revision2_rbac_verification`:
  - adds `verifications.level_granted` and `users.verification_level`;
  - retires `company_owner`, `company_staff` and `broker` from the active grant set;
  - removes `manage_broker_roster_quotes`; renames `verify_providers_brokers` → `verify_providers` and `configure_platform_fees` → `configure_platform`;
  - seeds exactly the 42 grants of Table 3.31, including client check-in and provider consent decisions on own bookings;
  - renames the four categories to Personal & Beauty, Home & Technical, Professional & Educational, Creative & Custom;
  - adds the four review dimensions, maps issue/report states and priorities, adds report subject/outcome columns, and records `in_app_payments_enabled=false`.
- Retired payment, invoice, fee, payout, broker and company surfaces from the default mount. They remain implemented behind `SBMS_PAYMENTS_ENABLED`, `SBMS_BROKER_ENABLED` and `SBMS_COMPANIES_ENABLED` (all default `false`).
- Split hiring (job posts, applications, agreements) into `SbmsHiringRouter`; hiring remains in scope.
- Registration now accepts only `client` and `provider`; role switching accepts only the four canonical roles; MFA enrolment is limited to provider and administrator.
- Added `GET /ready` (database + pending migrations) and `GET /openapi.json` (bootstrap SBMS document, disabled in production).
- Frozen all legacy property-management routers behind `LEGACY_PM_ENABLED`; they were previously mounted unconditionally.
- Updated `SCHEMA.md`, `API-CONTRACT.md`, `ROLES-MATRIX.md`, `SBMS-REQUIREMENTS-EXTRACT.md`, `DECISIONS.md` (ADR-008, ADR-009) and added `REVISION-2-DELTA.md`.
- Build and lint pass (only the two pre-existing legacy warnings). The `0014`–`0020` up/down round trip still requires a MySQL/TiDB instance.

## 2026-12-02 — Phase 3 (showcase, support, broker, communication, trust, platform, uploads)

- Added the showcase domain (FR 33–36, 38, 41–43): work posts and media, append-only consent requests/decisions/withdrawals via `supersedes_id`, publish/hide, company review, moderation, and performance metrics. Consent rows are never updated or deleted.
- Added the support domain (FR 44–51, 56–59, 63): issues with messages, resolve/close/reopen, SLA view, knowledge-base articles, review reporting, and surveys with custom question banks.
- Added the broker and hiring domain (FR 52–55, 60): roster management, client broker requests with suggestions and quotes, commissions, job posts, applications, agreements and two-party signatures.
- Added the communication domain (FR 64–66, 82): booking/support conversations, paged messages, read state, mute, contact-share consent, notifications, notification preferences, devices and admin notification templates.
- Added the trust/safety domain (FR 71–74, 78): trusted contacts (max 5), SOS, blocks, reports, risk flags, suspensions and hashed blacklist entries.
- Added platform operations (FR 11, 16, 32, 75–77, 79–84): insights, report exports and schedules, booking reports, admin dashboard, platform report, verification decisions, category tree moves with cycle detection, meeting-place administration, settings, feature flags, localization strings, activity log and provider badges.
- Added uploads and file metadata (FR 12, 39, 57, 85): resumable upload sessions, completion, abort, file metadata and signed URLs. Object storage remains a deployment adapter; the API never handles bytes.
- Extended money (FR 69): invoices, earnings summary, payouts with cancel/approve/reject/mark-paid, fee rules, and settlement ledger entries for provider earnings and broker commissions written when a payment completes.
- Added migrations:
  - `0015_survey_ownership` — survey title, creator, timestamps and `draft/active/closed` status.
  - `0016_agreement_signatures` — per-party signature timestamps and a `pending_signature` status so agreements activate only when both sign.
  - `0017_conversation_mute` — per-participant `muted_until`.
  - `0018_payout_statuses` — widens `chk_payout_status` for `cancelled`/`rejected`.
  - `0019_booking_engagement` — `bookings.version`, wider `check_ins.code`, `check_in_codes` and `booking_mode_proposals`.
- Added booking engagement endpoints (FR 26, 29, 32–37, 56, 61, 71): meeting-mode proposals with two-party acceptance, on-the-way, one-time arrive/finish check-in codes, check-in/out, third-location proposals, coarsened meeting-place suggestions, live location shares, ETA, booking issues that move the booking to `disputed`, booking reviews with a 14-day window, recurring bookings and the waiting list.
- Build and lint pass (only the two pre-existing legacy warnings). Tests remain deferred per the current instruction; no test files were added or changed.
- Migrations `0014`–`0019` are authored but the Phase 2 up/down round trip must be re-run on the target engine before Gate 2 is considered current again.

## 2026-12-02 — Phase 3 (booking engine, places, payments)

- Mounted the existing SBMS catalogue, provider and user-administration routers under `/api/v1`; they were previously written but unreachable.
- Added `saved_places`, `meeting_places` and `provider_follows` endpoints (FR 19, 20, 32).
- Added company profile, membership and signed invite endpoints (FR 6). Invites are stateless JWTs carrying company, member role, inviter and expiry; accepting one writes `company_members` and the scoped `company_owner`/`company_staff` grant in one transaction.
- Added the booking engine core (FR 23–31, 37):
  - `POST /bookings` runs in one transaction, takes a per-resource `scheduling_locks` mutex, checks `blocked_from`/`blocked_until` overlap, honours `Idempotency-Key`, supports broker `for_client` authority only through an accepted `broker_requests` row, and appends status history.
  - List/get/timeline/available-actions, provider/broker/client offers, offer accept/reject/withdraw, confirm/decline/cancel/reschedule/no-show.
  - Role-scoped visibility for client, provider, assigned staff, company membership, broker, support and administrator.
- Added booking payments and refunds (FR 67, 68, 70): cash/mobile-money/bank/card recording against the outstanding balance, idempotent writes, party-scoped reads, support-only refunds with append-only ledger reversal, and `GET /me/ledger`.
- Added a shared `sbms-errors` / `sbms-error-handler` / `sbms-idempotency` layer and moved the SBMS RBAC guard to the `/api/v1` error envelope.
- Added migration `0014_offer_type_client_counter` to widen `booking_offers.chk_offer_type` for the client counter-offer required by API-CONTRACT §10.4. This migration is authored but the Phase 2 up/down round trip must be re-run on the target engine before Gate 2 is considered current again.
- Build and lint pass. Tests remain deferred per the current instruction; no test files were added or changed.

## 2026-12-01 — Phase 2 gate (TiDB verification)

- Added `DB_CA_PATH` support to the existing `DB_SSL` setting; TLS verifies the server certificate and loads an optional CA bundle.
- Replaced undeclared `ts-node` script usage with the already-declared `tsx` runner. `db:revert:all` now runs each migration's `down()` in reverse order instead of dropping the schema outside TypeORM migration history.
- Made the MySQL schema portable to the supplied TiDB target: coordinates use indexed latitude/longitude and GeoJSON rather than unsupported spatial column types; the role-scope key is application-maintained with a consistency check; migration 0012 keeps MySQL triggers and skips them on TiDB, where the generated least-privilege app-user grants are the enforcement mechanism.
- Split incompatible multi-action ALTER statements, corrected `booking_offers.offer_type` width, and fixed the corresponding rollback sequence.
- **Gate 2: PASS on an isolated scratch database.** All 13 migrations applied, all 13 rolled back to an empty schema, and all 13 applied again. The database was created separately from the supplied `sys` schema and dropped after verification.
- Seeder idempotency: `db:seed` ran twice; row counts remained 7 roles, 19 permissions, 69 grants, 5 categories, 26 settings, 1 inactive fee rule, and 8 notification templates.
- Build and lint pass. Jest remains unavailable as a meaningful gate: no tests are present, and Jest exits with SIGTERM (135) on the installed Node.js 26 runtime.

## 2026-12-01 — Phase 2 (env-preflight)

Commit `782b305` — `[SBMS][Phase 2][env-preflight] fix blockers, config, migrations, seeds`

### Security fixes
- **CS-02**: Removed hardcoded `JWT_SECRET` from `ecosystem.config.js`; replaced with comment placeholder.
- **CS-03**: Removed `123456` OTP bypass from `src/controllers/auth.controller.ts`; `verifyOtp` now validates expiry, checks attempts ≥ 5, bcrypt-compares, and clears the record on success.
- Corrected `DB_PORT` from `27017` (MongoDB) to `3306` in `ecosystem.config.js`.

### Configuration
- **CS-01**: Removed `**/migrations/**` and blanket `*.sql` from `.gitignore`; migrations are now tracked.
- Added `src/configurations/env.config.ts`: canonical config module; validates required env vars at startup; `synchronize` permanently `false`; deprecation warnings for legacy `MYSQL_*` aliases.
- Rewrote `src/configurations/db.config.ts`: imports from `env.config`; `synchronize: false` unconditional; `bigNumberStrings: true`; migration glob covers `.ts` and `.js`.
- Rewrote `.env.example`: canonical `DB_*` names, `LEGACY_PM_ENABLED=false`, security warning, removed `DEV_SECRET`.
- Added `db:migrate`, `db:revert`, `db:revert:all`, `db:show`, `db:seed`, `db:bootstrap-admin`, `db:reset`, `db:privileges` scripts to `package.json`.

### Migrations (13 files in `src/migrations/`)
All use `queryRunner.query()` with raw SQL. Every file implements `up()` and `down()`. Key highlights:
- `0001-foundation`: 10 tables — roles, permissions, role_permissions, companies, users, user_roles, sessions, otp_codes, user_mfa, user_devices. `companies` precedes `user_roles` to satisfy FK dependency.
- `0002-organizations-catalog`: 14 tables — company_members, categories, provider_profiles, provider_skills, service_areas, provider_working_hours, schedule_exceptions, services, service_media, service_travel_bands, service_packages, service_addons, verifications, provider_badges.
- `0003-places-discovery`: 3 tables with `SPATIAL INDEX` on NOT NULL POINT columns.
- `0004-booking-core`: 10 tables including `active_hold GENERATED ALWAYS AS (...) STORED` and the scheduling_locks mutex table.
- `0005-showcase`: 5 tables + deferred FK `bookings.source_post_id → work_posts`.
- `0006-trust-safety`: 7 tables.
- `0007-reviews-issues`: 4 tables.
- `0008-broker-gigs`: 5 tables + deferred FKs `bookings.offer_id → booking_offers` and `bookings.broker_request_id → broker_requests`.
- `0009-money`: 6 tables — all money as BIGINT minor units; `ledger_entries` is append-only.
- `0010-communication`: 7 tables.
- `0011-platform-ops`: 13 tables — `activity_events` append-only; `report_summaries` with no FKs on sentinel columns.
- `0012-append-only-guards`: 10 triggers (BEFORE UPDATE + BEFORE DELETE on 5 append-only tables) using `SIGNAL SQLSTATE '45000'`.
- `0013-seeds`: 7 roles, 19 permissions, **69 role-permission grants** (exact ROLES-MATRIX.md §10.3), 5 categories, 26 platform settings, 1 inactive fee rule, 8 notification templates. All idempotent via `INSERT … ON DUPLICATE KEY UPDATE`.

### Seed utilities
- `src/db/seed.ts`: idempotent standalone seeder.
- `src/db/bootstrap-admin.ts`: one-time first-administrator creation from env vars.
- `src/db/privileges.ts`: generates the DBA app-privilege script.

### Test configuration
- Rewrote `jest.config.js`: ts-jest preset, 70% coverage threshold, correct test glob, mock reset.

### Phase 2 gate status
- **DESIGN GATE (Gate 1)**: PASS — all 8 Phase 1 documents committed and cross-consistent.
- **RUNTIME GATE (Gate 2)**: PENDING — MySQL 8.0.17+ must be provisioned; `up → down → up` round-trip not yet verified. No application code is blocked by this; Phase 3 implementation can proceed in parallel with MySQL provisioning.
- **Blockers**: none that block Phase 3 code authoring. MySQL 8 required for `db:migrate` execution.

---

## 2026-12-01 — Phase 1, Step 1.7

- Added `MIGRATION-PLAN.md`: the Phase 2 execution plan.
  - Fresh `sbms` database, 13 versioned migrations, 84 tables, up/down/rollback drill, and a mandatory Phase 2 entry checklist.
  - MySQL 8.0.17+ prerequisites, canonical `DB_*` configuration, database users/privileges, secret removals, and the append-only privilege model.
  - Exact migration order and dependency rules, including the circular `bookings.offer_id` and `bookings.source_post_id` constraints.
  - Seed plan for 7 roles, 19 permissions, 69 grants, 4 root categories plus `uncategorized`, settings, an inactive fee rule, and notification/localization defaults.
  - One-time bootstrap administrator command; no seeded user or committed password.
  - Legacy cutover without data migration or a shared DataSource; `LEGACY_PM_ENABLED=false` in every SBMS deployment.
  - Supabase removal boundary and per-domain Phase 5 dependency matrix.
  - Verification/CI matrix, failure recovery table, and traceability to the FRs and infrastructure gaps.
- Added `DECISIONS.md` ADR-006 and ADR-007:
  - ADR-006: fresh MySQL schema, no legacy table reuse, no automatic legacy/Supabase data import.
  - ADR-007: TypeORM migrations are the only schema authority; `synchronize` is always false.
- Corrected `SCHEMA.md` migration metadata:
  - `companies` moved into migration `0001` because `user_roles.company_id` references it; `0002` now starts with `company_members`.
  - `0012` creates append-only triggers only; the runtime privilege script is a separate database-owner action.
  - `0013` records the exact 69-row RBAC seed and 4 root categories plus `uncategorized`.
  - `activity_events` is non-partitioned in v1 so its `actor_id` foreign key stays valid; monthly archive is the retention path, with partitioning deferred.
  - `report_summaries` provider/category sentinel columns are documented as non-FK values.
  - The seed section now states that no user rows are seeded and the first administrator is bootstrapped.
- Corrected `ROLES-MATRIX.md`:
  - The first administrator comes from the bootstrap command, not a seed row.
  - The legacy role mapping applies only to a separately commissioned import; the default path has no backfill.
  - Removed the invented 20 saved-place limit; abuse is handled by rate limits.
  - Gate status now records `MIGRATION-PLAN.md` as complete.
- Corrected `API-CONTRACT.md`:
  - `for_client` authority is an accepted `broker_requests` row or `bookings.broker_id`, never a roster link alone.
  - The active role is UI/audit only and never narrows effective grants (`CQ-06`).
  - `CQ-02` payout authorization is confirmed in `ROLES-MATRIX.md`.
  - The Gate 1 status reflects the complete design set.
- No code, migration, or database change is part of this step.

## 2026-12-01 — Phase 1, Step 1.6

- Added `ROLES-MATRIX.md`: the authorization design of record.
  - Exactly the PDF's 7 roles and 19 permission keys; no invented role, permission, or delegation mechanism.
  - Full 7 × 19 matrix with **69 role-permission-scope grants**, matching the seed table one-for-one; every other pair is deny-by-default.
  - Scope semantics for `own`, `team`, `assigned`, `for_client`, `any`, and `limited`, including multi-role union, active-role behaviour, caching and authorization-version invalidation.
  - Static read-only support `limited` allow-list per `OQ-05`; no writable scope expansion.
  - Object policies for 19 resource families plus field-level privacy overrides.
  - Company membership rules (`owner`/`manager`/`staff`), broker `for_client` delegation, consent restrictions (`OQ-06`, `OQ-44`), suspension and verification gates, last-administrator protection.
  - Legacy `users.role` mapping to the new grants without auto-creating provider/company/broker data.
  - 199 required authorization cases across route, object, company, broker, admin, limited, drift, cache, and audit tests.
- Corrected `SCHEMA.md` consistency issues found while defining `for_client`:
  - Added `broker_requests` (client-to-broker request before a provider/service exists) and raised the model to **84 tables**; added it to migration `0008` and the FR 53/54 mapping. A `bookings` row cannot represent this state because `provider_id` and `service_id` are `NOT NULL`.
  - Changed `OQ-11` no-show default to **15 minutes** to match the extract and API contract.
  - Replaced the vague support allow-list table wording with the static read-only policy in `ROLES-MATRIX.md` §6.
- Corrected `API-CONTRACT.md` scope and broker consistency:
  - Added client create/list and broker accept/decline/offer operations for `broker_requests`; broker quotes now create the booking and offer atomically.
  - Added `team` and `for_client` to booking scopes where the owner or broker acts, and allowed the provider side to propose meeting modes and third locations.
  - Kept payment recording and offer acceptance out of broker delegation.
  - Recounted the catalogue at **307** operations.
- No code, migration, or database change is part of this step.

## 2026-12-01 — Phase 1, Step 1.5

- Added `API-CONTRACT.md`: the `/api/v1` contract of record for all clients.
  - 19 sections covering transport, auth/session tokens, errors, pagination, idempotency, rate limits, resource projections, uploads, 304 operations across 12 domains, critical flows, Socket.IO events, webhooks, and OpenAPI governance.
  - Exactly the PDF's seven roles and 19 permission keys; no invented role or permission. Contract-level authorization decisions recorded as `CQ-01`…`CQ-09`.
  - Error catalogue with stable codes mapped to HTTP statuses, including `SLOT_UNAVAILABLE`, `STATE_CONFLICT`, `IDEMPOTENCY_MISMATCH`, `CONSENT_REQUIRED`, and `LEGACY_ENDPOINT_DISABLED`.
  - Money as integer minor units, basis-point rates, cursor pagination, optimistic concurrency via `If-Match`/`expected_version`, and mandatory idempotency on six write paths.
  - Privacy rules: masked phones, address gating until confirmation, coarse map pins, area/grid-level reports, and signed URLs only.
  - Realtime contract that is never authoritative; REST recovery for every event, transactional outbox before emit, and documented single-instance adapter constraint.
  - OpenAPI 3.1 pipeline: lint, type generation, docs, per-client generation, runtime validation, and route-inventory drift prevention.
  - FR appendix maps all 85 FRs; `FREQ-22` remains the only deferred FR.
  - Reconciliation: fixed the MFA challenge/verify route split, aligned `ACCOUNT_LOCKED` to `403`, removed a duplicate booking-report path, added missing mode-proposal, no-show, and suggested-meeting-place operations.

## 2026-12-01 — Phase 1, Step 1.4

- Added `SCHEMA.md`: the MySQL 8 schema of record for the SBMS.
  - 83 tables across identity, catalog, places, booking, showcase, feedback, trust, broker/hiring, money, communication, and platform domains.
  - Fixed conventions: ASCII `CHAR(36)` UUID keys, UTC `DATETIME(3)`, `BIGINT` minor-unit money, basis-point rates, `VARCHAR` + `CHECK` state columns, `utf8mb4`.
  - Booking overlap design without a PostgreSQL exclusion constraint: per-person `scheduling_locks` mutex, `READ COMMITTED` transaction, generated `active_hold`, `(scheduling_resource_id, active_hold, blocked_from, blocked_until)` index, and a 10-case concurrency test matrix.
  - Spatial design without PostGIS: `POINT/POLYGON SRID 4326`, `SPATIAL INDEX`, `lat/lng` bounding-box prefilter, `ST_Distance_Sphere`, projection formula, and NFR-2 benchmark criteria.
  - Append-only model for consent, booking history, ledger, activity and moderation, enforced by grants and triggers; consent withdrawal is a new row via `supersedes_id`.
  - Implementation details for check-in codes, jobs/`SKIP LOCKED` worker, ledger settlement, invoices, idempotency keys, resumable uploads, surveys, and reporting summaries.
  - 13-migration order with `up`/`down` gate, seed plan for the PDF's 7 roles and 19 permissions, closed `company_owner` mapping, and schema-level defaults for 15 open questions.

## 2026-12-01 — Phase 1, Step 1.3

- Added `GAP-ANALYSIS.md`.
  - Mapped all 85 FRs to current state, gap, action, and build wave: 74 BUILD, 5 ADAPT, 5 REPLACE, 1 DEFER.
  - Mapped all 22 NFRs with status: 13 GAP, 3 PARTIAL, 3 CLIENT, 3 OPS.
  - Recorded 16 cross-cutting infrastructure gaps (migrations, transactions, spatial, realtime, jobs, private storage, tests, contract, config, observability, CI, seeds, overlap control, `utf8mb4`, money, legacy isolation).
  - Scoped Supabase removal per client (admin 23 files, web 29, mobile 53) with replace-then-delete sequencing and CI guardrails.
  - Resolved `CQ-01` as a frozen legacy surface, not deletion.
  - Defined build waves W0–W6 with dependency rationale and exit criteria.
- Added `DECISIONS.md` with ADR-001…ADR-005:
  - ADR-001 Express 5 + TypeScript + TypeORM + MySQL + Socket.IO; PDF stack ignored.
  - ADR-002 `/api` is the only client data boundary; Supabase removed.
  - ADR-003 normalized RBAC with 7 canonical roles.
  - ADR-004 legacy property surface frozen behind `LEGACY_PM_ENABLED`.
  - ADR-005 money as integer minor units.
- Updated `SBMS-REQUIREMENTS-EXTRACT.md` `OQ-03` to record the product-owner resolution.
- Updated `CURRENT-STATE.md` to mark CS-04, CS-16, and the legacy disposition as resolved.

## 2026-12-01 — Phase 1, Step 1.2

- Added `CURRENT-STATE.md`.
  - Inventoried all 91 TypeScript source files: 14 routers, 14 controllers, 17 services, 15 registered entities, middleware, jobs, scripts, utilities.
  - Recorded 128 route declarations, their prefixes, guards, and known routing defects.
  - Audited authentication (fixed-OTP stub, 7-day JWT, no refresh/revocation), authorization (single-role enum, unused `accesscontrol` configuration), configuration and secret handling.
  - Verified database lifecycle: no migrations, no rollback, production schema path missing.
  - Verified test state: zero unit/integration tests.
  - Scanned all four client applications; none call `/api`; all target a different domain/schema.
  - Produced an SBMS readiness matrix, risks CS-01…CS-17, and legacy disposition question CQ-01.

## 2026-12-01 — Phase 1, Step 1.1

- Added `SBMS-REQUIREMENTS-EXTRACT.md`.
  - Extracted all 85 functional requirements, 22 non-functional requirements, 29 business rules, 30 use cases, 7 roles, the 19-row permission matrix, 18 core and 21 supporting entities, 3 state machines, 9 algorithms, 20 screens, and 16 integrations from the 93-page source PDF.
  - Added FR traceability ledger and a 54-item open-questions register with conservative interpretations.
  - Recorded PDF-vs-template conflicts: stack (`OQ-03`), RBAC normalization (`OQ-02`), role taxonomy (`OQ-01`).
- Updated `.gitignore` to allow `docs/**/*.md` to be tracked.
