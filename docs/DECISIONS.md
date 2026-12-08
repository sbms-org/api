# SBMS Architecture Decisions

> **Status:** Phase 1 decision log, updated for revision 2.
> ADR-001…007 resolve the technology conflicts (`OQ-01`, `OQ-02`, `OQ-03`, `CQ-01`); ADR-008…010 record the revision-2 scope and authorization decisions. Requirements remain as extracted in `SBMS-REQUIREMENTS-EXTRACT.md`.

| ADR | Decision | Date | Status |
|---|---|---|---|
| ADR-001 | Backend stack is Express 5 + TypeScript + TypeORM + MySQL + Socket.IO | 2026-12-01 | Accepted |
| ADR-002 | All clients use `/api/v1` only; Supabase and direct database access are removed | 2026-12-01 | Accepted |
| ADR-003 | RBAC is normalized into `roles`, `permissions`, `role_permissions`, `user_roles` | 2026-12-01 | Accepted |
| ADR-004 | Legacy property-management API removed; SBMS is the only surface | 2026-12-01 (revised 2026-12-08) | Accepted |
| ADR-005 | Money is stored and computed as integer minor units (ETB cents) | 2026-12-01 | Accepted |
| ADR-006 | SBMS uses a fresh MySQL schema; no legacy table reuse and no automatic data migration | 2026-12-01 | Accepted |
| ADR-007 | Versioned TypeORM migrations are the only schema authority; `synchronize` is always false | 2026-12-01 | Accepted |
| ADR-008 | Revision 2 supersedes the seven-role model with four roles, 18 permissions and 42 grants | 2026-12-07 | Accepted |
| ADR-009 | Payment settlement, fees, invoicing and payouts are out of scope in revision 2 | 2026-12-07 | Accepted |
| ADR-010 | `CQ-02`, `CQ-03`, `CQ-08`, `OQ-05`, `OQ-06`, `OQ-44` resolved as recorded below | 2026-12-07 | Accepted |

---

## ADR-001 — Backend stack

**Context.** The PDF specifies NestJS, PostgreSQL 15 with PostGIS 3, Redis 7, BullMQ, Socket.IO, S3, and Docker. The existing `/api` is Express 5, TypeScript, TypeORM, and MySQL. The product owner has directed that the final system use the template stack with Socket.IO added and that the PDF technology stack be ignored.

**Decision.**

- Framework: **Express 5** (keep the existing router/controller/middleware structure).
- Language: **TypeScript**, `strict` preserved.
- ORM: **TypeORM 0.3**, MySQL driver.
- Database: **MySQL** (single engine for all environments).
- Realtime: **Socket.IO** gateway in the same API process.
- Background work: a **MySQL-backed job table** (`jobs`) consumed by a worker process in the same repository. No Redis, no BullMQ.
- Geospatial: MySQL `POINT`/`POLYGON` columns with `SPATIAL INDEX`, or indexed latitude/longitude with a bounding-box prefilter and haversine refinement. No PostGIS.
- Object storage: the existing S3-compatible/Cloudinary adapter behind a storage interface; private objects delivered as short-lived signed URLs.
- Containers: Dockerfile + Compose for local and pilot environments (NFR-21), while keeping the current scripts working.

**Consequences.**

- The PDF's `tstzrange` exclusion constraint cannot be used. Booking overlap must be enforced with a transaction that locks the provider's rows (`SELECT ... FOR UPDATE`), checks overlaps widened by travel buffers, and inserts inside the same transaction. This must be load-tested, because correctness depends on the application, not the database.
- Spatial queries must meet NFR-2 (< 1 s for a city-scale dataset) without PostGIS. A `SPATIAL INDEX` on a generated `POINT` column is the primary option; a geohash/grid column is the fallback.
- Without Redis, the Socket.IO in-memory adapter only supports a single realtime instance. Horizontal scaling (NFR-19) will require either sticky sessions or a shared adapter. This is a **known limitation to resolve before multi-instance deployment**, not a reason to add Redis now.
- All feature semantics in the PDF remain mandatory. "Ignore the tech stack" does not remove a requirement.

**Rejected alternatives.** NestJS/PostgreSQL/PostGIS (explicitly excluded by the product owner); retaining Redis only for jobs (not in the template, unnecessary for the pilot); client-side overlap checks (unsafe).

---

## ADR-002 — API-only clients, Supabase removed

**Context.** `admin/` and `web/` currently read and write Supabase directly (23 and 29 source files respectively); `mobile/` has 53 files referencing Supabase. This bypasses `/api`, duplicates authorization, and makes the backend non-authoritative.

**Decision.**

