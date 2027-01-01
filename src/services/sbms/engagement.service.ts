/**
 * src/services/sbms/engagement.service.ts
 *
 * Booking engagement flows: meeting-mode proposals, on-the-way, one-time
 * check-in codes, third-location proposals, suggested meeting places, live
 * location shares, ETA, booking issues, reviews, recurring bookings and the
 * waiting list (FR 26, 29, 32-37, 56, 61, 71).
 */

import { createHash, randomInt } from 'node:crypto';
import { v4 as uuidv4 } from 'uuid';
import { dataSource } from '../../configurations/db.config';
import { sbmsError } from '../../utils/sbms-errors';
import { BookingViewer, notifyBookingParties } from './bookings.service';
import { createNotification } from './notifications.service';
import { createIssue } from './support.service';
import { recomputeProviderBookingStats, recomputeProviderRatingStats } from './providers.service';
import { isAnyReviewSummarizerConfigured } from './reviewSummarizerRouter.service';
import { runSummaryJob } from './reviewSummaries.service';

interface QueryManager {
  query(sql: string, params?: unknown[]): Promise<any>;
}

interface BookingRow {
  id: string;
  client_id: string;
  provider_id: string;
  provider_user_id: string;
  assigned_staff_id: string | null;
  broker_id: string | null;
  service_id: string;
  meeting_place_id: string | null;
  mode: string;
  status: string;
  starts_at: string | Date;
  ends_at: string | Date;
  lat: string | number | null;
  lng: string | number | null;
  completed_at: string | Date | null;
  settled_at: string | Date | null;
  version: number;
  [key: string]: unknown;
}

const PLATFORM_ROLES = new Set(['support_agent', 'administrator']);
const MODES = ['provider_comes', 'client_goes', 'third_location', 'in_person', 'home_visit'];

function isPlatform(viewer: BookingViewer): boolean {
  return viewer.roles.some((role) => PLATFORM_ROLES.has(role));
}

function isParty(row: BookingRow, userId: string): boolean {
  return [row.client_id, row.provider_user_id, row.assigned_staff_id, row.broker_id].includes(
    userId,
  );
}

async function loadBooking(
  manager: QueryManager,
  bookingId: string,
  viewer: BookingViewer,
): Promise<BookingRow> {
  const rows: BookingRow[] = await manager.query(
    'SELECT * FROM bookings WHERE id = ? LIMIT 1',
    [bookingId],
  );
  if (!rows.length) throw sbmsError('Booking not found', 404, 'BOOKING_NOT_FOUND');
  if (!isParty(rows[0], viewer.id) && !isPlatform(viewer)) {
    throw sbmsError('Booking not found', 404, 'BOOKING_NOT_FOUND');
  }
  return rows[0];
}

async function appendHistory(
  manager: QueryManager,
  bookingId: string,
  fromStatus: string | null,
  toStatus: string,
  actorId: string,
  note?: string | null,
  metadata?: unknown,
): Promise<void> {
  await manager.query(
    `INSERT INTO booking_status_history
       (id, booking_id, from_status, to_status, actor_id, reason, metadata)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [
      uuidv4(),
      bookingId,
      fromStatus,
      toStatus,
      actorId,
      note ?? null,
      metadata === undefined ? null : JSON.stringify(metadata),
    ],
  );
}

function hashCode(code: string): string {
  return createHash('sha256').update(code.trim()).digest('hex');
}

function haversineMeters(
  a: { lat: number; lng: number },
  b: { lat: number; lng: number },
): number {
  const radius = 6371000;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const lat1 = (a.lat * Math.PI) / 180;
  const lat2 = (b.lat * Math.PI) / 180;
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return Math.round(2 * radius * Math.asin(Math.sqrt(h)));
}

// ---------------------------------------------------------------------------
// Meeting-mode proposals (FR 26)
// ---------------------------------------------------------------------------

export async function createModeProposal(
  bookingId: string,
  viewer: BookingViewer,
  input: {
    toMode: string;
    reason: string;
    meetingPlaceId?: string;
    lat?: number;
    lng?: number;
    addressText?: string;
  },
): Promise<unknown> {
  if (!MODES.includes(input.toMode)) {
    throw sbmsError('Invalid to_mode', 400, 'VALIDATION_FAILED');
  }
  if (!input.reason) throw sbmsError('reason is required', 400, 'VALIDATION_FAILED');
  if (input.toMode === 'provider_comes' && !input.meetingPlaceId && (input.lat === undefined || input.lng === undefined)) {
    throw sbmsError('A location is required for provider_comes', 400, 'VALIDATION_FAILED');
  }

  return dataSource.transaction(async (manager) => {
    const booking = await loadBooking(manager, bookingId, viewer);
    if (!['requested', 'offered', 'confirmed'].includes(booking.status)) {
      throw sbmsError('The booking is past the mode-proposal stage', 409, 'STATE_CONFLICT');
    }
    if (booking.mode === input.toMode) {
      throw sbmsError('That is already the current mode', 400, 'VALIDATION_FAILED');
    }
    const id = uuidv4();
    await manager.query(
      `INSERT INTO booking_mode_proposals
         (id, booking_id, proposed_by, from_mode, to_mode, reason, meeting_place_id,
          lat, lng, address_text, status, proposer_accepted_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', NOW(3))`,
      [
        id,
        bookingId,
        viewer.id,
        booking.mode,
        input.toMode,
        input.reason,
        input.meetingPlaceId ?? null,
        input.lat ?? null,
        input.lng ?? null,
        input.addressText ?? null,
      ],
    );
    return loadModeProposal(manager, id);
  });
}

