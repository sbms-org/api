/**
 * src/services/sbms/providers.service.ts
 *
 * Service provider profile, areas, working hours, verification, stats.
 */

import { v4 as uuidv4 } from 'uuid';
import { dataSource } from '../../configurations/db.config';
import { notifyPlatformStaff } from './notifications.service';
import { getPublicProviderReviews } from './reviewSummaries.service';

function makeError(msg: string, status: number, errorCode: string): Error & { status: number; errorCode: string } {
  const e = new Error(msg) as Error & { status: number; errorCode: string };
  e.status = status; e.errorCode = errorCode; return e;
}

export async function searchProviders(filters: {
  lat?: string; lng?: string; radiusKm?: string; categoryId?: string;
  isAvailable?: string; minRating?: string; limit?: number;
}): Promise<unknown> {
  const limit = Math.min(Number(filters.limit ?? 20), 100);
  const conditions: string[] = ['pp.is_public = 1'];
  const params: unknown[] = [];
  if (filters.isAvailable !== undefined) {
    conditions.push('pp.is_available = ?');
    params.push(filters.isAvailable === 'true' ? 1 : 0);
  }
  if (filters.minRating) {
    conditions.push('pp.avg_rating >= ?');
    params.push(Number(filters.minRating));
  }
  if (filters.categoryId) {
    conditions.push('EXISTS (SELECT 1 FROM services s WHERE s.provider_id = pp.id AND s.category_id = ? AND s.is_active = 1)');
    params.push(filters.categoryId);
  }

  let distanceSelect = '';
  if (filters.lat && filters.lng) {
    const lat = Number(filters.lat);
    const lng = Number(filters.lng);
    const radiusKm = Number(filters.radiusKm ?? 10);
    // Bounding box prefilter
    const latDelta = radiusKm / 111.0;
    const lngDelta = radiusKm / (111.0 * Math.cos((lat * Math.PI) / 180));
    conditions.push('pp.home_lat BETWEEN ? AND ?');
    params.push(lat - latDelta, lat + latDelta);
    conditions.push('pp.home_lng BETWEEN ? AND ?');
    params.push(lng - lngDelta, lng + lngDelta);
    // Exact distance filter using ST_Distance_Sphere
    conditions.push('ST_Distance_Sphere(POINT(pp.home_lng, pp.home_lat), POINT(?, ?)) / 1000 <= ?');
    params.push(lng, lat, radiusKm);
    distanceSelect = `, ST_Distance_Sphere(POINT(pp.home_lng, pp.home_lat), POINT(${lng}, ${lat})) / 1000 AS distance_km`;
  }

  const where = `WHERE ${conditions.join(' AND ')}`;
  // BR-04: discovery shows an approximate service location, never an exact
  // home address. Two decimal places (~1 km) is enough for map discovery and
  // the exact point is revealed only inside a confirmed booking.
  const rows = await dataSource.query(
    `SELECT pp.id, pp.user_id, pp.display_name, pp.avg_rating, pp.total_bookings,
            pp.is_available, pp.accepting_bookings,
            ROUND(pp.home_lat, 2) AS home_lat, ROUND(pp.home_lng, 2) AS home_lng,
            pp.verification_level${distanceSelect}
     FROM provider_profiles pp ${where} ORDER BY pp.avg_rating DESC LIMIT ?`,
    [...params, limit],
  );
  return { data: rows, meta: { limit } };
}

export async function getProviderProfile(id: string): Promise<unknown> {
  const rows = await dataSource.query(
    `SELECT pp.*, u.avatar_url
       FROM provider_profiles pp
       JOIN users u ON u.id = pp.user_id
      WHERE pp.id = ? LIMIT 1`,
    [id],
  );
  if (!rows?.length) throw makeError('Provider not found', 404, 'PROVIDER_NOT_FOUND');
  const profile = rows[0] as Record<string, unknown>;
  // BR-04: public profile carries a coarse location only.
  if (profile.home_lat != null) profile.home_lat = Math.round(Number(profile.home_lat) * 100) / 100;
  if (profile.home_lng != null) profile.home_lng = Math.round(Number(profile.home_lng) * 100) / 100;
  return profile;
}

export async function getProviderReviews(
  id: string,
  limit?: number,
  offset?: number,
): Promise<{
  items: unknown[];
  total: number;
  limit: number;
  offset: number;
  has_more: boolean;
}> {
  return getPublicProviderReviews(id, { limit, offset });
}

export async function getMyProviderProfile(userId: string): Promise<unknown | null> {
  const rows = await dataSource.query('SELECT * FROM provider_profiles WHERE user_id = ? LIMIT 1', [userId]);
  return rows?.[0] ?? null;
}

