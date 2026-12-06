/**
 * Append-only activity log helper.
 *
 * Every privileged decision writes an `activity_events` row so the
 * administrator audit trail stays complete. Support agents read a restricted
 * subset (issues, moderation, reports) through
 * `platform.service.listActivityEvents`.
 */
import { v4 as uuidv4 } from 'uuid';
import { dataSource } from '../configurations/db.config';

export interface ActivityInput {
  type: string;
  actorId?: string | null;
  actorRole?: string | null;
  entityType?: string | null;
  entityId?: string | null;
  payload?: unknown;
  ipAddress?: string | null;
  userAgent?: string | null;
}

export async function recordActivity(input: ActivityInput): Promise<void> {
  await dataSource.query(
    `INSERT INTO activity_events
       (id, type, actor_id, actor_role, entity_type, entity_id, payload, ip_address, user_agent, occurred_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NOW(3))`,
    [
      uuidv4(),
      input.type,
      input.actorId ?? null,
      input.actorRole ?? null,
      input.entityType ?? null,
      input.entityId ?? null,
      input.payload === undefined ? null : JSON.stringify(input.payload),
      input.ipAddress ?? null,
      input.userAgent ?? null,
    ],
  );
}

/**
 * Entity types a support agent may read. Everything else — auth, role changes,
 * configuration, platform-wide audit — is administrator-only.
 */
export const SUPPORT_ACTIVITY_ENTITY_TYPES = ['issue', 'report', 'moderation'] as const;
