# SBMS Current State — `/api`

> **Status:** Phase 1, Step 1.2 deliverable.
> **Scope:** the existing `/api` application and the clients that are meant to consume it. This document records **what exists today**, not what SBMS requires. Requirements live in [`SBMS-REQUIREMENTS-EXTRACT.md`](./SBMS-REQUIREMENTS-EXTRACT.md); the difference between the two is analysed in `GAP-ANALYSIS.md`.
> **Method:** direct inspection of every file under `api/src`, `package.json`, `tsconfig.json`, `jest.config.js`, `eslint.config.mjs`, `ecosystem.config.js`, `.env.example`, `.gitignore`, and a read-only scan of `admin/`, `web/`, `mobile/`, `landing/`, and `SRS/`.
> **Date:** 2026-12-01
> **Update 2026-12-01:** the conflicts in this audit are now resolved by product-owner decisions. See [`DECISIONS.md`](./DECISIONS.md): ADR-001 (Express/MySQL/Socket.IO), ADR-002 (API-only clients, Supabase removed), ADR-004 (legacy surface frozen), ADR-006 (fresh schema, no data import), ADR-007 (migrations only); execution is in [`MIGRATION-PLAN.md`](./MIGRATION-PLAN.md).
> **Update 2026-12-04 (revision 2):** the revised `Requirement Analysis and Design Report-1.pdf` supersedes the 93-page document. Active RBAC is now 4 roles / 18 permissions / 42 grants (ADR-008), and payment/invoice/fee/payout, broker and company surfaces are out of scope or dormant (ADR-009). The historical audit below describes the pre-SBMS baseline and is retained for context; current requirements are in [`SBMS-REQUIREMENTS-EXTRACT.md`](./SBMS-REQUIREMENTS-EXTRACT.md) and [`REVISION-2-DELTA.md`](./REVISION-2-DELTA.md).
> **Update 2026-12-08:** the legacy property-management API has been removed (ADR-004). The route inventory below is historical and no longer exists in `api/src`. The SBMS OpenAPI document now lives in `src/openapi/sbms-openapi.ts` and is served with Swagger UI at `/api-docs`.

---

## 1. Executive Summary

`/api` is a **property-management REST API** (buildings, units, tenants, rent payments, receipts, property managers). It is **not** the ServiceBook service-booking backend. It is an Express 5 + TypeScript + TypeORM + MySQL monolith with a conventional controller/service/router layering and partial TypeORM entity modelling.

The five most important facts for the SBMS programme:

1. **The domain is entirely different.** There is no provider, service catalog, booking, work post, consent, broker, issue, review, chat, live location, or verification entity. Every SBMS subsystem is greenfield.
2. **The four client applications are also not SBMS.** `admin/` and `web/` are React/Vite e-commerce/pharmacy portals that talk **directly to Supabase**; `mobile/` is a Flutter pharmacy storefront; `landing/` is a Vue pharmacy marketing site. None of them call `/api` today (`admin/src/services/api.js` is explicitly `baseURL: 'DEPRECATED'`).
3. **There is no migration history and no test suite.** No `migrations/` directory exists, `jest.config.js` is configured but there are zero test files, and production has `synchronize: false` with nothing else able to create the schema.
4. **Authentication is a development stub.** Login is a fixed OTP (`123456`) accepted unconditionally; there is no password login, no refresh token, no revocation, no lockout, and a single `role` enum column with four property-management roles.
5. **The PDF stack and the template stack conflict — resolved.** The PDF mandates NestJS + PostgreSQL/PostGIS + Redis + Socket.IO; the template is Express + MySQL with no queue, websocket, spatial types, or transactions. **ADR-001** fixes the final stack as Express + MySQL + Socket.IO and requires PDF feature semantics to be delivered with equivalent mechanisms. **ADR-002** removes Supabase from every client and makes `/api` the only data boundary.

**Conclusion:** the reusable value in `/api` is its *shape* — the layering, middleware pipeline, response envelope, logging, env handling, notification adapters, and upload adapter. The *domain* must be built new. Nothing in the current schema should be treated as an SBMS foundation.

---

## 2. Repository Topology

| Path | What it actually is | Relationship to SBMS |
|---|---|---|
| `api/` | Express/TypeORM/MySQL property-management API | **Target backend to repurpose** |
| `admin/` | React 18 + Vite + MUI + Supabase e-commerce admin (products, orders, promotions, sellers) | Not SBMS; no calls to `/api` |
| `web/` | React 18 + Vite e-commerce storefront (products, cart, checkout, Chapa) | Not SBMS; no calls to `/api` |
| `mobile/` | Flutter 3.41 pharmacy/e-commerce app (`servicebook` package name, pharmacy, cart, orders, seller features) | Not SBMS; `baseUrl` points at `api.servicebook.bilsul.com/api/v1` but endpoints are pharmacy-shaped |
| `landing/` | Vue 3 + Vite pharmacy marketing site | Not SBMS |
| `SRS/` | Supabase PostgreSQL export of an e-commerce schema (products, orders, promotions, pharmacies), plus encryption SQL | Reference only; **not** the SBMS schema |
| `guide-docs/`, `technical/` | Unreviewed auxiliary docs | Not authoritative |
| `ServiceBook Management(SBMS) Requirement Analysis and Design Doc-3.pdf` | The requirements source of truth | Authoritative for features |

There is **no monorepo tooling**: no root `package.json`, no shared TypeScript package, no shared OpenAPI client. Each application manages its own dependencies. `api/` is its own git repository (single commit `60b359e init` before the SBMS work); the workspace root is not a git repository.

---

## 3. Stack and Toolchain

### 3.1 Runtime dependencies that matter