export async function createMyProviderProfile(userId: string, data: {
  displayName: string; bio?: string; yearsExperience?: number; serviceRadiusM?: number;
  homeLat?: number; homeLng?: number;
}): Promise<unknown> {
  const existing = await getMyProviderProfile(userId);
  if (existing) throw makeError('Profile already exists', 409, 'PROFILE_EXISTS');
  const id = uuidv4();
  await dataSource.query(
    `INSERT INTO provider_profiles (id, user_id, display_name, bio, years_experience, service_radius_m, home_lat, home_lng, is_public, accepting_bookings, is_available)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, 1, 1)`,
    [id, userId, data.displayName, data.bio ?? null, data.yearsExperience ?? 0, data.serviceRadiusM ?? 5000,
      data.homeLat ?? null, data.homeLng ?? null],
  );
  return getMyProviderProfile(userId);
}

export async function updateMyProviderProfile(userId: string, data: Partial<{
  displayName: string; bio: string; yearsExperience: number; serviceRadiusM: number;
  homeLat: number; homeLng: number; isAvailable: boolean; acceptingBookings: boolean;
  isPublic: boolean;
}>): Promise<unknown> {
  const fields: string[] = [];
  const values: unknown[] = [];
  if (data.displayName !== undefined) { fields.push('display_name = ?'); values.push(data.displayName); }
  if (data.bio !== undefined) { fields.push('bio = ?'); values.push(data.bio); }
  if (data.yearsExperience !== undefined) { fields.push('years_experience = ?'); values.push(data.yearsExperience); }
  if (data.serviceRadiusM !== undefined) { fields.push('service_radius_m = ?'); values.push(data.serviceRadiusM); }
  if (data.homeLat !== undefined) { fields.push('home_lat = ?'); values.push(data.homeLat); }
  if (data.homeLng !== undefined) { fields.push('home_lng = ?'); values.push(data.homeLng); }
  if (data.isAvailable !== undefined) { fields.push('is_available = ?'); values.push(data.isAvailable ? 1 : 0); }
  if (data.acceptingBookings !== undefined) { fields.push('accepting_bookings = ?'); values.push(data.acceptingBookings ? 1 : 0); }
  if (data.isPublic !== undefined) { fields.push('is_public = ?'); values.push(data.isPublic ? 1 : 0); }
  if (!fields.length) throw makeError('No fields', 400, 'NO_FIELDS');
  values.push(userId);
  await dataSource.query(`UPDATE provider_profiles SET ${fields.join(', ')}, updated_at = NOW(3) WHERE user_id = ?`, values);
  return getMyProviderProfile(userId);
}

export async function listServiceAreas(userId: string): Promise<unknown[]> {
  const pp = await getMyProviderProfile(userId) as { id: string } | null;
  if (!pp) throw makeError('Provider profile not found', 404, 'NO_PROVIDER_PROFILE');
  return dataSource.query(
    'SELECT * FROM service_areas WHERE provider_id = ? ORDER BY is_default DESC, created_at ASC',
    [pp.id],
  );
}

export async function addServiceArea(userId: string, data: {
  kind: string; centerLat?: number; centerLng?: number; radiusM?: number; radiusKm?: number; isDefault?: boolean;
}): Promise<unknown> {
  const pp = await getMyProviderProfile(userId) as { id: string } | null;
  if (!pp) throw makeError('Provider profile not found', 404, 'NO_PROVIDER_PROFILE');
  const id = uuidv4();
  await dataSource.query(
    'INSERT INTO service_areas (id, provider_id, kind, center_lat, center_lng, radius_m, radius_km, is_default) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    [id, pp.id, data.kind, data.centerLat ?? null, data.centerLng ?? null, data.radiusM ?? null, data.radiusKm ?? null, data.isDefault ? 1 : 0],
  );
  const rows = await dataSource.query('SELECT * FROM service_areas WHERE id = ? LIMIT 1', [id]);
  return rows[0];
}

export async function removeServiceArea(userId: string, areaId: string): Promise<void> {
  const pp = await getMyProviderProfile(userId) as { id: string } | null;
  if (!pp) throw makeError('Provider profile not found', 404, 'NO_PROVIDER_PROFILE');
  await dataSource.query('DELETE FROM service_areas WHERE id = ? AND provider_id = ?', [areaId, pp.id]);
}

