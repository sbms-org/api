/**
 * src/services/sbms/platform.service.ts
 *
 * Reporting, exports, schedules, administration, verification, settings,
 * feature flags, localization, activity log and badges
 * (FR 11, 16, 32, 75-77, 79-84).
 */

import { v4 as uuidv4 } from 'uuid';
import { dataSource } from '../../configurations/db.config';
import { sbmsError } from '../../utils/sbms-errors';
import { SUPPORT_ACTIVITY_ENTITY_TYPES } from '../../utils/sbms-activity';
import { BookingViewer } from './bookings.service';
import { createNotification } from './notifications.service';

const PLATFORM_ROLES = new Set(['support_agent', 'administrator']);

function isPlatform(viewer: BookingViewer): boolean {
  return viewer.roles.some((role) => PLATFORM_ROLES.has(role));
}

function range(filters: { from?: string; to?: string }): { from: Date; to: Date } {
  const to = filters.to ? new Date(filters.to) : new Date();
  const from = filters.from
    ? new Date(filters.from)
    : new Date(to.getTime() - 30 * 24 * 3600 * 1000);
  if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime())) {
    throw sbmsError('Invalid date range', 400, 'VALIDATION_FAILED');
  }
  return { from, to };
}

async function providerProfileId(userId: string): Promise<string | null> {
  const rows = await dataSource.query(
    'SELECT id FROM provider_profiles WHERE user_id = ? LIMIT 1',
    [userId],
  );
  return rows[0]?.id ?? null;
}

// -------------------------------------------------------------------------
// Insights
// -------------------------------------------------------------------------

export async function getInsights(
  viewer: BookingViewer,
  filters: { from?: string; to?: string; providerId?: string; categoryId?: string },
): Promise<unknown> {
  const { from, to } = range(filters);
  const conditions = ['b.starts_at >= ?', 'b.starts_at <= ?'];
  const params: unknown[] = [from, to];

  if (!isPlatform(viewer)) {
    const providerId = await providerProfileId(viewer.id);
    conditions.push(
      `(b.client_id = ? OR b.provider_user_id = ? OR b.assigned_staff_id = ? OR b.broker_id = ?
        ${providerId ? 'OR b.provider_id = ?' : ''})`,
    );
    params.push(viewer.id, viewer.id, viewer.id, viewer.id);
    if (providerId) params.push(providerId);
  } else if (filters.providerId) {
    conditions.push('b.provider_id = ?');
    params.push(filters.providerId);
  }
  if (filters.categoryId) {
    conditions.push('s.category_id = ?');
    params.push(filters.categoryId);
  }

  const totals = await dataSource.query(
    `SELECT COUNT(*) AS bookings,
            SUM(b.status = 'completed' OR b.status = 'settled') AS completed,
            SUM(b.status = 'cancelled') AS cancelled,
            SUM(b.status = 'no_show') AS no_shows,
            COALESCE(SUM(CASE WHEN b.status IN ('completed','settled') THEN b.total_minor ELSE 0 END), 0) AS revenue_minor
     FROM bookings b LEFT JOIN services s ON s.id = b.service_id
     WHERE ${conditions.join(' AND ')}`,
    params,
  );
  const series = await dataSource.query(
    `SELECT DATE(b.starts_at) AS day, COUNT(*) AS bookings,
            COALESCE(SUM(CASE WHEN b.status IN ('completed','settled') THEN b.total_minor ELSE 0 END), 0) AS revenue_minor
     FROM bookings b LEFT JOIN services s ON s.id = b.service_id
     WHERE ${conditions.join(' AND ')}
     GROUP BY DATE(b.starts_at) ORDER BY day`,
    params,
  );

  return {
    from: from.toISOString().slice(0, 10),
    to: to.toISOString().slice(0, 10),
    totals: {
      bookings: Number(totals[0]?.bookings ?? 0),
      completed: Number(totals[0]?.completed ?? 0),
      cancelled: Number(totals[0]?.cancelled ?? 0),
      no_shows: Number(totals[0]?.no_shows ?? 0),
      revenue_minor: Number(totals[0]?.revenue_minor ?? 0),
    },
    series: series.map((row: Record<string, any>) => ({
      day: row.day,
      bookings: Number(row.bookings),
      revenue_minor: Number(row.revenue_minor),
    })),
  };
}

