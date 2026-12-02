/**
 * src/services/sbms/places.service.ts
 *
 * Saved places, public meeting places and provider follows (FR 19, 20, 32).
 */

import { v4 as uuidv4 } from 'uuid';
import { dataSource } from '../../configurations/db.config';
import { sbmsError } from '../../utils/sbms-errors';

const EARTH_RADIUS_M = 6371000;

function distanceMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
): number {
  const toRad = (value: number) => (value * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.sqrt(a));
}

// ---------------------------------------------------------------------------
// Saved places
// ---------------------------------------------------------------------------

export async function listSavedPlaces(userId: string): Promise<unknown[]> {
  return dataSource.query(
    `SELECT id, label, address, address_text, landmark, lat, lng, is_default, created_at, updated_at
     FROM saved_places
     WHERE user_id = ? AND deleted_at IS NULL
     ORDER BY is_default DESC, created_at DESC`,
    [userId],
  );
}

export async function createSavedPlace(
  userId: string,
  data: {
    label?: string;
    address?: string;
    addressText?: string;
    landmark?: string;
    lat: number;
    lng: number;
    isDefault?: boolean;
  },
): Promise<unknown> {
  if (!Number.isFinite(data.lat) || data.lat < -90 || data.lat > 90) {
    throw sbmsError('lat must be between -90 and 90', 400, 'VALIDATION_FAILED');
  }
  if (!Number.isFinite(data.lng) || data.lng < -180 || data.lng > 180) {
    throw sbmsError('lng must be between -180 and 180', 400, 'VALIDATION_FAILED');
  }

  const id = uuidv4();
  await dataSource.transaction(async (manager) => {
    if (data.isDefault) {
      await manager.query(
        'UPDATE saved_places SET is_default = 0 WHERE user_id = ? AND deleted_at IS NULL',
        [userId],
      );
    }
    await manager.query(
      `INSERT INTO saved_places
         (id, user_id, label, address, address_text, landmark, lat, lng, is_default)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        userId,
        data.label ?? '',
        data.address ?? null,
        data.addressText ?? null,
        data.landmark ?? null,
        data.lat,
        data.lng,
        data.isDefault ? 1 : 0,
      ],
    );
  });

  return getSavedPlace(userId, id);
}

export async function getSavedPlace(userId: string, placeId: string): Promise<unknown> {
  const rows = await dataSource.query(
    `SELECT id, label, address, address_text, landmark, lat, lng, is_default, created_at, updated_at
     FROM saved_places WHERE id = ? AND user_id = ? AND deleted_at IS NULL LIMIT 1`,
    [placeId, userId],
  );
  if (!rows.length) throw sbmsError('Saved place not found', 404, 'PLACE_NOT_FOUND');
  return rows[0];
}

export async function updateSavedPlace(
  userId: string,
  placeId: string,
  data: Partial<{
    label: string;
    address: string;
    addressText: string;
    landmark: string;
    lat: number;
    lng: number;
    isDefault: boolean;
  }>,
): Promise<unknown> {
  await getSavedPlace(userId, placeId);

  const fields: string[] = [];
  const values: unknown[] = [];
  if (data.label !== undefined) { fields.push('label = ?'); values.push(data.label); }
  if (data.address !== undefined) { fields.push('address = ?'); values.push(data.address); }
  if (data.addressText !== undefined) { fields.push('address_text = ?'); values.push(data.addressText); }
  if (data.landmark !== undefined) { fields.push('landmark = ?'); values.push(data.landmark); }
  if (data.lat !== undefined) { fields.push('lat = ?'); values.push(data.lat); }
  if (data.lng !== undefined) { fields.push('lng = ?'); values.push(data.lng); }
  if (data.isDefault !== undefined) { fields.push('is_default = ?'); values.push(data.isDefault ? 1 : 0); }

  if (!fields.length) throw sbmsError('No fields to update', 400, 'NO_FIELDS');

  await dataSource.transaction(async (manager) => {
    if (data.isDefault) {
      await manager.query(
        'UPDATE saved_places SET is_default = 0 WHERE user_id = ? AND deleted_at IS NULL AND id <> ?',
        [userId, placeId],
      );
    }
    values.push(placeId, userId);
    await manager.query(
      `UPDATE saved_places SET ${fields.join(', ')}, updated_at = NOW(3)
       WHERE id = ? AND user_id = ?`,
      values,
    );
  });

  return getSavedPlace(userId, placeId);
}

export async function deleteSavedPlace(userId: string, placeId: string): Promise<void> {
  await getSavedPlace(userId, placeId);
  await dataSource.query(
    'UPDATE saved_places SET deleted_at = NOW(3), is_default = 0 WHERE id = ? AND user_id = ?',
    [placeId, userId],
  );
}

// ---------------------------------------------------------------------------
// Meeting places
// ---------------------------------------------------------------------------

export async function listMeetingPlaces(filters: {
  lat?: number;
  lng?: number;
  radiusM?: number;
  category?: string;
  limit?: number;
}): Promise<unknown[]> {
  const limit = Math.min(filters.limit ?? 20, 100);
  const conditions = ['is_active = 1'];
  const params: unknown[] = [];

  if (filters.category) {
    conditions.push('category = ?');
    params.push(filters.category);
  }

  let orderBy = 'is_verified_safe DESC, name ASC';
  if (Number.isFinite(filters.lat) && Number.isFinite(filters.lng)) {
    const lat = filters.lat as number;
    const lng = filters.lng as number;
    const radiusM = Math.min(filters.radiusM ?? 1500, 50000);
    const latDelta = radiusM / 111_320;
    const lngDelta = radiusM / (111_320 * Math.cos((lat * Math.PI) / 180));
    conditions.push('lat BETWEEN ? AND ?');
    params.push(lat - latDelta, lat + latDelta);
    conditions.push('lng BETWEEN ? AND ?');
    params.push(lng - lngDelta, lng + lngDelta);
    orderBy = 'is_verified_safe DESC, distance_m ASC';
  }

  const rows: Array<Record<string, unknown>> = await dataSource.query(
    `SELECT id, name, name_en, name_am, type, category, lat, lng, city,
            address_text, safety_notes, is_verified_safe
     FROM meeting_places WHERE ${conditions.join(' AND ')}
     ORDER BY ${orderBy} LIMIT ?`,
    [...params, limit],
  );

  if (Number.isFinite(filters.lat) && Number.isFinite(filters.lng)) {
    const lat = filters.lat as number;
    const lng = filters.lng as number;
    return rows
      .map((row) => ({
        ...row,
        distance_m: Math.round(distanceMeters(lat, lng, Number(row.lat), Number(row.lng))),
      }))
      .sort((a, b) => Number(a.distance_m) - Number(b.distance_m));
  }

  return rows;
}

export async function getMeetingPlace(placeId: string): Promise<unknown> {
  const rows = await dataSource.query(
    `SELECT id, name, name_en, name_am, type, category, lat, lng, city,
            address_text, safety_notes, is_verified_safe
     FROM meeting_places WHERE id = ? AND is_active = 1 LIMIT 1`,
    [placeId],
  );
  if (!rows.length) throw sbmsError('Meeting place not found', 404, 'PLACE_NOT_FOUND');
  return rows[0];
}

// ---------------------------------------------------------------------------
// Provider follows
// ---------------------------------------------------------------------------

async function assertProviderExists(providerId: string): Promise<void> {
  const rows = await dataSource.query(
    'SELECT id FROM provider_profiles WHERE id = ? LIMIT 1',
    [providerId],
  );
  if (!rows.length) throw sbmsError('Provider not found', 404, 'PROVIDER_NOT_FOUND');
}

export async function followProvider(userId: string, providerId: string): Promise<unknown> {
  await assertProviderExists(providerId);
  await dataSource.query(
    `INSERT INTO provider_follows (follower_id, user_id, provider_id, is_favorite)
     VALUES (?, ?, ?, 0)
     ON DUPLICATE KEY UPDATE user_id = VALUES(user_id)`,
    [userId, userId, providerId],
  );
  return getFollow(userId, providerId);
}

export async function unfollowProvider(userId: string, providerId: string): Promise<void> {
  await dataSource.query(
    'DELETE FROM provider_follows WHERE follower_id = ? AND provider_id = ?',
    [userId, providerId],
  );
}

export async function setFavorite(
  userId: string,
  providerId: string,
  isFavorite: boolean,
): Promise<unknown> {
  await assertProviderExists(providerId);
  await dataSource.query(
    `INSERT INTO provider_follows (follower_id, user_id, provider_id, is_favorite)
     VALUES (?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE is_favorite = VALUES(is_favorite), user_id = VALUES(user_id)`,
    [userId, userId, providerId, isFavorite ? 1 : 0],
  );
  return getFollow(userId, providerId);
}

export async function getFollow(userId: string, providerId: string): Promise<unknown> {
  const rows = await dataSource.query(
    `SELECT follower_id AS user_id, provider_id, is_favorite, created_at
     FROM provider_follows WHERE follower_id = ? AND provider_id = ? LIMIT 1`,
    [userId, providerId],
  );
  if (!rows.length) return { user_id: userId, provider_id: providerId, is_favorite: false, following: false };
  return { ...rows[0], following: true };
}
