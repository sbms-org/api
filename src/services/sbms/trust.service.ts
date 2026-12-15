/**
 * src/services/sbms/trust.service.ts
 *
 * Trusted contacts, SOS, blocks, reports, risk flags and blacklist
 * (FR 71-74, 78).
 */

import { createHash } from 'node:crypto';
import { v4 as uuidv4 } from 'uuid';
import { dataSource } from '../../configurations/db.config';
import { sbmsError } from '../../utils/sbms-errors';
import { recordActivity } from '../../utils/sbms-activity';
import { BookingViewer } from './bookings.service';
import { createNotification, notifyPlatformStaff } from './notifications.service';
import { suspendUser, unsuspendUser } from './users.service';

interface QueryManager {
  query(sql: string, params?: unknown[]): Promise<any>;
}

const PLATFORM_ROLES = new Set(['support_agent', 'administrator']);

function isPlatform(viewer: BookingViewer): boolean {
  return viewer.roles.some((role) => PLATFORM_ROLES.has(role));
}

function staffRole(viewer: BookingViewer): string {
  return viewer.roles.includes('administrator') ? 'administrator' : 'support_agent';
}

export async function listTrustedContacts(viewer: BookingViewer): Promise<unknown[]> {
  return dataSource.query(
    `SELECT id, name, phone, relationship, is_active, created_at
     FROM trusted_contacts WHERE user_id = ? AND is_active = 1 ORDER BY created_at`,
    [viewer.id],
  );
}

export async function addTrustedContact(
  viewer: BookingViewer,
  input: { name: string; phone: string; relationship?: string },
): Promise<unknown> {
  if (!input.name || !input.phone) {
    throw sbmsError('name and phone are required', 400, 'VALIDATION_FAILED');
  }
  const count = await dataSource.query(
    'SELECT COUNT(*) AS count FROM trusted_contacts WHERE user_id = ? AND is_active = 1',
    [viewer.id],
  );
  if (Number(count[0]?.count ?? 0) >= 5) {
    throw sbmsError('At most 5 trusted contacts are allowed', 409, 'LIMIT_REACHED');
  }
  const id = uuidv4();
  await dataSource.query(
    `INSERT INTO trusted_contacts (id, user_id, name, phone, relationship)
     VALUES (?, ?, ?, ?, ?)`,
    [id, viewer.id, input.name, input.phone, input.relationship ?? null],
  );
  const rows = await dataSource.query('SELECT * FROM trusted_contacts WHERE id = ?', [id]);
  return rows[0];
}

export async function updateTrustedContact(
  contactId: string,
  viewer: BookingViewer,
  input: { name?: string; phone?: string; relationship?: string; isActive?: boolean },
): Promise<unknown> {
  const fields: string[] = [];
  const values: unknown[] = [];
  if (input.name !== undefined) { fields.push('name = ?'); values.push(input.name); }
  if (input.phone !== undefined) { fields.push('phone = ?'); values.push(input.phone); }
  if (input.relationship !== undefined) { fields.push('relationship = ?'); values.push(input.relationship); }
  if (input.isActive !== undefined) { fields.push('is_active = ?'); values.push(input.isActive ? 1 : 0); }
  if (!fields.length) throw sbmsError('No fields to update', 400, 'NO_FIELDS');
  values.push(contactId, viewer.id);
  const result = await dataSource.query(
    `UPDATE trusted_contacts SET ${fields.join(', ')} WHERE id = ? AND user_id = ?`,
    values,
  );
  if (!result?.affectedRows) {
    throw sbmsError('Trusted contact not found', 404, 'CONTACT_NOT_FOUND');
  }
  const rows = await dataSource.query('SELECT * FROM trusted_contacts WHERE id = ?', [contactId]);
  return rows[0];
}

export async function removeTrustedContact(
  contactId: string,
  viewer: BookingViewer,
): Promise<void> {
  const result = await dataSource.query(
    'DELETE FROM trusted_contacts WHERE id = ? AND user_id = ?',
    [contactId, viewer.id],
  );
  if (!result?.affectedRows) {
    throw sbmsError('Trusted contact not found', 404, 'CONTACT_NOT_FOUND');
  }
}