export async function createExport(
  viewer: BookingViewer,
  idempotencyKey: string | undefined,
  input: { format: string; filters?: Record<string, unknown> },
): Promise<unknown> {
  if (!['pdf', 'csv'].includes(input.format)) {
    throw sbmsError('format must be pdf or csv', 400, 'VALIDATION_FAILED');
  }
  if (!idempotencyKey) {
    throw sbmsError('Idempotency-Key is required', 400, 'IDEMPOTENCY_KEY_REQUIRED');
  }
  const existing = await dataSource.query(
    `SELECT id, status, created_at FROM jobs WHERE dedupe_key = ? LIMIT 1`,
    [`report-export:${viewer.id}:${idempotencyKey}`],
  );
  if (existing.length) return existing[0];

  const id = uuidv4();
  await dataSource.query(
    `INSERT INTO jobs (id, type, payload, status, dedupe_key, run_after)
     VALUES (?, 'report_export', ?, 'pending', ?, NOW(3))`,
    [
      id,
      JSON.stringify({ actor_id: viewer.id, format: input.format, filters: input.filters ?? {} }),
      `report-export:${viewer.id}:${idempotencyKey}`,
    ],
  );
  const rows = await dataSource.query('SELECT id, status, created_at FROM jobs WHERE id = ?', [id]);
  return rows[0];
}

export async function getExport(exportId: string, viewer: BookingViewer): Promise<unknown> {
  const rows = await dataSource.query(
    `SELECT id, type, payload, status, last_error, created_at, updated_at
     FROM jobs WHERE id = ? AND type = 'report_export' LIMIT 1`,
    [exportId],
  );
  if (!rows.length) throw sbmsError('Export not found', 404, 'EXPORT_NOT_FOUND');
  const job = rows[0];
  const payload = typeof job.payload === 'string' ? JSON.parse(job.payload) : job.payload;
  if (payload?.actor_id !== viewer.id && !isPlatform(viewer)) {
    throw sbmsError('Export not found', 404, 'EXPORT_NOT_FOUND');
  }
  return {
    id: job.id,
    status: job.status,
    error: job.last_error,
    download_url: job.status === 'succeeded' ? `/api/v1/reports/exports/${job.id}/download` : null,
    created_at: job.created_at,
  };
}

export async function listSchedules(viewer: BookingViewer): Promise<unknown[]> {
  return dataSource.query(
    `SELECT id, type, frequency, next_run_at, last_run_at, recipients, is_active, created_at
     FROM report_schedules WHERE owner_id = ? ORDER BY created_at DESC`,
    [viewer.id],
  );
}

