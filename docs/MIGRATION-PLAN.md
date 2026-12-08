# SBMS Migration Plan

> **Status:** Phase 1, Step 1.7 deliverable.
> **Sources:** [`SCHEMA.md`](./SCHEMA.md) §20–§21; [`ROLES-MATRIX.md`](./ROLES-MATRIX.md) §10; [`API-CONTRACT.md`](./API-CONTRACT.md); [`GAP-ANALYSIS.md`](./GAP-ANALYSIS.md) §5–§8; [`DECISIONS.md`](./DECISIONS.md) ADR-004, ADR-006, ADR-007; [`CURRENT-STATE.md`](./CURRENT-STATE.md) CS-01…CS-17.
> **Purpose:** the executable plan for Phase 2: environment preparation, the thirteen versioned migrations, reference-data seeding, rollback proof, legacy cutover, and the Supabase removal boundary.
> **No code, migration, database, or client is changed by this step.** This document is the authority that Phase 2 implementation follows.
>
> **Revision-2 update (2026-12-04):** the revised 88-page Requirement Analysis and Design Report-1.pdf supersedes the 93-page baseline. The active matrix is now **4 roles / 18 permissions / 42 grants** (ADR-008) and payment, broker and company surfaces are out of scope or dormant (ADR-009). Historical figures below (7 roles, 19 permissions, 69 grants, 85 FRs) describe the revision-1 plan; the current seed and deltas are in [`REVISION-2-DELTA.md`](./REVISION-2-DELTA.md) and migration `0020`.
>
> **Update 2026-12-08:** the property-management API has been removed (ADR-004); the `LEGACY_PM_ENABLED` cutover step is historical.

---

## 1. Decisions and Boundaries

| Topic | Decision | Source |
|---|---|---|
| Target database | A **new** MySQL schema, default name `sbms`, `utf8mb4` / `utf8mb4_0900_ai_ci`, InnoDB only | ADR-006 |
| Legacy database | The property-management database is untouched and remains read-only for the legacy deployment | ADR-006 |
| Schema authority | Versioned TypeORM migrations only; `synchronize` is `false` in every environment | ADR-007 |
| Data migration | No automatic import from the legacy schema and no automatic import from Supabase | ADR-006 |
| Legacy API | Frozen behind `LEGACY_PM_ENABLED=false`; not deleted in Phase 2 | ADR-004 |
| Supabase | Removed per client domain in Phase 5, only after the replacement endpoints are tested | ADR-002 |
| Roles | 7 PDF roles, 19 permissions, 69 role-permission-scope grants | ADR-003, ROLES-MATRIX §10 |
| Money | `BIGINT` minor units (ETB cents); rates in basis points | ADR-005 |
| Time | UTC `DATETIME(3)` in storage; `Africa/Addis_Ababa` for display and local-day reports | SCHEMA §1.2 |
| Scope | 84 tables in 13 migrations; no demo/business data in migrations | SCHEMA §2, §20 |
| Rollback | Every migration has a tested `down`; production rollback is restore-or-forward-fix, never a destructive down on live data | This document §8 |

### 1.1 What this plan deliberately does not do

- It does not create a baseline from the legacy property schema. The two models share generic names (`user`, `payment`, `tenant`, `notification_preferences`) but not semantics; a baseline would make rollback ambiguous (ADR-006).
- It does not seed users, providers, companies, bookings, payments, posts, or messages. The only non-reference row is the one-time bootstrap administrator created by an operator command (§6.8).
- It does not invent a platform fee rate, commission rate, cancellation fee, or payout approver. Those remain administrator decisions or open questions.
- It does not preserve the legacy `users.role` values automatically. The mapping in ROLES-MATRIX §2.2 applies only if a separate legacy-identity import is explicitly commissioned (§9.5).
- It does not delete Supabase or legacy code. Phase 5 performs client removal; ADR-004 controls legacy deletion.

---

## 2. Target Environment

### 2.1 MySQL

| Item | Requirement |
|---|---|
| Product | **MySQL 8.0.17 or newer** (8.0 LTS and 8.4 LTS are the supported CI matrix). MariaDB is not supported. |
| Storage engine | InnoDB for every table |
| Character set | `utf8mb4` at server, database, table, and text-column level |
| Collation | `utf8mb4_0900_ai_ci` for human text; `ascii_bin` on every `CHAR(36)` identifier |
| Time zone | Server and session `+00:00`; the application sets `timezone='Z'` on every connection |
| SQL mode | `STRICT_TRANS_TABLES,NO_ZERO_DATE,NO_ZERO_IN_DATE,ERROR_FOR_DIVISION_BY_ZERO,NO_ENGINE_SUBSTITUTION` |
| Lower-case names | `lower_case_table_names=0` (Linux default). Table names are already `snake_case`. |
| Packet size | `max_allowed_packet` at least 64 MB for media metadata and JSON payloads |
| Lock waits | `innodb_lock_wait_timeout=10` for request transactions; migration sessions may raise it explicitly |
| Coordinates | Decimal latitude/longitude with B-tree bounding-box indexes; GeoJSON for provider polygon areas |

The deployment target may be MySQL 8 or a tested MySQL-compatible managed engine. The compatibility baseline is enforced checks, `SKIP LOCKED`, generated columns where supported, and the declared collation. The TiDB-specific path is verified separately; unsupported features must use the documented fallback rather than silently dropping behavior.

### 2.2 Runtime

| Item | Requirement |
|---|---|
| Node.js | 20 or 22 LTS (the repository already uses TypeScript and `ts-node`) |
| Package manager | `pnpm` with the committed `pnpm-lock.yaml`; CI uses `--frozen-lockfile` |
| Driver | `mysql2` (present) |
| ORM | TypeORM 0.3 (present) |
| Process model | API process and worker process are separate later; migrations run in neither, only from the CLI |
| Clock | Process `TZ=UTC`; all date arithmetic in UTC; display timezone is a configuration value |

### 2.3 Database users and privileges

Three roles are required. Passwords are generated per environment and stored in the secret manager; none is committed.

| User | Purpose | Privileges |
|---|---|---|
| `sbms_owner` | Schema owner, migration runner, trigger creator on MySQL | `ALL` on `sbms.*`, including `CREATE`, `ALTER`, `DROP`, `INDEX`, `REFERENCES`, `TRIGGER`, and `GRANT OPTION` only if the DBA delegates user creation |
| `sbms_migrator` | Optional least-privilege migration account | DDL and DML on `sbms.*`; no `GRANT OPTION`; used by the deployment job. MySQL trigger privileges are needed for `0012`; TiDB skips trigger creation. |
| `sbms_app` | Runtime API and worker | `SELECT`, `INSERT` on every table; `UPDATE`, `DELETE` only on tables that are not append-only; no DDL, no `GRANT` |
| `sbms_backup` | Backup/restore and archive job | `SELECT`, `LOCK TABLES`, `SHOW VIEW`, `EVENT`, `TRIGGER` as required by the backup tool; no application writes |

The append-only tables are `consent_records`, `booking_status_history`, `ledger_entries`, `activity_events`, and `moderation_actions` (SCHEMA §17). The runtime user must not hold `UPDATE` or `DELETE` on them.

**Privilege script, not a migration.** The DBA runs `npm run db:privileges`, which prints SQL from `src/db/privileges.ts`: it grants `SELECT, INSERT` on all tables and `UPDATE, DELETE` per non-protected table. Re-run it after any migration adding a table. The app user must not have broad `UPDATE`/`DELETE` grants. Migration `0012` creates trigger defence in depth on MySQL; TiDB does not support triggers, so the grants are its enforcement mechanism. Keeping `GRANT` out of migrations avoids embedding credentials and avoids requiring `GRANT OPTION` in the migration account.

Verification (must return zero rows):

```sql
SELECT table_name, privilege_type
FROM information_schema.table_privileges
WHERE grantee = "'sbms_app'@'%'"
  AND table_name IN ('consent_records','booking_status_history',
                     'ledger_entries','activity_events','moderation_actions')
  AND privilege_type IN ('UPDATE','DELETE');

SELECT privilege_type
FROM information_schema.schema_privileges
WHERE grantee = "'sbms_app'@'%'"
  AND table_schema = 'sbms'
  AND privilege_type IN ('UPDATE','DELETE');   -- must be absent at schema level
```

### 2.4 Configuration contract

The current repository has three inconsistent names for the same database (`DB_*` in `.env.example`, `MYSQL_*` in `db.config.ts`, and `MYSQL_NAME` in `ecosystem.config.js`). Phase 2 introduces one canonical set and one compatibility shim.