async function loadModeProposal(
  manager: QueryManager,
  proposalId: string,
): Promise<Record<string, any>> {
  const rows = await manager.query(
    'SELECT * FROM booking_mode_proposals WHERE id = ? LIMIT 1',
    [proposalId],
  );
  if (!rows.length) throw sbmsError('Mode proposal not found', 404, 'PROPOSAL_NOT_FOUND');
  return rows[0];
}

export async function listModeProposals(
  bookingId: string,
  viewer: BookingViewer,
): Promise<unknown[]> {
  await loadBooking(dataSource, bookingId, viewer);
  return dataSource.query(
    `SELECT * FROM booking_mode_proposals WHERE booking_id = ?
     ORDER BY created_at DESC`,
    [bookingId],
  );
}

export async function decideModeProposal(
  bookingId: string,
  proposalId: string,
  viewer: BookingViewer,
  accept: boolean,
): Promise<unknown> {
  return dataSource.transaction(async (manager) => {
    const booking = await loadBooking(manager, bookingId, viewer);
    const proposal = await loadModeProposal(manager, proposalId);
    if (proposal.booking_id !== bookingId) {
      throw sbmsError('Mode proposal not found', 404, 'PROPOSAL_NOT_FOUND');
    }
    if (proposal.proposed_by === viewer.id) {
      throw sbmsError('The proposer cannot decide their own proposal', 403, 'FORBIDDEN');
    }
    if (proposal.status !== 'pending') {
      throw sbmsError('Proposal is no longer pending', 409, 'STATE_CONFLICT');
    }

    if (!accept) {
      await manager.query(
        `UPDATE booking_mode_proposals
         SET status = 'rejected', responded_at = NOW(3) WHERE id = ?`,
        [proposalId],
      );
      return loadModeProposal(manager, proposalId);
    }

    await manager.query(
      `UPDATE booking_mode_proposals
       SET status = 'accepted', counterparty_accepted_at = NOW(3), responded_at = NOW(3)
       WHERE id = ?`,
      [proposalId],
    );
    await manager.query(
      `UPDATE bookings
       SET mode = ?, meeting_place_id = COALESCE(?, meeting_place_id),
           lat = COALESCE(?, lat), lng = COALESCE(?, lng),
           address_text = COALESCE(?, address_text), version = version + 1
       WHERE id = ?`,
      [
        proposal.to_mode,
        proposal.meeting_place_id,
        proposal.lat,
        proposal.lng,
        proposal.address_text,
        bookingId,
      ],
    );
    await appendHistory(manager, bookingId, booking.status, booking.status, viewer.id, 'mode_changed', {
      from_mode: booking.mode,
      to_mode: proposal.to_mode,
      proposal_id: proposalId,
    });
    return loadModeProposal(manager, proposalId);
  });
}

// ---------------------------------------------------------------------------
// On the way, check-in codes and check-ins (FR 35, 36)
// ---------------------------------------------------------------------------

export async function startOnTheWay(
  bookingId: string,
  viewer: BookingViewer,
): Promise<unknown> {
  const result = await dataSource.transaction(async (manager) => {
    const booking = await loadBooking(manager, bookingId, viewer);
    if (booking.status !== 'confirmed') {
      throw sbmsError('Only a confirmed booking can go on the way', 409, 'STATE_CONFLICT');
    }
    await manager.query(
      `UPDATE bookings SET status = 'on_the_way', actual_start = COALESCE(actual_start, NOW(3)),
         version = version + 1 WHERE id = ?`,
      [bookingId],
    );
    await appendHistory(manager, bookingId, booking.status, 'on_the_way', viewer.id);
    return { booking_id: bookingId, status: 'on_the_way' };
  });

  void notifyBookingParties(bookingId, viewer.id, {
    type: 'booking',
    titleEn: 'Provider is on the way',
    titleAm: 'አገልግሎት ሰጪው በመንገድ ላይ ነው',
    bodyEn: 'The provider has started travelling to the booking.',
    bodyAm: 'አገልግሎት ሰጪው ወደ ቦታ ማስያዙ መጓዝ ጀምሯል።',
  });

  return result;
}

