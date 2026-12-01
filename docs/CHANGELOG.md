# SBMS API Documentation Changelog

All Phase 1 design documents for the ServiceBook Management System backend.
This changelog tracks documentation only; application changes are tracked through
the `[SBMS][Phase N][step]` commit convention in the repository history.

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