| Canonical variable | Required | Default | Notes |
|---|---|---|---|
| `NODE_ENV` | yes | none | `development`, `test`, `staging`, `production` |
| `PORT` | no | `4242` | API listener |
| `API_BASE` | yes | `/api/v1` | Must match the contract |
| `DB_HOST` | yes | none | |
| `DB_PORT` | no | `3306` | |
| `DB_USER` | yes | none | Runtime user is not the owner |
| `DB_PASSWORD` | yes | none | Secret manager only |
| `DB_NAME` | yes | none | Default `sbms`; never the legacy database |
| `DB_SSL` | no | `false` | TLS for managed MySQL |
| `DB_POOL_SIZE` | no | `10` | API pool; worker has its own |
| `JWT_SECRET` | yes | none | At least 32 random bytes; no committed default |
| `JWT_ISSUER` | no | `https://api.servicebook.example` | |
| `JWT_AUDIENCE` | no | `servicebook-clients` | |
| `CORS_ORIGINS` | yes | none | Comma-separated allow-list; no `*` with credentials |
| `DEFAULT_TIMEZONE` | no | `Africa/Addis_Ababa` | Display only; storage is UTC |
| `LEGACY_PM_ENABLED` | no | `false` | `false` for every SBMS deployment |
| `LOG_LEVEL` | no | `info` | |
| `STORAGE_DRIVER` | yes in Phase 2+ | none | `local` or `s3`; no public bucket |
| `STORAGE_BUCKET` / `STORAGE_REGION` / `STORAGE_KEY` / `STORAGE_SECRET` | per driver | none | Secrets only |
| `SMS_*`, `SMTP_*`, `PAYMENT_*` | per integration | none | Sandbox values in staging; never committed |

Compatibility for one release: if a canonical `DB_*` value is absent, read `MYSQL_HOST`, `MYSQL_PORT`, `MYSQL_USER`, `MYSQL_PASS`, `MYSQL_DB`, then `MYSQL_NAME`. Log a deprecation warning once at boot. Remove the aliases when the legacy deployment is retired.

Validation rules:

- Fail fast on a missing required value; never fall back to a development default for a secret.
- Reject `DB_NAME` equal to the legacy database name, and reject `DB_NAME` matching `pms`/`property` in production.
- Reject `JWT_SECRET` shorter than 32 characters or equal to a known placeholder (`your_jwt_secret_key_here`, the old committed value).
- Reject `LEGACY_PM_ENABLED=true` when `NODE_ENV=production` for an SBMS deployment.
- Parse booleans as `true`/`false` only; reject `1`/`0` silently changing meaning.
- Parse `CORS_ORIGINS` into an explicit list and reject a wildcard when credentials are enabled.

### 2.5 Secrets and removals before the first migration

| Item | Action | Reason |
|---|---|---|
| `ecosystem.config.js` `JWT_SECRET` | **Remove**; load from the environment/secret manager; rotate the exposed value | CS-02 |
| `ecosystem.config.js` `DB_PORT: '27017'` | Correct to `3306`; replace `DB_*`/`MYSQL_*` mixture with the canonical names | Deployment bug |
| OTP `123456` bypass | **Remove**; real OTP generation, hashing, expiry, attempt limits | CS-03 |
| `DB_SYNCHRONIZE` | **Remove**; `synchronize` is always `false` | ADR-007 |
| `.env.example` | Regenerate from §2.4 with placeholders only | CS-09 |
| `.gitignore` `*.sql` | Remove the blanket ignore, or allow `db/**/*.sql` and `docs/**/*.sql` | I-01 |
| `.gitignore` `**/migrations/**` | **Remove**; migrations are reviewed source | I-01 |
| Committed database passwords | None found; keep it that way; scan the history before publishing | Security |

A secret scan is part of CI (`gitleaks` or equivalent) and must fail on a committed private key, JWT secret, database password, Cloudinary secret, or payment key.

---

## 3. Migration Architecture

### 3.1 Files and naming

TypeORM sorts migrations by the timestamp suffix of the class name. The repository keeps the logical IDs from SCHEMA §20 and maps them to 13-digit timestamps:

| Logical ID | Filename | Class name |
|---|---|---|
| `0001` | `1796083201000_foundation.ts` | `Foundation1796083201000` |
| `0002` | `1796083202000_organizations_catalog.ts` | `OrganizationsCatalog1796083202000` |
| `0003` | `1796083203000_places_discovery.ts` | `PlacesDiscovery1796083203000` |
| `0004` | `1796083204000_booking_core.ts` | `BookingCore1796083204000` |
| `0005` | `1796083205000_showcase.ts` | `Showcase1796083205000` |
| `0006` | `1796083206000_feedback_support.ts` | `FeedbackSupport1796083206000` |
| `0007` | `1796083207000_trust_safety.ts` | `TrustSafety1796083207000` |
| `0008` | `1796083208000_broker_hiring.ts` | `BrokerHiring1796083208000` |
| `0009` | `1796083209000_money.ts` | `Money1796083209000` |
| `0010` | `1796083210000_communication.ts` | `Communication1796083210000` |
| `0011` | `1796083211000_platform_ops.ts` | `PlatformOps1796083211000` |
| `0012` | `1796083212000_append_only_guards.ts` | `AppendOnlyGuards1796083212000` |
| `0013` | `1796083213000_seeds.ts` | `Seeds1796083213000` |

Rules:

- One logical change per file. Never combine two domains because “it is faster”.
- The class must end with the same 13-digit timestamp as the filename.
- The timestamp is fixed at creation. Never rename or reuse it.
- Once a migration has run in staging or production it is **immutable**. A fix is a new `0014+` migration.
- The `down` method is written at the same time as `up`, not later.
- Every migration imports only `QueryRunner` and, for `0013`, the shared seed module. It does not import controllers, services, or entities that could change under it.

### 3.2 DataSource split

The application and the CLI must not share a startup path. Two files:

| File | Used by | Behaviour |
|---|---|---|
| `src/configurations/db.config.ts` | API/worker | Creates the pooled `DataSource`; `synchronize:false`; `migrationsRun:false`; `migrations` loaded only for `showMigrations()`; never creates schema |
| `src/configurations/typeorm.cli.ts` | `typeorm` CLI and deployment scripts | Loads validated env, exposes a single `DataSource` for `migration:run`, `migration:revert`, `migration:show`; no Express, no Socket.IO, no cron |

Required options on both:

```ts
{
  type: 'mysql',
  synchronize: false,
  migrationsRun: false,
  migrationsTableName: 'migrations',
  charset: 'utf8mb4',
  timezone: 'Z',
  extra: {
    supportBigNumbers: true,
    bigNumberStrings: true,   // BIGINT money never passes through a JS float
    decimalNumbers: false,    // DECIMAL lat/lng stays exact; convert explicitly
    connectionLimit: Number(process.env.DB_POOL_SIZE) || 10,
    timezone: 'Z'
  }
}
```

The API's readiness check calls `dataSource.showMigrations()` and fails readiness when a migration is pending. It never runs migrations automatically. This is the operational expression of ADR-007.

### 3.3 Execution rules

| Rule | Reason |
|---|---|
| Use raw SQL for DDL in migrations, with TypeORM entities mapping the result | Exact types, check names, generated columns, partitions, and index names are not reliably preserved by the schema builder. Migrations are the authority; entities are a mapping. |
| Use `queryRunner.query()` with parameter placeholders for any DML | Avoids injection and keeps seed values explicit |
| `migrationsTransactionMode: 'each'` | DML seeds roll back cleanly; DDL is implicitly committed by MySQL, so the plan does not pretend DDL is transactional |
| Keep each migration small enough to repair by hand | MySQL DDL cannot be rolled back; a partially applied migration is diagnosed from `SHOW CREATE TABLE` and completed or dropped |
| Use explicit constraint and index names | Predictable diffs and a stable verification script |
| Do not use `IF NOT EXISTS` for initial `CREATE TABLE` | A second run should fail loudly, not hide drift. Seeds use idempotent upserts instead. |
| Do not `DROP` a legacy table or a column the deployed app still reads | Expand/contract; ADR-007 |
| Do not run `GRANT`/`REVOKE` in a migration | Privileges are an environment action (§2.3) |
| Do not branch on `NODE_ENV` inside a migration | The same schema must be produced everywhere |
| Never edit an executed migration | Add `0014+` |

### 3.4 DDL conventions

- `ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci` on every table.
- Every UUID column: `CHAR(36) CHARACTER SET ascii COLLATE ascii_bin`.
- Every timestamp: `DATETIME(3)`; defaults `CURRENT_TIMESTAMP(3)`; `ON UPDATE` only on mutable current-state tables, never on append-only tables.
- Every state column: `VARCHAR(n)` plus a named `CHECK`; no native `ENUM` except the fixed three-mode `SET` on `services.modes_allowed`.
- Every money column: `BIGINT` with a `_minor` suffix; every rate: `INT` with `_bps`; no `DECIMAL`/`DOUBLE`/`FLOAT` money.
- Every FK: same type and collation as the parent PK; named `fk_<table>_<column>`; indexed.
- Generated columns are documented: `bookings.active_hold`, `bookings.total_minor`, and `location_shares.active_key`. `user_roles.scope_key` is materialized by role-grant writes and checked against `company_id`.
- Geographic coordinates use decimal latitude/longitude with ordinary indexes; provider polygon areas use GeoJSON and bounding boxes.
- No table comments are used as documentation; the schema doc is the document of record.