export async function createSchedule(
  viewer: BookingViewer,
  input: { type: string; frequency?: string; recipients: unknown; nextRunAt?: string },
): Promise<unknown> {
  if (!input.type || !input.recipients) {
    throw sbmsError('type and recipients are required', 400, 'VALIDATION_FAILED');
  }
  const frequency = input.frequency ?? 'monthly';
  if (!['daily', 'weekly', 'monthly'].includes(frequency)) {
    throw sbmsError('Invalid frequency', 400, 'VALIDATION_FAILED');
  }
  const id = uuidv4();
  await dataSource.query(
    `INSERT INTO report_schedules
       (id, owner_id, type, frequency, next_run_at, recipients)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [
      id,
      viewer.id,
      input.type,
      frequency,
      input.nextRunAt ? new Date(input.nextRunAt) : new Date(Date.now() + 24 * 3600 * 1000),
      JSON.stringify(input.recipients),
    ],
  );
  const rows = await dataSource.query('SELECT * FROM report_schedules WHERE id = ?', [id]);
  return rows[0];
}

export async function updateSchedule(
  scheduleId: string,
  viewer: BookingViewer,
  input: { frequency?: string; recipients?: unknown; isActive?: boolean; nextRunAt?: string },
): Promise<unknown> {
  const fields: string[] = [];
  const values: unknown[] = [];
  if (input.frequency !== undefined) {
    if (!['daily', 'weekly', 'monthly'].includes(input.frequency)) {
      throw sbmsError('Invalid frequency', 400, 'VALIDATION_FAILED');
    }
    fields.push('frequency = ?');
    values.push(input.frequency);
  }
  if (input.recipients !== undefined) {
    fields.push('recipients = ?');
    values.push(JSON.stringify(input.recipients));
  }
  if (input.isActive !== undefined) { fields.push('is_active = ?'); values.push(input.isActive ? 1 : 0); }
  if (input.nextRunAt !== undefined) { fields.push('next_run_at = ?'); values.push(new Date(input.nextRunAt)); }
  if (!fields.length) throw sbmsError('No fields to update', 400, 'NO_FIELDS');
  values.push(scheduleId, viewer.id);
  const result = await dataSource.query(
    `UPDATE report_schedules SET ${fields.join(', ')} WHERE id = ? AND owner_id = ?`,
    values,
  );
  if (!result?.affectedRows) throw sbmsError('Schedule not found', 404, 'SCHEDULE_NOT_FOUND');
  const rows = await dataSource.query('SELECT * FROM report_schedules WHERE id = ?', [scheduleId]);
  return rows[0];
}

export async function deleteSchedule(scheduleId: string, viewer: BookingViewer): Promise<void> {
  const result = await dataSource.query(
    'DELETE FROM report_schedules WHERE id = ? AND owner_id = ?',
    [scheduleId, viewer.id],
  );
  if (!result?.affectedRows) throw sbmsError('Schedule not found', 404, 'SCHEDULE_NOT_FOUND');
}

export async function getBookingReport(
  bookingId: string,
  viewer: BookingViewer,
): Promise<unknown> {
  const rows = await dataSource.query(
    `SELECT b.*, s.title AS service_title, pp.display_name AS provider_name
     FROM bookings b
     LEFT JOIN services s ON s.id = b.service_id
     LEFT JOIN provider_profiles pp ON pp.id = b.provider_id
     WHERE b.id = ? LIMIT 1`,
    [bookingId],
  );
  if (!rows.length) throw sbmsError('Booking not found', 404, 'BOOKING_NOT_FOUND');
  const booking = rows[0];
  if (
    ![booking.client_id, booking.provider_user_id, booking.assigned_staff_id, booking.broker_id].includes(
      viewer.id,
    ) &&
    !isPlatform(viewer)
  ) {
    throw sbmsError('Booking not found', 404, 'BOOKING_NOT_FOUND');
  }
  const history = await dataSource.query(
    `SELECT from_status, to_status, changed_by, note, created_at
     FROM booking_status_history WHERE booking_id = ? ORDER BY created_at`,
    [bookingId],
  );
  return { booking, history };
}

export async function getDashboard(): Promise<unknown> {
  const users = await dataSource.query(
    `SELECT COUNT(*) AS total, SUM(is_active = 1) AS active FROM users`,
  );
  const bookings = await dataSource.query(
    `SELECT COUNT(*) AS total,
            SUM(status IN ('requested','offered','confirmed')) AS open,
            SUM(status IN ('completed','settled')) AS completed
     FROM bookings`,
  );
  const revenue = await dataSource.query(
    `SELECT COALESCE(SUM(amount_minor - refunded_minor), 0) AS gross
     FROM payments WHERE status IN ('completed','partial_refund')`,
  );
  const issues = await dataSource.query(
    `SELECT COUNT(*) AS open FROM issues
     WHERE status IN ('new','in_review','waiting_for_user','escalated','reopened')`,
  );
  return {
    users: {
      total: Number(users[0]?.total ?? 0),
      active: Number(users[0]?.active ?? 0),
    },
    bookings: {
      total: Number(bookings[0]?.total ?? 0),
      open: Number(bookings[0]?.open ?? 0),
      completed: Number(bookings[0]?.completed ?? 0),
    },
    revenue_minor: Number(revenue[0]?.gross ?? 0),
    open_issues: Number(issues[0]?.open ?? 0),
  };
}

export async function getPlatformReport(filters: {
  from?: string;
  to?: string;
}): Promise<unknown> {
  const { from, to } = range(filters);
  const rows = await dataSource.query(
    `SELECT DATE(b.starts_at) AS day, b.lat, b.lng, COUNT(*) AS bookings
     FROM bookings b
     WHERE b.starts_at >= ? AND b.starts_at <= ?
     GROUP BY DATE(b.starts_at), b.lat, b.lng`,
    [from, to],
  );
  return {
    from: from.toISOString().slice(0, 10),
    to: to.toISOString().slice(0, 10),
    cells: rows.map((row: Record<string, any>) => ({
      day: row.day,
      lat: row.lat === null ? null : Number(row.lat),
      lng: row.lng === null ? null : Number(row.lng),
      bookings: Number(row.bookings),
    })),
  };
}

// -------------------------------------------------------------------------
// Verification and badges
// -------------------------------------------------------------------------

export async function listVerifications(status?: string): Promise<unknown[]> {
  const params: unknown[] = [];
  let where = '';
  if (status) {
    where = 'WHERE v.status = ?';
    params.push(status);
  }
  return dataSource.query(
    `SELECT v.id, v.user_id, u.full_name, v.type, v.level_requested, v.status,
            v.submitted_at, v.reviewed_at, v.rejection_reason
     FROM verifications v JOIN users u ON u.id = v.user_id
     ${where} ORDER BY v.submitted_at ASC LIMIT 200`,
    params,
  );
}

export async function getVerification(verificationId: string): Promise<unknown> {
  const rows = await dataSource.query(
    `SELECT v.*, u.full_name, u.phone, u.email FROM verifications v
     JOIN users u ON u.id = v.user_id WHERE v.id = ? LIMIT 1`,
    [verificationId],
  );
  if (!rows.length) throw sbmsError('Verification not found', 404, 'VERIFICATION_NOT_FOUND');
  return rows[0];
}

export async function decideVerification(
  verificationId: string,
  viewer: BookingViewer,
  approve: boolean,
  input: { levelGranted?: number; rejectionReason?: string },
): Promise<unknown> {
  if (!isPlatform(viewer)) throw sbmsError('Forbidden', 403, 'FORBIDDEN');
  const rows = await dataSource.query(
    'SELECT id, user_id, level_requested FROM verifications WHERE id = ? LIMIT 1',
    [verificationId],
  );
  if (!rows.length) throw sbmsError('Verification not found', 404, 'VERIFICATION_NOT_FOUND');
  if (!approve && !input.rejectionReason) {
    throw sbmsError('rejection_reason is required', 400, 'VALIDATION_FAILED');
  }
  const verification = rows[0];
  await dataSource.query(
    `UPDATE verifications
     SET status = ?, level_granted = ?, reviewer_id = ?, reviewed_by = ?,
         reviewed_at = NOW(3), rejection_reason = ?
     WHERE id = ?`,
    [
      approve ? 'approved' : 'rejected',
      approve ? input.levelGranted ?? verification.level_requested : null,
      viewer.id,
      viewer.id,
      approve ? null : input.rejectionReason,
      verificationId,
    ],
  );
  if (approve) {
    await dataSource.query(
      `UPDATE users SET verification_level = GREATEST(verification_level, ?) WHERE id = ?`,
      [input.levelGranted ?? verification.level_requested, verification.user_id],
    );
    // A verified provider becomes discoverable. The profile stays private
    // until the first level is granted (FR-11, BR-18).
    await dataSource.query(
      'UPDATE provider_profiles SET is_public = 1, updated_at = NOW(3) WHERE user_id = ?',
      [verification.user_id],
    );
  }

  void createNotification({
    userId: verification.user_id,
    type: 'verification',
    titleEn: approve ? 'Verification approved' : 'Verification rejected',
    titleAm: approve ? 'ማረጋገጫ ተቀባይነት አግኝቷል' : 'ማረጋገጫ ውድቅ ተደርጓል',
    bodyEn: approve
      ? 'Your provider verification was approved.'
      : `Your provider verification was rejected${
          input.rejectionReason ? `: ${input.rejectionReason}` : '.'
        }`,
    bodyAm: approve
      ? 'የአገልግሎት ሰጪ ማረጋገጫዎ ተቀባይነት አግኝቷል።'
      : `የአገልግሎት ሰጪ ማረጋገጫዎ ውድቅ ተደርጓል${
          input.rejectionReason ? `: ${input.rejectionReason}` : '።'
        }`,
    data: { verification_id: verificationId, path: '/provider/verification' },
  }).catch(() => undefined);

  return getVerification(verificationId);
}

export async function listBadges(): Promise<unknown[]> {
  const rows = await dataSource.query(
    `SELECT badge_type, COUNT(*) AS granted
     FROM provider_badges GROUP BY badge_type ORDER BY badge_type`,
  );
  return rows;
}

export async function grantBadge(
  providerId: string,
  viewer: BookingViewer,
  input: { badgeType: string; badgeCode?: string },
): Promise<unknown> {
  if (!isPlatform(viewer)) throw sbmsError('Forbidden', 403, 'FORBIDDEN');
  if (!input.badgeType) throw sbmsError('badge_type is required', 400, 'VALIDATION_FAILED');
  const provider = await dataSource.query(
    'SELECT id FROM provider_profiles WHERE id = ? LIMIT 1',
    [providerId],
  );
  if (!provider.length) throw sbmsError('Provider not found', 404, 'PROVIDER_NOT_FOUND');
  const id = uuidv4();
  await dataSource.query(
    `INSERT INTO provider_badges (id, provider_id, badge_type, badge_code, granted_by)
     VALUES (?, ?, ?, ?, ?)`,
    [id, providerId, input.badgeType, input.badgeCode ?? null, viewer.id],
  );
  const rows = await dataSource.query('SELECT * FROM provider_badges WHERE id = ?', [id]);
  return rows[0];
}

export async function revokeBadge(
  providerId: string,
  badgeId: string,
  viewer: BookingViewer,
  reason: string,
): Promise<void> {
  if (!isPlatform(viewer)) throw sbmsError('Forbidden', 403, 'FORBIDDEN');
  if (!reason) throw sbmsError('reason is required', 400, 'VALIDATION_FAILED');
  const result = await dataSource.query(
    'DELETE FROM provider_badges WHERE id = ? AND provider_id = ?',
    [badgeId, providerId],
  );
  if (!result?.affectedRows) throw sbmsError('Badge not found', 404, 'BADGE_NOT_FOUND');
  await dataSource.query(
    `INSERT INTO moderation_actions (id, target_type, target_id, actor_id, action, reason)
     VALUES (?, 'badge', ?, ?, 'revoke', ?)`,
    [uuidv4(), badgeId, viewer.id, reason],
  );
}

// -------------------------------------------------------------------------
// Categories, meeting places, settings, flags, localization, activity
// -------------------------------------------------------------------------

export async function listAdminCategories(): Promise<unknown[]> {
  return dataSource.query(
    `SELECT id, parent_id, slug, name_en, name_am, icon_url, is_active, sort_order, created_at
     FROM categories ORDER BY sort_order, name_en`,
  );
}

export async function moveCategory(
  categoryId: string,
  parentId: string | null,
): Promise<unknown> {
  const rows = await dataSource.query(
    'SELECT id, parent_id FROM categories WHERE id = ? LIMIT 1',
    [categoryId],
  );
  if (!rows.length) throw sbmsError('Category not found', 404, 'CATEGORY_NOT_FOUND');
  if (parentId) {
    const parent = await dataSource.query(
      'SELECT id FROM categories WHERE id = ? LIMIT 1',
      [parentId],
    );
    if (!parent.length) throw sbmsError('Parent category not found', 404, 'CATEGORY_NOT_FOUND');
    if (parentId === categoryId) {
      throw sbmsError('A category cannot be its own parent', 400, 'VALIDATION_FAILED');
    }
    // Walk up from the new parent; reaching the moved category is a cycle.
    let cursor: string | null = parentId;
    const seen = new Set<string>();
    while (cursor && !seen.has(cursor)) {
      if (cursor === categoryId) {
        throw sbmsError('Moving this category would create a cycle', 409, 'CYCLE_DETECTED');
      }
      seen.add(cursor);
      const next: Array<{ parent_id: string | null }> = await dataSource.query(
        'SELECT parent_id FROM categories WHERE id = ? LIMIT 1',
        [cursor],
      );
      cursor = next[0]?.parent_id ?? null;
    }
  }
  await dataSource.query('UPDATE categories SET parent_id = ? WHERE id = ?', [parentId, categoryId]);
  const updated = await dataSource.query('SELECT * FROM categories WHERE id = ?', [categoryId]);
  return updated[0];
}

export async function disableCategory(categoryId: string): Promise<void> {
  const services = await dataSource.query(
    'SELECT COUNT(*) AS count FROM services WHERE category_id = ? AND is_active = 1 AND deleted_at IS NULL',
    [categoryId],
  );
  if (Number(services[0]?.count ?? 0) > 0) {
    throw sbmsError('Category still has active services', 409, 'STATE_CONFLICT');
  }
  await dataSource.query('UPDATE categories SET is_active = 0 WHERE id = ?', [categoryId]);
}

export async function listAdminMeetingPlaces(): Promise<unknown[]> {
  return dataSource.query('SELECT * FROM meeting_places ORDER BY created_at DESC');
}

export async function createMeetingPlace(input: {
  name: string;
  category: string;
  lat: number;
  lng: number;
  city?: string;
  addressText?: string;
  safetyNotes?: string;
  isVerifiedSafe?: boolean;
}): Promise<unknown> {
  if (!input.name || !input.category) {
    throw sbmsError('name and category are required', 400, 'VALIDATION_FAILED');
  }
  if (!['cafe', 'market', 'mall', 'landmark', 'public_space', 'other'].includes(input.category)) {
    throw sbmsError('Invalid meeting place category', 400, 'VALIDATION_FAILED');
  }
  const id = uuidv4();
  await dataSource.query(
    `INSERT INTO meeting_places
       (id, name, type, category, lat, lng, city, address_text, safety_notes, is_verified_safe)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      input.name,
      input.category,
      input.category,
      input.lat,
      input.lng,
      input.city ?? null,
      input.addressText ?? null,
      input.safetyNotes ?? null,
      input.isVerifiedSafe ? 1 : 0,
    ],
  );
  const rows = await dataSource.query('SELECT * FROM meeting_places WHERE id = ?', [id]);
  return rows[0];
}

