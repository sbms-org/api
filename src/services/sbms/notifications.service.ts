/**
 * src/services/sbms/notifications.service.ts
 *
 * In-app notification persistence + Firebase Cloud Messaging delivery.
 *
 * Every business event writes one row to `notifications` (so it appears in the
 * client/web/admin inbox) and, when Firebase is configured, fans it out to all
 * active devices registered for that user. Push delivery never throws into the
 * caller: a missing Firebase project, a dead token or a transport error only
 * produces a log line, because the in-app copy is the source of truth.
 */

import { v4 as uuidv4 } from 'uuid';
import { dataSource } from '../../configurations/db.config';
import { getFirebaseMessaging } from '../../configurations/firebase.config';
import { config } from '../../configurations/env.config';
import logger from '../../configurations/logger';
import { emitToUser } from '../../socket/io';

export type NotificationData = Record<string, unknown>;

export interface NotificationInput {
  userId: string;
  type: string;
  titleEn: string;
  titleAm?: string | null;
  bodyEn: string;
  bodyAm?: string | null;
  data?: NotificationData | null;
  /** Defaults to `in_app`; stored verbatim on the row. */
  channel?: string;
  /** Set false to persist without sending a push (rare). */
  push?: boolean;
}

export interface NotificationRecord {
  id: string;
  user_id: string;
  type: string;
  title_en: string;
  title_am: string | null;
  body_en: string;
  body_am: string | null;
  data: NotificationData | null;
  channel: string;
  is_read: number;
  read_at: Date | string | null;
  sent_at: Date | string | null;
  created_at: Date | string;
}

interface DeviceToken {
  id: string;
  push_token: string;
}

const INVALID_TOKEN_CODES = new Set([
  'messaging/registration-token-not-registered',
  'messaging/invalid-registration-token',
  'messaging/invalid-argument',
]);

function serializeData(data: NotificationData | null | undefined): string | null {
  if (!data) return null;
  try {
    return JSON.stringify(data);
  } catch {
    return null;
  }
}

function parseData(value: unknown): NotificationData | null {
  if (value == null) return null;
  if (typeof value === 'object') return value as NotificationData;
  if (typeof value !== 'string') return null;
  try {
    const parsed = JSON.parse(value);
    return parsed && typeof parsed === 'object'
      ? (parsed as NotificationData)
      : null;
  } catch {
    return null;
  }
}

function shape(row: Record<string, unknown>): NotificationRecord {
  return {
    ...(row as unknown as NotificationRecord),
    data: parseData(row.data),
  };
}

function stringData(record: NotificationRecord): Record<string, string> {
  const payload: Record<string, string> = {
    notification_id: record.id,
    type: record.type,
  };
  if (record.title_am) payload.title_am = record.title_am;
  if (record.body_am) payload.body_am = record.body_am;
  if (record.data) {
    for (const [key, value] of Object.entries(record.data)) {
      if (value == null) continue;
      payload[key] =
        typeof value === 'string' ? value : JSON.stringify(value);
    }
  }
  return payload;
}

function chunks<T>(items: T[], size: number): T[][] {
  const result: T[][] = [];
  for (let index = 0; index < items.length; index += size) {
    result.push(items.slice(index, index + size));
  }
  return result;
}

interface QuietHours {
  start?: string;
  end?: string;
  timezone?: string;
}

const QUIET_HOURS_BYPASS = new Set(['otp', 'sos', 'security', 'safety']);

function minutesOfDay(value: string): number | null {
  const match = /^(\d{1,2}):(\d{2})$/.exec(value.trim());
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours > 23 || minutes > 59) return null;
  return hours * 60 + minutes;
}

