# Revision 2 Delta — Requirement Report-1

> **Source:** `ServiceBook Management(SBMS) Requirement Analysis and Design Report-1.pdf` (88 pages).
> **Supersedes:** the 93-page `Design Doc-3.pdf` baseline captured in `SBMS-REQUIREMENTS-EXTRACT-V1.md` and `ROLES-MATRIX-V1.md`.
> **Applied:** migration `0020-revision2-rbac-verification`, API scope flags, docs.

---

## 1. What Changed

| Area | Revision 1 | Revision 2 | Action |
|---|---|---|---|
| Roles | 7 | 4: client, provider, support_agent, administrator | Migration 0020; auth registration/switch validators |
| Permissions | 19 | 18 | Migration 0020; route permission keys |
| Grants | 69 | 42 | Migration 0020 |
| Client check-in | Not granted | `check_in_check_out` (own) | Migration 0020 |
| Provider consent decision | Not granted | `decide_withdraw_consent` (own bookings) | Migration 0020 |
| Broker/company | Active | Retired | Routes not mounted unless `SBMS_BROKER_ENABLED` / `SBMS_COMPANIES_ENABLED` |
| Payments/invoices/fees/payouts | Active | Out of scope | Routes not mounted unless `SBMS_PAYMENTS_ENABLED` |
| Hiring | Inside broker router | Own router | New `hiring.routes.ts`; always mounted |
| Categories | 5 generic | 4 PDF categories | Migration 0020 renames |
| Reviews | 1 rating | 4 dimensions | Migration 0020 adds columns and backfills |
| Issue states | 4 | 8 | Migration 0020 + service/validators |
| Issue priorities | 4 | 3 (`normal`, `high`, `urgent`) | Migration 0020 + service/validators |
| Report states | 4 | 4 (`new`, `in_review`, `resolved`, `dismissed`) | Migration 0020 + service |
| Report columns | target_type/target_id | subject_type/subject_id + outcome | Migration 0020 |
| Verification | `level_requested` only | `level_requested` + `level_granted`; `users.verification_level` | Migration 0020 |
| Legacy PM routes | Mounted | Frozen behind `LEGACY_PM_ENABLED` | `app.ts` |
| Meta endpoints | `/health` only | `/health`, `/ready`, `/openapi.json` | `app.ts` + bootstrap OpenAPI |

---

## 2. Requirement Counts

| Prefix | Revision 1 | Revision 2 defined | Notes |
|---|---|---|---|
| FREQ | 85 | 72 | FREQ-48…50 undefined but referenced; FREQ-76…83 dangling |
| NFR | 22 | 21 | |
| BR | 29 | 24 | BR-17 and BR-19 absent |
| UC | 30 | 27 | UC-03, UC-20, UC-23 referenced outside the table |
| S | 20 | 19 | S-18 absent |

The canonical list is in [`SBMS-REQUIREMENTS-EXTRACT.md`](./SBMS-REQUIREMENTS-EXTRACT.md).

---

## 3. Scope Decisions

### 3.1 Payments are out of scope

FREQ-61 and §1.8 say payment settlement, invoicing, receipts, platform fees, commissions and payouts are out of scope. Cash or an external service settles between the parties.

Consequences:

- `SbmsPaymentsRouter` is not mounted unless `SBMS_PAYMENTS_ENABLED=true`.
- No invoice, fee-rule, payout or ledger endpoint is part of the revision-2 contract.
- Existing tables and services remain in the repository as dormant code for a future release.
- Issue outcome `refund` is recorded as a decision only; no in-app refund is executed (OQ-R2-05).

### 3.2 Broker and company actors are retired

Table 2.4 has no broker or company actor. Table 3.31 has no broker or company row.

Consequences:

- `company_owner`, `company_staff` and `broker` receive no grants.
- Their role rows are deleted when unreferenced; otherwise left inert for audit.
- `SbmsCompaniesRouter` and `SbmsBrokerRouter` are opt-in only.
- Hiring is retained because §1.8 lists job posts, applications and agreements. It now lives in `SbmsHiringRouter`.

### 3.3 Four roles only

The active RBAC set is exactly the four actors of Table 2.4. The 42 grants are the exact translation of Table 3.31. See [`ROLES-MATRIX.md`](./ROLES-MATRIX.md).

---

## 4. Schema Changes (migration 0020)