export async function updateMeetingPlace(
  placeId: string,
  input: {
    name?: string;
    category?: string;
    safetyNotes?: string;
    isVerifiedSafe?: boolean;
    isActive?: boolean;
  },
): Promise<unknown> {
  const fields: string[] = [];
  const values: unknown[] = [];
  if (input.name !== undefined) { fields.push('name = ?'); values.push(input.name); }
  if (input.category !== undefined) {
    if (!['cafe', 'market', 'mall', 'landmark', 'public_space', 'other'].includes(input.category)) {
      throw sbmsError('Invalid meeting place category', 400, 'VALIDATION_FAILED');
    }
    fields.push('category = ?', 'type = ?');
    values.push(input.category, input.category);
  }
  if (input.safetyNotes !== undefined) { fields.push('safety_notes = ?'); values.push(input.safetyNotes); }
  if (input.isVerifiedSafe !== undefined) { fields.push('is_verified_safe = ?'); values.push(input.isVerifiedSafe ? 1 : 0); }
  if (input.isActive !== undefined) {
    fields.push('is_active = ?', 'active = ?');
    values.push(input.isActive ? 1 : 0, input.isActive ? 1 : 0);
  }
  if (!fields.length) throw sbmsError('No fields to update', 400, 'NO_FIELDS');
  values.push(placeId);
  const result = await dataSource.query(
    `UPDATE meeting_places SET ${fields.join(', ')}, updated_at = NOW(3) WHERE id = ?`,
    values,
  );
  if (!result?.affectedRows) throw sbmsError('Meeting place not found', 404, 'PLACE_NOT_FOUND');
  const rows = await dataSource.query('SELECT * FROM meeting_places WHERE id = ?', [placeId]);
  return rows[0];
}