---

## 4. Migration Sequence

### 4.1 Summary

| ID | Migration | Tables | Depends on | Main risk |
|---|---|---:|---|---|
| `0001` | `foundation` | 10 | none | `companies` must precede `user_roles`; a circular `companies ↔ users` order |
| `0002` | `organizations_catalog` | 14 | 0001 | provider/category/service FK order |
| `0003` | `places_discovery` | 3 | 0001, 0002 | coordinate indexes |
| `0004` | `booking_core` | 10 | 0001–0003 | circular `bookings.offer_id`; overlap index and generated `active_hold` |
| `0005` | `showcase` | 5 | 0004 | circular `bookings.source_post_id` |
| `0006` | `feedback_support` | 5 | 0004, 0005 | report/issue polymorphic links |
| `0007` | `trust_safety` | 6 | 0001, 0004 | no destructive user delete |
| `0008` | `broker_hiring` | 5 | 0001–0004 | `broker_requests` before/after `bookings` |
| `0009` | `money` | 6 | 0004 | `payouts` must precede `ledger_entries` |
| `0010` | `communication` | 7 | 0004, 0006 | conversation participants and message privacy |
| `0011` | `platform_ops` | 13 | all prior | activity retention and sentinel rows |
| `0012` | `append_only_guards` | 0 | 0005, 0006, 0009, 0011 | MySQL trigger owner; TiDB app grants |
| `0013` | `seeds` | 0 | 0001–0012 | idempotency and exact 69-row RBAC diff |
| | **Total** | **84** | | |

Each migration is applied in ascending order. `down` runs in the exact reverse order, and within a migration in reverse dependency order.

### 4.2 `0001_foundation` — 10 tables

Creates: `roles`, `permissions`, `role_permissions`, `users`, `companies`, `user_roles`, `sessions`, `otp_codes`, `user_mfa`, `user_devices`.

Order inside the migration:

1. `roles` and `permissions` (no dependencies).
2. `role_permissions` (FK to both).
3. `users` (FK to `roles.preferred_role_id`).
4. `companies` (FK to `users.owner_id`).
5. `user_roles` (FK to `users`, `roles`, and `companies`; `scope_key` materialized by grant writes).
6. `sessions`, `otp_codes`, `user_mfa`, `user_devices` (FK to `users`; sessions also to `roles`).

Correction from the earlier ordering: `companies` is part of `0001`, not `0002`, because `user_roles.company_id` references it. `company_members` remains in `0002`.

Key constraints:

- `users`: `CHECK (phone IS NOT NULL OR email IS NOT NULL)`; unique phone/email; status `CHECK` includes `pending`, `active`, `locked`, `suspended`, `banned`, `deactivated`.
- `role_permissions`: PK `(role_id, permission_id)`; `scope CHECK IN ('own','team','assigned','for_client','any','limited')`.
- `user_roles`: unique `(user_id, role_id, scope_key)`; `scope_key = COALESCE(company_id, '')` is maintained by every grant writer and checked by a constraint.
- `sessions`: unique `refresh_token_hash`; self-FK `rotated_from`.

Down: devices → MFA → OTP → sessions → `user_roles` → `companies` → `users` → `role_permissions` → `permissions` → `roles`.

Verify: 10 tables, `users` has the phone/email check, `user_roles` has the expected scope-key check, `role_permissions` rejects an invalid scope.

### 4.3 `0002_organizations_catalog` — 14 tables

Creates: `company_members`, `categories`, `provider_profiles`, `provider_skills`, `service_areas`, `provider_working_hours`, `schedule_exceptions`, `services`, `service_media`, `service_travel_bands`, `service_packages`, `service_addons`, `verifications`, `provider_badges`.

Order inside the migration:

1. `categories` (self-FK `parent_id`) and `company_members`.
2. `provider_profiles` (users, companies, categories).
3. `provider_skills`, `service_areas`, `provider_working_hours`, `schedule_exceptions`.
4. `services` (provider, category), then `service_media`, `service_travel_bands`, `service_packages`, `service_addons`.
5. `verifications`, `provider_badges`.

Key constraints:

- `companies` is already in `0001`; do not recreate it.
- `company_members`: `UNIQUE (company_id, user_id)`; `member_role CHECK IN ('owner','manager','staff')`; `status CHECK IN ('invited','active','removed')`.
- `provider_profiles.home_lat/home_lng`; `idx_provider_geo (home_lat, home_lng)`; `idx_provider_rank (is_public, accepting_bookings, rating_avg)`.
- `service_areas.center_lat/center_lng`, `boundary_geojson JSON`; polygon candidates are prefiltered by bbox and checked in the service layer.
- `services.modes_allowed SET('provider_comes','client_goes','third_location') NOT NULL`; `CHECK (modes_allowed <> 0)`.
- `FULLTEXT ft_services (title, description)`.

Down: badges → verifications → addons → packages → travel bands → media → services → schedule exceptions → working hours → service areas → skills → profiles → categories → company members.

Verify: 14 tables, provider coordinate index exists, `services` has the modes check, and polygon areas have GeoJSON plus bbox fields.

### 4.4 `0003_places_discovery` — 3 tables

Creates: `saved_places`, `meeting_places`, `provider_follows`.

Key constraints:

- `saved_places` has `lat`/`lng` and `idx_saved_geo`.
- `meeting_places` has `lat`/`lng` and `idx_meeting_geo`, plus `idx_meeting_active`.
- `provider_follows`: unique `(user_id, provider_id)`; `is_favorite` independent of follow.

Down: follows → meeting places → saved places.

Verify: `idx_saved_geo` and `idx_meeting_geo` exist; valid latitude/longitude rows insert and indexed bounding-box filters return the expected candidates.

### 4.5 `0004_booking_core` — 10 tables

Creates: `scheduling_locks`, `bookings`, `booking_offers`, `booking_status_history`, `third_location_proposals`, `recurring_bookings`, `waiting_list_entries`, `availability_slots`, `check_ins`, `location_shares`.

Order inside the migration:

1. `scheduling_locks` (one row per person; FK to users).
2. `bookings` **without** `offer_id` and `source_post_id` FKs (columns present, nullable, indexed).
3. `booking_offers` (FK to bookings/users), then `ALTER TABLE bookings ADD CONSTRAINT fk_bookings_offer`.
4. `booking_status_history`, `third_location_proposals`.
5. `recurring_bookings`, `waiting_list_entries`.
6. `availability_slots` (FK to provider_profiles and bookings), `check_ins`, `location_shares`.

Key constraints:

- `bookings.total_minor` generated `price_minor + travel_fee_minor` STORED.
- `bookings.active_hold` generated from the hold states in `OQ-10`.
- `idx_bookings_overlap (scheduling_resource_id, active_hold, blocked_from, blocked_until)`.
- Booking coordinates are nullable for remote services and stored as `lat`/`lng`; `idx_bookings_lat_lng (lat, lng)` supports coarse geographic filtering.
- `CHECK (ends_at > starts_at)`, `CHECK (blocked_until > blocked_from)`, `CHECK (is_remote = 1 OR location IS NOT NULL)`.
- `UNIQUE (client_id, idempotency_key)`.

Down: drop `fk_bookings_offer` → location shares → check-ins → availability slots → waiting list → recurring → third-location proposals → status history → offers → bookings → scheduling locks.

Verify: 10 tables, `fk_bookings_offer` exists, `active_hold` and `total_minor` are `STORED GENERATED`, `EXPLAIN` on the overlap query uses `idx_bookings_overlap`, an overlapping booking insert is prevented by the application protocol test (not by a database exclusion constraint, which MySQL lacks).

### 4.6 `0005_showcase` — 5 tables

Creates: `work_posts`, `work_post_media`, `consent_records`, `post_engagements`, `moderation_actions`.

Order inside the migration:

1. `work_posts` (FK to provider_profiles, companies, bookings, services). `booking_id` is the forward link and is allowed now because `bookings` exists.
2. `work_post_media`, `consent_records`, `post_engagements`, `moderation_actions`.
3. `ALTER TABLE bookings ADD CONSTRAINT fk_bookings_source_post` after `work_posts` exists.

Key constraints:

- `work_posts.status` includes `draft`, `consent_requested`, `consent_granted`, `checking`, `published`, `flagged`, `hidden`, `consent_declined`, `consent_revoked`, `removed`.
- `work_posts.media_version` starts at 1; a media change increments it and invalidates prior consent.
- `consent_records` has no `updated_at`; `supersedes_id` is unique; decisions include `pending`, `granted`, `limited`, `declined`, `revoked`, `expired`; method is `in_app` or `qr`.
- `moderation_actions` is append-only and has no `updated_at`.
- `FULLTEXT ft_posts (caption)`.

Down: drop `fk_bookings_source_post` → moderation actions → engagements → consent records → media → work posts.

Verify: 5 tables, `fk_bookings_source_post` exists, and `consent_records` has no `updated_at`. Migration 0012 adds MySQL trigger defense; TiDB uses app-user grants.

### 4.7 `0006_feedback_support` — 5 tables