| Table | Change |
|---|---|
| `verifications` | Add `level_granted TINYINT UNSIGNED NULL` |
| `users` | Add `verification_level TINYINT NOT NULL DEFAULT 0` |
| `categories` | Rename four active categories to Personal & Beauty, Home & Technical, Professional & Educational, Creative & Custom |
| `reviews` | Add `quality`, `punctuality`, `communication`, `value`; backfill from `rating` |
| `issues` | Add `outcome`; map statuses and priorities to revision-2 vocabulary; replace check constraints |
| `reports` | Add `subject_type`, `subject_id`, `outcome`; backfill subject from target; map statuses; replace check constraint |
| `platform_settings` | Add `in_app_payments_enabled=false` |

`down()` reverses every change, including restoring the 69-grant revision-1 matrix.

---

## 5. API Surface Changes

### 5.1 Added

| Endpoint | Notes |
|---|---|
| `GET /ready` | DB reachable and no pending migrations |
| `GET /openapi.json` | SBMS OpenAPI 3.1 document; enabled unless `API_DOCS_ENABLED=false` |
| `GET /api-docs` | Swagger UI for the same document |

### 5.2 Retired from the default mount

| Router | Flag |
|---|---|
| `SbmsPaymentsRouter` | `SBMS_PAYMENTS_ENABLED=false` |
| `SbmsBrokerRouter` | `SBMS_BROKER_ENABLED=false` |
| `SbmsCompaniesRouter` | `SBMS_COMPANIES_ENABLED=false` |
| All legacy PM routers | `LEGACY_PM_ENABLED=false` |

### 5.3 Moved

| Endpoint group | From | To |
|---|---|---|
| `/job-posts`, `/applications`, `/agreements` | `broker.routes.ts` | `hiring.routes.ts` |

### 5.4 Permission key renames

| Old | New |
|---|---|
| `verify_providers_brokers` | `verify_providers` |
| `configure_platform_fees` | `configure_platform` |
| `manage_broker_roster_quotes` | removed |

---

## 6. Code Changes

| File | Change |
|---|---|
| `src/migrations/20260101000020-revision2-rbac-verification.ts` | New revision-2 schema/RBAC migration |
| `src/configurations/env.config.ts` | Add `sbms.paymentsEnabled`, `sbms.brokerEnabled`, `sbms.companiesEnabled` |
| `src/app.ts` | Conditional mounts; `/ready`; `/openapi.json`; Swagger UI at `/api-docs` |
| `src/openapi/sbms-openapi.ts` | OpenAPI 3.1 document covering every mounted SBMS route |
| `src/routers/sbms/hiring.routes.ts` | Hiring split from broker |
| `src/routers/sbms/auth.routes.ts` | Registration only client/provider; switch only 4 roles |
| `src/services/sbms/auth.service.ts` | Remove broker role; MFA for provider/admin |
| `src/services/sbms/support.service.ts` | Revision-2 issue states/priorities |
| `src/routers/sbms/support.routes.ts` | Revision-2 validators |
| `src/services/sbms/trust.service.ts` | Revision-2 report states; subject/outcome writes |
| `src/routers/sbms/bookings.routes.ts` | Remove broker permission key |
| `src/routers/sbms/*.routes.ts` | Permission renames |

---

## 7. Documentation Changes

| File | Change |
|---|---|
| `SBMS-REQUIREMENTS-EXTRACT.md` | Replaced with revision-2 extraction |
| `SBMS-REQUIREMENTS-EXTRACT-V1.md` | Archived revision-1 extraction |
| `ROLES-MATRIX.md` | Replaced with 4 roles / 18 permissions / 42 grants |
| `ROLES-MATRIX-V1.md` | Archived revision-1 matrix |
| `SCHEMA.md` | Migration 0020, verification columns, revision-2 vocabulary |
| `API-CONTRACT.md` | Revision-2 scope, role counts, retired surfaces, meta endpoints |
| `CHANGELOG.md` | Revision-2 entry |
| `DECISIONS.md` | ADR-008 and ADR-009 |
| `REVISION-2-DELTA.md` | This file |

---

## 8. Open Questions

All revision-2 ambiguities and their conservative interpretations are recorded in [`SBMS-REQUIREMENTS-EXTRACT.md`](./SBMS-REQUIREMENTS-EXTRACT.md) §15 (OQ-R2-01…OQ-R2-10). Product-owner confirmation is still required for:

- The dangling FREQ-48…50 and FREQ-76…83 references.
- Whether hiring should expose a separate client/provider UI or remain API-only until the next design pass.
- Whether dormant payment tables should eventually be dropped or kept for a later in-app payment release.
- The exact "limited" support scope for verification and activity logs.