export async function triggerSos(
  viewer: BookingViewer,
  input: { bookingId?: string; lat?: number; lng?: number; message?: string },
): Promise<unknown> {
  if (input.bookingId) {
    const booking = await dataSource.query(
      `SELECT client_id, provider_user_id, assigned_staff_id, broker_id
       FROM bookings WHERE id = ? LIMIT 1`,
      [input.bookingId],
    );
    if (!booking.length) throw sbmsError('Booking not found', 404, 'BOOKING_NOT_FOUND');
    const row = booking[0];
    if (
      ![row.client_id, row.provider_user_id, row.assigned_staff_id, row.broker_id].includes(
        viewer.id,
      ) &&
      !isPlatform(viewer)
    ) {
      throw sbmsError('Booking not found', 404, 'BOOKING_NOT_FOUND');
    }
  }
  const id = uuidv4();
  await dataSource.query(
    `INSERT INTO sos_events (id, user_id, booking_id, lat, lng)
     VALUES (?, ?, ?, ?, ?)`,
    [id, viewer.id, input.bookingId ?? null, input.lat ?? null, input.lng ?? null],
  );
  return getSos(id, viewer);
}

export async function getSos(sosId: string, viewer: BookingViewer): Promise<unknown> {
  const rows = await dataSource.query('SELECT * FROM sos_events WHERE id = ? LIMIT 1', [sosId]);
  if (!rows.length) throw sbmsError('SOS event not found', 404, 'SOS_NOT_FOUND');
  if (rows[0].user_id !== viewer.id && !isPlatform(viewer)) {
    throw sbmsError('SOS event not found', 404, 'SOS_NOT_FOUND');
  }
  return rows[0];
}

export async function resolveSos(
  sosId: string,
  viewer: BookingViewer,
  input: { resolution?: string },
): Promise<unknown> {
  if (!isPlatform(viewer)) throw sbmsError('Forbidden', 403, 'FORBIDDEN');
  const rows = await dataSource.query('SELECT id FROM sos_events WHERE id = ? LIMIT 1', [sosId]);
  if (!rows.length) throw sbmsError('SOS event not found', 404, 'SOS_NOT_FOUND');
  await dataSource.query(
    `UPDATE sos_events SET resolved_at = NOW(3), resolved_by = ? WHERE id = ?`,
    [viewer.id, sosId],
  );
  return getSos(sosId, viewer);
}

export async function listBlocks(viewer: BookingViewer): Promise<unknown[]> {
  return dataSource.query(
    `SELECT blocked_user_id, reason, created_at FROM user_blocks WHERE user_id = ?`,
    [viewer.id],
  );
}

export async function blockUser(
  viewer: BookingViewer,
  input: { blockedId: string; reason?: string },
): Promise<unknown> {
  if (!input.blockedId || input.blockedId === viewer.id) {
    throw sbmsError('A different blocked_id is required', 400, 'VALIDATION_FAILED');
  }
  const target = await dataSource.query('SELECT id FROM users WHERE id = ? LIMIT 1', [input.blockedId]);
  if (!target.length) throw sbmsError('User not found', 404, 'USER_NOT_FOUND');
  await dataSource.query(
    `INSERT INTO user_blocks (user_id, blocked_user_id, reason)
     VALUES (?, ?, ?)
     ON DUPLICATE KEY UPDATE reason = VALUES(reason)`,
    [viewer.id, input.blockedId, input.reason ?? null],
  );
  return { blocked_user_id: input.blockedId, reason: input.reason ?? null };
}

export async function unblockUser(
  blockedUserId: string,
  viewer: BookingViewer,
): Promise<void> {
  await dataSource.query(
    'DELETE FROM user_blocks WHERE user_id = ? AND blocked_user_id = ?',
    [viewer.id, blockedUserId],
  );
}