Creates: `reviews`, `issues`, `issue_messages`, `reports`, `kb_articles`.

Key constraints:

- `reviews`: unique `(booking_id, author_id)`; ratings 1…5; only completed/settled bookings and a 14-day window are enforced by the service.
- `issues.status` and `reports.status` follow the state machines in SCHEMA §8; `issues.due_at` drives the SLA job.
- `reports` covers user, listing, review, post, comment, and consent-withdrawal reports; it is not a support ticket.
- `issue_messages` is thread-scoped and cascades with the issue.

Down: KB → reports → issue messages → issues → reviews.

Verify: 5 tables, unique review constraint, issue due date index.

### 4.8 `0007_trust_safety` — 6 tables

Creates: `trusted_contacts`, `sos_events`, `user_blocks`, `risk_flags`, `user_suspensions`, `blacklist_entries`.

Key constraints:

- `user_blocks`: unique `(blocker_id, blocked_id)`; a self-block is rejected.
- `sos_events` may link a booking and a user; location is private.
- `risk_flags` is append-only evidence; `user_suspensions` and `blacklist_entries` are administrator actions and are audited.

Down: blacklist → suspensions → risk flags → blocks → SOS → trusted contacts.

Verify: 6 tables, no public read path is created by the schema.

### 4.9 `0008_broker_hiring` — 5 tables

Creates: `broker_links`, `broker_requests`, `job_posts`, `applications`, `agreements`.

Key constraints:

- `broker_links`: unique `(broker_id, provider_id)`; commission rate 0…10000 bps; status `invited`, `active`, `paused`, `ended`; commission is snapshotted into the booking at confirmation.
- `broker_requests`: `client_id`, `broker_id`, optional `category_id`, optional `service_id`, optional `booking_id`; status `requested`, `accepted`, `suggested`, `quoted`, `booked`, `declined`, `cancelled`, `expired`; `UNIQUE (booking_id)`; index `(broker_id, status, created_at)`, `(client_id, created_at)`, `(status, desired_from)`.
- `for_client` authority is **not** a schema grant; it is evaluated from `broker_requests` while accepted/suggested/quoted, or `bookings.broker_id`.
- `job_posts`, `applications`, `agreements` follow the minimal hiring states in SCHEMA §10.2.

Down: agreements → applications → job posts → broker requests → broker links.

Verify: 5 tables, `broker_requests` exists and references `bookings`, the unique booking link is present.

### 4.10 `0009_money` — 6 tables

Creates: `fee_rules`, `payments`, `payment_webhook_events`, `invoices`, `payouts`, `ledger_entries`.

Order inside the migration:

1. `fee_rules` (no FK except creator).
2. `payments` (bookings, users), `payment_webhook_events`, `invoices`.
3. `payouts` (users).
4. `ledger_entries` **after** `payouts`; it may reference a payment, a booking, and a payout.

Key constraints:

- `payments.amount_minor > 0`; `refunded_minor <= amount_minor`; unique `(booking_id, idempotency_key)`; `gateway_ref` unique.
- `ledger_entries` is append-only; `entry_key` supplies idempotency for multiple partial refunds; no `updated_at`; no `DELETE`.
- `fee_rules`: `scope_type` in `global`, `category`, `provider`; rates 0…10000 bps; most specific active rule wins.
- Money is integer minor units only; the settlement split is computed in integer basis points and must sum exactly to `total_minor`.

Down: ledger entries → payouts → invoices → webhook events → payments → fee rules.

Verify: 6 tables, no money column is `DECIMAL`/`DOUBLE`, and `ledger_entries` has no `updated_at`. The app database user cannot update/delete it.

### 4.11 `0010_communication` — 7 tables

Creates: `conversations`, `conversation_participants`, `messages`, `contact_share_consents`, `notification_preferences`, `notifications`, `notification_templates`.

Key constraints:

- `conversation_participants`: unique `(conversation_id, user_id)`; a non-participant receives `404`.
- `messages` are thread-scoped and cascade with the conversation; attachments are private storage keys.
- `contact_share_consents` is append-only in effect: a new row supersedes the old grant; no phone number is exposed without an active row.
- `notification_preferences` has one row per user; `quiet_hours` is JSON with a timezone; critical OTP/SOS/safety bypass quiet hours.
- `notification_templates`: unique `(code, channel, locale)`; placeholders are validated at save time.

Down: templates → notifications → preferences → contact consents → messages → participants → conversations.

Verify: 7 tables, participant uniqueness, no public message read path.

### 4.12 `0011_platform_ops` — 13 tables

Creates: `activity_events`, `report_summaries`, `report_schedules`, `platform_settings`, `feature_flags`, `localization_strings`, `jobs`, `idempotency_keys`, `upload_sessions`, `surveys`, `survey_questions`, `survey_responses`, `survey_answers`.

Key constraints:

- `activity_events` is append-only, with `actor_id` FK to users, `occurred_at`, and indexes on entity, actor, and type. **v1 is non-partitioned** so the FK is valid; retention uses a monthly owner-run export to encrypted object storage followed by an owner-only delete, not an application delete. Native monthly partitioning or an archive table is a Phase 4 scale option and would add objects beyond the 84-table model; it is not part of the initial migration.
- `report_summaries` is a derived read model. Its `provider_id` uses the all-zero UUID for platform totals and its `category_id` uses the `uncategorized` sentinel; those two columns are **not** foreign keys. Referential correctness is enforced by the aggregation job. Its PK is `(day, provider_id, category_id, area)`.
- `platform_settings` is `setting_key` primary key with a JSON value; one row per configurable value.
- `feature_flags` does not contain `LEGACY_PM_ENABLED`; that flag is an environment decision because it controls route mounting.
- `jobs` uses `dedupe_key` unique, `status` in `queued/running/succeeded/failed/dead/cancelled`, `idx_jobs_claim (status, run_at, priority)`, `idx_jobs_reap (status, locked_until)`, and `SELECT … FOR UPDATE SKIP LOCKED`.
- `idempotency_keys` PK `(actor_id, scope, idem_key)`; a replay with the same request hash returns the stored response; a different hash returns `409`.
- `upload_sessions` stores private storage keys and completion state; no public URL is stored.

Down: answers → responses → questions → surveys → upload sessions → idempotency keys → jobs → localization → flags → settings → report schedules → report summaries → activity events.

Verify: 13 tables, `jobs` claim index, `report_summaries` sentinel columns have no FK, `activity_events` has no `updated_at`.

### 4.13 `0012_append_only_guards` — 0 tables

On MySQL, creates ten BEFORE UPDATE/DELETE triggers for `consent_records`, `booking_status_history`, `ledger_entries`, `activity_events`, and `moderation_actions`, each raising `SQLSTATE '45000'`. On TiDB, which does not support triggers, this migration checks the engine and records the migration without creating triggers; table-level app-user grants are the enforcement mechanism.

The runtime privilege restriction is generated by `npm run db:privileges` (§2.3), not by this migration.

Down: drop the ten triggers in reverse name order on MySQL; no-op on TiDB.

Verify: on MySQL, `information_schema.triggers` returns 10 rows and owner updates fail at the trigger; on TiDB, the runtime grant audit confirms no `UPDATE`/`DELETE` on protected tables.

### 4.14 `0013_seeds` — 0 tables

Applies the reference data in §6 inside one DML transaction. It imports the same `src/seeds/reference.ts` module that `pnpm db:seed` uses, so the migration and the idempotent seeder cannot drift.

Down: deletes the seeded rows in reverse dependency order. It **must fail loudly** if a `user_roles` row, a `services` row, or any other user data references a seeded role, category, or setting. The seed `down` is intended for a scratch/CI database, not for a live database with users.

Verify: see §11.2.

---

## 5. Critical DDL Details

### 5.1 Circular foreign keys

Two cycles exist and are resolved by adding the constraint after both tables exist:

| Cycle | Resolution |
|---|---|
| `bookings.offer_id` ↔ `booking_offers.booking_id` | `0004` creates `bookings` without the `offer_id` FK, creates `booking_offers`, then adds `fk_bookings_offer`. Its `down` drops the FK first. |
| `bookings.source_post_id` ↔ `work_posts.booking_id` | `0004` leaves `source_post_id` unconstrained; `0005` creates `work_posts` with its FK to bookings, then adds `fk_bookings_source_post`. Its `down` drops the FK first. |

Both columns remain indexed. No `DEFERRABLE` is available in MySQL; the order above is the only correct one.

### 5.2 Generated columns and checks

| Column | Definition | Why |
|---|---|---|
| `bookings.total_minor` | `price_minor + travel_fee_minor` STORED | The total cannot drift from its parts |
| `bookings.active_hold` | `CASE WHEN status IN (hold states) THEN 1 ELSE 0 END` STORED | The overlap index filters only live holds |
| `user_roles.scope_key` | app-maintained `company_id` or `''` for global roles | Unique scope key avoids MySQL's multiple-NULL gap and is guarded by a CHECK |
| `location_shares.active_key` | generated from booking/user while active | One active share per booking per user |