export async function createCheckInCode(
  bookingId: string,
  viewer: BookingViewer,
  type: 'arrive' | 'finish',
): Promise<unknown> {
  if (!['arrive', 'finish'].includes(type)) {
    throw sbmsError('type must be arrive or finish', 400, 'VALIDATION_FAILED');
  }
  return dataSource.transaction(async (manager) => {
    const booking = await loadBooking(manager, bookingId, viewer);
    if (!['confirmed', 'on_the_way', 'arrived', 'in_progress'].includes(booking.status)) {
      throw sbmsError('A check-in code cannot be issued in this state', 409, 'STATE_CONFLICT');
    }
    // Rotate any unused code of the same type.
    await manager.query(
      `UPDATE check_in_codes SET used_at = NOW(3)
       WHERE booking_id = ? AND type = ? AND used_at IS NULL`,
      [bookingId, type],
    );
    const code = String(randomInt(100000, 999999));
    const expiresAt = new Date(Date.now() + 30 * 60 * 1000);
    await manager.query(
      `INSERT INTO check_in_codes (id, booking_id, type, code_hash, expires_at, created_by)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [uuidv4(), bookingId, type, hashCode(code), expiresAt, viewer.id],
    );
    // Plaintext is returned exactly once and never stored.
    return { booking_id: bookingId, type, code, expires_at: expiresAt };
  });
}

export async function checkIn(
  bookingId: string,
  viewer: BookingViewer,
  input: { type: 'arrive' | 'finish'; code: string; lat?: number; lng?: number; accuracyM?: number },
): Promise<unknown> {
  if (!['arrive', 'finish'].includes(input.type)) {
    throw sbmsError('type must be arrive or finish', 400, 'VALIDATION_FAILED');
  }
  if (!input.code) throw sbmsError('code is required', 400, 'VALIDATION_FAILED');

  const result = await dataSource.transaction(async (manager) => {
    const booking = await loadBooking(manager, bookingId, viewer);
    const rows = await manager.query(
      `SELECT * FROM check_in_codes
       WHERE booking_id = ? AND type = ? AND used_at IS NULL
         AND expires_at > NOW(3)
       ORDER BY created_at DESC LIMIT 1 FOR UPDATE`,
      [bookingId, input.type],
    );
    if (!rows.length) {
      throw sbmsError('No active code for this check-in', 409, 'CODE_NOT_FOUND');
    }
    const record = rows[0];
    if (record.code_hash !== hashCode(input.code)) {
      const failures = await manager.query(
        `SELECT COUNT(*) AS failures FROM check_ins
         WHERE booking_id = ? AND type = ? AND code <> 'verified'
           AND occurred_at > DATE_SUB(NOW(3), INTERVAL 15 MINUTE)`,
        [bookingId, input.type === 'arrive' ? 'check_in' : 'check_out'],
      );
      const count = Number(failures[0]?.failures ?? 0) + 1;
      if (count >= 3) {
        await manager.query(
          `INSERT INTO risk_flags (id, user_id, flag_type, severity, source, details)
           VALUES (?, ?, 'check_in_failure', 'medium', 'check_in', ?)`,
          [uuidv4(), viewer.id, `Three failed check-in attempts on booking ${bookingId}`],
        );
      }
      throw sbmsError('Invalid check-in code', 400, 'INVALID_CODE');
    }

    await manager.query(
      'UPDATE check_in_codes SET used_at = NOW(3) WHERE id = ?',
      [record.id],
    );
    await manager.query(
      `INSERT INTO check_ins (id, booking_id, type, actor_id, code, lat, lng, accuracy_m)
       VALUES (?, ?, ?, ?, 'verified', ?, ?, ?)`,
      [
        uuidv4(),
        bookingId,
        input.type === 'arrive' ? 'check_in' : 'check_out',
        viewer.id,
        input.lat ?? null,
        input.lng ?? null,
        input.accuracyM ?? null,
      ],
    );

    if (input.type === 'arrive' && ['confirmed', 'on_the_way'].includes(booking.status)) {
      await manager.query(
        `UPDATE bookings SET status = 'arrived', version = version + 1 WHERE id = ?`,
        [bookingId],
      );
      await appendHistory(manager, bookingId, booking.status, 'arrived', viewer.id);
    // } else if (input.type === 'finish' && ['arrived', 'in_progress'].includes(booking.status)) {
    //   await manager.query(
    //     `UPDATE bookings SET status = 'completed', actual_end = NOW(3),
    //        completed_at = COALESCE(completed_at, NOW(3)), version = version + 1 WHERE id = ?`,
    //     [bookingId],
    //   );
    //   await appendHistory(manager, bookingId, booking.status, 'completed', viewer.id);
        } else if (input.type === 'finish' && ['arrived', 'in_progress'].includes(booking.status)) {
      await manager.query(
        `UPDATE bookings SET status = 'completed', actual_end = NOW(3),
           completed_at = COALESCE(completed_at, NOW(3)), version = version + 1 WHERE id = ?`,
        [bookingId],
      );
      await appendHistory(manager, bookingId, booking.status, 'completed', viewer.id);
      // Denormalized explore/profile counters
      await recomputeProviderBookingStats(manager, String(booking.provider_id));
    }
    return { booking_id: bookingId, type: input.type, status: 'recorded' };
  });

  const arrived = input.type === 'arrive';
  void notifyBookingParties(bookingId, viewer.id, {
    type: 'check_in',
    titleEn: arrived ? 'Provider arrived' : 'Service completed',
    titleAm: arrived ? 'አገልግሎት ሰጪው ደርሷል' : 'አገልግሎቱ ተጠናቅቋል',
    bodyEn: arrived
      ? 'The provider checked in at the booking location.'
      : 'The service was checked out and marked completed.',
    bodyAm: arrived
      ? 'አገልግሎት ሰጪው በቦታ ማስያዙ ቦታ ላይ ተመዝግቧል።'
      : 'አገልግሎቱ ተጠናቅቆ ተመዝግቧል።',
  });

  return result;
}