export async function createReport(
  viewer: BookingViewer,
  input: { targetType: string; targetId: string; reason: string; details?: string },
): Promise<unknown> {
  if (!input.targetType || !input.targetId || !input.reason) {
    throw sbmsError('target_type, target_id and reason are required', 400, 'VALIDATION_FAILED');
  }
  const id = uuidv4();
  await dataSource.query(
    `INSERT INTO reports
       (id, reporter_id, target_type, target_id, subject_type, subject_id, reason, details)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      viewer.id,
      input.targetType,
      input.targetId,
      input.targetType,
      input.targetId,
      input.reason,
      input.details ?? null,
    ],
  );
  const rows = await dataSource.query('SELECT * FROM reports WHERE id = ?', [id]);

  void notifyPlatformStaff({
    type: 'report',
    titleEn: 'New report',
    titleAm: 'አዲስ ሪፖርት',
    bodyEn: `A ${input.targetType} was reported: ${input.reason}`,
    bodyAm: `${input.targetType} ሪፖርት ተደርጓል፦ ${input.reason}`,
    data: { report_id: id, path: `/reports` },
  }).catch(() => undefined);

  return rows[0];
}

export async function listMyReports(viewer: BookingViewer): Promise<unknown[]> {
  return dataSource.query(
    `SELECT id, target_type, target_id, reason, status, created_at, updated_at
     FROM reports WHERE reporter_id = ? ORDER BY created_at DESC`,
    [viewer.id],
  );
}

export async function adminListReports(status?: string): Promise<unknown[]> {
  const params: unknown[] = [];
  let where = '';
  if (status) {
    where = 'WHERE status = ?';
    params.push(status);
  }
  return dataSource.query(
    `SELECT * FROM reports ${where} ORDER BY created_at DESC LIMIT 200`,
    params,
  );
}

export async function adminUpdateReport(
  reportId: string,
  viewer: BookingViewer,
  input: { status?: string; reviewerId?: string; outcome?: string },
): Promise<unknown> {
  if (!isPlatform(viewer)) throw sbmsError('Forbidden', 403, 'FORBIDDEN');
  if (input.status && !['new', 'in_review', 'resolved', 'dismissed'].includes(input.status)) {
    throw sbmsError('Invalid report status', 400, 'VALIDATION_FAILED');
  }
  const fields: string[] = [];
  const values: unknown[] = [];
  if (input.status !== undefined) { fields.push('status = ?'); values.push(input.status); }
  if (input.outcome !== undefined) { fields.push('outcome = ?'); values.push(input.outcome); }
  if (input.reviewerId !== undefined) { fields.push('reviewer_id = ?'); values.push(input.reviewerId); }
  else { fields.push('reviewer_id = COALESCE(reviewer_id, ?)'); values.push(viewer.id); }
  if (!fields.length) throw sbmsError('No fields to update', 400, 'NO_FIELDS');
  values.push(reportId);
  const result = await dataSource.query(
    `UPDATE reports SET ${fields.join(', ')}, updated_at = NOW(3) WHERE id = ?`,
    values,
  );
  if (!result?.affectedRows) throw sbmsError('Report not found', 404, 'REPORT_NOT_FOUND');
  await recordActivity({
    type: 'report.updated',
    actorId: viewer.id,
    actorRole: staffRole(viewer),
    entityType: 'report',
    entityId: reportId,
    payload: { status: input.status, outcome: input.outcome },
  });
  const rows = await dataSource.query('SELECT * FROM reports WHERE id = ?', [reportId]);
  const report = rows[0];

  if (
    report?.reporter_id &&
    ['resolved', 'dismissed'].includes(String(input.status ?? ''))
  ) {
    const resolved = input.status === 'resolved';
    void createNotification({
      userId: report.reporter_id,
      type: 'report',
      titleEn: resolved ? 'Report resolved' : 'Report closed',
      titleAm: resolved ? 'ሪፖርትዎ ተፈትቷል' : 'ሪፖርትዎ ተዘግቷል',
      bodyEn: resolved
        ? `Your report was resolved${input.outcome ? `: ${input.outcome}` : '.'}`
        : `Your report was reviewed and closed${input.outcome ? `: ${input.outcome}` : '.'}`,
      bodyAm: resolved
        ? `ሪፖርትዎ ተፈትቷል${input.outcome ? `፦ ${input.outcome}` : '።'}`
        : `ሪፖርትዎ ተገምግሞ ተዘግቷል${input.outcome ? `፦ ${input.outcome}` : '።'}`,
      data: { report_id: reportId, path: '/notifications' },
    }).catch(() => undefined);
  }

  return report;
}

export async function listRiskFlags(): Promise<unknown[]> {
  return dataSource.query(
    `SELECT rf.*, u.full_name FROM risk_flags rf
     JOIN users u ON u.id = rf.user_id
     WHERE rf.resolved_at IS NULL ORDER BY rf.flagged_at DESC LIMIT 200`,
  );
}

export async function reviewRiskFlag(
  flagId: string,
  viewer: BookingViewer,
  input: { action: 'dismiss' | 'resolve' | 'action'; note?: string },
): Promise<unknown> {
  if (!isPlatform(viewer)) throw sbmsError('Forbidden', 403, 'FORBIDDEN');
  const rows = await dataSource.query('SELECT * FROM risk_flags WHERE id = ? LIMIT 1', [flagId]);
  if (!rows.length) throw sbmsError('Risk flag not found', 404, 'FLAG_NOT_FOUND');
  await dataSource.query(
    `UPDATE risk_flags SET resolved_at = NOW(3), details = CONCAT(COALESCE(details,''), ?)
     WHERE id = ?`,
    [`\n[review ${new Date().toISOString()} by ${viewer.id}: ${input.action}${input.note ? ` — ${input.note}` : ''}]`, flagId],
  );
  const updated = await dataSource.query('SELECT * FROM risk_flags WHERE id = ?', [flagId]);
  await recordActivity({
    type: 'moderation.risk_flag_reviewed',
    actorId: viewer.id,
    actorRole: staffRole(viewer),
    entityType: 'moderation',
    entityId: flagId,
    payload: { action: input.action, note: input.note ?? null },
  });
  return updated[0];
}

export async function suspendAccount(
  userId: string,
  viewer: BookingViewer,
  reason: string,
): Promise<unknown> {
  if (!isPlatform(viewer)) throw sbmsError('Forbidden', 403, 'FORBIDDEN');
  if (!reason) throw sbmsError('reason is required', 400, 'VALIDATION_FAILED');
  const target = await dataSource.query('SELECT id FROM users WHERE id = ? LIMIT 1', [userId]);
  if (!target.length) throw sbmsError('User not found', 404, 'USER_NOT_FOUND');
  await dataSource.transaction(async (manager: QueryManager) => {
    await manager.query(
      `INSERT INTO user_suspensions (id, user_id, reason, suspended_by)
       VALUES (?, ?, ?, ?)`,
      [uuidv4(), userId, reason, viewer.id],
    );
    await manager.query(
      `INSERT INTO activity_events (id, type, actor_id, entity_type, entity_id, payload)
       VALUES (?, 'user.suspended', ?, 'user', ?, ?)`,
      [uuidv4(), viewer.id, userId, JSON.stringify({ reason })],
    );
  });
  await suspendUser(viewer, userId);

  // `security` bypasses quiet hours; a suspension must reach the account.
  void createNotification({
    userId,
    type: 'security',
    titleEn: 'Account suspended',
    titleAm: 'መለያ ተቆልፏል',
    bodyEn: `Your account was suspended: ${reason}`,
    bodyAm: `መለያዎ ተቆልፏል፦ ${reason}`,
    data: { path: '/support' },
  }).catch(() => undefined);

  return { user_id: userId, status: 'suspended' };
}

export async function unsuspendAccount(
  userId: string,
  viewer: BookingViewer,
): Promise<unknown> {
  if (!isPlatform(viewer)) throw sbmsError('Forbidden', 403, 'FORBIDDEN');
  await dataSource.query(
    `UPDATE user_suspensions SET lifted_at = NOW(3), lifted_by = ?
     WHERE user_id = ? AND lifted_at IS NULL`,
    [viewer.id, userId],
  );
  await unsuspendUser(viewer, userId);

  void createNotification({
    userId,
    type: 'security',
    titleEn: 'Account restored',
    titleAm: 'መለያ ተመልሷል',
    bodyEn: 'Your account suspension was lifted. You can sign in again.',
    bodyAm: 'የመለያዎ እገዳ ተነስቷል። እንደገና መግባት ይችላሉ።',
    data: { path: '/notifications' },
  }).catch(() => undefined);

  return { user_id: userId, status: 'active' };
}

function hashIdentifier(identifier: string): string {
  return createHash('sha256').update(identifier.trim().toLowerCase()).digest('hex');
}

export async function listBlacklist(): Promise<unknown[]> {
  return dataSource.query(
    `SELECT id, identifier, type, reason, added_at, expires_at
     FROM blacklist_entries ORDER BY added_at DESC LIMIT 200`,
  );
}

export async function addBlacklist(
  viewer: BookingViewer,
  input: { identifier: string; type: string; reason?: string; expiresAt?: string },
): Promise<unknown> {
  if (!isPlatform(viewer)) throw sbmsError('Forbidden', 403, 'FORBIDDEN');
  if (!input.identifier || !input.type) {
    throw sbmsError('identifier and type are required', 400, 'VALIDATION_FAILED');
  }
  const id = uuidv4();
  await dataSource.query(
    `INSERT INTO blacklist_entries (id, identifier, type, reason, added_by, expires_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [
      id,
      hashIdentifier(input.identifier),
      input.type,
      input.reason ?? null,
      viewer.id,
      input.expiresAt ?? null,
    ],
  );
  const rows = await dataSource.query(
    'SELECT id, identifier, type, reason, added_at, expires_at FROM blacklist_entries WHERE id = ?',
    [id],
  );
  return rows[0];
}

export async function removeBlacklist(entryId: string): Promise<void> {
  const result = await dataSource.query('DELETE FROM blacklist_entries WHERE id = ?', [entryId]);
  if (!result?.affectedRows) throw sbmsError('Blacklist entry not found', 404, 'ENTRY_NOT_FOUND');
}