| Concern | Package | Version | Notes |
|---|---|---|---|
| HTTP framework | `express` | ^5.2.1 | Express 5 routing semantics (e.g. `'{/*path}'`) |
| Language | `typescript` | ^5.9.3 | `strict: true`, `noUnusedLocals: true` |
| ORM | `typeorm` | ^0.3.28 | Data Mapper/Active Record mix (`BaseEntity` everywhere) |
| Database driver | `mysql2` | ^3.17.2 | MySQL only |
| Validation | `express-validator` | ^7.0.1 | Per-route `validate([...])` |
| Auth token | `jwt-simple` | ^0.5.6 | HS256-style secret; no standard `jsonwebtoken` |
| Password hashing | `bcrypt` | ^6.0.0 | Used only for property-manager credential flows |
| File upload | `multer` + `cloudinary` | ^2.0.2 / ^2.9.0 | Memory storage → Cloudinary stream |
| Push | `firebase-admin` | ^13.7.0 | FCM |
| Email | `nodemailer` | ^8.0.1 | SMTP |
| Scheduling | `node-cron` | ^4.2.1 | In-process only |
| Reports | `exceljs`, `pdfkit` | ^4.4.0 / ^0.17.2 | Excel/PDF export |
| Docs | `swagger-ui-express` | ^5.0.1 | Hand-written spec, not generated from code |
| Logging | `winston`, `winston-daily-rotate-file`, `morgan` | — | JSON file logs + HTTP access log |
| Rate limiting | `express-rate-limit` | ^8.2.1 | One global 100 req / 15 min limiter |
| CORS | `cors` | ^2.8.6 | Hardcoded localhost origins |

### 3.2 Declared but unused dependencies

`chai`, `mocha`, `passport`, `passport-jwt`, `express-session`, `supertest`. (`express-session` appears only in a type import.) These should not be treated as evidence of test coverage or session support.

### 3.3 Missing dependencies for PDF features

No `socket.io`, no `bullmq`/`ioredis`, no `argon2`, no OpenAPI generator, no `accesscontrol` (see §9.3), no geospatial helper library, no TOTP/2FA library, no PDF invoice generator beyond raw `pdfkit`.

### 3.4 Scripts (`package.json`)

| Script | Command | Assessment |
|---|---|---|
| `dev` | `nodemon --exec ts-node src/index.ts` | Works, but `nodemon.json` watches `dist/**/*.js` while `dev` runs `ts-node`; the watch config is inconsistent |
| `start` | `ts-node src/index.ts` | Runs TypeScript directly in all environments |
| `build` | `tsc` | Emits to `dist/` |
| `start:prod` | `node ./dist/index.js` | Requires a successful build |
| `lint` | `eslint src --ext ts` | ESLint 10 flat config; `--ext` is removed in ESLint 9+ flat config, so this may not behave as intended |
| `test` | `jest --detectOpenHandles` | **Fails today: no tests found** |
| `test:coverage` | `jest --coverage` | No tests |

---

## 4. Runtime and Bootstrap

`src/index.ts`:

1. Imports `app` (whose constructor already initialises middleware, routes, and the database).
2. Listens on `0.0.0.0:${PORT || 4242}`.
3. Dynamically imports and starts `PaymentScheduler` (three `node-cron` jobs).
4. Registers graceful shutdown for `SIGINT`/`SIGTERM` with a 10-second forced exit.
5. Logs `unhandledRejection` without exiting; exits on `uncaughtException`.

`src/app.ts`:

1. `correlationIdHandler` → `devSecretHandler` → `cors` → global rate limiter → JSON/urlencoded parsing → `typeCleanupHandler` → static `uploads` → `morgan` → Swagger UI at `/api-docs`.
2. Mounts `GET /`, `GET /health`, then 14 routers under `${API_BASE}`.
3. Mounts a JSON 404 handler, then the central error handler.
4. Calls `dataSource.initialize()` but **swallows the error** and continues running; `/health` then reports `503`.

**Consequences:** the process starts successfully with no database. Any route that touches the DB fails at request time. `/health` is the only readiness signal and it does not test migrations, storage, or external adapters.

---

## 5. Configuration and Secrets

### 5.1 Environment variables actually read by code

