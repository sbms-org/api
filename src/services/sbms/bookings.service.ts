/**
 * src/services/sbms/bookings.service.ts
 *
 * Booking engine core (FR 23-31, 37): creation under a per-resource mutex,
 * overlap detection, offers, status transitions and history.
 *
 * Every state change runs in one transaction and appends to
 * `booking_status_history`. The `scheduling_locks` row is the mutex that
 * serialises concurrent writes for one provider/staff member.
 */

import { v4 as uuidv4 } from 'uuid';
import { dataSource } from '../../configurations/db.config';
import logger from '../../configurations/logger';
import { sbmsError } from '../../utils/sbms-errors';
import { withIdempotency } from '../../utils/sbms-idempotency';
import { notifyUsers } from './notifications.service';

export interface BookingViewer {
  id: string;
  roles: string[];
}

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
  company_id: string | null;
  service_id: string;
  status: string;
  starts_at: string | Date;
  ends_at: string | Date;
  [key: string]: unknown;
}

const PLATFORM_ROLES = new Set(['support_agent', 'administrator']);
const CANCELLABLE = new Set(['requested', 'offered', 'confirmed', 'on_the_way', 'arrived']);

function isPlatform(viewer: BookingViewer): boolean {
  return viewer.roles.some((role) => PLATFORM_ROLES.has(role));
}

function isParty(row: BookingRow, viewerId: string): boolean {
  return [
    row.client_id,
    row.provider_user_id,
    row.assigned_staff_id,
    row.broker_id,
  ].includes(viewerId);
}

function toDate(value: unknown): Date {
  const date = value instanceof Date ? value : new Date(String(value));
  if (Number.isNaN(date.getTime())) {
    throw sbmsError('Invalid date-time value', 400, 'VALIDATION_FAILED');
  }
  return date;
}

function encodeCursor(startsAt: unknown, id: string): string {
  return Buffer.from(JSON.stringify({ starts_at: startsAt, id })).toString('base64');
}

function decodeCursor(cursor: string): { starts_at: string; id: string } | null {
  try {
    return JSON.parse(Buffer.from(cursor, 'base64').toString('utf8')) as {
      starts_at: string;
      id: string;
    };
  } catch {
    return null;
  }
}

async function appendHistory(
  manager: QueryManager,
  bookingId: string,
  fromStatus: string | null,
  toStatus: string,
  actorId: string | null,
  reason?: string | null,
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
      reason ?? null,
      metadata === undefined ? null : JSON.stringify(metadata),
    ],
  );
}

async function fetchBookingRow(
  manager: QueryManager,
  bookingId: string,
): Promise<BookingRow> {
  const rows: BookingRow[] = await manager.query(
    `SELECT b.*,
            pp.display_name AS provider_display_name,
            pp.avg_rating AS provider_rating,
            s.title AS service_title,
            s.duration_min AS service_duration_min,
            mp.name AS meeting_place_name,
            cu.full_name AS client_name
     FROM bookings b
     JOIN provider_profiles pp ON pp.id = b.provider_id
     JOIN users cu ON cu.id = b.client_id
     JOIN services s ON s.id = b.service_id
     LEFT JOIN meeting_places mp ON mp.id = b.meeting_place_id
     WHERE b.id = ? LIMIT 1`,
    [bookingId],
  );
  if (!rows.length) throw sbmsError('Booking not found', 404, 'BOOKING_NOT_FOUND');
  return rows[0];
}

