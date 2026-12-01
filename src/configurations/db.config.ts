/**
 * src/configurations/db.config.ts
 *
 * TypeORM DataSource for the API process and for the TypeORM CLI.
 *
 * Rules (ADR-007):
 *  - synchronize is ALWAYS false.
 *  - migrationsRun is ALWAYS false.
 *  - Migrations are run explicitly via `pnpm db:migrate` (TypeORM CLI).
 *  - bigNumberStrings: true — BIGINT money never passes through a JS float.
 */

import 'dotenv/config';
import { readFileSync } from 'node:fs';
import path from 'path';
import { DataSource } from 'typeorm';
import { config } from './env.config';

// ---------------------------------------------------------------------------
// Entities — will be populated during Phase 3 as SBMS entities are written.
// Legacy PM entities are intentionally excluded from the SBMS DataSource.
// ---------------------------------------------------------------------------
//
// import * as Entities from '../Entities';   // <-- re-enable in Phase 3
//
const entities: never[] = [];

// ---------------------------------------------------------------------------
// Migration glob — works for both ts-node (dev) and compiled JS (prod)
// ---------------------------------------------------------------------------
const migrationPattern = path.join(__dirname, '../migrations/*{.ts,.js}');

export const dataSource = new DataSource({
  type: 'mysql',

  host: config.db.host,
  port: config.db.port,
  username: config.db.user,
  password: config.db.password,
  database: config.db.name,
  ssl: config.db.ssl
    ? {
        rejectUnauthorized: true,
        ...(config.db.caPath ? { ca: readFileSync(config.db.caPath, 'utf8') } : {}),
      }
    : undefined,

  charset: 'utf8mb4',
  timezone: 'Z',                 // UTC; connection-level override

  /** ADR-007: synchronize is permanently false. Migrations are the only schema authority. */
  synchronize: false,

  /** Migrations are never run automatically on boot — the readiness check calls showMigrations(). */
  migrationsRun: false,

  migrationsTableName: 'migrations',
  migrations: [migrationPattern],

  entities,
  subscribers: [],

  logging:
    config.app.nodeEnv === 'production'
      ? (['error'] as const)
      : (['error', 'schema', 'query'] as const),

  extra: {
    /** MySQL driver options */
    supportBigNumbers: true,
    bigNumberStrings: true,       // BIGINT money never passes through a JS float
    decimalNumbers: false,        // DECIMAL lat/lng stays exact; convert explicitly
    connectionLimit: config.db.poolSize,
    timezone: 'Z',
  },
});
