# SBMS API Documentation Changelog

All Phase 1 design documents for the ServiceBook Management System backend.
This changelog tracks documentation only; application changes are tracked through
the `[SBMS][Phase N][step]` commit convention in the repository history.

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