function shapeBooking(row: BookingRow, viewer: BookingViewer): Record<string, unknown> {
  const party = isParty(row, viewer.id);
  const elevated = isPlatform(viewer);
  if (!party && !elevated) {
    throw sbmsError('Booking not found', 404, 'BOOKING_NOT_FOUND');
  }

  const addressVisible =
    (party || elevated) &&
    !['requested', 'offered', 'declined', 'expired', 'cancelled'].includes(row.status);

  return {
    id: row.id,
    client_id: row.client_id,
    client_name: row.client_name || 'Client',
    provider: {
      id: row.provider_id,
      display_name: row.provider_display_name,
      rating_avg: row.provider_rating,
    },
    provider_user_id: row.provider_user_id,
    assigned_staff_id: row.assigned_staff_id,
    broker_id: row.broker_id,
    company_id: row.company_id,
    service: {
      id: row.service_id,
      title: row.service_title,
      duration_min: row.service_duration_min,
    },
    mode: row.mode,
    is_remote: Boolean(row.is_remote),
    status: row.status,
    ...(addressVisible
      ? {
          location: {
            lat: row.lat,
            lng: row.lng,
            landmark: row.landmark,
            address_text: row.address_text,
          },
        }
      : {}),
    meeting_place: row.meeting_place_id
      ? { id: row.meeting_place_id, name: row.meeting_place_name }
      : null,
    starts_at: row.starts_at,
    ends_at: row.ends_at,
    price_minor: row.price_minor,
    travel_fee_minor: row.travel_fee_minor,
    total_minor: row.total_minor,
    currency: row.currency,
    source_post_id: row.source_post_id,
    broker_request_id: row.broker_request_id,
    note: row.note,
    cancel_reason: row.cancel_reason,
    cancelled_at: row.cancelled_at,
    completed_at: row.completed_at,
    settled_at: row.settled_at,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

export async function notifyBookingParties(
  bookingId: string,
  actorId: string,
  payload: {
    type: string;
    titleEn: string;
    titleAm: string;
    bodyEn: string;
    bodyAm: string;
    extra?: Record<string, unknown>;
  },
): Promise<void> {
  try {
    const rows = await dataSource.query(
      `SELECT client_id, provider_user_id, assigned_staff_id, broker_id, status
       FROM bookings WHERE id = ? LIMIT 1`,
      [bookingId],
    );
    if (!rows.length) return;
    const row = rows[0];
    const recipients = [
      row.client_id,
      row.provider_user_id,
      row.assigned_staff_id,
      row.broker_id,
    ].filter((id): id is string => Boolean(id) && id !== actorId);

    await notifyUsers(recipients, {
      type: payload.type,
      titleEn: payload.titleEn,
      titleAm: payload.titleAm,
      bodyEn: payload.bodyEn,
      bodyAm: payload.bodyAm,
      data: {
        booking_id: bookingId,
        status: row.status,
        path: `/bookings/${bookingId}`,
        ...(payload.extra ?? {}),
      },
    });
  } catch (error) {
    // Notifications are best-effort and must never fail a booking transition.
    logger.warn('Booking notification failed', error);
  }
}

async function assertViewerCanSee(
  manager: QueryManager,
  bookingId: string,
  viewer: BookingViewer,
): Promise<BookingRow> {
  const row = await fetchBookingRow(manager, bookingId);
  if (!isParty(row, viewer.id) && !isPlatform(viewer)) {
    throw sbmsError('Booking not found', 404, 'BOOKING_NOT_FOUND');
  }
  return row;
}

async function assertProviderSide(
  manager: QueryManager,
  row: BookingRow,
  viewer: BookingViewer,
): Promise<void> {
  if (
    row.provider_user_id === viewer.id ||
    row.assigned_staff_id === viewer.id ||
    isPlatform(viewer)
  ) {
    return;
  }
  if (row.company_id) {
    const membership = await manager.query(
      `SELECT id FROM company_members
       WHERE company_id = ? AND user_id = ? AND status = 'active'
         AND member_role IN ('owner','manager') LIMIT 1`,
      [row.company_id, viewer.id],
    );
    if (membership.length) return;
  }
  throw sbmsError('Only the provider side may perform this action', 403, 'FORBIDDEN');
}

async function resolveActingClient(
  manager: QueryManager,
  viewer: BookingViewer,
  requestedClientId: string | undefined,
  brokerRequestId: string | undefined,
): Promise<{ clientId: string; brokerId: string | null }> {
  const clientId = requestedClientId ?? viewer.id;
  if (clientId === viewer.id) return { clientId, brokerId: null };

  if (!brokerRequestId) {
    throw sbmsError(
      'Acting for another client requires an accepted broker request',
      403,
      'FORBIDDEN',
    );
  }

  const rows = await manager.query(
    `SELECT id, broker_id, client_id, status FROM broker_requests WHERE id = ? LIMIT 1`,
    [brokerRequestId],
  );
  if (
    !rows.length ||
    rows[0].broker_id !== viewer.id ||
    rows[0].client_id !== clientId ||
    !['accepted', 'suggested', 'quoted'].includes(rows[0].status)
  ) {
    throw sbmsError(
      'Acting for another client requires an accepted broker request',
      403,
      'FORBIDDEN',
    );
  }
  return { clientId, brokerId: viewer.id };
}

async function lockResource(
  manager: QueryManager,
  resourceId: string,
  resourceType: 'provider' | 'staff',
): Promise<void> {
  await manager.query(
    `INSERT IGNORE INTO scheduling_locks (resource_id, resource_type) VALUES (?, ?)`,
    [resourceId, resourceType],
  );
  await manager.query(
    'SELECT resource_id FROM scheduling_locks WHERE resource_id = ? FOR UPDATE',
    [resourceId],
  );
}

async function assertNoOverlap(
  manager: QueryManager,
  resourceId: string,
  blockedFrom: Date,
  blockedUntil: Date,
  excludeBookingId?: string,
): Promise<void> {
  const params: unknown[] = [resourceId, blockedUntil, blockedFrom];
  let sql = `SELECT id FROM bookings
             WHERE scheduling_resource_id = ? AND active_hold = 1
               AND blocked_from < ? AND blocked_until > ?`;
  if (excludeBookingId) {
    sql += ' AND id <> ?';
    params.push(excludeBookingId);
  }
  sql += ' LIMIT 1 FOR UPDATE';
  const conflict = await manager.query(sql, params);
  if (conflict.length) {
    throw sbmsError(
      'The requested time is no longer available',
      409,
      'SLOT_UNAVAILABLE',
    );
  }
}

// ---------------------------------------------------------------------------
// Create
// ---------------------------------------------------------------------------

export interface CreateBookingInput {
  serviceId: string;
  startsAt?: string;
  endsAt?: string;
  scheduledStart?: string;
  scheduledEnd?: string;
  mode?: string;
  meetingPlaceId?: string;
  lat?: number;
  lng?: number;
  landmark?: string;
  addressText?: string;
  note?: string;
  sourcePostId?: string;
  brokerRequestId?: string;
  clientId?: string;
  assignedStaffId?: string;
  travelFeeMinor?: number;
}

export async function createBooking(
  viewer: BookingViewer,
  idempotencyKey: string | undefined,
  input: CreateBookingInput,
): Promise<{ booking: unknown; replayed: boolean }> {
  return withIdempotency({
    key: idempotencyKey,
    actorId: viewer.id,
    scope: 'bookings.create',
    handler: async () => {
      const bookingId = await dataSource.transaction(async (manager) => {
        const services = await manager.query(
          `SELECT id, provider_id, base_price_minor, currency, duration_min,
                  modes_allowed, is_remote, is_active, deleted_at
           FROM services WHERE id = ? LIMIT 1`,
          [input.serviceId],
        );
        if (!services.length || services[0].deleted_at || !services[0].is_active) {
          throw sbmsError('Service not found', 404, 'SERVICE_NOT_FOUND');
        }
        const service = services[0];

        const providers = await manager.query(
          `SELECT id, user_id, company_id, accepting_bookings, is_public
           FROM provider_profiles WHERE id = ? LIMIT 1`,
          [service.provider_id],
        );
        if (!providers.length) {
          throw sbmsError('Provider not found', 404, 'PROVIDER_NOT_FOUND');
        }
        const provider = providers[0];
        if (!provider.accepting_bookings) {
          throw sbmsError('Provider is not accepting bookings', 409, 'STATE_CONFLICT');
        }

        const acting = await resolveActingClient(
          manager,
          viewer,
          input.clientId,
          input.brokerRequestId,
        );

        const startsAt = toDate(
          input.startsAt ?? input.scheduledStart,
        );
        const durationMin = Number(service.duration_min ?? 60);
        const endsAt = input.endsAt || input.scheduledEnd
          ? toDate(input.endsAt ?? input.scheduledEnd)
          : new Date(startsAt.getTime() + durationMin * 60_000);
        if (endsAt <= startsAt) {
          throw sbmsError('ends_at must be after starts_at', 400, 'VALIDATION_FAILED');
        }

        const mode = input.mode ?? 'provider_comes';
        const allowedModes = String(service.modes_allowed ?? '')
          .split(',')
          .map((value: string) => value.trim())
          .filter(Boolean);
        if (
          !['provider_comes', 'client_goes', 'third_location', 'in_person', 'home_visit'].includes(mode)
        ) {
          throw sbmsError('Invalid meeting mode', 400, 'VALIDATION_FAILED');
        }
        if (!service.is_remote && allowedModes.length && !allowedModes.includes(mode)) {
          throw sbmsError('Meeting mode is not offered for this service', 400, 'VALIDATION_FAILED');
        }

        if (input.meetingPlaceId) {
          const places = await manager.query(
            'SELECT id FROM meeting_places WHERE id = ? AND is_active = 1 LIMIT 1',
            [input.meetingPlaceId],
          );
          if (!places.length) {
            throw sbmsError('Meeting place not found', 404, 'PLACE_NOT_FOUND');
          }
        }

        let assignedStaffId: string | null = null;
        if (input.assignedStaffId) {
          if (!provider.company_id) {
            throw sbmsError('Provider is not part of a company', 400, 'VALIDATION_FAILED');
          }
          const staff = await manager.query(
            `SELECT id FROM company_members
             WHERE company_id = ? AND user_id = ? AND status = 'active' LIMIT 1`,
            [provider.company_id, input.assignedStaffId],
          );
          if (!staff.length) {
            throw sbmsError('Assigned staff is not an active company member', 400, 'VALIDATION_FAILED');
          }
          assignedStaffId = input.assignedStaffId;
        }

        const resourceId = assignedStaffId ?? provider.user_id;
        await lockResource(manager, resourceId, assignedStaffId ? 'staff' : 'provider');

        const blockedFrom = startsAt;
        const blockedUntil = endsAt;
        await assertNoOverlap(manager, resourceId, blockedFrom, blockedUntil);

        const bookingId = uuidv4();
        await manager.query(
          `INSERT INTO bookings
             (id, client_id, provider_id, provider_user_id, scheduling_resource_id,
              company_id, assigned_staff_id, broker_id, service_id, source_post_id,
              broker_request_id, meeting_place_id, mode, is_remote, status,
              lat, lng, landmark, address_text, starts_at, ends_at,
              scheduled_start, scheduled_end, blocked_from, blocked_until,
              price_minor, travel_fee_minor, currency, note, client_note)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'requested',
                   ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            bookingId,
            acting.clientId,
            provider.id,
            provider.user_id,
            resourceId,
            provider.company_id ?? null,
            assignedStaffId,
            acting.brokerId,
            service.id,
            input.sourcePostId ?? null,
            input.brokerRequestId ?? null,
            input.meetingPlaceId ?? null,
            mode,
            service.is_remote ? 1 : 0,
            input.lat ?? null,
            input.lng ?? null,
            input.landmark ?? null,
            input.addressText ?? null,
            startsAt,
            endsAt,
            startsAt,
            endsAt,
            blockedFrom,
            blockedUntil,
            Number(service.base_price_minor ?? 0),
            Number(input.travelFeeMinor ?? 0),
            service.currency ?? 'ETB',
            input.note ?? null,
            input.note ?? null,
          ],
        );

        await appendHistory(manager, bookingId, null, 'requested', viewer.id, null, {
          mode,
        });
        return bookingId;
      });

      const booking = await dataSource.transaction(async (manager) =>
        shapeBooking(await fetchBookingRow(manager, bookingId), viewer),
      );
      return booking;
    },
  }).then((result) => {
    if (!result.replayed) {
      const booking = result.value as Record<string, any>;
      const serviceTitle = booking.service?.title ?? 'a service';
      void notifyBookingParties(String(booking.id ?? ''), viewer.id, {
        type: 'booking',
        titleEn: 'New booking request',
        titleAm: 'አዲስ የቦታ ማስያዝ ጥያቄ',
        bodyEn: `${booking.client_name ?? 'A client'} requested ${serviceTitle}.`,
        bodyAm: `${booking.client_name ?? 'ደንበኛ'} ${serviceTitle} ጠይቀዋል።`,
      });
    }
    return { booking: result.value, replayed: result.replayed };
  });
}

// ---------------------------------------------------------------------------
// Read
// ---------------------------------------------------------------------------

export async function getBooking(
  viewer: BookingViewer,
  bookingId: string,
): Promise<unknown> {
  const row = await fetchBookingRow(dataSource, bookingId);
  return shapeBooking(row, viewer);
}

export async function listBookings(
  viewer: BookingViewer,
  filters: {
    status?: string;
    from?: string;
    to?: string;
    limit?: number;
    cursor?: string;
  },
): Promise<{ data: unknown[]; meta: { limit: number; next_cursor: string | null } }> {
  const limit = Math.min(filters.limit ?? 20, 100);
  const conditions: string[] = [];
  const params: unknown[] = [];

  if (!isPlatform(viewer)) {
    conditions.push(
      `(b.client_id = ? OR b.provider_user_id = ? OR b.assigned_staff_id = ?
        OR b.broker_id = ?
        OR b.company_id IN (
          SELECT cm.company_id FROM company_members cm
          WHERE cm.user_id = ? AND cm.status = 'active'
        ))`,
    );
    params.push(viewer.id, viewer.id, viewer.id, viewer.id, viewer.id);
  }

  if (filters.status) {
    conditions.push('b.status = ?');
    params.push(filters.status);
  }
  if (filters.from) {
    conditions.push('b.starts_at >= ?');
    params.push(toDate(filters.from));
  }
  if (filters.to) {
    conditions.push('b.starts_at < ?');
    params.push(toDate(filters.to));
  }
  if (filters.cursor) {
    const cursor = decodeCursor(filters.cursor);
    if (cursor) {
      conditions.push('(b.starts_at, b.id) < (?, ?)');
      params.push(new Date(cursor.starts_at), cursor.id);
    }
  }

  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const rows: BookingRow[] = await dataSource.query(
    `SELECT b.*,
            pp.display_name AS provider_display_name,
            pp.avg_rating AS provider_rating,
            s.title AS service_title,
            s.duration_min AS service_duration_min,
            mp.name AS meeting_place_name,
            cu.full_name AS client_name
     FROM bookings b
     JOIN provider_profiles pp ON pp.id = b.provider_id
     JOIN users cu ON cu.id = b.client_id
     JOIN services s ON s.id = b.service_id
     LEFT JOIN meeting_places mp ON mp.id = b.meeting_place_id
     ${where}
     ORDER BY b.starts_at DESC, b.id DESC
     LIMIT ?`,
    [...params, limit + 1],
  );

  let nextCursor: string | null = null;
  if (rows.length > limit) {
    rows.pop();
    const last = rows[rows.length - 1];
    nextCursor = encodeCursor(last.starts_at, last.id);
  }

  return {
    data: rows.map((row) => shapeBooking(row, viewer)),
    meta: { limit, next_cursor: nextCursor },
  };
}

export async function getTimeline(
  viewer: BookingViewer,
  bookingId: string,
): Promise<unknown[]> {
  await assertViewerCanSee(dataSource, bookingId, viewer);
  return dataSource.query(
    `SELECT id, from_status, to_status, actor_id, reason, metadata, occurred_at
     FROM booking_status_history
     WHERE booking_id = ? ORDER BY occurred_at ASC, id ASC`,
    [bookingId],
  );
}

export async function getAvailableActions(
  viewer: BookingViewer,
  bookingId: string,
): Promise<{ actions: string[] }> {
  const row = await assertViewerCanSee(dataSource, bookingId, viewer);
  const isClientSide = row.client_id === viewer.id || row.broker_id === viewer.id;
  const isProviderSide =
    row.provider_user_id === viewer.id ||
    row.assigned_staff_id === viewer.id ||
    isPlatform(viewer);
  const actions: string[] = [];

  if (isClientSide) {
    if (['requested', 'offered', 'confirmed'].includes(row.status)) actions.push('reschedule', 'cancel');
    if (['requested', 'offered', 'confirmed'].includes(row.status)) actions.push('create_offer');
    if (row.status === 'offered') actions.push('accept_offer', 'reject_offer');
  }
  if (isProviderSide) {
    if (['requested', 'offered'].includes(row.status)) actions.push('confirm', 'decline', 'create_offer');
    if (['requested', 'offered', 'confirmed'].includes(row.status)) actions.push('reschedule', 'cancel');
    if (row.status === 'confirmed') actions.push('on_the_way', 'no_show');
  }
  return { actions: [...new Set(actions)] };
}

// ---------------------------------------------------------------------------
// Offers
// ---------------------------------------------------------------------------

export async function createOffer(
  viewer: BookingViewer,
  bookingId: string,
  input: {
    amountMinor: number;
    terms?: string;
    message?: string;
    expiresAt?: string;
    priceVisibleToClient?: boolean;
    offerType?: string;
  },
): Promise<unknown> {
  if (!Number.isFinite(input.amountMinor) || input.amountMinor <= 0) {
    throw sbmsError('amount_minor must be a positive integer', 400, 'VALIDATION_FAILED');
  }

  const offer = await dataSource.transaction(async (manager) => {
    const row = await assertViewerCanSee(manager, bookingId, viewer);
    if (!['requested', 'offered'].includes(row.status)) {
      throw sbmsError('Offers are only allowed before confirmation', 409, 'STATE_CONFLICT');
    }
    const isClientSide = row.client_id === viewer.id || row.broker_id === viewer.id;
    let isProviderSide =
      row.provider_user_id === viewer.id ||
      row.assigned_staff_id === viewer.id;
    if (!isProviderSide && row.company_id) {
      const membership = await manager.query(
        `SELECT id FROM company_members
         WHERE company_id = ? AND user_id = ? AND status = 'active'
           AND member_role IN ('owner','manager') LIMIT 1`,
        [row.company_id, viewer.id],
      );
      isProviderSide = membership.length > 0;
    }
    if (!isClientSide && !isProviderSide && !isPlatform(viewer)) {
      throw sbmsError('Only booking parties may create offers', 403, 'FORBIDDEN');
    }

    const offerType = input.offerType ?? (isClientSide ? 'client_counter' : 'provider_quote');
    if (!['provider_quote', 'broker_quote', 'client_counter'].includes(offerType)) {
      throw sbmsError('Invalid offer type', 400, 'VALIDATION_FAILED');
    }

    const id = uuidv4();
    await manager.query(
      `INSERT INTO booking_offers
         (id, booking_id, created_by, provider_user_id, client_id, service_id,
          offer_type, amount_minor, price_minor, currency, terms, message,
          price_visible_to_client, status, expires_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?)`,
      [
        id,
        bookingId,
        viewer.id,
        isProviderSide ? viewer.id : null,
        isClientSide ? row.client_id : null,
        row.service_id,
        offerType,
        input.amountMinor,
        input.amountMinor,
        row.currency ?? 'ETB',
        input.terms ?? null,
        input.message ?? null,
        input.priceVisibleToClient === false ? 0 : 1,
        input.expiresAt ? toDate(input.expiresAt) : null,
      ],
    );

    if (row.status === 'requested') {
      await manager.query('UPDATE bookings SET status = ? WHERE id = ?', ['offered', bookingId]);
      await appendHistory(manager, bookingId, 'requested', 'offered', viewer.id, 'offer created', {
        offer_id: id,
      });
    }

    const offers = await manager.query(
      'SELECT * FROM booking_offers WHERE id = ? LIMIT 1',
      [id],
    );
    return offers[0];
  });

  void notifyBookingParties(bookingId, viewer.id, {
    type: 'offer',
    titleEn: 'New offer',
    titleAm: 'አዲስ ቅናሽ',
    bodyEn: 'A new price offer was sent for your booking.',
    bodyAm: 'ለቦታ ማስያዝዎ አዲስ የዋጋ ቅናሽ ተልኳል።',
    extra: { offer_id: String(offer.id ?? '') },
  });

  return offer;
}

export async function listOffers(
  viewer: BookingViewer,
  bookingId: string,
): Promise<unknown[]> {
  const row = await assertViewerCanSee(dataSource, bookingId, viewer);
  const offers: Array<Record<string, unknown>> = await dataSource.query(
    `SELECT bo.*, u.full_name AS created_by_name
     FROM booking_offers bo
     JOIN users u ON u.id = bo.created_by
     WHERE bo.booking_id = ? ORDER BY bo.created_at DESC`,
    [bookingId],
  );
  const showMargin = row.client_id !== viewer.id;
  return offers.map((offer) => {
    if (showMargin) return offer;
    const copy = { ...offer };
    delete copy.price_visible_to_client;
    return copy;
  });
}

export async function acceptOffer(
  viewer: BookingViewer,
  bookingId: string,
  offerId: string,
): Promise<unknown> {
  const booking = await dataSource.transaction(async (manager) => {
    const row = await fetchBookingRow(manager, bookingId);
    const isClientSide = row.client_id === viewer.id || row.broker_id === viewer.id;
    if (!isClientSide && !isPlatform(viewer)) {
      throw sbmsError('Only the client side may accept an offer', 403, 'FORBIDDEN');
    }
    if (!['requested', 'offered'].includes(row.status)) {
      throw sbmsError('Booking is not awaiting an offer decision', 409, 'STATE_CONFLICT');
    }

    await manager.query('SELECT id FROM bookings WHERE id = ? FOR UPDATE', [bookingId]);
    const offers = await manager.query(
      `SELECT * FROM booking_offers WHERE id = ? AND booking_id = ? LIMIT 1`,
      [offerId, bookingId],
    );
    if (!offers.length) throw sbmsError('Offer not found', 404, 'OFFER_NOT_FOUND');
    const offer = offers[0];
    if (offer.status !== 'pending') {
      throw sbmsError('Offer is no longer pending', 409, 'STATE_CONFLICT');
    }
    if (offer.expires_at && new Date(offer.expires_at).getTime() <= Date.now()) {
      await manager.query('UPDATE booking_offers SET status = ? WHERE id = ?', ['expired', offerId]);
      throw sbmsError('Offer has expired', 409, 'OFFER_EXPIRED');
    }

    await manager.query(
      'UPDATE booking_offers SET status = ?, responded_at = NOW(3) WHERE id = ?',
      ['accepted', offerId],
    );
    await manager.query(
      `UPDATE booking_offers SET status = ?, responded_at = NOW(3)
       WHERE booking_id = ? AND id <> ? AND status = 'pending'`,
      ['rejected', bookingId, offerId],
    );
    await manager.query(
      `UPDATE bookings
       SET offer_id = ?, price_minor = ?, status = 'confirmed', updated_at = NOW(3)
       WHERE id = ?`,
      [offerId, offer.amount_minor, bookingId],
    );
    await appendHistory(manager, bookingId, row.status, 'confirmed', viewer.id, 'offer accepted', {
      offer_id: offerId,
    });

    return shapeBooking(await fetchBookingRow(manager, bookingId), viewer);
  });

  void notifyBookingParties(bookingId, viewer.id, {
    type: 'booking',
    titleEn: 'Offer accepted',
    titleAm: 'ቅናሽ ተቀባይነት አግኝቷል',
    bodyEn: 'Your price offer was accepted and the booking is confirmed.',
    bodyAm: 'የዋጋ ቅናሽዎ ተቀባይነት አግኝቷል፤ ቦታ ማስያዙ ተረጋግጧል።',
    extra: { offer_id: offerId },
  });

  return booking;
}

export async function rejectOffer(
  viewer: BookingViewer,
  bookingId: string,
  offerId: string,
): Promise<unknown> {
  const result = await dataSource.transaction(async (manager) => {
    const row = await fetchBookingRow(manager, bookingId);
    const isClientSide = row.client_id === viewer.id || row.broker_id === viewer.id;
    if (!isClientSide && !isPlatform(viewer)) {
      throw sbmsError('Only the client side may reject an offer', 403, 'FORBIDDEN');
    }
    const offers = await manager.query(
      `SELECT id, status FROM booking_offers WHERE id = ? AND booking_id = ? LIMIT 1`,
      [offerId, bookingId],
    );
    if (!offers.length) throw sbmsError('Offer not found', 404, 'OFFER_NOT_FOUND');
    if (offers[0].status !== 'pending') {
      throw sbmsError('Offer is no longer pending', 409, 'STATE_CONFLICT');
    }
    await manager.query(
      'UPDATE booking_offers SET status = ?, responded_at = NOW(3) WHERE id = ?',
      ['rejected', offerId],
    );
    const pending = await manager.query(
      `SELECT COUNT(*) AS count FROM booking_offers WHERE booking_id = ? AND status = 'pending'`,
      [bookingId],
    );
    if (Number(pending[0].count) === 0 && row.status === 'offered') {
      await manager.query('UPDATE bookings SET status = ? WHERE id = ?', ['requested', bookingId]);
      await appendHistory(manager, bookingId, 'offered', 'requested', viewer.id, 'all offers rejected');
    }
    return { id: offerId, status: 'rejected' };
  });

  void notifyBookingParties(bookingId, viewer.id, {
    type: 'offer',
    titleEn: 'Offer declined',
    titleAm: 'ቅናሽ ውድቅ ተደርጓል',
    bodyEn: 'A price offer was declined.',
    bodyAm: 'የዋጋ ቅናሽ ውድቅ ተደርጓል።',
    extra: { offer_id: offerId },
  });

  return result;
}

export async function withdrawOffer(
  viewer: BookingViewer,
  bookingId: string,
  offerId: string,
): Promise<void> {
  await dataSource.transaction(async (manager) => {
    const row = await fetchBookingRow(manager, bookingId);
    const offers = await manager.query(
      `SELECT id, created_by, status FROM booking_offers WHERE id = ? AND booking_id = ? LIMIT 1`,
      [offerId, bookingId],
    );
    if (!offers.length) throw sbmsError('Offer not found', 404, 'OFFER_NOT_FOUND');
    if (offers[0].created_by !== viewer.id && !isPlatform(viewer)) {
      throw sbmsError('Only the offer author may withdraw it', 403, 'FORBIDDEN');
    }
    if (offers[0].status !== 'pending') {
      throw sbmsError('Offer is no longer pending', 409, 'STATE_CONFLICT');
    }
    await manager.query(
      'UPDATE booking_offers SET status = ?, responded_at = NOW(3) WHERE id = ?',
      ['withdrawn', offerId],
    );
    const pending = await manager.query(
      `SELECT COUNT(*) AS count FROM booking_offers WHERE booking_id = ? AND status = 'pending'`,
      [bookingId],
    );
    if (Number(pending[0].count) === 0 && row.status === 'offered') {
      await manager.query('UPDATE bookings SET status = ? WHERE id = ?', ['requested', bookingId]);
      await appendHistory(manager, bookingId, 'offered', 'requested', viewer.id, 'offer withdrawn');
    }
  });

  void notifyBookingParties(bookingId, viewer.id, {
    type: 'offer',
    titleEn: 'Offer withdrawn',
    titleAm: 'ቅናሽ ተነስቷል',
    bodyEn: 'A price offer was withdrawn.',
    bodyAm: 'የዋጋ ቅናሽ ተነስቷል።',
    extra: { offer_id: offerId },
  });
}

// ---------------------------------------------------------------------------
// Transitions
// ---------------------------------------------------------------------------

export async function confirmBooking(
  viewer: BookingViewer,
  bookingId: string,
  note?: string,
): Promise<unknown> {
  return transitionProviderSide(viewer, bookingId, ['requested', 'offered'], 'confirmed', note);
}

export async function declineBooking(
  viewer: BookingViewer,
  bookingId: string,
  reason?: string,
): Promise<unknown> {
  return transitionProviderSide(viewer, bookingId, ['requested', 'offered'], 'declined', reason);
}

async function transitionProviderSide(
  viewer: BookingViewer,
  bookingId: string,
  from: string[],
  to: string,
  reason?: string,
): Promise<unknown> {
  const booking = await dataSource.transaction(async (manager) => {
    const row = await fetchBookingRow(manager, bookingId);
    await assertProviderSide(manager, row, viewer);
    if (!from.includes(row.status)) {
      throw sbmsError(`Cannot change a ${row.status} booking to ${to}`, 409, 'STATE_CONFLICT');
    }
    await manager.query('SELECT id FROM bookings WHERE id = ? FOR UPDATE', [bookingId]);
    await manager.query(
      'UPDATE bookings SET status = ?, updated_at = NOW(3) WHERE id = ?',
      [to, bookingId],
    );
    await appendHistory(manager, bookingId, row.status, to, viewer.id, reason ?? null);
    return shapeBooking(await fetchBookingRow(manager, bookingId), viewer);
  });

  const confirmed = to === 'confirmed';
  void notifyBookingParties(bookingId, viewer.id, {
    type: 'booking',
    titleEn: confirmed ? 'Booking confirmed' : 'Booking declined',
    titleAm: confirmed ? 'ቦታ ማስያዝ ተረጋግጧል' : 'ቦታ ማስያዝ ውድቅ ተደርጓል',
    bodyEn: confirmed
      ? 'The provider confirmed your booking.'
      : 'The provider declined your booking request.',
    bodyAm: confirmed
      ? 'አገልግሎት ሰጪው ቦታ ማስያዝዎን አረጋግጧል።'
      : 'አገልግሎት ሰጪው የቦታ ማስያዝ ጥያቄዎን ውድቅ አድርጓል።',
  });

  return booking;
}

export async function cancelBooking(
  viewer: BookingViewer,
  bookingId: string,
  reason?: string,
): Promise<unknown> {
  const booking = await dataSource.transaction(async (manager) => {
    const row = await fetchBookingRow(manager, bookingId);
    const party = isParty(row, viewer.id);
    if (!party && !isPlatform(viewer)) {
      throw sbmsError('Booking not found', 404, 'BOOKING_NOT_FOUND');
    }
    if (!CANCELLABLE.has(row.status)) {
      throw sbmsError(`A ${row.status} booking cannot be cancelled`, 409, 'STATE_CONFLICT');
    }
    await manager.query('SELECT id FROM bookings WHERE id = ? FOR UPDATE', [bookingId]);
    await manager.query(
      `UPDATE bookings
       SET status = 'cancelled', cancelled_by = ?, cancelled_at = NOW(3),
           cancel_reason = ?, cancellation_fee_minor = 0, updated_at = NOW(3)
       WHERE id = ?`,
      [viewer.id, reason ?? null, bookingId],
    );
    await appendHistory(manager, bookingId, row.status, 'cancelled', viewer.id, reason ?? null);
    return shapeBooking(await fetchBookingRow(manager, bookingId), viewer);
  });

  void notifyBookingParties(bookingId, viewer.id, {
    type: 'booking',
    titleEn: 'Booking cancelled',
    titleAm: 'ቦታ ማስያዝ ተሰርዟል',
    bodyEn: 'A booking was cancelled.',
    bodyAm: 'ቦታ ማስያዝ ተሰርዟል።',
    extra: reason ? { reason } : undefined,
  });

  return booking;
}

export async function rescheduleBooking(
  viewer: BookingViewer,
  bookingId: string,
  input: { startsAt: string; endsAt?: string },
): Promise<unknown> {
  const booking = await dataSource.transaction(async (manager) => {
    const row = await fetchBookingRow(manager, bookingId);
    const party = isParty(row, viewer.id);
    if (!party && !isPlatform(viewer)) {
      throw sbmsError('Booking not found', 404, 'BOOKING_NOT_FOUND');
    }
    if (!['requested', 'offered', 'confirmed'].includes(row.status)) {
      throw sbmsError(`A ${row.status} booking cannot be rescheduled`, 409, 'STATE_CONFLICT');
    }

    const startsAt = toDate(input.startsAt);
    const endsAt = input.endsAt
      ? toDate(input.endsAt)
      : new Date(startsAt.getTime() + (Number(row.service_duration_min ?? 60) * 60_000));
    if (endsAt <= startsAt) {
      throw sbmsError('ends_at must be after starts_at', 400, 'VALIDATION_FAILED');
    }

    const resourceId = String(row.scheduling_resource_id);
    await lockResource(manager, resourceId, row.assigned_staff_id ? 'staff' : 'provider');
    await assertNoOverlap(manager, resourceId, startsAt, endsAt, bookingId);

    await manager.query(
      `UPDATE bookings
       SET starts_at = ?, ends_at = ?, scheduled_start = ?, scheduled_end = ?,
           blocked_from = ?, blocked_until = ?, updated_at = NOW(3)
       WHERE id = ?`,
      [startsAt, endsAt, startsAt, endsAt, startsAt, endsAt, bookingId],
    );
    await appendHistory(manager, bookingId, row.status, row.status, viewer.id, 'rescheduled', {
      starts_at: startsAt.toISOString(),
      ends_at: endsAt.toISOString(),
    });
    return shapeBooking(await fetchBookingRow(manager, bookingId), viewer);
  });

  void notifyBookingParties(bookingId, viewer.id, {
    type: 'booking',
    titleEn: 'Booking rescheduled',
    titleAm: 'የቦታ ማስያዝ ጊዜ ተቀይሯል',
    bodyEn: 'The booking time was changed.',
    bodyAm: 'የቦታ ማስያዙ ጊዜ ተቀይሯል።',
    extra: { starts_at: input.startsAt },
  });

  return booking;
}

export async function markNoShow(
  viewer: BookingViewer,
  bookingId: string,
  reason?: string,
): Promise<unknown> {
  const booking = await dataSource.transaction(async (manager) => {
    const row = await fetchBookingRow(manager, bookingId);
    await assertProviderSide(manager, row, viewer);
    if (row.status !== 'confirmed') {
      throw sbmsError('Only a confirmed booking can be marked no-show', 409, 'STATE_CONFLICT');
    }

    const rules = await manager.query(
      `SELECT no_show_grace_min FROM fee_rules
       WHERE is_active = 1 AND scope_type = 'global'
       ORDER BY effective_from DESC LIMIT 1`,
    );
    const graceMin = Number(rules[0]?.no_show_grace_min ?? 15);
    const startsAt = toDate(row.starts_at);
    if (Date.now() < startsAt.getTime() + graceMin * 60_000) {
      throw sbmsError(
        `No-show can only be recorded ${graceMin} minutes after the start time`,
        409,
        'STATE_CONFLICT',
      );
    }

    await manager.query('SELECT id FROM bookings WHERE id = ? FOR UPDATE', [bookingId]);
    await manager.query(
      `UPDATE bookings SET status = 'no_show', no_show_reason = ?, updated_at = NOW(3)
       WHERE id = ?`,
      [reason ?? null, bookingId],
    );
    await appendHistory(manager, bookingId, 'confirmed', 'no_show', viewer.id, reason ?? null);
    return shapeBooking(await fetchBookingRow(manager, bookingId), viewer);
  });

  void notifyBookingParties(bookingId, viewer.id, {
    type: 'booking',
    titleEn: 'Booking marked no-show',
    titleAm: 'ቦታ ማስያዝ እንዳልተከናወነ ተመዝግቧል',
    bodyEn: 'The provider marked the booking as a no-show.',
    bodyAm: 'አገልግሎት ሰጪው ቦታ ማስያዙ እንዳልተከናወነ መዝግቧል።',
  });

  return booking;
}
