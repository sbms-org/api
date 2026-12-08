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

import { existsSync, readFileSync } from 'node:fs';
import path from 'path';
import { DataSource } from 'typeorm';
import { config } from './env.config';
import logger from './logger';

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

/**
 * Resolve the CA bundle without making boot depend on a machine-specific file.
 *
 * `DB_CA_PEM` wins when present (useful on hosts where only env vars can be
 * set). `DB_CA_PATH` is read only if the file exists; a missing path falls
 * back to Node's trust store instead of crashing the process. The path itself
 * is never logged because it may contain a developer's home directory.
 */
function resolveCa(): string | undefined {
  if (config.db.caPem) {
    return config.db.caPem.includes('\\n')
      ? config.db.caPem.replace(/\\n/g, '\n')
      : config.db.caPem;
  }
  if (!config.db.caPath) return undefined;
  try {
    if (!existsSync(config.db.caPath)) {
      logger.warn('DB_CA_PATH is set but the file is missing; falling back to the system trust store.');
      return undefined;
    }
    return readFileSync(config.db.caPath, 'utf8');
  } catch {
    logger.warn('DB_CA_PATH could not be read; falling back to the system trust store.');
    return undefined;
  }
}

const caBundle = resolveCa();

export const dataSource = new DataSource({
  type: 'mysql',

  host: config.db.host,
  port: config.db.port,
  username: config.db.user,
  password: config.db.password,
  database: config.db.name,
  ssl: config.db.ssl
    ? { rejectUnauthorized: true, ...(caBundle ? { ca: caBundle } : {}) }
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