export async function deactivateMeetingPlace(placeId: string): Promise<void> {
  const result = await dataSource.query(
    'UPDATE meeting_places SET is_active = 0, active = 0 WHERE id = ?',
    [placeId],
  );
  if (!result?.affectedRows) throw sbmsError('Meeting place not found', 404, 'PLACE_NOT_FOUND');
}

export async function listSettings(): Promise<unknown[]> {
  return dataSource.query('SELECT * FROM platform_settings ORDER BY setting_key');
}

export async function putSetting(
  key: string,
  viewer: BookingViewer,
  value: string,
  description?: string,
): Promise<unknown> {
  if (value === undefined) throw sbmsError('value is required', 400, 'VALIDATION_FAILED');
  await dataSource.query(
    `INSERT INTO platform_settings (setting_key, value, description, updated_by)
     VALUES (?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE value = VALUES(value),
       description = COALESCE(VALUES(description), description),
       updated_by = VALUES(updated_by)`,
    [key, value, description ?? null, viewer.id],
  );
  const rows = await dataSource.query(
    'SELECT * FROM platform_settings WHERE setting_key = ?',
    [key],
  );
  return rows[0];
}

export async function listFeatureFlags(): Promise<unknown[]> {
  return dataSource.query('SELECT * FROM feature_flags ORDER BY code');
}