- **`/api` is the only data and authorization boundary.** No client may connect to MySQL or Supabase directly.
- Supabase dependencies, clients, environment variables, service modules, and generated database artifacts are removed from `admin/`, `web/`, and `mobile/`.
- Client access uses the `/api/v1` REST contract plus Socket.IO for realtime.
- Authentication uses the SBMS auth endpoints (access token + rotating refresh token); the browser/mobile client stores tokens using the platform's secure mechanism.
- The migration is **replace-then-delete**: each Supabase-backed service is rewritten against `/api` and verified before the Supabase module is removed. No client is left non-functional between commits.
- `landing/` has no Supabase dependency but is a pharmacy marketing site; it is rewritten to SBMS content in the same client phase.

**Sequencing.** This is Phase 5 work and depends on the API contract and the corresponding endpoints existing. It is **not** performed during Phase 1.

**Guardrails (to add in Phase 5 CI).**

- Fail the build on `@supabase/supabase-js` imports or `VITE_SUPABASE_*` references.
- Fail the build on direct `pg`/Prisma usage in clients.
- One generated API client per frontend, produced from the OpenAPI document, with no hand-written fetch URLs.

---

## ADR-003 — Normalized RBAC

**Context.** The PDF models `users.roles varchar(20)[]`; the template uses a single `user.role` enum with four property-management roles. The mission requires data-driven RBAC seeded from the PDF.

**Decision.**

- Tables: `roles`, `permissions`, `role_permissions`, `user_roles`.
- Canonical roles: `client`, `provider`, `support_agent`, `administrator` (revision 2; see ADR-008). The revision-1 set (`company_owner`, `company_staff`, `broker`) is retired.
- Permissions are the 18 function rows of PDF Table 3.31, with scope (`own`, `team`, `assigned`, `any`, `limited`) expressed as permission attributes or companion rows, not as new roles.
- Multi-role is supported. Authorization reads the join tables; no code branches on a single enum.
- Ownership checks are implemented in a shared policy layer and applied per object, not only per route.

**Consequences.** The existing `User.role` enum and `roleMiddleware` are replaced. `roles.config.ts`/`accesscontrol` is deleted, not extended.

---

## ADR-004 — Legacy property-management API removed

**Context.** `CQ-01` asked whether to delete the existing building/unit/tenant/rent endpoints. ADR-004 originally froze them behind `LEGACY_PM_ENABLED=false` for one release so a possible deployed consumer could be observed. No consumer reported in that window, SBMS is now the only supported product surface, and the revised report does not include property management.

**Decision.**

- The property-management routers, controllers, services, entities, payment scheduler, notification stack and legacy Swagger document are **deleted** from `api/src`. The process no longer contains `/buildings`, `/units`, `/tenants`, `/owner`, `/owner-payment-methods`, `/pm`, the legacy `/admin` handlers, `/files`, `/jobs`, legacy `/auth`, `/notification-preferences`, `/user` or `/test` routes.
- `LEGACY_PM_ENABLED`, `UPLOADS_DIR`, the `legacy` config block and the legacy property-management Swagger document are removed. The SBMS OpenAPI document is served at `/openapi.json` and rendered at `/api-docs` by Swagger UI, both controllable with `API_DOCS_ENABLED`.
- Property-management tables and their applied migrations remain in the repository and database. Removing an applied migration would corrupt migration history; no SBMS code reads those tables, and a separate, reviewed migration may drop them later.
- `/api/v1` SBMS routes are the only HTTP surface.

**Consequences.** There is no runtime rollback flag. Rollback is a redeploy of a previous commit, which still expects its own property-management database. The legacy database is untouched and can be decommissioned separately. New code must not reference property-management tables or roles.

---

## ADR-005 — Money representation

**Context.** The template stores money as `decimal(10,2)` and one field as `double`. The PDF requires integer minor units and exact reconciliation (NFR-6).

**Decision.**

- All monetary columns are `BIGINT` minor units (ETB cents), named with a `_minor` suffix where ambiguity is possible.
- API payloads expose integer minor units plus an ISO currency code; formatting happens in clients.
- Split rules (platform fee, broker commission, provider earning) are computed in integer arithmetic. Rounding is half-up per component; the remainder is assigned so the components sum exactly to the total.
- No floating-point arithmetic on money anywhere.

**Consequences.** Legacy `decimal`/`double` columns are not migrated into SBMS tables; SBMS uses new tables with `BIGINT`.


---

## ADR-006 — Fresh MySQL schema, no legacy table reuse

**Context.** `/api` currently has a property-management schema with no migration history. The SBMS model has 84 tables and reuses several generic names. A same-schema upgrade is unsafe:

- `notification_preferences` exists in both models with different columns.
- `notification_template` (legacy, singular) and SBMS `notification_templates` (plural) are confusingly close.
- Legacy `user`, `payment`, `receipt`, `building`, `unit`, `tenant`, `system_settings` and `audit_log` have incompatible types and semantics.
- The legacy DB stores no SBMS data. The clients currently store their data in Supabase, not in `/api`.
- Adding a baseline to an unknown production schema would make rollback and verification ambiguous.

**Decision.**

- SBMS uses a **new database** (default name `sbms`, configurable via `DB_NAME`) created with `utf8mb4` / `utf8mb4_0900_ai_ci`.
- The legacy database (`pms_db` or the deployed equivalent) is **not modified**. It remains available read-only for the legacy deployment until decommissioning.
- No cross-schema foreign keys, views, triggers, or joins. The SBMS DataSource contains only SBMS entities.
- No automatic data migration from the legacy schema or from Supabase. Existing property users are not SBMS users. The bootstrap administrator is created by the one-time `db:bootstrap-admin` command; every other account is onboarded through SBMS registration or an explicit, audited admin action.
- If the product owner later wants to preserve specific legacy identities, that is a separate, reviewed import script with a CSV manifest; it is **not** part of the v1 migration path.
- The legacy application code has been removed (ADR-004). The legacy deployment keeps its own runtime and database; the SBMS process does not open a second DataSource.

**Consequences.**

- Deployment requires a new database, a new database user, and a secret entry; it does not require downtime for the legacy property system.
- The first SBMS release is greenfield: no baseline migration, no backfill, no merge of two schemas.
- Rollback is simple: stop the SBMS app and drop the `sbms` database if the pilot is abandoned; the legacy database is untouched.
- The migration plan does not need to reconcile unknown production tables, which removes the largest source of irreversible risk.

---

## ADR-007 — Migrations are the only schema authority

**Context.** The repository has zero migrations, `synchronize` is environment-dependent, production has no schema creation path (`CS-01`), and `**/migrations/**` is currently git-ignored. Without a single authority, environments drift and rollback is impossible.

**Decision.**

- TypeORM 0.3 migrations are the **only** way to create or change the SBMS schema.
- `synchronize` is **false in every environment**, including development. Developers use `db:migrate` and `db:reset` against a disposable database.
- Every migration has a working `up` and `down`. The down path is tested on a scratch database in CI.
- Initial migrations `0001`–`0013` are ordered and follow the schema in `SCHEMA.md` §20. Once a migration has shipped to staging or production, it is immutable: fixes are new migrations `0014+`.
- Reference data that the application requires to boot (roles, permissions, grants, settings, categories) is seeded by migration `0013` and re-applied idempotently by `db:seed`. Both use one shared module so they cannot drift.
- CI runs the full round trip on MySQL 8.0 and 8.4: empty → up → seed → verify → down → empty → up. A failure blocks the merge.
- The application refuses to become ready when `migration:show` reports pending migrations. It never auto-runs migrations in production.
- Destructive changes use expand/contract across releases; no migration drops a column or table that the currently deployed application still reads.

**Consequences.**

- `DB_SYNCHRONIZE` and any implicit schema creation are removed before the first SBMS migration is merged.
- `**/migrations/**` must be removed from `.gitignore`; migrations are reviewed like application code.
- MySQL DDL is not transactional. Migrations must stay small, idempotent where practical, and be rehearsed on a restored backup before production.

---

## ADR-008 — Revision 2 supersedes the seven-role model

**Context.** The revised `ServiceBook Management(SBMS) Requirement Analysis and Design Report-1.pdf` (88 pages) lists four actors in Table 2.4 and an access-control matrix in Table 3.31 with four columns: Client, Provider, Support and Admin. The earlier 93-page document had seven actors including company owner, company staff and broker. The product owner has declared the revised document the source of truth.

**Decision.**

- The canonical RBAC set is exactly `client`, `provider`, `support_agent` and `administrator`.
- The canonical permission catalog is the 18 rows of Table 3.31.
- The canonical grant set is the 42 cells of Table 3.31, seeded by migration `0020`.
- `company_owner`, `company_staff` and `broker` are retired. Their role rows are deleted when unreferenced, or left inert with no grants so existing audit history survives.
- The broker permission `manage_broker_roster_quotes` is removed; `verify_providers_brokers` becomes `verify_providers`; `configure_platform_fees` becomes `configure_platform`.
- Company, broker and payment routes remain implemented but are not mounted unless the corresponding `SBMS_*_ENABLED` flag is true.
- Hiring (job posts, applications, agreements) remains in scope and moves to its own router because it is no longer part of a broker surface.