// ---------------------------------------------------------------------------
// Third-location proposals (FR 33) and suggestions (FR 32)
// ---------------------------------------------------------------------------

export async function createThirdLocationProposal(
  bookingId: string,
  viewer: BookingViewer,
  input: {
    meetingPlaceId?: string;
    lat?: number;
    lng?: number;
    name?: string;
    address?: string;
    note?: string;
  },
): Promise<unknown> {
  if (!input.meetingPlaceId && (input.lat === undefined || input.lng === undefined)) {
    throw sbmsError('meeting_place_id or lat/lng is required', 400, 'VALIDATION_FAILED');
  }
  return dataSource.transaction(async (manager) => {
    const booking = await loadBooking(manager, bookingId, viewer);
    if (!['requested', 'offered', 'confirmed'].includes(booking.status)) {
      throw sbmsError('Third-location proposals are closed for this booking', 409, 'STATE_CONFLICT');
    }
    const roundRows = await manager.query(
      'SELECT COALESCE(MAX(round), 0) AS round FROM third_location_proposals WHERE booking_id = ?',
      [bookingId],
    );
    const round = Number(roundRows[0]?.round ?? 0) + 1;
    const id = uuidv4();
    await manager.query(
      `INSERT INTO third_location_proposals
         (id, booking_id, round, proposed_by, meeting_place_id, lat, lng, note, address, name, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending')`,
      [
        id,
        bookingId,
        round,
        viewer.id,
        input.meetingPlaceId ?? null,
        input.lat ?? null,
        input.lng ?? null,
        input.note ?? null,
        input.address ?? null,
        input.name ?? null,
      ],
    );
    const rows = await manager.query(
      'SELECT * FROM third_location_proposals WHERE id = ?',
      [id],
    );
    return rows[0];
  });
}

export async function listThirdLocationProposals(
  bookingId: string,
  viewer: BookingViewer,
): Promise<unknown[]> {
  await loadBooking(dataSource, bookingId, viewer);
  return dataSource.query(
    `SELECT * FROM third_location_proposals WHERE booking_id = ?
     ORDER BY round DESC, created_at DESC`,
    [bookingId],
  );
}

export async function decideThirdLocationProposal(
  bookingId: string,
  proposalId: string,
  viewer: BookingViewer,
  accept: boolean,
): Promise<unknown> {
  return dataSource.transaction(async (manager) => {
    const booking = await loadBooking(manager, bookingId, viewer);
    const rows = await manager.query(
      'SELECT * FROM third_location_proposals WHERE id = ? AND booking_id = ? LIMIT 1',
      [proposalId, bookingId],
    );
    if (!rows.length) throw sbmsError('Proposal not found', 404, 'PROPOSAL_NOT_FOUND');
    const proposal = rows[0];
    if (proposal.proposed_by === viewer.id) {
      throw sbmsError('The proposer cannot decide their own proposal', 403, 'FORBIDDEN');
    }
    if (!['pending', 'proposed'].includes(proposal.status)) {
      throw sbmsError('Proposal is no longer pending', 409, 'STATE_CONFLICT');
    }
    const status = accept ? 'accepted' : 'rejected';
    await manager.query(
      `UPDATE third_location_proposals
       SET status = ?, responded_by = ?, responded_at = NOW(3) WHERE id = ?`,
      [status, viewer.id, proposalId],
    );
    if (accept) {
      await manager.query(
        `UPDATE bookings
         SET mode = 'third_location', meeting_place_id = COALESCE(?, meeting_place_id),
             lat = COALESCE(?, lat), lng = COALESCE(?, lng),
             address_text = COALESCE(?, address_text), version = version + 1
         WHERE id = ?`,
        [
          proposal.meeting_place_id,
          proposal.lat,
          proposal.lng,
          proposal.address,
          bookingId,
        ],
      );
      await appendHistory(manager, bookingId, booking.status, booking.status, viewer.id, 'third_location_accepted', {
        proposal_id: proposalId,
      });
    }
    const updated = await manager.query(
      'SELECT * FROM third_location_proposals WHERE id = ?',
      [proposalId],
    );
    return updated[0];
  });
}

