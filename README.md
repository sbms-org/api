# SBMS API

Backend for the ServiceBook Management System, revision 2. Express 5,
TypeScript, TypeORM and MySQL/TiDB. All client surfaces use `/api/v1`.

The legacy property-management API has been removed (ADR-004). Only the SBMS
routes remain; see [docs/API-CONTRACT.md](docs/API-CONTRACT.md) for the contract
of record and [docs/ROLES-MATRIX.md](docs/ROLES-MATRIX.md) for the 4-role /
18-permission / 42-grant matrix.

## Requirements

- Node.js 20+ (production currently runs Node 24)
- MySQL 8.0.17+ or TiDB
- npm or pnpm

## Setup

```bash
cp .env.example .env        # fill in DB_*, JWT_SECRET, MFA_ENCRYPTION_KEY
npm install                  # or: pnpm install --frozen-lockfile
npm run db:migrate           # apply the versioned migrations
npm run db:seed              # reference data (idempotent)
npm run dev                  # http://localhost:4242
```

`JWT_SECRET` and `MFA_ENCRYPTION_KEY` must be real random values; `.env` is
gitignored and is never committed. Optional integrations: Cloudinary for media,
MapTiler for client maps, and an SMTP/SMS gateway for OTP delivery. Without an
OTP gateway, registration creates an OTP challenge but delivery is disabled.

### TLS to a managed database

When `DB_SSL=true`, the API uses the system trust store by default. To pin a CA
bundle use either:

- `DB_CA_PEM` — inline PEM (recommended on Render/containers/CI), or
- `DB_CA_PATH` — a path that exists on the host.

A missing `DB_CA_PATH` is logged without the path and falls back to the system
trust store instead of crashing the process.

### Deployed clients (Render API)

Mobile, web and admin default to the Render API
`https://api-l6yn.onrender.com/api/v1`. Because deployed web/admin clients are a
different origin from the API:

- add every deployed client origin to `CORS_ORIGINS` (comma-separated, no
  wildcard); and
- the `sbms_refresh` cookie is issued with `SameSite=None; Secure` in
  production, so the API must be served over HTTPS. Local development keeps
  `SameSite=Lax` on HTTP.

## Scripts

| Script | Purpose |
|---|---|
| `npm run dev` | Watch mode with nodemon + tsx |
| `npm run build` | Compile TypeScript to `dist/` |
| `npm run start:prod` | Run the compiled server |
| `npm run lint` | ESLint over `src/` |
| `npm test` | Jest (automated suite is deferred until the system is finalised) |
| `npm run test:auth` | Node test runner for the SBMS auth slice |
| `npm run db:migrate` | Apply migrations (the only schema authority) |
| `npm run db:revert` | Revert the last migration |
| `npm run db:revert:all` | Revert every applied migration |
| `npm run db:seed` | Seed reference data |
| `npm run db:bootstrap-admin` | Create the first administrator from env values |
| `npm run db:privileges` | Print the DBA grant SQL for the runtime user |

## Route groups

| Prefix | Area |
|---|---|
| `/api/v1/auth` | registration, OTP, login, MFA, refresh, sessions, role switch |
| `/api/v1/config` | public client configuration (maps) |
| `/api/v1/categories`, `/services` | catalogue |
| `/api/v1/providers` | discovery, profiles, areas, hours, verification |
| `/api/v1/bookings` | booking lifecycle, offers, check-in, reviews |
| `/api/v1/work-posts` | showcase feed, consent, engagement |
| `/api/v1/issues`, `/reviews`, `/reports` | support and trust |
| `/api/v1/job-posts`, `/applications`, `/agreements` | hiring |
| `/api/v1/conversations`, `/notifications` | communication |
| `/api/v1/uploads` | upload sessions and direct upload |
| `/api/v1/admin` | verification, moderation, reports, settings, activity |

`GET /health` and `GET /ready` are outside `/api/v1`. `/ready` reports database
connectivity and pending migrations.

## API documentation

- **Swagger UI:** <http://localhost:4242/api-docs>
- **OpenAPI 3.1 document:** <http://localhost:4242/openapi.json>

Both are served from `src/openapi/sbms-openapi.ts`, which describes the routes
actually mounted by the SBMS routers. Public operations override the global
bearer requirement, and the UI keeps an authorized token across reloads. Set
`API_DOCS_ENABLED=false` to hide both endpoints.

Payment, broker and company routers remain implemented but are mounted only when
`SBMS_PAYMENTS_ENABLED`, `SBMS_BROKER_ENABLED` or `SBMS_COMPANIES_ENABLED` is
explicitly true; they are not part of the revision-2 contract.

## Documentation

- [API contract](docs/API-CONTRACT.md)
- [Roles and permissions](docs/ROLES-MATRIX.md)
- [Schema](docs/SCHEMA.md)
- [Decisions (ADRs)](docs/DECISIONS.md)
- [Revision-2 delta](docs/REVISION-2-DELTA.md)