export async function setWorkingHours(userId: string, hours: Array<{
  weekday: number; startMin: number; endMin: number; slotMin?: number;
}>): Promise<unknown> {
  const pp = await getMyProviderProfile(userId) as { id: string } | null;
  if (!pp) throw makeError('Provider profile not found', 404, 'NO_PROVIDER_PROFILE');
  for (const h of hours) {
    const id = uuidv4();
    await dataSource.query(
      `INSERT INTO provider_working_hours (id, provider_id, weekday, start_min, end_min, slot_min, is_active)
       VALUES (?, ?, ?, ?, ?, ?, 1)
       ON DUPLICATE KEY UPDATE start_min = VALUES(start_min), end_min = VALUES(end_min), slot_min = VALUES(slot_min), is_active = 1`,
      [id, pp.id, h.weekday, h.startMin, h.endMin, h.slotMin ?? 30],
    );
  }
  return dataSource.query('SELECT * FROM provider_working_hours WHERE provider_id = ? AND is_active = 1', [pp.id]);
}

export async function listWorkingHours(userId: string): Promise<unknown[]> {
  const pp = await getMyProviderProfile(userId) as { id: string } | null;
  if (!pp) throw makeError('Provider profile not found', 404, 'NO_PROVIDER_PROFILE');
  return dataSource.query(
    `SELECT id, weekday, start_min, end_min, slot_min, is_active
     FROM provider_working_hours WHERE provider_id = ? AND is_active = 1
     ORDER BY weekday, start_min`,
    [pp.id],
  );
}

export async function updateServiceArea(userId: string, areaId: string, data: {
  kind?: string; centerLat?: number; centerLng?: number; radiusM?: number; radiusKm?: number; isDefault?: boolean;
}): Promise<unknown> {
  const pp = await getMyProviderProfile(userId) as { id: string } | null;
  if (!pp) throw makeError('Provider profile not found', 404, 'NO_PROVIDER_PROFILE');
  const fields: string[] = [];
  const values: unknown[] = [];
  if (data.kind !== undefined) { fields.push('kind = ?'); values.push(data.kind); }
  if (data.centerLat !== undefined) { fields.push('center_lat = ?'); values.push(data.centerLat); }
  if (data.centerLng !== undefined) { fields.push('center_lng = ?'); values.push(data.centerLng); }
  if (data.radiusM !== undefined) { fields.push('radius_m = ?'); values.push(data.radiusM); }
  if (data.radiusKm !== undefined) { fields.push('radius_km = ?'); values.push(data.radiusKm); }
  if (data.isDefault !== undefined) { fields.push('is_default = ?'); values.push(data.isDefault ? 1 : 0); }
  if (!fields.length) throw makeError('No fields', 400, 'NO_FIELDS');
  values.push(areaId, pp.id);
  await dataSource.query(
    `UPDATE service_areas SET ${fields.join(', ')} WHERE id = ? AND provider_id = ?`,
    values,
  );
  const rows = await dataSource.query(
    'SELECT * FROM service_areas WHERE id = ? AND provider_id = ? LIMIT 1',
    [areaId, pp.id],
  );
  if (!rows.length) throw makeError('Service area not found', 404, 'AREA_NOT_FOUND');
  return rows[0];
}

export async function submitMyVerification(userId: string, data: {
  type: string; levelRequested: number; documentUrl?: string;
}): Promise<unknown> {
  const id = uuidv4();
  await dataSource.query(
    `INSERT INTO verifications (id, user_id, type, level_requested, document_url, status, submitted_at)
     VALUES (?, ?, ?, ?, ?, 'pending', NOW(3))`,
    [id, userId, data.type ?? 'identity', data.levelRequested ?? 1, data.documentUrl ?? null],
  );
  const rows = await dataSource.query('SELECT * FROM verifications WHERE id = ? LIMIT 1', [id]);
  return rows[0];
}

export async function getMyVerifications(userId: string): Promise<unknown[]> {
  return dataSource.query(
    `SELECT id, type, level_requested, document_url, status,
            rejection_reason, submitted_at, reviewed_at
     FROM verifications WHERE user_id = ? ORDER BY submitted_at DESC`,
    [userId],
  );
}

export async function getMyBadges(userId: string): Promise<unknown[]> {
  const pp = await getMyProviderProfile(userId) as { id: string } | null;
  if (!pp) throw makeError('Provider profile not found', 404, 'NO_PROVIDER_PROFILE');
  return dataSource.query(
    `SELECT pb.id, pb.badge_type, pb.badge_code, pb.granted_at, pb.expires_at
     FROM provider_badges pb
     WHERE pb.provider_id = ? AND (pb.expires_at IS NULL OR pb.expires_at > NOW())
     ORDER BY pb.granted_at DESC`,
    [pp.id],
  );
}