export async function suggestedMeetingPlaces(
  bookingId: string,
  viewer: BookingViewer,
): Promise<unknown> {
  const booking = await loadBooking(dataSource, bookingId, viewer);
  const lat = booking.lat === null ? null : Number(booking.lat);
  const lng = booking.lng === null ? null : Number(booking.lng);
  if (lat === null || lng === null) {
    throw sbmsError('The booking has no location to anchor suggestions', 409, 'NO_LOCATION');
  }
  // Coarsen the midpoint so the exact point is never exposed.
  const anchorLat = Math.round(lat * 100) / 100;
  const anchorLng = Math.round(lng * 100) / 100;
  const rows = await dataSource.query(
    `SELECT id, name, category, lat, lng, city, address_text, is_verified_safe
     FROM meeting_places
     WHERE is_active = 1
       AND lat BETWEEN ? AND ? AND lng BETWEEN ? AND ?
     ORDER BY is_verified_safe DESC,
              ABS(lat - ?) + ABS(lng - ?) ASC
     LIMIT 10`,
    [anchorLat - 0.15, anchorLat + 0.15, anchorLng - 0.15, anchorLng + 0.15, anchorLat, anchorLng],
  );
  return {
    midpoint: { lat: anchorLat, lng: anchorLng, coarsened: true },
    places: rows.map((row: Record<string, any>) => ({
      ...row,
      lat: Number(row.lat),
      lng: Number(row.lng),
      is_verified_safe: Boolean(row.is_verified_safe),
      distance_m: haversineMeters(
        { lat: anchorLat, lng: anchorLng },
        { lat: Number(row.lat), lng: Number(row.lng) },
      ),
    })),
  };
}

// ---------------------------------------------------------------------------
// Live location shares and ETA (FR 34, 35, 71)
// ---------------------------------------------------------------------------