export async function putFeatureFlag(
  code: string,
  viewer: BookingViewer,
  enabled: boolean,
  description?: string,
): Promise<unknown> {
  await dataSource.query(
    `INSERT INTO feature_flags (id, code, is_enabled, description, updated_by)
     VALUES (?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE is_enabled = VALUES(is_enabled),
       description = COALESCE(VALUES(description), description),
       updated_by = VALUES(updated_by)`,
    [uuidv4(), code, enabled ? 1 : 0, description ?? null, viewer.id],
  );
  const rows = await dataSource.query('SELECT * FROM feature_flags WHERE code = ?', [code]);
  return rows[0];
}

export async function listLocalization(locale?: string, prefix?: string): Promise<unknown[]> {
  const conditions: string[] = [];
  const params: unknown[] = [];
  if (locale) { conditions.push('locale = ?'); params.push(locale); }
  if (prefix) { conditions.push('string_key LIKE ?'); params.push(`${prefix}%`); }
  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  return dataSource.query(
    `SELECT locale, string_key, value, updated_at FROM localization_strings ${where}
     ORDER BY locale, string_key LIMIT 1000`,
    params,
  );
}

export async function putLocalization(
  locale: string,
  key: string,
  value: string,
): Promise<unknown> {
  await dataSource.query(
    `INSERT INTO localization_strings (locale, string_key, value)
     VALUES (?, ?, ?)
     ON DUPLICATE KEY UPDATE value = VALUES(value)`,
    [locale, key, value],
  );
  const rows = await dataSource.query(
    'SELECT * FROM localization_strings WHERE locale = ? AND string_key = ?',
    [locale, key],
  );
  return rows[0];
}