function inQuietHours(quiet: QuietHours | null, fallbackTimezone: string): boolean {
  if (!quiet?.start || !quiet?.end) return false;
  const start = minutesOfDay(quiet.start);
  const end = minutesOfDay(quiet.end);
  if (start === null || end === null || start === end) return false;

  try {
    const formatter = new Intl.DateTimeFormat('en-GB', {
      timeZone: quiet.timezone || fallbackTimezone,
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
    const parts = formatter.format(new Date()).split(':');
    const now = Number(parts[0]) * 60 + Number(parts[1]);
    return start < end
      ? now >= start && now < end
      : now >= start || now < end;
  } catch {
    return false;
  }
}

async function revokeTokens(tokens: string[]): Promise<void> {
  if (!tokens.length) return;
  try {
    await dataSource.query(
      `UPDATE user_devices SET revoked_at = NOW(3)
       WHERE push_token IN (${tokens.map(() => '?').join(', ')})`,
      tokens,
    );
  } catch (error) {
    logger.warn('Could not revoke invalid push tokens', error);
  }
}

async function deliverPush(record: NotificationRecord): Promise<void> {
  const messaging = getFirebaseMessaging();
  if (!messaging) return;

  try {
    const preferences = await dataSource.query(
      'SELECT push_enabled, quiet_hours FROM notification_preferences WHERE user_id = ? LIMIT 1',
      [record.user_id],
    );
    if (preferences.length) {
      if (Number(preferences[0].push_enabled) === 0) return;

      if (!QUIET_HOURS_BYPASS.has(record.type)) {
        let quiet = preferences[0].quiet_hours;
        if (typeof quiet === 'string') {
          try {
            quiet = JSON.parse(quiet);
          } catch {
            quiet = null;
          }
        }
        if (inQuietHours(quiet as QuietHours | null, config.app.defaultTimezone)) {
          return;
        }
      }
    }

    const devices: DeviceToken[] = await dataSource.query(
      `SELECT id, push_token FROM user_devices
       WHERE user_id = ? AND revoked_at IS NULL
         AND push_token IS NOT NULL AND push_token <> ''
       LIMIT 500`,
      [record.user_id],
    );
    if (!devices.length) return;

    const data = stringData(record);
    const title = record.title_en || 'ServiceBook';
    const body = record.body_en || '';

    for (const batch of chunks(devices, 500)) {
      const response = await messaging.sendEachForMulticast({
        tokens: batch.map((device) => device.push_token),
        notification: { title, body },
        data,
        android: {
          priority: 'high',
          notification: {
            channelId: 'sbms_updates',
            sound: 'default',
          },
        },
        apns: {
          payload: {
            aps: { sound: 'default', badge: 1 },
          },
        },
        webpush: {
          notification: {
            title,
            body,
            icon: '/icon.png',
            badge: '/icon.png',
          },
        },
      });

      const deadTokens: string[] = [];
      response.responses.forEach((result, index) => {
        if (result.success) return;
        const code = result.error?.code ?? '';
        if (INVALID_TOKEN_CODES.has(code)) {
          deadTokens.push(batch[index].push_token);
        } else {
          logger.warn(
            `Push delivery failed for device ${batch[index].id}: ${code || result.error?.message}`,
          );
        }
      });
      await revokeTokens(deadTokens);
    }
  } catch (error) {
    logger.warn('Push delivery failed', error);
  }
}

/** Persist one in-app notification and best-effort push it. */
export async function createNotification(
  input: NotificationInput,
): Promise<NotificationRecord> {
  const id = uuidv4();
  await dataSource.query(
    `INSERT INTO notifications
       (id, user_id, type, title_en, title_am, body_en, body_am, data, channel, sent_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NOW(3))`,
    [
      id,
      input.userId,
      input.type,
      input.titleEn,
      input.titleAm ?? null,
      input.bodyEn,
      input.bodyAm ?? null,
      serializeData(input.data),
      input.channel ?? 'in_app',
    ],
  );
  const rows = await dataSource.query(
    'SELECT * FROM notifications WHERE id = ? LIMIT 1',
    [id],
  );
  const record = shape(rows[0]);

  // Feed the in-app bell in realtime; push (if any) happens below.
  emitToUser(input.userId, 'notification:new', record);

  if (input.push !== false) {
    // Fire-and-forget: push latency must not slow the business response.
    void deliverPush(record).catch((error) =>
      logger.warn('Push delivery failed', error),
    );
  }

  return record;
}

/** Create the same notification for several users (deduplicated). */
export async function notifyUsers(
  userIds: Array<string | null | undefined>,
  input: Omit<NotificationInput, 'userId'>,
): Promise<void> {
  const unique = Array.from(
    new Set(userIds.filter((id): id is string => Boolean(id))),
  );
  await Promise.all(
    unique.map((userId) =>
      createNotification({ ...input, userId }).catch((error) =>
        logger.warn(`Notification for user ${userId} failed`, error),
      ),
    ),
  );
}

/** Count unread in-app notifications for the bell badge. */
export async function unreadNotificationCount(userId: string): Promise<number> {
  const rows = await dataSource.query(
    'SELECT COUNT(*) AS count FROM notifications WHERE user_id = ? AND is_read = 0',
    [userId],
  );
  return Number(rows[0]?.count ?? 0);
}

/** Notify every active administrator and support agent. */
export async function notifyPlatformStaff(
  input: Omit<NotificationInput, 'userId'>,
): Promise<void> {
  const rows = await dataSource.query(
    `SELECT DISTINCT ur.user_id
     FROM user_roles ur JOIN roles r ON r.id = ur.role_id
     WHERE r.code IN ('administrator', 'support_agent') AND ur.is_active = 1`,
  );
  await notifyUsers(
    rows.map((row: { user_id: string }) => row.user_id),
    input,
  );
}