export async function createLocationShare(
  bookingId: string,
  viewer: BookingViewer,
  input: { lat: number; lng: number; accuracyM?: number },
): Promise<unknown> {
  if (input.lat === undefined || input.lng === undefined) {
    throw sbmsError('lat and lng are required', 400, 'VALIDATION_FAILED');
  }
  return dataSource.transaction(async (manager) => {
    const booking = await loadBooking(manager, bookingId, viewer);
    if (!['confirmed', 'on_the_way', 'arrived', 'in_progress'].includes(booking.status)) {
      throw sbmsError('Location sharing is not active for this booking', 409, 'STATE_CONFLICT');
    }
    const existing = await manager.query(
      'SELECT id FROM location_shares WHERE booking_id = ? AND sharer_id = ? LIMIT 1',
      [bookingId, viewer.id],
    );
    if (existing.length) {
      throw sbmsError('One active share per user per booking', 409, 'STATE_CONFLICT');
    }
    const id = uuidv4();
    await manager.query(
      `INSERT INTO location_shares (id, booking_id, sharer_id, lat, lng, accuracy_m)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [id, bookingId, viewer.id, input.lat, input.lng, input.accuracyM ?? null],
    );
    const rows = await manager.query('SELECT * FROM location_shares WHERE id = ?', [id]);
    return rows[0];
  });
}

export async function updateLocationShare(
  bookingId: string,
  shareId: string,
  viewer: BookingViewer,
  input: { lat: number; lng: number; accuracyM?: number },
): Promise<unknown> {
  if (input.lat === undefined || input.lng === undefined) {
    throw sbmsError('lat and lng are required', 400, 'VALIDATION_FAILED');
  }
  const rows = await dataSource.query(
    'SELECT * FROM location_shares WHERE id = ? AND booking_id = ? LIMIT 1',
    [shareId, bookingId],
  );
  if (!rows.length || rows[0].sharer_id !== viewer.id) {
    throw sbmsError('Location share not found', 404, 'SHARE_NOT_FOUND');
  }
  await dataSource.query(
    `UPDATE location_shares SET lat = ?, lng = ?, accuracy_m = ?, shared_at = NOW(3)
     WHERE id = ?`,
    [input.lat, input.lng, input.accuracyM ?? null, shareId],
  );
  const updated = await dataSource.query('SELECT * FROM location_shares WHERE id = ?', [shareId]);
  return updated[0];
}

export async function stopLocationShare(
  bookingId: string,
  shareId: string,
  viewer: BookingViewer,
): Promise<void> {
  const rows = await dataSource.query(
    'SELECT * FROM location_shares WHERE id = ? AND booking_id = ? LIMIT 1',
    [shareId, bookingId],
  );
  if (!rows.length || (rows[0].sharer_id !== viewer.id && !isPlatform(viewer))) {
    throw sbmsError('Location share not found', 404, 'SHARE_NOT_FOUND');
  }
  await dataSource.query('DELETE FROM location_shares WHERE id = ?', [shareId]);
}

export async function getLatestLocation(
  bookingId: string,
  viewer: BookingViewer,
): Promise<unknown> {
  await loadBooking(dataSource, bookingId, viewer);
  const rows = await dataSource.query(
    `SELECT ls.id, ls.sharer_id, ls.lat, ls.lng, ls.accuracy_m, ls.shared_at
     FROM location_shares ls
     WHERE ls.booking_id = ?
     ORDER BY ls.shared_at DESC LIMIT 1`,
    [bookingId],
  );
  if (!rows.length) return { active: false, point: null };
  const row = rows[0];
  return {
    active: true,
    point: {
      lat: Number(row.lat),
      lng: Number(row.lng),
      accuracy_m: row.accuracy_m === null ? null : Number(row.accuracy_m),
      shared_at: row.shared_at,
      sharer_id: row.sharer_id,
    },
  };
}

export async function getEta(bookingId: string, viewer: BookingViewer): Promise<unknown> {
  const booking = await loadBooking(dataSource, bookingId, viewer);
  const shareRows = await dataSource.query(
    `SELECT lat, lng, shared_at FROM location_shares
     WHERE booking_id = ? ORDER BY shared_at DESC LIMIT 1`,
    [bookingId],
  );
  const targetLat = booking.lat === null ? null : Number(booking.lat);
  const targetLng = booking.lng === null ? null : Number(booking.lng);
  if (!shareRows.length || targetLat === null || targetLng === null) {
    return { eta_min: null, distance_m: null, source: 'unavailable', stale: true };
  }
  const share = shareRows[0];
  const distance = haversineMeters(
    { lat: Number(share.lat), lng: Number(share.lng) },
    { lat: targetLat, lng: targetLng },
  );
  const ageMs = Date.now() - new Date(share.shared_at).getTime();
  // Assume an urban average of 24 km/h = 400 m/min.
  return {
    eta_min: Math.max(1, Math.ceil(distance / 400)),
    distance_m: distance,
    source: 'estimate',
    stale: ageMs > 5 * 60 * 1000,
  };
}

// ---------------------------------------------------------------------------
// Booking issues (FR 56, 57, 70)
// ---------------------------------------------------------------------------

export async function createBookingIssue(
  bookingId: string,
  viewer: BookingViewer,
  input: { title: string; description: string; priority?: string },
): Promise<unknown> {
  const booking = await loadBooking(dataSource, bookingId, viewer);
  const issue = (await createIssue(viewer, {
    bookingId,
    type: 'booking',
    title: input.title,
    description: input.description,
    priority: input.priority,
  })) as Record<string, any>;
  await dataSource.transaction(async (manager) => {
    await manager.query(
      `UPDATE bookings SET status = 'disputed', version = version + 1 WHERE id = ?`,
      [bookingId],
    );
    await appendHistory(manager, bookingId, booking.status, 'disputed', viewer.id, 'issue_opened', {
      issue_id: issue.id,
    });
  });
  return issue;
}

// ---------------------------------------------------------------------------
// Reviews (FR 61)
// ---------------------------------------------------------------------------

export async function listBookingReviews(
  bookingId: string,
  viewer: BookingViewer,
): Promise<unknown[]> {
  await loadBooking(dataSource, bookingId, viewer);
  return dataSource.query(
    `SELECT r.id, r.booking_id, r.reviewer_id, r.reviewee_id, r.rating, r.comment,
            r.is_published, r.created_at
     FROM reviews r WHERE r.booking_id = ? ORDER BY r.created_at`,
    [bookingId],
  );
}

export async function createBookingReview(
  bookingId: string,
  viewer: BookingViewer,
  input: { rating: number; comment?: string },
): Promise<unknown> {
  if (!Number.isInteger(input.rating) || input.rating < 1 || input.rating > 5) {
    throw sbmsError('rating must be an integer from 1 to 5', 400, 'VALIDATION_FAILED');
  }
  const booking = await loadBooking(dataSource, bookingId, viewer);
  if (!['completed', 'settled'].includes(booking.status)) {
    throw sbmsError('Only a completed booking can be reviewed', 409, 'STATE_CONFLICT');
  }
  // Reviews are client → provider only; providers do not rate clients.
  if (booking.client_id !== viewer.id) {
    throw sbmsError('Only the client may review this booking', 403, 'FORBIDDEN');
  }
  const finishedAt = booking.completed_at ?? booking.settled_at ?? booking.ends_at;
  const windowEnd = new Date(new Date(finishedAt).getTime() + 14 * 24 * 3600 * 1000);
  if (Date.now() > windowEnd.getTime()) {
    throw sbmsError('The 14-day review window has closed', 409, 'REVIEW_WINDOW_CLOSED');
  }
  const existing = await dataSource.query(
    'SELECT id FROM reviews WHERE booking_id = ? AND reviewer_id = ? LIMIT 1',
    [bookingId, viewer.id],
  );
  if (existing.length) {
    throw sbmsError('You have already reviewed this booking', 409, 'STATE_CONFLICT');
  }
  // const revieweeId = booking.provider_user_id;
  // const id = uuidv4();
  // await dataSource.query(
  //   `INSERT INTO reviews (id, booking_id, reviewer_id, reviewee_id, rating, comment)
  //    VALUES (?, ?, ?, ?, ?, ?)`,
  //   [id, bookingId, viewer.id, revieweeId, input.rating, input.comment ?? null],
  // );
  // const rows = await dataSource.query('SELECT * FROM reviews WHERE id = ?', [id]);
  // return rows[0];
  
  const revieweeId = booking.provider_user_id;
  const providerProfileId = String(booking.provider_id);
  const id = uuidv4();

  await dataSource.transaction(async (manager) => {
    await manager.query(
      `INSERT INTO reviews (id, booking_id, reviewer_id, reviewee_id, rating, comment)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [id, bookingId, viewer.id, revieweeId, input.rating, input.comment ?? null],
    );
    // Keep provider_profiles.avg_rating / rating_count in sync (client → provider only).
    await recomputeProviderRatingStats(manager, providerProfileId);
  });

  const rows = await dataSource.query('SELECT * FROM reviews WHERE id = ?', [id]);

  void createNotification({
    userId: revieweeId,
    type: 'review',
    titleEn: 'New review received',
    titleAm: 'አዲስ ግምገማ ደርሷል',
    bodyEn: `A client rated you ${input.rating} out of 5.`,
    bodyAm: `ደንበኛ ለእርስዎ 5 ውስጥ ${input.rating} ሰጥቷል።`,
    data: { booking_id: bookingId, review_id: id, path: '/provider' },
  }).catch(() => undefined);

  // Refresh the cached AI summary in the background; a failed inference must
  // never fail the review that was just submitted.
  if (isAnyReviewSummarizerConfigured()) {
    void runSummaryJob(providerProfileId, { mode: 'update' }).catch(() => undefined);
  }

  return rows[0];
}

// ---------------------------------------------------------------------------
// Recurring bookings (FR 29)
// ---------------------------------------------------------------------------

export async function listRecurringBookings(viewer: BookingViewer): Promise<unknown[]> {
  return dataSource.query(
    `SELECT * FROM recurring_bookings WHERE client_id = ? ORDER BY created_at DESC`,
    [viewer.id],
  );
}

export async function createRecurringBooking(
  viewer: BookingViewer,
  input: {
    bookingId: string;
    rrule: string;
    startsOn?: string;
    endsOn?: string;
    nextRunAt?: string;
  },
): Promise<unknown> {
  if (!input.bookingId || !input.rrule) {
    throw sbmsError('booking_id and rrule are required', 400, 'VALIDATION_FAILED');
  }
  const booking = await loadBooking(dataSource, input.bookingId, viewer);
  if (booking.client_id !== viewer.id) {
    throw sbmsError('Only the client may create a recurrence', 403, 'FORBIDDEN');
  }
  const id = uuidv4();
  await dataSource.query(
    `INSERT INTO recurring_bookings
       (id, parent_booking_id, client_id, provider_id, service_id, rrule,
        starts_on, ends_on, next_run_at, next_occurrence, status, is_active)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', 1)`,
    [
      id,
      input.bookingId,
      viewer.id,
      booking.provider_id,
      booking.service_id,
      input.rrule,
      input.startsOn ?? null,
      input.endsOn ?? null,
      input.nextRunAt ? new Date(input.nextRunAt) : null,
      input.nextRunAt ? new Date(input.nextRunAt) : null,
    ],
  );
  const rows = await dataSource.query('SELECT * FROM recurring_bookings WHERE id = ?', [id]);
  return rows[0];
}

export async function updateRecurringBooking(
  recurringId: string,
  viewer: BookingViewer,
  input: { status?: string; rrule?: string; nextRunAt?: string },
): Promise<unknown> {
  const rows = await dataSource.query(
    'SELECT * FROM recurring_bookings WHERE id = ? AND client_id = ? LIMIT 1',
    [recurringId, viewer.id],
  );
  if (!rows.length) throw sbmsError('Recurring booking not found', 404, 'RECURRING_NOT_FOUND');
  if (input.status && !['active', 'paused', 'cancelled', 'finished'].includes(input.status)) {
    throw sbmsError('Invalid recurring status', 400, 'VALIDATION_FAILED');
  }
  const fields: string[] = [];
  const values: unknown[] = [];
  if (input.status !== undefined) {
    fields.push('status = ?', 'is_active = ?');
    values.push(input.status, input.status === 'active' ? 1 : 0);
  }
  if (input.rrule !== undefined) { fields.push('rrule = ?'); values.push(input.rrule); }
  if (input.nextRunAt !== undefined) {
    fields.push('next_run_at = ?', 'next_occurrence = ?');
    values.push(new Date(input.nextRunAt), new Date(input.nextRunAt));
  }
  if (!fields.length) throw sbmsError('No fields to update', 400, 'NO_FIELDS');
  values.push(recurringId);
  await dataSource.query(
    `UPDATE recurring_bookings SET ${fields.join(', ')} WHERE id = ?`,
    values,
  );
  const updated = await dataSource.query('SELECT * FROM recurring_bookings WHERE id = ?', [
    recurringId,
  ]);
  return updated[0];
}

export async function deleteRecurringBooking(
  recurringId: string,
  viewer: BookingViewer,
): Promise<void> {
  const result = await dataSource.query(
    `UPDATE recurring_bookings SET status = 'cancelled', is_active = 0
     WHERE id = ? AND client_id = ?`,
    [recurringId, viewer.id],
  );
  if (!result?.affectedRows) {
    throw sbmsError('Recurring booking not found', 404, 'RECURRING_NOT_FOUND');
  }
}

// ---------------------------------------------------------------------------
// Waiting list (FR 29)
// ---------------------------------------------------------------------------

export async function listWaitingList(viewer: BookingViewer): Promise<unknown[]> {
  return dataSource.query(
    `SELECT * FROM waiting_list_entries WHERE client_id = ? ORDER BY created_at DESC`,
    [viewer.id],
  );
}

export async function createWaitingListEntry(
  viewer: BookingViewer,
  input: {
    serviceId: string;
    desiredFrom: string;
    desiredTo: string;
    providerId?: string;
    providerUserId?: string;
    note?: string;
  },
): Promise<unknown> {
  if (!input.serviceId || !input.desiredFrom || !input.desiredTo) {
    throw sbmsError('service_id, desired_from and desired_to are required', 400, 'VALIDATION_FAILED');
  }
  if (new Date(input.desiredTo) <= new Date(input.desiredFrom)) {
    throw sbmsError('desired_to must be after desired_from', 400, 'VALIDATION_FAILED');
  }
  const service = await dataSource.query(
    'SELECT id, provider_id FROM services WHERE id = ? AND is_active = 1 LIMIT 1',
    [input.serviceId],
  );
  if (!service.length) throw sbmsError('Service not found', 404, 'SERVICE_NOT_FOUND');
  const id = uuidv4();
  await dataSource.query(
    `INSERT INTO waiting_list_entries
       (id, client_id, provider_user_id, provider_id, service_id,
        desired_from, desired_to, preferred_start, preferred_end, note, status)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'waiting')`,
    [
      id,
      viewer.id,
      input.providerUserId ?? null,
      input.providerId ?? service[0].provider_id,
      input.serviceId,
      new Date(input.desiredFrom),
      new Date(input.desiredTo),
      new Date(input.desiredFrom),
      new Date(input.desiredTo),
      input.note ?? null,
    ],
  );
  const rows = await dataSource.query('SELECT * FROM waiting_list_entries WHERE id = ?', [id]);
  return rows[0];
}

export async function deleteWaitingListEntry(
  entryId: string,
  viewer: BookingViewer,
): Promise<void> {
  const result = await dataSource.query(
    `UPDATE waiting_list_entries SET status = 'cancelled'
     WHERE id = ? AND client_id = ?`,
    [entryId, viewer.id],
  );
  if (!result?.affectedRows) {
    throw sbmsError('Waiting-list entry not found', 404, 'ENTRY_NOT_FOUND');
  }
}
