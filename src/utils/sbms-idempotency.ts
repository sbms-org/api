/**
 * src/utils/sbms-idempotency.ts
 *
 * Contract-level idempotency for write paths that require an
 * `Idempotency-Key` header. The key is stored as a hash scoped to the actor
 * and operation, so the raw client key never reaches the database.
 */

import crypto from 'crypto';
import { v4 as uuidv4 } from 'uuid';
import { dataSource } from '../configurations/db.config';
import { sbmsError } from './sbms-errors';

const TTL_HOURS = 24;

interface IdempotencyRow {
  response_status: number;
  response_body: string | null;
}

export interface IdempotentResult<T> {
  value: T;
  replayed: boolean;
}

function hashKey(actorId: string, scope: string, key: string): string {
  return crypto
    .createHash('sha256')
    .update(`${actorId}:${scope}:${key}`)
    .digest('hex');
}

function replay<T>(row: IdempotencyRow): IdempotentResult<T> {
  if (row.response_status === 0 || row.response_body == null) {
    throw sbmsError(
      'A request with this idempotency key is still processing',
      409,
      'IDEMPOTENCY_IN_PROGRESS',
    );
  }
  return { value: JSON.parse(row.response_body) as T, replayed: true };
}

export async function withIdempotency<T>(options: {
  key: string | undefined;
  actorId: string;
  scope: string;
  handler: () => Promise<T>;
}): Promise<IdempotentResult<T>> {
  if (!options.key) {
    throw sbmsError(
      'Idempotency-Key header is required for this operation',
      400,
      'IDEMPOTENCY_KEY_REQUIRED',
    );
  }

  const keyHash = hashKey(options.actorId, options.scope, options.key);
  const existing: IdempotencyRow[] = await dataSource.query(
    'SELECT response_status, response_body FROM idempotency_keys WHERE key_hash = ? LIMIT 1',
    [keyHash],
  );
  if (existing.length) return replay<T>(existing[0]);

  const inserted: { affectedRows?: number } = await dataSource.query(
    `INSERT IGNORE INTO idempotency_keys
       (id, key_hash, actor_id, scope, idem_key, response_status, response_body, created_at, expires_at)
     VALUES (?, ?, ?, ?, ?, 0, NULL, NOW(3), DATE_ADD(NOW(3), INTERVAL ? HOUR))`,
    [uuidv4(), keyHash, options.actorId, options.scope, options.key, TTL_HOURS],
  );

  if (!inserted.affectedRows) {
    const row: IdempotencyRow[] = await dataSource.query(
      'SELECT response_status, response_body FROM idempotency_keys WHERE key_hash = ? LIMIT 1',
      [keyHash],
    );
    if (row.length) return replay<T>(row[0]);
    throw sbmsError('Idempotency state is unavailable', 409, 'IDEMPOTENCY_IN_PROGRESS');
  }

  try {
    const value = await options.handler();
    await dataSource.query(
      'UPDATE idempotency_keys SET response_status = ?, response_body = ? WHERE key_hash = ?',
      [200, JSON.stringify(value), keyHash],
    );
    return { value, replayed: false };
  } catch (error) {
    // A failed attempt must not poison the key: the caller may retry.
    await dataSource.query('DELETE FROM idempotency_keys WHERE key_hash = ?', [keyHash]);
    throw error;
  }
}

export function idempotencyKeyFrom(header: string | string[] | undefined): string | undefined {
  if (Array.isArray(header)) return header[0];
  return header;
}