Every state column has a named `CHECK` matching the TypeScript union. `CHECK` constraints are enforced because MySQL 8.0.16+ is mandatory.

### 5.3 Geographic search

- Provider, saved-place and meeting-place coordinates are decimal `lat`/`lng` with ordinary B-tree indexes.
- Polygon service areas are JSON GeoJSON and are accompanied by indexed bounding-box coordinates.
- Near-me search first filters with the latitude/longitude bounding box, then uses Haversine distance and a service-layer point-in-polygon check.
- Booking coordinates are nullable for remote services; `idx_bookings_lat_lng` supports coarse filtering.

Verification:

```sql
SELECT COUNT(*) FROM information_schema.statistics
WHERE table_schema = DATABASE()
  AND index_name IN ('idx_provider_geo','idx_saved_geo','idx_meeting_geo');
```

### 5.4 Append-only enforcement

| Layer | Control |
|---|---|
| Privilege | `sbms_app` has `SELECT, INSERT` only on the five protected tables; no `UPDATE`, no `DELETE` |
| Trigger | `BEFORE UPDATE` and `BEFORE DELETE` raise `SQLSTATE '45000'` |
| Schema | No `updated_at` on protected tables, so an ORM update has no natural column to write |
| Domain | A state change is a new row (`consent_records.supersedes_id`, `booking_status_history`) |
| Owner | Archiving/retention is an owner-run job, never an application delete |

The privilege is the primary control because it survives an application bug; the trigger is defence in depth. A test connects as `sbms_app` and asserts both `UPDATE` and `DELETE` fail on every protected table.

### 5.5 Activity retention

`activity_events` is append-only but not immortal. v1 keeps it non-partitioned with an FK to `users` and a monthly retention job:

1. Export rows older than the configured hot window to encrypted, owner-only object storage (CSV/JSONL).
2. Verify the exported row count and checksum.
3. Delete the exported rows as `sbms_owner`.
4. Record the retention run in `activity_events` itself (type `platform.activity_archive`).

No in-database archive table is part of the 84-table model. If an in-database archive or native monthly `RANGE (TO_DAYS(occurred_at))` partitioning is later required, it is a new migration; partitioning would also drop the `actor_id` FK and rebuild the PK as `(id, occurred_at)`. That is explicitly deferred, not forgotten.

### 5.6 Sentinels

| Sentinel | Value | Use |
|---|---|---|
| Platform provider | `00000000-0000-0000-0000-000000000000` | `report_summaries.provider_id` for platform-wide totals; no FK because it is not a real provider |
| Uncategorized category | deterministic `UUIDv5(SBMS_CATEGORY_NAMESPACE, 'uncategorized')` | `report_summaries.category_id` and import fallback; seeded with `active=0` so it never appears in discovery |
| Seed namespaces | fixed, committed UUIDs | Deterministic role/permission/category IDs; not secrets |

`report_summaries` intentionally has no FK on `provider_id` or `category_id`; its aggregation job is the integrity check. All other derived tables keep normal FKs.

### 5.7 Charset and time zone

- Database creation:
  ```sql
  CREATE DATABASE sbms CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
  ```
- Every connection sets `timezone='Z'` and `charset=utf8mb4`.
- A smoke test inserts and reads `ሰላም` in `categories.name_am`.
- A smoke test inserts `2026-12-01 09:00:00.000` and reads the same value, not a shifted local time.

---

## 6. Seeds

### 6.1 One module, two entry points

`src/seeds/reference.ts` exports `seedReferenceData(queryRunner | EntityManager)`. It is called by:

- migration `0013`, and
- `pnpm db:seed` (idempotent, safe to re-run).

Both use `INSERT … ON DUPLICATE KEY UPDATE` on natural keys. The module contains no environment-specific values and no secrets.

### 6.2 Deterministic IDs

| Entity | ID source |
|---|---|
| Roles | `UUIDv5(SBMS_ROLE_NAMESPACE, code)` |
| Permissions | `UUIDv5(SBMS_PERMISSION_NAMESPACE, code)` |
| Categories | `UUIDv5(SBMS_CATEGORY_NAMESPACE, slug)` |
| Settings | natural key `setting_key`; no synthetic ID |
| Fee rule | `UUIDv5(SBMS_FEE_NAMESPACE, 'global-default')` |

The namespace UUIDs are constants in `src/seeds/namespaces.ts` and committed. Re-seeding is deterministic and does not duplicate rows.

### 6.3 RBAC seed

Exactly:

- 7 roles: `client`, `provider`, `company_owner`, `company_staff`, `broker`, `support_agent`, `administrator`.
- 19 permissions from ROLES-MATRIX §3.
- 69 role-permission rows from ROLES-MATRIX §10.3, one scope per pair.

The manifest lives in `src/seeds/rbac.manifest.ts`. A documentation test parses the §10.3 table in `ROLES-MATRIX.md` and asserts it equals the manifest, so a matrix edit cannot silently diverge from the seed.

No user is seeded here. In particular, there is no seeded `admin@example.com` and no default password.

### 6.4 Categories

| Slug | Name (EN) | Parent | Active |
|---|---|---|---|
| `personal_beauty` | Personal & Beauty | null | 1 |
| `home_technical` | Home & Technical | null | 1 |
| `professional_educational` | Professional & Educational | null | 1 |
| `creative_custom` | Creative & Custom | null | 1 |
| `uncategorized` | Uncategorized | null | 0 |

Amharic names are left `NULL` and are administrator-entered (`OQ-33`). Children are administrator-managed and are not seeded.

### 6.5 Platform settings

Seeded as JSON values in `platform_settings`. Only values that the PDF or a recorded conservative decision supports are included.

| Key | Default | Source |
|---|---|---|
| `cancellation_window_hours` | `24` | BR-07 |
| `cancellation_fee_bps` | `0` | OQ-13; no invented fee |
| `no_show_grace_minutes` | `15` | OQ-11 |
| `booking_response_window_hours` | `24` | OQ-14 |
| `issue_sla_hours` | `24` | BR-20 |
| `issue_sla_reminder_pct` | `80` | FREQ-59 |
| `cash_recording_window_hours` | `12` | BR-26 |
| `consent_request_expiry_days` | `14` | BR-11 |
| `review_window_days` | `14` | BR-08 |
| `checkout_expiry_hours` | `2` | OQ-12 |
| `otp_ttl_minutes` | `10` | OQ-15 |
| `otp_max_sends_per_10_minutes` | `3` | OQ-15 |
| `otp_max_verify_attempts` | `5` | OQ-15 |
| `login_max_failures` | `5` | FREQ-3 |
| `login_lockout_minutes` | `15` | FREQ-3 |
| `max_upload_items` | `10` | BR-10 |
| `max_upload_videos` | `3` | BR-10 |
| `max_video_seconds` | `60` | BR-10 |
| `default_currency` | `"ETB"` | ADR-005 |
| `default_timezone` | `"Africa/Addis_Ababa"` | SCHEMA §1.2 |
| `activity_hot_retention_days` | `730` | Conservative operational default, OQ-37 |
| `notification_retention_days` | `180` | Conservative operational default |
| `session_retention_days` | `30` | Conservative operational default |
| `message_retention_days` | `730` | Conservative operational default |
| `location_share_retention_days` | `90` | Conservative operational default |
| `verification_document_retention_days` | `365` | Conservative operational default |

No risk-score threshold, payout minimum, commission rate, or platform fee rate is seeded. Those require an administrator decision.

### 6.6 Fee rules

Exactly one global row:

- `scope_type='global'`, `scope_id=NULL`
- `platform_rate_bps=0`, `broker_rate_bps=0`
- `cancellation_window_hours=24`, `no_show_grace_min=15`, `cash_record_window_hours=12`
- `active=0`
- `effective_from` = migration timestamp

The row is inactive so the platform cannot silently charge a rate that no one approved. Payment capture and settlement fail readiness with `CONFIGURATION_REQUIRED` until an administrator activates a global or more specific rule. The rate itself is a launch decision, not a migration default.

### 6.7 Notification templates and localization

- Seed minimal English templates for `otp.verify`, `booking.requested`, `booking.confirmed`, `booking.cancelled`, `consent.requested`, `consent.granted`, `issue.created`, and `payment.recorded` (`OQ-46`).
- Seed the English localization keys required by API errors and these templates. Amharic values are administrator-entered; no machine translation is invented.
- Template placeholders are validated at save time; a missing variable fails validation, not delivery.

### 6.8 Bootstrap administrator

The first administrator is **not** seeded by a migration. An operator runs:

```bash
pnpm db:bootstrap-admin
```

The command:

1. Refuses if any active `administrator` grant already exists.
2. Requires `BOOTSTRAP_ADMIN_EMAIL` or `BOOTSTRAP_ADMIN_PHONE`, `BOOTSTRAP_ADMIN_NAME`, and either `BOOTSTRAP_ADMIN_PASSWORD` (minimum 12 characters) or `BOOTSTRAP_ADMIN_PASSWORD_HASH`.
3. Hashes the password with Argon2id (bcrypt cost ≥ 12 as fallback).
4. Creates the `users` row with `status='active'`, verified email/phone, accepted terms, and the `administrator` role in `user_roles`.
5. Writes an `activity_events` row of type `role.bootstrap_admin`.
6. Never logs the password; if it generates one, prints it once to an interactive TTY and refuses in non-interactive mode.