const ADMINISTRATOR_ROLE = 'administrator';

/**
 * Read the append-only activity log.
 *
 * Administrators see everything. Every other platform role (support agents)
 * sees only the entity types tied to the queues they handle — issues,
 * moderation and reports. Login history, role changes and configuration
 * events stay administrator-only.
 */
export async function listActivityEvents(
  viewer: BookingViewer,
  filters: {
    actorId?: string;
    type?: string;
    entityType?: string;
    entityId?: string;
    from?: string;
    to?: string;
    limit?: number;
  },
): Promise<unknown[]> {
  const conditions: string[] = [];
  const params: unknown[] = [];

  if (!viewer.roles.includes(ADMINISTRATOR_ROLE)) {
    if (filters.entityType && !SUPPORT_ACTIVITY_ENTITY_TYPES.includes(
      filters.entityType as (typeof SUPPORT_ACTIVITY_ENTITY_TYPES)[number],
    )) {
      throw sbmsError('Activity scope not available', 403, 'FORBIDDEN');
    }
    conditions.push(
      `entity_type IN (${SUPPORT_ACTIVITY_ENTITY_TYPES.map(() => '?').join(', ')})`,
    );
    params.push(...SUPPORT_ACTIVITY_ENTITY_TYPES);
  }

  if (filters.actorId) { conditions.push('actor_id = ?'); params.push(filters.actorId); }
  if (filters.type) { conditions.push('type = ?'); params.push(filters.type); }
  if (filters.entityType) { conditions.push('entity_type = ?'); params.push(filters.entityType); }
  if (filters.entityId) { conditions.push('entity_id = ?'); params.push(filters.entityId); }
  if (filters.from) { conditions.push('occurred_at >= ?'); params.push(new Date(filters.from)); }
  if (filters.to) { conditions.push('occurred_at <= ?'); params.push(new Date(filters.to)); }
  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const limit = Math.min(Math.max(filters.limit ?? 100, 1), 500);
  return dataSource.query(
    `SELECT id, type, actor_id, actor_role, entity_type, entity_id, payload, occurred_at
     FROM activity_events ${where} ORDER BY occurred_at DESC LIMIT ?`,
    [...params, limit],
  );
}