export async function submitVerification(targetUserId: string, reviewerId: string, data: {
  type: string; levelRequested: number; documentUrl?: string;
}): Promise<unknown> {
  const id = uuidv4();
  await dataSource.query(
    `INSERT INTO verifications (id, user_id, type, level_requested, document_url, status, reviewer_id, submitted_at)
     VALUES (?, ?, ?, ?, ?, 'pending', ?, NOW(3))`,
    [id, targetUserId, data.type ?? 'identity', data.levelRequested ?? 1, data.documentUrl ?? null, reviewerId],
  );
  const rows = await dataSource.query('SELECT * FROM verifications WHERE id = ? LIMIT 1', [id]);

  void notifyPlatformStaff({
    type: 'verification',
    titleEn: 'New verification request',
    titleAm: 'አዲስ የማረጋገጫ ጥያቄ',
    bodyEn: 'A provider submitted documents for verification.',
    bodyAm: 'አገልግሎት ሰጪ ለማረጋገጫ ሰነዶችን አስገብቷል።',
    data: { verification_id: id, path: '/verifications' },
  }).catch(() => undefined);

  return rows[0];
}

export async function getProviderStats(userId: string): Promise<unknown> {
  const pp = await getMyProviderProfile(userId) as { id: string; total_bookings: number; avg_rating: string; completion_rate: string } | null;
  if (!pp) throw makeError('Provider profile not found', 404, 'NO_PROVIDER_PROFILE');
  const earningsRows = await dataSource.query(
    `SELECT COALESCE(SUM(le.amount_minor), 0) AS total_earnings
     FROM ledger_entries le WHERE le.party_id = ? AND le.direction = 'credit'`,
    [userId],
  );
  return {
    total_bookings: pp.total_bookings,
    avg_rating: pp.avg_rating,
    completion_rate: pp.completion_rate,
    total_earnings_minor: earningsRows[0]?.total_earnings ?? 0,
  };
}

type QueryManager = { query(sql: string, params?: unknown[]): Promise<any> };

/**
 * Recompute avg_rating, rating_count, total_reviews from published client→provider reviews.
 * Call inside the same transaction as INSERT INTO reviews.
 */
export async function recomputeProviderRatingStats(
  manager: QueryManager,
  providerProfileId: string,
): Promise<void> {
  await manager.query(
    `UPDATE provider_profiles pp
     SET
       avg_rating = COALESCE((
         SELECT ROUND(AVG(r.rating), 2)
         FROM reviews r
         INNER JOIN bookings b ON b.id = r.booking_id
         WHERE b.provider_id = pp.id
           AND r.is_published = 1
       ), 0),
       rating_count = COALESCE((
         SELECT COUNT(*)
         FROM reviews r
         INNER JOIN bookings b ON b.id = r.booking_id
         WHERE b.provider_id = pp.id
           AND r.is_published = 1
       ), 0),
       total_reviews = COALESCE((
         SELECT COUNT(*)
         FROM reviews r
         INNER JOIN bookings b ON b.id = r.booking_id
         WHERE b.provider_id = pp.id
           AND r.is_published = 1
       ), 0),
       -- keep rating_avg in sync if any legacy/query path still uses it
       rating_avg = COALESCE((
         SELECT ROUND(AVG(r.rating), 2)
         FROM reviews r
         INNER JOIN bookings b ON b.id = r.booking_id
         WHERE b.provider_id = pp.id
           AND r.is_published = 1
       ), 0),
       updated_at = NOW(3)
     WHERE pp.id = ?`,
    [providerProfileId],
  );
}

/**
 * Recompute total_bookings and completion_rate after a booking reaches completed/settled
 * (or leaves that set). Call inside the same transaction as the status change.
 */
export async function recomputeProviderBookingStats(
  manager: QueryManager,
  providerProfileId: string,
): Promise<void> {
  await manager.query(
    `UPDATE provider_profiles pp
     SET
       total_bookings = (
         SELECT COUNT(*)
         FROM bookings b
         WHERE b.provider_id = pp.id
           AND b.status IN ('completed', 'settled')
       ),
       completion_rate = COALESCE((
         SELECT ROUND(
           SUM(CASE WHEN b.status IN ('completed', 'settled') THEN 1 ELSE 0 END)
           / NULLIF(SUM(CASE WHEN b.status IN (
                'completed','settled','cancelled','no_show','declined','expired'
              ) THEN 1 ELSE 0 END), 0)
         , 3)
         FROM bookings b
         WHERE b.provider_id = pp.id
       ), 0),
       updated_at = NOW(3)
     WHERE pp.id = ?`,
    [providerProfileId],
  );
}