The account must rotate the password after first login and should enable MFA. No bootstrap credential appears in the repository, `.env.example`, or a migration.

### 6.9 Idempotency and verification

`pnpm db:seed` run twice must produce the same row counts and the same checksums. The verification script compares:

- 7 roles, 19 permissions, 69 grants, exact scopes;
- 5 categories (4 active roots + uncategorized);
- 26 settings keys and their JSON values;
- 1 inactive global fee rule;
- 8 notification templates;
- English localization fallback keys.

---

## 7. Environment Bring-up Runbook

### 7.1 Local development

```bash
# 1. Start MySQL 8.0.17+ and create the disposable database and users.
mysql -u root -p < db/bootstrap/local.sql

# 2. Configure the environment.
cp .env.example .env
# Fill DB_*, JWT_SECRET, CORS_ORIGINS; do not commit .env.

# 3. Install and migrate.
pnpm install --frozen-lockfile
pnpm db:migrate
pnpm db:seed
pnpm db:bootstrap-admin

# 4. Verify.
pnpm db:verify
pnpm lint
pnpm build
pnpm test
```

`db/bootstrap/local.sql` creates `sbms_dev`, `sbms_owner`, `sbms_app`, and the grants. It contains placeholders, not real passwords.

### 7.2 Staging

1. Provision MySQL 8.0/8.4 with the §2.1 settings.
2. Create `sbms_staging`, `sbms_owner`, `sbms_migrator`, `sbms_app`.
3. Put secrets in the secret manager; no `.env` on disk.
4. Take a baseline snapshot (empty schema) for rollback evidence.
5. Run `pnpm db:migrate`, `pnpm db:seed`, `pnpm db:bootstrap-admin`.
6. Generate and apply `npm run db:privileges` output as the database owner.
7. Run `pnpm db:verify` and the smoke tests.
8. Deploy the API with `synchronize=false`; readiness must report no pending migrations.

### 7.3 Production

1. Change window and on-call notified.
2. Verify `SELECT VERSION()` ≥ 8.0.17, `@@sql_mode`, `@@time_zone`, disk, and connection limits.
3. Confirm the backup/restore point and test a restore into a scratch schema.
4. Run migrations as `sbms_owner` (or `sbms_migrator` with `TRIGGER`, retaining that account as the definer) with an explicit lock-wait timeout; do not run them from the API process.
5. Apply the privilege script.
6. Run `db:verify` and the post-deploy smoke suite.
7. Start/restart the API and worker; readiness must be green with zero pending migrations.
8. Record the migration timestamps, row counts, and `db:verify` output in the release ticket.

There is no automatic migration on boot, and no implicit schema creation. If `migration:show` reports a pending migration, the process is not ready.

### 7.4 Commands to add

| Command | Behaviour |
|---|---|
| `pnpm db:show` | `typeorm migration:show` with the CLI DataSource |
| `pnpm db:migrate` | Apply all pending migrations in order |
| `pnpm db:revert` | Revert exactly one migration |
| `pnpm db:revert:all` | Loop `migration:revert` until zero domain tables remain; refuses in production |
| `pnpm db:seed` | Idempotent reference seed |
| `pnpm db:verify` | Schema, seed, privilege, charset, coordinate, and index assertions |
| `pnpm db:bootstrap-admin` | One-time first administrator |
| `pnpm db:reset` | Drop and recreate a disposable database; refuses when `NODE_ENV=production` or `ALLOW_DB_RESET` is not `true` |
| `pnpm db:privileges` | Apply the generated app privilege script (DBA) |

`db:reset` is the only destructive command and is guarded by both `NODE_ENV` and an explicit `ALLOW_DB_RESET=true`.

### 7.5 Boot and readiness

```
load config -> validate env -> create DataSource -> showMigrations
  -> if pending: readiness = false, log and exit non-zero
  -> if zero: mount routers -> start Socket.IO -> listen
```

The current `src/index.ts` listens before the database is initialized. Phase 2 must make initialization awaited and readiness explicit; otherwise `/health` can report healthy while the schema is absent.

### 7.6 Post-deploy smoke

- `GET /health` and `GET /ready` return 200 only with a working DB and zero pending migrations.
- Register → OTP → login → refresh → logout against the staging DB.
- One provider profile, one service, one booking, one consent, and one ledger split.
- One Socket.IO handshake with the access token and one room join.
- One append-only rejection as `sbms_app`.
- One Amharic read/write and one geographic bounding-box query.

---

## 8. Rollback and Recovery

### 8.1 What “rollback” means

| Context | Rollback method |
|---|---|
| CI / scratch database | `db:revert:all` to zero domain tables, then `db:migrate` again |
| Staging with disposable data | `db:revert` one step or restore the snapshot |
| Production with real data | Restore the pre-migration snapshot; if that is not acceptable, write a forward-fix migration. **Never** run a destructive `down` on live data. |
| Bad application release, schema compatible | Roll back the application only; migrations stay |

The mission requires a working `down` and a tested rollback. That is satisfied on a disposable database; production safety takes precedence over a literal down.

### 8.2 Down order

`down` runs in descending migration order and, inside each migration, in reverse dependency order:

| ID | Down order |
|---|---|
| `0013` | Seeded rows in reverse (templates → localization → settings → fee rule → categories → grants → permissions → roles); fails if user data references them |
| `0012` | Drop 10 MySQL triggers; no-op on TiDB |
| `0011` | answers → responses → questions → surveys → upload sessions → idempotency keys → jobs → localization → flags → settings → report schedules → report summaries → activity events |
| `0010` | templates → notifications → preferences → contact consents → messages → participants → conversations |
| `0009` | ledger entries → payouts → invoices → webhook events → payments → fee rules |
| `0008` | agreements → applications → job posts → broker requests → broker links |
| `0007` | blacklist → suspensions → risk flags → blocks → SOS → trusted contacts |
| `0006` | KB → reports → issue messages → issues → reviews |
| `0005` | drop `fk_bookings_source_post` → moderation actions → engagements → consents → media → posts |
| `0004` | drop `fk_bookings_offer` → location shares → check-ins → availability slots → waiting list → recurring → third-location proposals → status history → offers → bookings → scheduling locks |
| `0003` | follows → meeting places → saved places |
| `0002` | badges → verifications → addons → packages → travel bands → media → services → schedule exceptions → working hours → service areas → skills → profiles → categories → company members |
| `0001` | devices → MFA → OTP → sessions → user roles → companies → users → role permissions → permissions → roles |

After `0013` down, the `migrations` ledger remains; after `0001` down, it is the only table. `db:reset` drops the schema entirely.

### 8.3 Rollback drill (mandatory before Phase 2 exit)

1. On a scratch MySQL 8.0, create `sbms_drill`.
2. `pnpm db:migrate`; record the table count (84 + `migrations`).
3. `pnpm db:seed`; run `pnpm db:verify`; save the output.
4. `pnpm db:revert:all`; assert zero domain tables and zero seed rows.
5. `pnpm db:migrate` again; assert the same table count, constraint names, index names, and seed checksums.
6. `mysqldump --no-data sbms_drill > schema-after-second-up.sql`; compare it to the first-up dump (normalise `AUTO_INCREMENT` and timestamps).
7. Restore the pre-migration snapshot into a second scratch schema; assert `db:verify` passes.
8. Repeat on MySQL 8.4.
9. Attach the logs and dumps to the release ticket.

The drill fails if any step requires manual SQL, if the second up differs from the first, or if the seed diff is not exactly 69 rows.

### 8.4 Failure matrix

| Failure | Symptom | Recovery |
|---|---|---|
| DDL fails mid-migration | Some tables exist, migration ledger has no row | Inspect `SHOW CREATE TABLE`; complete the missing statements or drop the partial tables; rerun. MySQL DDL is not transactional. |
| FK creation fails | `errno 150` | Check column type, charset, collation, and index on both sides; fix the order or the type. |
| Geographic index fails | Query plan scans the full table | Check that the `(lat, lng)` index matches the query predicate and that the bounding-box candidates are bounded. |
| Trigger creation fails | Privilege or definer error | Create as `sbms_owner`; confirm `TRIGGER` privilege and the definer account still exists. |
| Seed fails halfway | DML transaction rolls back | Fix the value or manifest; rerun `db:seed`; it is idempotent. |
| Seed down fails | FK restriction from user data | Expected on a live database; use the snapshot or a forward fix. |
| Checksum mismatch | TypeORM reports an executed migration changed | Never edit an executed migration; restore the file or add a new migration. |
| App cannot write a protected table | `UPDATE`/`DELETE` denied | This is correct. If a legitimate state change is needed, add a new row, not an update. |
| App cannot read a new table | `SELECT` denied | Re-run `db:privileges` after the migration. |
| Timezone shift | Times are off by 3 hours | Set `timezone='Z'` on the connection and `TZ=UTC` on the process; never store local time. |
| Amharic becomes `????` | Charset/collation wrong | Recreate the table with `utf8mb4`; check the connection charset. |