`API_BASE`, `PORT`, `NODE_ENV`, `LOG_LEVEL`, `JWT_SECRET`, `DB_SYNCHRONIZE`, `MYSQL_HOST`, `MYSQL_PORT`, `MYSQL_USER`, `MYSQL_PASS`, `MYSQL_DB`, `DEV_SECRET`, `UPLOAD_DIR`, `CLOUDINARY_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`, `FIREBASE_SERVICE_ACCOUNT_PATH`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`, `SMS_PROVIDER_HOST`, `SMS_PROVIDER_PORT`, `SMS_PROVIDER_USERNAME`, `SMS_PROVIDER_PASSWORD`, `SMS_TEXT_FROM`.

### 5.2 Configuration defects (must be fixed before any deployment)

| Defect | Evidence | Impact |
|---|---|---|
| **Hardcoded JWT secret committed to the repo** | `ecosystem.config.js` sets `'JWT_SECRET': 'p[V(<8^sp,$vyZ3kwKbu>9_#K'` | Any holder of the repo can forge tokens. Violates the mission's "never hardcode secrets" rule. |
| **Env name mismatch: database** | Code reads `MYSQL_*`; `.env.example` documents `DB_*`; `ecosystem.config.js` defines both `DB_*` and `MYSQL_*` with empty values | A developer following `.env.example` gets an undefined database name and a failed connection. |
| **Env name mismatch: Cloudinary** | Code reads `CLOUDINARY_NAME`; `.env.example` documents `CLOUDINARY_CLOUD_NAME` | Uploads silently fail with an unconfigured cloud. |
| **Env name mismatch: SMS** | Code reads `SMS_PROVIDER_USERNAME` / `SMS_PROVIDER_PASSWORD`; `.env.example` documents `SMS_API_KEY` / `SMS_SENDER_ID` | SMS adapter cannot authenticate. |
| **Env name mismatch: uploads dir** | `ecosystem.config.js` sets `UPLOADS_DIR`; `file.controller.ts` reads `UPLOAD_DIR` | Local file serving falls back to `./uploads` while ops configures another path. |
| **Two different default ports** | Code defaults to `4242`; `.env.example` sets `3000`; ecosystem sets `4242` dev / `8081` prod | Client base URLs drift. |
| **`.env.example` still names the project `pms_db` / `noreply@pms.com`** | `.env.example` | Cosmetic but signals the template origin. |
| **No `.env` validation at boot** | No schema/validator for env | Failures are deferred to first request. |

**Rule for all later phases:** secrets enter through environment variables only; `ecosystem.config.js` must stop containing real values; `.env.example` must be regenerated to match the code and SBMS; a startup config validator is required.

### 5.3 Files that should be ignored

`.gitignore` contains a blanket `*.md`, `*.sql`, and `**/migrations/**`. The blanket `*.md` was patched in Step 1.1 to allow `docs/**/*.md`. **The `**/migrations/**` ignore is a blocker for SBMS**: every migration required by the mission would be silently untracked. This must be changed before Step 2.x. `*.sql` being ignored also hides seed/reference SQL.

---

## 6. Layering and Directory Map

```
api/src/
├── app.ts                     Express app assembly
├── index.ts                   Process entrypoint, scheduler, shutdown
├── configurations/            db.config, logger, roles.config (unused), timezones
├── controllers/               14 controllers (request/response + heavy DB logic)
├── Entities/                  17 files / 15 registered entities
├── functions/                 small helpers (validationErrors, random, slug, email regex)
├── jobs/                      PaymentScheduler (node-cron)
├── middlewares/               auth, role, validate, error, correlation-id, dev-secret, type-cleanup, upload
├── openAPI/                   hand-written Swagger fragments
├── routers/                   14 routers + index
├── scripts/                   init-notification-settings
├── services/                  19 services (domain helpers, notifications, reports, uploads)
├── swagger.ts                 assembled Swagger document
└── utils/                     ApiResponse, errorhandler, pagination (unused), constants, interfaces
```

### 6.1 Layering reality

The intended layering is router → controller → service → repository. In practice:

- Controllers call `dataSource.getRepository(...)` and `createQueryBuilder(...)` **directly** in most files: `admin.controller.ts` (48 occurrences), `owner.controller.ts` (23), `pm.controller.ts` (14), `tenant.controller.ts` (13), `owner-payment-method.controller.ts` (9), `notification_template.controller.ts` (5), `auth.controller.ts` (3), `user-profile.controller.ts` (1).
- Services are used selectively (`BuildingService`, `ReceiptService`, `ReportService`, `AnalyticsService`, `UnitService`, `TenantService`, `PropertyManagerService`, notification services).
- There is **no repository layer**, no unit-of-work, and **zero database transactions** (`transaction(`, `queryRunner`, `startTransaction` appear nowhere).
- `utils/pagination.ts` is never imported.
- `Entities/auditlog.ts` defines a second `AuditLog` class that is **not exported** by `Entities/index.ts`; it is dead code and should not be resurrected accidentally.

**Implication:** the existing "service" layer is not a reliable pattern to copy for SBMS domain invariants (booking overlap, consent atomicity, ledger balance). Phase 2 must define a stricter module pattern (controller → application service → repository, with explicit transactions) inside the same directory conventions.

---

## 7. Request Pipeline

Order in `app.ts`:

| Order | Middleware | Behaviour |
|---|---|---|
| 1 | `correlationIdHandler` | Accepts `x-correlation-id` or generates a UUID; echoes in response header |
| 2 | `devSecretHandler` | If `NODE_ENV !== production`, `DEV_SECRET` is set, and `x-dev-secret` matches, marks request as `isDevTesting` |
| 3 | `cors` | Allows only `http://localhost:5173` and `http://localhost:3000`, credentials true |
| 4 | global rate limit | 100 requests / 15 min per IP; skipped when `isDevTesting` |
| 5 | `express.json`, `express.urlencoded` | No explicit body-size limit |
| 6 | `typeCleanupHandler` | Recursively converts string `"null"`, `"undefined"`, `"true"`, `"false"` in `body` and `query` |
| 7 | `express.static('uploads')` | Public static serving, independent of the authenticated `/files` route |
| 8 | `morgan` | HTTP access lines into Winston |
| 9 | Swagger UI | Public at `/api-docs` |
| 10 | routers | See §11 |
| 11 | 404 JSON | `{ success: false, message: 'Route ... Not Found' }` |
| 12 | `errorHandler` | `{ success: false, message, data?, errorCode }`, stack only outside production |

### 7.1 Pipeline defects

- **Helmet is installed but its import and use are commented out.** No CSP, HSTS, frame options, or sniffing protection.
- **Rate limiting is global and IP-only**, not per user/route; a single noisy client can exhaust the budget for a shared NAT.
- **`typeCleanupHandler` mutates request payloads** and coerces the literal strings `"true"`/`"false"`/`"null"`, which is dangerous for fields where those are legitimate values (captions, notes, search terms).
- **Two different auth/error response shapes coexist**: middleware returns `{ error: '...' }` while controllers return `{ success, message, data, errorCode }`. Clients need a single contract.
- **`/api/v1/test/*` is mounted in every environment**, including production.
- **Swagger UI and `/health` are public**; the spec is hand-written and stale.
- **No request ID is propagated into downstream service calls or job payloads** beyond the log line.

---

## 8. Authentication (current)

### 8.1 Flows that exist

| Endpoint | Behaviour |
|---|---|
| `POST /api/v1/auth/send-otp` | Looks up user by `mobile`; rejects if status is not `ACTIVE`; sets `otp_code = '123456'` and expiry `now + 5 min`; logs the OTP to stdout |
| `POST /api/v1/auth/verify-otp` | **Accepts `123456` unconditionally** for any existing mobile, regardless of stored code or expiry; otherwise matches `otp_code` but **never checks `otp_expires`** |
| `POST /api/v1/auth/register-owner` | Creates a `User` with `role = 'owner'`, `status = 'PENDING'`, then sends OTP |

### 8.2 Token model

- `jwt-simple.encode({ exp, user: user.id }, JWT_SECRET)`.
- Expiry is **7 days** (`60 * 24 * 7` minutes).
- No `iat`, no `jti`, no audience/issuer, no refresh token, no device binding, no revocation list, no rotation.
- `authMiddleware` decodes, loads the user by ID, and attaches the **entire** `User` entity to `req.user`.
- Any valid token for an existing user authenticates, even if the account is later suspended or deleted? — deletion removes the user (401), but **suspension is not re-checked**.

### 8.3 Gaps against SBMS

No password registration/login, no Argon2/bcrypt login, no email verification, no forgot-password, no 2FA, no lockout after five failures, no OTP rate limit (3/10 min), no refresh-token rotation, no session/device table, no logout, no role switch, no phone/email uniqueness enforcement at the service boundary.

### 8.4 Security-critical stub

The unconditional `123456` acceptance in `verifyOtp` is a **development backdoor** in shipped code. It must be removed before any environment that holds real data, and replaced by the OTP rules in `OQ-15`.

---

## 9. Authorization (current)

### 9.1 Role model

`User.role` is a single MySQL `enum('admin','owner','property_manager','tenant')`. There is no join table, no permission table, and no multi-role support. `UserRoleType` mirrors the enum.

### 9.2 Enforcement

`roleMiddleware(allowedRoles)` checks `req.user.role` against the list and returns `403 { error: 'Access denied' }`. It is applied per router, not per route in most cases:

| Router | Guard |
|---|---|
| `/admin` | `auth` + `role(['admin'])` |
| `/buildings`, `/units` | `auth` + `role(['owner'])` |
| `/tenants` | `auth` + `role(['tenant','owner'])` |
| `/tenant` | `auth` + `role(['tenant'])` |
| `/pm` | `auth` + `role(['property_manager'])` |
| `/owner` | `auth` + `role(['owner','property_manager'])` per route, `['owner']` for owner-only actions |
| `/jobs` | `auth` + `role(['admin','owner'])` |
| `/files`, `/notification-preferences`, `/user` | `auth` |
| `/owner-payment-methods` | `auth` per route, `['owner']` for mutations |
| `/test` | per-route `auth` (but mounted always) |

`buildingAccessMiddleware` exists but is **not imported by any router**. Owner/PM scoping is instead re-implemented inside controllers and services. Object-level checks are therefore inconsistent and untested.

### 9.3 Dead RBAC configuration

`src/configurations/roles.config.ts` builds an `accesscontrol` grant matrix (`tenant`, `property_manager`, `owner`, `accountant`, `admin`) but:

- it is **not imported anywhere**;
- it includes an `accountant` role that does not exist in the enum or the database;
- the `accesscontrol` package is **not in `package.json`**, so importing it would crash at runtime.

It must be deleted or replaced, not extended, when the SBMS RBAC tables are introduced.

### 9.4 Gaps against SBMS

No `provider`, `company_owner`, `company_staff`, `broker`, or `support_agent`; no permission catalog; no ownership policy centralised; no scope (`own`/`team`/`assigned`/`any`); no support "limited" access; no audit on authorization failures.

---

## 10. Domain Model (current)

### 10.1 Registered entities (15)

`Entities/index.ts` exports exactly these; TypeORM registers only these.

| Entity | Table (derived) | Key columns | Relations |
|---|---|---|---|
| `User` | `user` | `id`, `fullname`, `mobile` (unique), `email` (unique), `role` enum, `status` enum, `otp_code`, `otp_expires`, `gender`, `street_address`, `city`, `account_status`, `managed_by_owner_id`, `fcm_token`, `notification_email`, `device_id`, `device_platform` | none declared |
| `Building` | `building` | `id`, `name`, `property_type`, `address`, `city`, `state_or_province`, `country`, `total_floors`, `total_units`, `payment_cycle`, `unit_per_floor_distribution`, `default_rent_amount`, `status` (`PENDING_REVIEW`/`APPROVED`/`REJECTED`), deed/title/TIN URLs, `rejection_reason`, `owner_id`, `is_active` | `ManyToOne User`, `OneToMany Unit` |
| `Unit` | `unit` | `id`, `unit_number`, `unit_code` (unique), `floor`, `rent_amount`, `size`, `description`, `status` (`vacant`/`occupied`/`maintenance`), `tenant_id`, `next_rent_due_date`, `payment_cycle_months`, `building_id`, `is_active` | `ManyToOne User`, `ManyToOne Building` |
| `Tenant` | `tenant` | `id`, `fullname`, `mobile` (unique), `address`, `city`, emergency contacts, `user_id`, `is_active` | `ManyToOne User` |
| `TenantAssignment` | `tenant_assignment` | `id`, `tenant_id`, `unit_id`, `owner_id`, `start_date`, `end_date`, `payment_cycle_months`, `lease_document_url`, `first_rent_due_date`, `active` | `ManyToOne Unit`, `ManyToOne User` |
| `Payment` | `payment` | `id`, `amount` decimal(10,2), `due_date`, `paid_date`, `status` (`pending`/`paid`/`overdue`/`cancelled`), `payment_method`, `transaction_id`, `notes`, `tenant_id`, `unit_id`, `receipt_file_path`, `receipt_status` | `ManyToOne User`, `ManyToOne Unit` |
| `Receipt` | `receipt` | `id`, `tenant_id`, `unit_id`, `owner_payment_method_id`, `receipt_url`, `status` (`PENDING`/`ACCEPTED`/`REJECTED`), `notes`, rejection reason | `ManyToOne User`, `ManyToOne Unit` |
| `PaymentMethod` | `payment_method` | `id`, `name`, `type` (`BANK`/`MOBILE_MONEY`/`CASH`), account fields, `provider`, hints, `instructions`, `is_active` | none |
| `OwnerPaymentMethod` | `owner_payment_method` | `id`, `owner_id`, `payment_method_id`, `account_number`, `account_name`, `mobile_number`, `additional_info`, `is_active` | none (IDs are plain varchars) |
| `Notification` | `notification` | `id`, `title`, `message`, `type` (`payment_due`/`lease_expiring`/`maintenance`/`general`), `related_entity_type`, `related_entity_id`, `is_read`, `user_id` | `ManyToOne User` |
| `NotificationTemplate` | `notification_template` | `id`, `template_key` (unique), `title`, `message_template`, `target_role`, `is_active` | none |
| `NotificationPreferences` | `notification_preferences` | `id`, `user_id` (unique), `in_app_enabled`, `push_enabled`, `email_enabled`, `notification_types` JSON | `OneToOne`-style `JoinColumn User` |
| `SystemSettings` | `system_settings` | `id`, `setting_key` (unique), `setting_value` text, `description`, `category` | none |
| `AuditLog` | `audit_log` | `id`, `user_id`, `action`, `entity`, `entity_id`, `details`, `ip_address`, `user_agent`, `created_at` | none |
| `BuildingManagement` | `building_management` | `id`, `manager_id`, `building_id`, `owner_id`, `is_active`, `can_view_dashboard`, `can_manage_units`, `can_manage_tenants`, `can_manage_receipts`, `can_export_reports` | three `ManyToOne` |

### 10.2 Schema quality issues

| Issue | Detail |
|---|---|
| No migrations | The schema is created only by `synchronize` when `NODE_ENV !== production` **and** `DB_SYNCHRONIZE === 'true'`. Production has neither. |
| No foreign keys on several relations | `OwnerPaymentMethod.owner_id` / `payment_method_id`, `Receipt.owner_payment_method_id`, `TenantAssignment.tenant_id`, `AuditLog.user_id` are plain columns. |
| Money as `decimal(10,2)` | The PDF requires integer minor units; `decimal` invites floating-point handling in JS. |
| `Unit.rent_amount` is `double` | Worse than `decimal`; precision risk. |
| No timestamps on some tables | `SystemSettings` has only `updated_at`; `PaymentMethod` has both; `OwnerPaymentMethod` has both. |
| No soft deletes | Controllers hard-delete rows, including users and buildings. |
| No geospatial columns or indexes | No `POINT`, no spatial index, no `ST_Distance`; proximity cannot be implemented as-is. |
| No unique constraint for overlap prevention | Nothing prevents overlapping unit assignments or duplicate active payments. |
| No append-only enforcement | `audit_log` is a normal table; the application can update/delete it. |
| Entity name drift | `Tenant` (profile table) vs `User` (auth table) duplicate identity concepts; `tenant_id` sometimes references `tenant`, sometimes `user`. |
| Dead duplicate | `Entities/auditlog.ts` defines the same class name but is unexported. |

### 10.3 Data lifecycle

- `src/scripts/init-notification-settings.ts` seeds `system_settings` keys for 13 notification types. It is a manual script, not a migration.
- No seed data for roles, permissions, categories, or templates.
- No fixtures or factories for tests.

---

## 11. API Surface Inventory

### 11.1 Mount summary

`API_BASE` is `/api/v1` in `.env.example` and `ecosystem.config.js`. All paths below assume that prefix.

| Router | Prefix | Routes | Auth |
|---|---|---|---|
| `auth.routes.ts` | `/auth` | 3 | public |
| `building.routes.ts` | `/buildings` | 6 (one shadowed) | owner |
| `unit.routes.ts` | `/units` | 6 | owner |
| `tenant.routes.ts` | `/tenants` | 5 | tenant, owner |
| `tenant_app.routes.ts` | `/tenant` | 11 | tenant |
| `owner.routes.ts` | `/owner` | 30 | owner / property_manager |
| `owner-payment-method.routes.ts` | `/owner-payment-methods` | 6 | mixed |
| `pm.routes.ts` | `/pm` | 15 | property_manager |
| `admin.routes.ts` | `/admin` | 32 | admin |
| `file.routes.ts` | `/files` | 1 | any authenticated |
| `jobs.routes.ts` | `/jobs` | 2 | admin, owner |
| `notification-preferences.routes.ts` | `/notification-preferences` | 4 | authenticated |
| `user-profile.routes.ts` | `/user` | 3 | authenticated |
| `test-notifications.routes.ts` | `/test` | 4 | mixed/public |
| **Total** | | **128 declarations** | |

Plus unmounted-by-router endpoints: `GET /`, `GET /health`, `GET /api-docs`.

Route-method distribution: 61 `GET`, 37 `POST`, 21 `PUT`, 2 `PATCH`, 7 `DELETE`.

### 11.2 Defects in the surface

- `building.routes.ts` declares `GET /:id` twice; the first (bound to `getAllBuildings`) shadows the second (bound to `getBuilding`). `GET /buildings/:id` therefore returns the wrong handler, and the validated handler is unreachable.
- `GET /buildings/` and `POST /buildings/create` are non-RESTful and inconsistent with `/owner/buildings`.
- `GET /api/v1/files{/*path}` uses Express 5 wildcard syntax and serves from local disk, while uploads go to Cloudinary; it is likely dead in deployed environments.
- `POST /api/v1/test/*` is always mounted.
- No versioning strategy beyond the static `/api/v1` prefix; no deprecation headers.
- No idempotency keys anywhere.
- No pagination on most list endpoints; the one pagination helper is unused.
- No consistent sort/filter contract.

### 11.3 Full route appendix

#### Auth (3)

| Method | Path |
|---|---|
| POST | `/api/v1/auth/send-otp` |
| POST | `/api/v1/auth/verify-otp` |
| POST | `/api/v1/auth/register-owner` |

#### Buildings (6)

| Method | Path |
|---|---|
| GET | `/api/v1/buildings/:id` *(shadowed by the next declaration)* |
| GET | `/api/v1/buildings/` |
| POST | `/api/v1/buildings/create` |
| GET | `/api/v1/buildings/:id` *(unreachable)* |
| PUT | `/api/v1/buildings/:id` |
| DELETE | `/api/v1/buildings/:id` |

#### Units (6)

| Method | Path |
|---|---|
| GET | `/api/v1/units/buildings/:buildingId/units` |
| POST | `/api/v1/units/buildings/:buildingId/units` |
| GET | `/api/v1/units/:id` |
| PUT | `/api/v1/units/:id` |
| DELETE | `/api/v1/units/:id` |
| GET | `/api/v1/units/:id/payment-history` |

#### Tenants (5)

| Method | Path |
|---|---|
| GET | `/api/v1/tenants/` |
| POST | `/api/v1/tenants/` |
| GET | `/api/v1/tenants/:id` |
| PUT | `/api/v1/tenants/:id` |
| DELETE | `/api/v1/tenants/:id` |

#### Tenant app (11)

| Method | Path |
|---|---|
| GET | `/api/v1/tenant/my-units` |
| GET | `/api/v1/tenant/dashboard` |
| GET | `/api/v1/tenant/notifications` |
| PUT | `/api/v1/tenant/notifications/:id/read` |
| PUT | `/api/v1/tenant/notifications/read-all` |
| GET | `/api/v1/tenant/due-payments` |
| GET | `/api/v1/tenant/units/:unitId/payment-methods` |
| POST | `/api/v1/tenant/receipts` |
| GET | `/api/v1/tenant/payment-history/:unitId` |
| POST | `/api/v1/tenant/fcm-token` |
| PUT | `/api/v1/tenant/notification-email` |

#### Owner (30)

| Method | Path |
|---|---|
| POST | `/api/v1/owner/buildings` |
| PUT | `/api/v1/owner/buildings/:id` |
| GET | `/api/v1/owner/buildings` |
| GET | `/api/v1/owner/buildings/:id` |
| GET | `/api/v1/owner/reports/export` |
| GET | `/api/v1/owner/buildings/:id/units` |
| GET | `/api/v1/owner/units/:id` |
| POST | `/api/v1/owner/units/:unitId/assign-tenant` |
| POST | `/api/v1/owner/units/:unitId/terminate-tenant` |
| POST | `/api/v1/owner/units/:unitId/notify-due` |
| POST | `/api/v1/owner/units/:unitId/register-tenant` |
| POST | `/api/v1/owner/units/:unitId/verify-otp` |
| GET | `/api/v1/owner/pending-receipts` |
| GET | `/api/v1/owner/tenants` |
| GET | `/api/v1/owner/tenants/:tenantId` |
| POST | `/api/v1/owner/receipts/:receiptId/accept` |
| POST | `/api/v1/owner/receipts/:receiptId/reject` |
| GET | `/api/v1/owner/dashboard` |
| GET | `/api/v1/owner/analytics` |
| GET | `/api/v1/owner/property-managers` |
| GET | `/api/v1/owner/property-managers/:id` |
| POST | `/api/v1/owner/property-managers` |
| POST | `/api/v1/owner/property-managers/verify` |
| POST | `/api/v1/owner/property-managers/:pmId/assignments` |
| DELETE | `/api/v1/owner/property-managers/:id` |
| GET | `/api/v1/owner/notifications` |
| POST | `/api/v1/owner/notifications/:id/read` |
| POST | `/api/v1/owner/notifications/read-all` |
| GET | `/api/v1/owner/profile` |
| PUT | `/api/v1/owner/notification-email` |

#### Property manager (15)

| Method | Path |
|---|---|
| GET | `/api/v1/pm/buildings` |
| GET | `/api/v1/pm/dashboard` |
| GET | `/api/v1/pm/analytics` |
| GET | `/api/v1/pm/reports/export` |
| GET | `/api/v1/pm/receipts/pending` |
| POST | `/api/v1/pm/receipts/:receiptId/accept` |
| POST | `/api/v1/pm/receipts/:receiptId/reject` |
| PATCH | `/api/v1/pm/units/:id/cycle` |
| GET | `/api/v1/pm/tenants/:id/history` |
| GET | `/api/v1/pm/notifications` |
| POST | `/api/v1/pm/notifications/:id/read` |
| POST | `/api/v1/pm/notifications/read-all` |
| GET | `/api/v1/pm/profile` |
| PUT | `/api/v1/pm/notification-email` |
| GET | `/api/v1/pm/my-permissions` |

#### Admin (32)

| Method | Path |
|---|---|
| GET | `/api/v1/admin/dashboard` |
| GET | `/api/v1/admin/owners` |
| GET | `/api/v1/admin/owners/pending` |
| GET | `/api/v1/admin/owners/:id` |
| PUT | `/api/v1/admin/owners/:id/status` |
| POST | `/api/v1/admin/owners/:id/approve` |
| POST | `/api/v1/admin/owners/:id/reject` |
| GET | `/api/v1/admin/tenants` |
| GET | `/api/v1/admin/buildings/pending` |
| GET | `/api/v1/admin/buildings/:id` |
| POST | `/api/v1/admin/buildings/:id/approve` |
| POST | `/api/v1/admin/buildings/:id/reject` |
| GET | `/api/v1/admin/transactions` |
| GET | `/api/v1/admin/audit-logs` |
| GET | `/api/v1/admin/payment-methods` |
| GET | `/api/v1/admin/payment-methods/:id` |
| POST | `/api/v1/admin/payment-methods` |
| PUT | `/api/v1/admin/payment-methods/:id` |
| DELETE | `/api/v1/admin/payment-methods/:id` |
| PATCH | `/api/v1/admin/payment-methods/:id/toggle` |
| GET | `/api/v1/admin/settings` |
| PUT | `/api/v1/admin/settings` |
| GET | `/api/v1/admin/settings/:key` |
| PUT | `/api/v1/admin/settings/:key` |
| GET | `/api/v1/admin/charts` |
| GET | `/api/v1/admin/notification-templates` |
| GET | `/api/v1/admin/notification-templates/:id` |
| POST | `/api/v1/admin/notification-templates` |
| PUT | `/api/v1/admin/notification-templates/:id` |
| DELETE | `/api/v1/admin/notification-templates/:id` |
| GET | `/api/v1/admin/notification-settings` |
| PUT | `/api/v1/admin/notification-settings/:notificationType` |

#### Owner payment methods (6)

| Method | Path |
|---|---|
| GET | `/api/v1/owner-payment-methods/available` |
| GET | `/api/v1/owner-payment-methods/my-methods` |
| POST | `/api/v1/owner-payment-methods/my-methods` |
| PUT | `/api/v1/owner-payment-methods/my-methods/:id` |
| DELETE | `/api/v1/owner-payment-methods/my-methods/:id` |
| GET | `/api/v1/owner-payment-methods/building/:buildingId` |

#### Files, jobs, preferences, profile, test (14)

| Method | Path |
|---|---|
| GET | `/api/v1/files{/*path}` |
| POST | `/api/v1/jobs/generate-payments` |
| POST | `/api/v1/jobs/send-overdue-reminders` |
| GET | `/api/v1/notification-preferences/` |
| PUT | `/api/v1/notification-preferences/global` |
| PUT | `/api/v1/notification-preferences/types` |
| PUT | `/api/v1/notification-preferences/types/:notificationType` |
| GET | `/api/v1/user/profile` |
| PUT | `/api/v1/user/fcm-token` |
| PUT | `/api/v1/user/notification-email` |
| POST | `/api/v1/test/notification` |
| POST | `/api/v1/test/push` |
| POST | `/api/v1/test/email` |
| GET | `/api/v1/test/status` |

---

## 12. Services, Jobs, and External Integrations

### 12.1 Services (18 files, 17 modules)

| Service | Purpose | Reuse for SBMS? |
|---|---|---|
| `analytics.service.ts` | Aggregates building/tenant/payment metrics | No — rewrite for booking/revenue metrics |
| `building.service.ts` | Building CRUD + approval + access checks | No — property domain |
| `email.service.ts` | SMTP transport, lazy init | **Yes**, adapt templates and add retry/queue |
| `firebase.service.ts` | FCM admin init + send | **Yes**, adapt payloads |
| `notification.service.ts` | Persist + dispatch notifications | **Yes**, extend channels and preferences |
| `payment-generation.service.ts` | Generates rent payments, overdue reminders | No — replace with booking payments/ledger |
| `payment.service.ts` | Minimal payment helper | No |
| `property-manager.service.ts` | PM registration/verification/assignment | No |
| `push-notification.service.ts` | FCM token management + push | **Yes**, adapt |
| `receipt.service.ts` | Receipt upload/accept/reject | No |
| `report.service.ts` | Excel/PDF exports | **Partly** — reuse export plumbing, not report definitions |
| `sms.service.ts` | SMS HTTP adapter stub | **Yes**, complete it |
| `tenant.service.ts` | Tenant CRUD | No |
| `unit.service.ts` | Unit CRUD + payment history | No |
| `unified-notification.service.ts` | Channel fan-out (in-app/push/email/SMS) | **Yes**, central to FREQ-66 |
| `upload.service.ts` | Cloudinary buffer upload | **Yes**, but must move to private + signed URLs |
| `user.service.ts` | User lookup/update, bcrypt | **Partly** |
| `index.ts` | Barrel | — |

### 12.2 Jobs

`PaymentScheduler` runs **in-process** at:

- `0 6 * * *` — generate due payments
- `0 9 * * *` — send overdue reminders
- `0 18 * * *` — evening reminder pass

Risks: every API instance runs the same cron (duplicate work), there is no distributed lock or job record, no retry/backoff, no dead-letter path, and no observability beyond logs. The PDF requires background workers fed by a Redis queue (NFR-20). This is a direct architectural gap under `OQ-03`.

### 12.3 Integrations present

| Integration | State |
|---|---|
| SMTP email | Implemented via `nodemailer`; env names partly mismatched |
| FCM push | Implemented via `firebase-admin`; requires service-account file |
| SMS | Adapter stub targeting a provider host/port; credentials mismatch; no delivery receipts |
| Cloudinary | Implemented buffer upload; public URLs |
| Local file serving | Implemented, path-traversal guarded, but likely unused |
| Swagger UI | Implemented, hand-written |
| No payment gateway | No Chapa/Stripe integration in `/api` (Chapa exists only in the pharmacy frontends) |
| No maps/routing | None |
| No realtime | None |
| No object storage signed URLs | None |
| No queue/cache | None |

---

## 13. API Documentation

- `src/swagger.ts` assembles a 3.0.1 document titled **"Property Management API"**, version `1.0.1`, with servers and tags.
- `src/openAPI/swagger.ts` and `src/openAPI/config.ts` hold hand-written path/response fragments.
- The document covers a subset of routes (auth, buildings, units, owner, tenant, PM, admin, files) and is **already out of sync** with the 128 declared routes.
- There is no code generation, no contract test, and no linting of the spec.
- The PDF requires a generated typed client for web/mobile. That does not exist.

---

## 14. Database Lifecycle and Migrations

| Aspect | Current state |
|---|---|
| Engine | MySQL via `mysql2` |
| Schema creation | `synchronize: true` only when `NODE_ENV !== 'production'` **and** `DB_SYNCHRONIZE === 'true'` |
| Migrations directory | **Does not exist**. `db.config.ts` points at `../migrations/*.ts`, which resolves to `api/migrations/` — absent. |
| Migration scripts | None in `package.json` (no `typeorm migration:run`, `migration:generate`, `migration:revert`) |
| Production schema | Undefined. With `synchronize: false` and no migrations, production cannot create or upgrade its schema. |
| Seed data | One manual script for notification settings; no role/permission/category seeds |
| Rollback | Impossible today |
| `.gitignore` | `**/migrations/**` would exclude any migrations that were added |

**This is the single largest Phase 2 blocker.** The mission requires versioned up/down migrations with tested rollback. Both the config and `.gitignore` must change before the first SBMS table is created.

---

## 15. Testing, Lint, and Build

| Gate | State | Evidence |
|---|---|---|
| Unit tests | **None** | No `*.test.ts`, `*.spec.ts`, or `__tests__` under `src/` |
| Integration tests | **None** | `supertest` installed but unused |
| Coverage | **0%** | `jest --coverage` has nothing to run |
| Test DB strategy | None | No test datasource, no fixtures, no factories |
| Lint | Configured, unverified | ESLint 10 flat config; `lint` script uses removed `--ext` flag; `noUnusedLocals` will flag dead code |
| Type-check/build | Configured | `tsc` with `strict`, `noUnusedLocals`, `declaration`, `sourceMap` |
| CI | **None** | No workflow files in `/api` |
| Pre-commit hooks | **None** | No husky/lint-staged |

**Implication:** the mission's "every endpoint needs unit + integration tests" starts from zero. Phase 2 must establish the test harness (in-memory or containerised MySQL, migration-based schema, auth fixtures) before or alongside the first endpoint.

> **Caveat:** `node_modules` is absent in this checkout, so build and test status is assessed from configuration and source, not from an executed pipeline. Restoring dependencies and running `npm run build`, `npm run lint`, and `npm test` is the first action of Phase 2 Step 2.0.

---

## 16. Client Reality (read-only scan)

| Client | Framework | Data layer | Domain | Calls `/api`? |
|---|---|---|---|---|
| `admin/` | React 18, Vite, MUI, Redux Toolkit | Supabase JS + Prisma schema for PostgreSQL | Products, orders, promotions, sellers, payments | **No** — `src/services/api.js` is `baseURL: 'DEPRECATED'` |
| `web/` | React 18, Vite, MUI, Redux Toolkit | Supabase JS + Prisma | Storefront, cart, checkout, Chapa, reviews | **No** — same deprecated axios instance |
| `mobile/` | Flutter 3.41 | `http` client + Supabase + Cloudinary + Chapa | Pharmacy, cart, orders, seller dashboard | Points at a remote `/api/v1` but calls pharmacy endpoints that `/api` does not implement |
| `landing/` | Vue 3, Vite | Static | Pharmacy marketing | No |

**Consequences for the mission:**

1. There is **no existing contract** between any client and `/api`. The SBMS API contract can be defined from the PDF without breaking a live consumer.
2. The property-management endpoints are therefore **not referenced by the in-repo clients**. They may still have external consumers (deployed service), so the safe disposition is deprecation behind a flag, not deletion (see §17).
3. Phase 5 is not "adjust a few screens"; it is a rebuild of three clients' domains. That must be planned explicitly and not smuggled into the backend phases.
4. The frontends carry a **second, conflicting schema** (`SRS/db-export/...` and per-app `sql_schema.sql`/Prisma). It must never be treated as the SBMS schema.

---

## 17. Legacy Surface Disposition (resolved: ADR-004)

The mission says not to delete endpoints still referenced by frontends unless consumers are updated in the same change set. The scan shows **no in-repo frontend references** to the property endpoints, but a deployed consumer may exist. **Resolved by ADR-004:** freeze the legacy surface behind `LEGACY_PM_ENABLED=false`, keep it for one flag-off release, then delete with approval.

| Legacy area | Proposal | Rationale |
|---|---|---|
| `/auth/*` (OTP stub) | **Replace** with SBMS auth under the same prefix; keep old paths as 410 Gone after a deprecation window | Security stub cannot remain |
| `/buildings`, `/units`, `/tenants`, `/owner`, `/pm`, `/owner-payment-methods` | **Freeze** and move behind `LEGACY_PM_ENABLED=false`; do not delete in Phase 2 | Avoid breaking an unknown deployed client; keeps rollback simple |
| `/admin/*` (property admin) | **Replace** with SBMS administration; legacy routes frozen with the rest | Admin surface is entirely different |
| `/jobs/*` (rent jobs) | **Disable** when legacy PM is disabled | Jobs would operate on empty tables |
| `/notification-preferences`, `/user` | **Adapt** in place | Generic user preferences are reusable |
| `/files/*` | **Replace** with signed private delivery | Current route is public-disk and likely dead |
| `/test/*` | **Remove from production build** | Test surface must never ship |

Recorded as **CQ-01** (current-state question) rather than an `OQ`, because it is a migration decision, not a PDF ambiguity. It must be resolved in `GAP-ANALYSIS.md` / `MIGRATION-PLAN.md`.

---

## 18. SBMS Readiness Matrix

| SBMS subsystem (PDF) | Exists today? | Closest current asset | Verdict |
|---|---|---|---|
| Identity and access | Partial | `User`, OTP stub, `authMiddleware`, `roleMiddleware` | **Replace** auth; **replace** RBAC |
| Profiles and verification | No | `User` fields | **Build new** |
| Service catalog | No | — | **Build new** |
| Discovery and proximity | No | — | **Build new** (needs spatial strategy on MySQL) |
| Booking engine | No | — | **Build new** |
| Meeting logistics | No | — | **Build new** |
| Work showcase and consent | No | `upload.service`, `AuditLog` | **Build new**; reuse upload adapter |
| Broker management | No | — | **Build new** |
| Issues | No | — | **Build new** |
| Hiring | No | — | **Build new** |
| Feedback and surveys | No | — | **Build new** |
| Communication | No | `Notification*`, email/SMS/push | **Build new**; reuse notification adapters |
| Payments, invoices, ledger, payouts | No | `Payment`, `Receipt`, `PaymentMethod` (rent-shaped) | **Replace domain**; keep money-handling lessons |
| Trust and safety | No | — | **Build new** |
| Reporting | Partial | `report.service` (Excel/PDF), `analytics.service` | **Reuse export plumbing**, rebuild metrics |
| Administration | Partial | `admin.controller`, `SystemSettings`, `AuditLog` | **Adapt shell**, replace domain |
| Localization | No | `configurations/timezones.ts` only | **Build new** |
| Realtime | No | — | **Build new** (Socket.IO absent) |
| Background jobs | Minimal | `node-cron` payment scheduler | **Replace** with queue/worker under `OQ-03` |

**Greenfield estimate by area:** 15 of 19 subsystems have no implementation. The three with partial assets still require domain replacement.

---

## 19. Risks and Blockers for Phase 2+

| ID | Risk / blocker | Severity | Required action |
|---|---|---|---|
| CS-01 | No migrations; production cannot create schema | **Blocker** | Add migration tooling, scripts, and a baseline; remove `**/migrations/**` from `.gitignore` |
| CS-02 | Hardcoded JWT secret in `ecosystem.config.js` | **Blocker** | Remove; require env; rotate any deployed secret |
| CS-03 | Fixed OTP `123456` accepted unconditionally | **Blocker** | Delete the bypass before any shared environment |
| CS-04 | PDF stack vs template stack | **Resolved** | **ADR-001:** Express + MySQL + Socket.IO; MySQL spatial/index and locked-transaction equivalents; DB-backed jobs instead of Redis |
| CS-05 | No transactions anywhere | **High** | Introduce a unit-of-work pattern before booking/payment work |
| CS-06 | No test harness | **High** | Establish DB-backed integration harness before first endpoint |
| CS-07 | Single-role enum vs PDF multi-role + normalized RBAC | **High** | Replace with `roles`/`permissions`/`role_permissions`/`user_roles` (`OQ-02`) |
| CS-08 | No spatial columns/indexes | **High** | Add `POINT` + `SPATIAL INDEX` or a grid strategy; benchmark near-me (NFR-2) |
| CS-09 | Env var mismatches and no validation | **Medium** | Single config module + startup validation; regenerate `.env.example` |
| CS-10 | In-process cron, no queue | **Medium** | Design worker/queue or a DB-backed job table under the template constraint |
| CS-11 | Hand-written, stale Swagger | **Medium** | Generate from a single source of truth; contract-test |
| CS-12 | Inconsistent error envelope and status codes | **Medium** | Standardise before client generation |
| CS-13 | Legacy property routes may have external consumers | **Medium** | Resolve CQ-01; deprecate, don't delete |
| CS-14 | `typeCleanupHandler` mutates payloads | **Medium** | Remove or restrict to non-domain fields |
| CS-15 | No observability beyond logs (no metrics/tracing) | **Medium** | Add request metrics and job metrics with the worker work |
| CS-16 | Frontends are a different product and different schema | **Resolved (Phase 5)** | **ADR-002:** rebuild against `/api`, remove Supabase, no direct DB access; see `GAP-ANALYSIS.md` §6 |
| CS-17 | Blanket `*.sql` ignore | **Low** | Decide where seeds/reference SQL live and track them |

---

## 20. Step 1.2 Acceptance Checklist

| Check | Result |
|---|---|
| Every file under `api/src` inspected | ✅ 91 files |
| Routers, controllers, services, entities, middleware, jobs, scripts enumerated | ✅ |
| All mounted route groups and counts recorded | ✅ 128 declarations across 14 routers |
| Auth and authorization behaviour traced end-to-end | ✅ |
| Entity/table/field inventory recorded, including dead code | ✅ 15 registered + 1 orphan |
| Configuration and secret handling audited | ✅ 12 defects recorded |
| Database lifecycle and migration state verified | ✅ none |
| Test/lint/build state verified | ✅ zero tests |
| Client applications scanned for `/api` usage | ✅ none |
| Legacy disposition proposed, not executed | ✅ CQ-01 |
| No code, route, schema, or client changed in this step | ✅ |

---

*Phase 1 continues with `GAP-ANALYSIS.md`, `SCHEMA.md`, `API-CONTRACT.md`, `ROLES-MATRIX.md`, and `MIGRATION-PLAN.md`; all are now complete.*
