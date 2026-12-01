# SBMS Architecture Decisions

> **Status:** Phase 1 decision log.
> These records resolve the conflicts carried by `OQ-01`, `OQ-02`, `OQ-03`, and `CQ-01`. Requirements remain as extracted in `SBMS-REQUIREMENTS-EXTRACT.md`; only the **technology choices** are decided here.

| ADR | Decision | Date | Status |
|---|---|---|---|
| ADR-001 | Backend stack is Express 5 + TypeScript + TypeORM + MySQL + Socket.IO | 2026-12-01 | Accepted |
| ADR-002 | All clients use `/api/v1` only; Supabase and direct database access are removed | 2026-12-01 | Accepted |
| ADR-003 | RBAC is normalized into `roles`, `permissions`, `role_permissions`, `user_roles` | 2026-12-01 | Accepted |
| ADR-004 | Legacy property-management routes are frozen behind a feature flag, not deleted | 2026-12-01 | Accepted |
| ADR-005 | Money is stored and computed as integer minor units (ETB cents) | 2026-12-01 | Accepted |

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
- Canonical roles: `client`, `provider`, `company_owner`, `company_staff`, `broker`, `support_agent`, `administrator` (`OQ-01`).
- Permissions are the 19 function rows of PDF Table 3.31, with scope (`own`, `team`, `assigned`, `any`, `limited`) expressed as permission attributes or companion rows, not as new roles.
- Multi-role is supported. Authorization reads the join tables; no code branches on a single enum.
- Ownership checks are implemented in a shared policy layer and applied per object, not only per route.

**Consequences.** The existing `User.role` enum and `roleMiddleware` are replaced. `roles.config.ts`/`accesscontrol` is deleted, not extended.

---

## ADR-004 — Legacy property-management surface

**Context.** `CQ-01` asks whether to delete the existing building/unit/tenant/rent endpoints. No in-repo client calls them, but a deployed consumer may exist.

**Decision.**

- Add `LEGACY_PM_ENABLED` (default `false`). When false, the property routers (`/buildings`, `/units`, `/tenants`, `/owner`, `/pm`, `/owner-payment-methods`, `/admin` legacy handlers, `/jobs`) are not mounted.
- Keep the source and tables for one release after SBMS reaches parity, so rollback is possible.
- Remove `/test/*` from every non-test environment immediately when the router is next touched.
- Delete the legacy code and tables only after (a) a release with the flag off and no reported consumer, and (b) explicit approval recorded in `DECISIONS.md`.
- Do **not** reuse `building`, `unit`, `tenant`, `payment`, or `receipt` tables for SBMS concepts.

---

## ADR-005 — Money representation

**Context.** The template stores money as `decimal(10,2)` and one field as `double`. The PDF requires integer minor units and exact reconciliation (NFR-6).

**Decision.**

- All monetary columns are `BIGINT` minor units (ETB cents), named with a `_minor` suffix where ambiguity is possible.
- API payloads expose integer minor units plus an ISO currency code; formatting happens in clients.
- Split rules (platform fee, broker commission, provider earning) are computed in integer arithmetic. Rounding is half-up per component; the remainder is assigned so the components sum exactly to the total.
- No floating-point arithmetic on money anywhere.

**Consequences.** Legacy `decimal`/`double` columns are not migrated into SBMS tables; SBMS uses new tables with `BIGINT`.