### 8.5 Production policy

- A migration that has shipped is immutable.
- Destructive changes use expand/contract across at least two releases.
- A production rollback is a restore from the pre-migration snapshot or a forward-fix migration, chosen by the on-call and recorded in the incident.
- The `down` methods remain in the repository and are exercised in CI, even though production does not use them on live data.

---

## 9. Legacy Property System Cutover

### 9.1 No data migration

The legacy tables (`building`, `unit`, `tenant`, `payment`, `receipt`, `owner_payment_method`, `system_settings`, `audit_log`, and the legacy `user`) are not copied, renamed, or reused. They have different semantics and types; a copy would create false records.

The legacy database remains available to the legacy deployment. It is not a second DataSource in the SBMS process, and there are no cross-schema foreign keys, views, triggers, or joins.

### 9.2 Runtime isolation

- The SBMS deployment runs with `LEGACY_PM_ENABLED=false`; legacy routers are not mounted.
- The legacy property deployment stays on its pre-SBMS release/tag and its existing database. It is not upgraded to the SBMS release.
- This avoids route collisions on `/auth`, `/admin`, `/user`, and `/notification-preferences` and avoids sharing a JWT secret or session model.
- If a single process must mount both during a local investigation, mount the legacy routers under a distinct prefix and never enable that mode in staging or production. The supported state is one runtime, one database, one purpose.

### 9.3 `LEGACY_PM_ENABLED`

| Value | Effect |
|---|---|
| `false` (default) | Legacy routers are not mounted; SBMS routers own `/api/v1` |
| `true` | Legacy routers mount; allowed only for the legacy deployment, never for SBMS |
| unset | Treated as `false`; boot logs the default |

The flag is an environment value, not a `feature_flags` row, because it changes route mounting at boot.

### 9.4 Decommission gate

Legacy code and tables are deleted only after:

1. One full release with `LEGACY_PM_ENABLED=false` in every SBMS environment.
2. No reported consumer of the legacy endpoints.
3. A final read-only backup of the legacy database, retained per the product owner's policy.
4. An ADR update approving deletion.

Until then, the code stays in the repository, unmounted.

### 9.5 Optional legacy identity import

If the product owner later wants specific legacy identities, it is a separate, reviewed import, not part of this plan:

- A CSV/JSON manifest lists the exact accounts to import.
- The mapping in ROLES-MATRIX §2.2 is applied (`admin` → `administrator`; `owner`, `property_manager`, `tenant` → `client`).
- No provider profile, company, broker link, or verification is created automatically.
- Passwords are never imported; each account receives a reset flow.
- The import is idempotent, audited, and rehearsed on a copy.

Without that explicit commission, the SBMS database starts with only the bootstrap administrator.

---

## 10. Supabase Removal (Phase 5 Boundary)

### 10.1 Sequencing rule

Supabase cannot be removed before the replacement `/api/v1` endpoints exist, are tested, and are live for that domain. The order is always **introduce API client → replace auth → replace each service module → verify → delete Supabase artifacts**.

No dual-write to Supabase. Dual-write keeps the old dependency alive and creates two sources of truth.

### 10.2 Per-domain dependency matrix

| Client domain | Replacement endpoints | Delivery wave | Clients |
|---|---|---|---|
| Auth and session | `/auth/*` | W1 | admin, web, mobile |
| Catalog, search, saved places | `/providers`, `/services`, `/categories`, `/saved-places` | W1 | web, mobile |
| Booking, meeting, check-in | `/bookings/*` | W2 | web, mobile |
| Payments, invoices, ledger | `/payments`, `/invoices`, `/ledger`, `/payouts` | W2 | web, mobile |
| Work posts, consent, feed | `/work-posts`, `/consents`, `/feed` | W3 | web, mobile |
| Broker, hiring, issues | `/broker/*`, `/jobs`, `/issues` | W3 | web |
| Chat, notifications, SOS | `/conversations`, `/notifications`, `/sos`, Socket.IO | W4 | admin, web, mobile |
| Reports and administration | `/reports`, `/admin/*`, `/activity` | W4 | admin |
| Marketing site | No data API; links and download only | W5 | landing |

### 10.3 Guardrails

CI fails on any of the following outside documentation or the migration history:

```text
@supabase/supabase-js
VITE_SUPABASE_
SUPABASE_URL
SUPABASE_ANON_KEY
supabase.from(
supabase.auth.
createClient(... supabase ...)
from 'pg'
PrismaClient
```

Also fail on a hardcoded API host other than the configured `API_BASE`.

### 10.4 Data disposition

- Existing e-commerce/pharmacy data in Supabase is out of scope. It is not imported into SBMS.
- If the product owner wants specific content (for example, marketing copy or a category list), it is a separate reviewed export, not a schema migration.
- Auth identities are not migrated; users register through SBMS. Passwords are never exported from Supabase.
- Supabase project deletion happens only after the final domain is verified and the export decision is recorded.

### 10.5 Client acceptance

- No browser or mobile network call to `*.supabase.co` in a full user journey.
- No Supabase key in the client bundle or the deployment environment.
- All data flows through `/api/v1`; realtime uses Socket.IO with the access token.
- Web uses `HttpOnly` refresh cookies; mobile uses OS secure storage.
- The app still works when the old Supabase project is paused.

---

## 11. Verification and CI

### 11.1 Schema verification (`pnpm db:verify`)

The script fails on the first mismatch and prints a diff:

| Check | Expected |
|---|---|
| Domain table count | 84 (excluding `migrations`) |
| Migration ledger | 13 rows, names matching §3.1 |
| Roles | exactly 7 codes |
| Permissions | exactly 19 codes |
| Role-permission rows | exactly 69, exact `(role, permission, scope)` set |
| Categories | 5 rows: 4 active roots + inactive `uncategorized` |
| Settings | 26 keys with the §6.5 values |
| Fee rule | 1 global row, `active=0` |
| Protected tables | no `UPDATE`/`DELETE` for `sbms_app` |
| Append-only triggers | 10 on MySQL; skipped on TiDB in favor of table-level grants |
| Coordinate indexes | provider, saved-place, and meeting-place coordinate indexes |
| Overlap index | `idx_bookings_overlap` exists and is used by `EXPLAIN` |
| Money columns | no `DECIMAL`/`DOUBLE`/`FLOAT` on `*_minor` or `*_bps` |
| UUID columns | every `CHAR(36)` is `ascii`/`ascii_bin` |
| Table charset | every table is `utf8mb4` / `utf8mb4_0900_ai_ci` |
| Generated columns | `active_hold`, `total_minor`, and `active_key` are `STORED`; `scope_key` is materialized by code |
| Circular FKs | `fk_bookings_offer` and `fk_bookings_source_post` exist |
| Seeds idempotent | second `db:seed` changes zero rows |
| Amharic | insert/read `ሰላም` succeeds |
| UTC | insert/read a `DATETIME(3)` is unchanged |

### 11.2 Seed verification

- Parse `ROLES-MATRIX.md` §10.3 and compare to `rbac.manifest.ts`; fail on any difference.
- Run `db:seed` twice; compare row counts and checksums.
- Assert no seeded user, password, token, or API key exists.
- Assert the fee rule is inactive.
- Assert `LEGACY_PM_ENABLED` is not a `feature_flags` row.

### 11.3 Security and privilege tests

- As `sbms_app`, `UPDATE` and `DELETE` on each protected table fail.
- As `sbms_app`, `INSERT` and `SELECT` on each protected table succeed.
- As `sbms_app`, `CREATE TABLE` and `DROP TABLE` fail.
- As `sbms_app`, `UPDATE` on a normal table (for example `bookings.status`) succeeds.
- On MySQL, as `sbms_owner`, an `UPDATE` on a protected table fails at the trigger.
- A connection without `timezone='Z'` is rejected by the config test (or produces a documented warning).
- The secret scan finds no committed secret.

### 11.4 Performance and correctness probes

- `EXPLAIN` for the overlap query uses `idx_bookings_overlap`.
- `EXPLAIN` for near-me uses the provider coordinate index.
- Two concurrent booking transactions for the same resource produce one success and one `SLOT_UNAVAILABLE`, never two rows.
- A retry with the same `Idempotency-Key` returns the stored response; a different body returns `409`.
- A consent withdrawal inserts a new row and unpublishes the post in one transaction.

The booking concurrency matrix is the 10-case matrix from SCHEMA §15; it is a Phase 2 test, not a migration test, but the migration must provide the index and generated column it depends on.

### 11.5 CI pipeline

`/.github/workflows/api-ci.yml` (new; the repository has none):