**Consequences.** The revision-1 matrix and extract are archived as `ROLES-MATRIX-V1.md` and `SBMS-REQUIREMENTS-EXTRACT-V1.md`. Any code, test, seed or client that assumes seven roles or 19 permissions is wrong and must be updated.

---

## ADR-009 — Payment settlement is out of scope in revision 2

**Context.** FREQ-61 and §1.8 of the revised report put in-app payment processing, real-money settlement, invoicing, receipts, platform fees, commissions and payouts out of scope. Cash or an external service settles between client and provider.

**Decision.**

- No payment, invoice, fee-rule, payout or ledger endpoint is part of the active revision-2 contract.
- `SbmsPaymentsRouter` is mounted only when `SBMS_PAYMENTS_ENABLED=true`.
- The `payments`, `invoices`, `fee_rules`, `payouts` and `ledger_entries` tables and their services remain in the repository as dormant code for a later release; they are not dropped.
- An issue outcome of `refund` is recorded as a decision only. The actual refund is external.
- Reporting must not present platform revenue, commission or payout figures as if they were settled by SBMS.

**Consequences.** Clients must not call payment endpoints in revision 2. The admin console must not expose fee or payout screens as active features. When a later release reintroduces payments, it needs a new ADR, a PDF change and a migration.

---

## ADR-010 — Contract and authorization interpretations

**Context.** Six ambiguities affect authorization semantics and HTTP behaviour: `CQ-02`, `CQ-03`, `CQ-08`, `OQ-05`, `OQ-06` and `OQ-44`. They were carried as open questions while revision 2 was implemented.

**Decision.**

| ID | Resolution |
|---|---|
| `CQ-02` | Payouts, settlement, fees and invoicing are out of scope (ADR-009). The payout routes stay inside the default-off `SBMS_PAYMENTS_ENABLED` router and are not part of the active contract, so they need no RBAC row. |
| `CQ-03` | `POST /job-posts` is open to any authenticated user. FREQ-60's "company provider" clause is retired with companies; the object policy restricts edit/close to the poster. |
| `CQ-08` | The administrator console uses `configure_platform` (any). Support keeps `limited` scope on `verify_providers`, `view_platform_reports` and `view_activity_log`; verification decisions, exports and configuration are administrator-only. |
| `OQ-05` | "Limited" support scope is a static read-only allow-list: aggregate/redacted reports, read-only verification queue, and activity events filtered to `issue`, `moderation` and `report`. It is code, not a data table, so it cannot be widened by editing rows. |
| `OQ-06` | Only `consent_records.client_id` may decide or withdraw consent. The provider row keeps the Table 3.31 grant so the count stays at 42, but the object policy returns `403 FORBIDDEN` for a provider or administrator who is not the booking's client. |
| `OQ-44` | Administrator "Any" covers profiles, services and comments but never consent decisions, impersonation or append-only history. Admin consent decisions return `403 FORBIDDEN`. |

**Consequences.** `ROLES-MATRIX.md` §4.1 and §5 and `API-CONTRACT.md` §17 and §19 restate these resolutions. The provider consent grant is intentionally present but non-widening; removing it would break the 42-grant contract without adding security, because the service already checks the client party.

---

## ADR-011 — MapTiler is the map tile provider

**Context.** FREQ-17, FREQ-18, FREQ-27 and FREQ-32 require map display in web and mobile, using OpenStreetMap data via Leaflet (web) and `flutter_map` (mobile). The report names OSM tiles but does not select a tile host.

**Decision.**

- MapTiler supplies raster tiles and the style URL. Web uses Leaflet via `react-leaflet`; mobile uses `flutter_map`.
- `GET /api/v1/config/maps` is public and returns `{ provider, configured, api_key, style_url, tiles_url, attribution }`. It contains no secret: the MapTiler key is a client credential and must be restricted by HTTP referrer/domain in the MapTiler dashboard.
- `MAPTILER_API_KEY`, `MAPTILER_STYLE_URL` and `MAPTILER_TILES_URL` live in `api/.env`; only placeholders are committed in `.env.example`.
- If the key is missing the endpoint returns `configured: false` and clients render a labelled placeholder instead of failing.
- Provider pins use the coordinates returned by discovery. Discovery and the public profile round coordinates to two decimals (about 1 km) server-side, so an exact home address is never published before a booking is confirmed (BR-04); the pin marks an approximate service location, not a street address.

**Consequences.** Rotating the key is a single environment change. Adding a different tile host requires a new ADR because clients read the tile URL from the API rather than hardcoding it.