| Stage | Command | Failure blocks merge |
|---|---|---|
| Install | `pnpm install --frozen-lockfile` | yes |
| Lint | `pnpm lint` | yes |
| Build | `pnpm build` | yes |
| MySQL 8.0 service | `mysql:8.0` with `utf8mb4`, `+00:00`, strict SQL mode | yes |
| Migrate | `pnpm db:migrate` | yes |
| Seed | `pnpm db:seed` | yes |
| Verify | `pnpm db:verify` | yes |
| Test | `pnpm test -- --runInBand` | yes |
| Coverage | `pnpm test:coverage`; threshold 70% | yes |
| Rollback | `pnpm db:revert:all`; assert zero domain tables | yes |
| Re-up | `pnpm db:migrate`; compare schema dump | yes |
| Contract | `pnpm openapi:lint` and route-inventory drift (when the OpenAPI file exists) | yes |
| Secret scan | `gitleaks detect` | yes |

A nightly job repeats the matrix on MySQL 8.4. A failure opens a ticket; it does not silently downgrade the supported version.

### 11.6 Migration test matrix

| Case | Expected |
|---|---|
| Empty → up | 84 tables |
| Up → seed | exact reference rows |
| Seed twice | no changes |
| Seed → down | seed rows removed on a scratch DB |
| Down all | zero domain tables, `migrations` only |
| Up again | identical schema to the first up |
| MySQL 8.0 | pass |
| MySQL 8.4 | pass |
| Missing migration in ledger | readiness fails |
| Edited executed migration | checksum failure, merge blocked |
| App user writes protected table | denied |
| App user reads new table | allowed after privilege refresh |

---

## 12. Traceability

| Migration | Primary FRs | Wave | Blockers closed |
|---|---|---|---|
| `0001` | FREQ-1…7, 73, 84 | W1 | CS-01, CS-07, I-01, I-12 |
| `0002` | FREQ-6, 8…16, 19, 20, 52 | W1 | I-03, I-14 |
| `0003` | FREQ-19, 20, 27, 32 | W1 | I-03 |
| `0004` | FREQ-23…37, 50, 61, 67…70 | W2 | CS-05, I-02, I-13 |
| `0005` | FREQ-38…51 | W3 | NFR-11 (with 0012) |
| `0006` | FREQ-56…59, 61, 78 | W3 | — |
| `0007` | FREQ-71…74 | W4 | — |
| `0008` | FREQ-52…55, 60 | W3 | — |
| `0009` | FREQ-67…70 | W2 | I-15 |
| `0010` | FREQ-64…66 | W4 | I-04 |
| `0011` | FREQ-75…85 | W4 | I-05, I-08, I-10 |
| `0012` | NFR-11, NFR-22 | W3/W4 | — |
| `0013` | FREQ-5, 16, 82, 84 | W1 | I-12 |

The full FR mapping remains in SCHEMA §23 and API-CONTRACT §18. No migration adds a feature beyond those documents.

---

## 13. Risks and Open Questions

| Ref | Risk / question | Current decision | Revisit |
|---|---|---|---|
| Platform fee | No PDF rate | Seed inactive 0 bps; administrator must activate | Launch pricing decision |
| `CQ-02` | No payout permission row | Payout request uses `view_own_reports` (own); approval uses `configure_platform_fees` (admin) | Product owner |
| `CQ-03` | No gig-posting permission row | Any authenticated user may post; poster-only management | Pilot feedback |
| `CQ-08` | No user-management row | Administrator console uses `configure_platform_fees` (any) | Product owner |
| `OQ-05` | Support “limited” | Static read-only allow-list; no DB table | If support needs writes |
| `OQ-06` | Provider consent decision | Client-only; provider requests and reads status | Product owner |
| `OQ-44` | Admin “Any” on profiles/comments | No consent decision, no impersonation | Product owner |
| Legacy identity import | ROLES-MATRIX has a mapping, ADR-006 forbids automatic migration | Import only if explicitly commissioned; no automatic backfill | Product owner |
| Activity retention | Partitioning/archive table would add objects beyond the 84-table model | v1 non-partitioned + owner-run object-storage export | Phase 4 volume review |
| `report_summaries` sentinels | No FK on provider/category | Aggregation job checks integrity | If a sentinel provider row is preferred |
| DDL atomicity | MySQL DDL is not transactional | Small migrations, preflight, repair playbook | Always |
| MySQL version | 8.0.17+ required | CI on 8.0 and 8.4; reject older | At deployment |
| OpenAPI file | Machine-readable contract still absent | Generate before Phase 2 handlers; route drift test | Phase 2 W0 |
| No runtime verification yet | No `node_modules`, MySQL, or test harness in this workspace | The plan defines the gate; Phase 2 must execute it | Phase 2 start |
| Legacy dual-run | Route collisions if both run on one base | Separate runtimes; flag false | Retire legacy |

---

## 14. Phase 2 Entry Checklist

Phase 2 implementation may start only when every item is true. Design acceptance is not the same as runtime readiness.

### 14.1 Repository and configuration

- [ ] `**/migrations/**` removed from `.gitignore`; `*.sql` no longer hides `db/**/*.sql`.
- [ ] Canonical `DB_*` config module with validation; `MYSQL_*` aliases deprecated.
- [ ] `.env.example` regenerated with placeholders only.
- [ ] `JWT_SECRET` removed from `ecosystem.config.js`; deployed value rotated.
- [ ] `DB_PORT` corrected from `27017` to `3306`.
- [ ] `synchronize` is `false` everywhere; `DB_SYNCHRONIZE` removed.
- [ ] OTP `123456` bypass removed.
- [ ] `LEGACY_PM_ENABLED` defaults to `false`; legacy routers are guarded.
- [ ] No secret is committed; secret scan is clean.

### 14.2 Database and migrations

- [ ] MySQL 8.0.17+ and 8.4 available; `utf8mb4_0900_ai_ci`; `+00:00`.
- [ ] `sbms` database and `sbms_owner`/`sbms_migrator`/`sbms_app` users exist.
- [ ] 13 migration files created with the §3.1 names and fixed timestamps.
- [ ] `0001` creates `companies` before `user_roles`; `0002` does not recreate it.
- [ ] Circular FKs added/dropped in the documented order.
- [ ] Append-only enforcement verified: MySQL triggers plus app privileges, or TiDB app privileges.
- [ ] Seed module and RBAC manifest exist; 69-row diff test passes.
- [ ] `db:verify` covers §11.1.
- [ ] Empty → up → seed → verify → down → empty → up passes on 8.0 and 8.4.
- [ ] Rollback drill evidence attached.

### 14.3 Tests and CI

- [ ] Jest + Supertest harness with a disposable MySQL schema.
- [ ] Unit and integration test layout agreed; every endpoint gets both.
- [ ] Migration up/down test in CI.
- [ ] Seed idempotency and RBAC diff test in CI.
- [ ] Append-only privilege test in CI.
- [ ] Booking concurrency and idempotency tests planned for W2.
- [ ] Coverage gate at least 70%.
- [ ] Secret scan, lint, build, and route-inventory checks in CI.

### 14.4 Contracts and clients

- [ ] `docs/openapi/openapi.yaml` generated from `API-CONTRACT.md`; `operationId` and `x-permission` present.
- [ ] Route inventory matches the 307 operations; no duplicate method+path.
- [ ] Client cutover plan per domain (§10.2) accepted.
- [ ] Supabase guardrail scan added to client CI.
- [ ] Phase 5 deletion gate defined and not started early.

### 14.5 Operations

- [ ] `db:migrate`, `db:revert`, `db:revert:all`, `db:seed`, `db:verify`, `db:bootstrap-admin`, `db:reset`, `db:privileges` scripts exist.
- [ ] Boot waits for DB init and refuses readiness on pending migrations.
- [ ] Backup/restore drill completed.
- [ ] On-call runbook includes the failure matrix §8.4.
- [ ] Health and readiness endpoints distinguish DB connectivity from schema readiness.

---

## 15. Gate Status

| Gate 1 deliverable | Status |
|---|---|
| `SBMS-REQUIREMENTS-EXTRACT.md` | Complete |
| `CURRENT-STATE.md` | Complete |
| `GAP-ANALYSIS.md` | Complete |
| `DECISIONS.md` | Complete: ADR-001…ADR-007 |
| `SCHEMA.md` | Complete: 84 tables |
| `API-CONTRACT.md` | Complete: 307 operations |
| `ROLES-MATRIX.md` | Complete: 7 roles, 19 permissions, 69 grants |
| `MIGRATION-PLAN.md` | **This document — complete** |

**Gate 1 design review:** all eight deliverables exist and cross-reference the same counts. The design gate passes on document review when the product owner accepts the open questions in §13.

**Phase 2 runtime entry:** still gated by §14. The workspace has no `node_modules`, no MySQL instance, and no test harness, so no migration has been executed and no up/down claim has been runtime-verified yet. That verification is the first task of Phase 2, not a claim of this step.

---

*Next Phase 2 deliverable: the executable migration baseline and the test harness. Do not start domain implementation before the `0001`–`0013` round trip is green and the Phase 2 entry checklist is complete.*
