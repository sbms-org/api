/**
 * src/services/sbms/payments.service.ts
 *
 * Booking payments and refunds (FR 67, 68, 70). Money is always an integer
 * number of minor units; no floating-point arithmetic is performed.
 */

import { v4 as uuidv4 } from 'uuid';
import { dataSource } from '../../configurations/db.config';
import { sbmsError } from '../../utils/sbms-errors';
import { withIdempotency } from '../../utils/sbms-idempotency';
import { BookingViewer } from './bookings.service';

interface QueryManager {
  query(sql: string, params?: unknown[]): Promise<any>;
}

const PAYMENT_METHODS = new Set(['cash', 'mobile_money', 'bank_transfer', 'card']);

function isPlatform(viewer: BookingViewer): boolean {
  return viewer.roles.some((role) => role === 'support_agent' || role === 'administrator');
}

function isParty(row: Record<string, any>, viewerId: string): boolean {
  return [
    row.client_id,
    row.provider_user_id,
    row.assigned_staff_id,
    row.broker_id,
  ].includes(viewerId);
}

async function loadBooking(manager: QueryManager, bookingId: string): Promise<Record<string, any>> {
  const rows = await manager.query(
    `SELECT id, client_id, provider_user_id, assigned_staff_id, broker_id, company_id,
            status, total_minor, currency
     FROM bookings WHERE id = ? LIMIT 1`,
    [bookingId],
  );
  if (!rows.length) throw sbmsError('Booking not found', 404, 'BOOKING_NOT_FOUND');
  return rows[0];
}

async function paidMinor(manager: QueryManager, bookingId: string): Promise<number> {
  const rows = await manager.query(
    `SELECT COALESCE(SUM(amount_minor - refunded_minor), 0) AS paid
     FROM payments
     WHERE booking_id = ? AND status IN ('completed','partial_refund')`,
    [bookingId],
  );
  return Number(rows[0]?.paid ?? 0);
}

export async function recordPayment(
  viewer: BookingViewer,
  idempotencyKey: string | undefined,
  bookingId: string,
  input: { amountMinor: number; method: string; kind?: string; reference?: string },
): Promise<{ payment: unknown; replayed: boolean }> {
  if (!Number.isInteger(input.amountMinor) || input.amountMinor <= 0) {
    throw sbmsError('amount_minor must be a positive integer', 400, 'VALIDATION_FAILED');
  }
  if (!PAYMENT_METHODS.has(input.method)) {
    throw sbmsError('Unsupported payment method', 400, 'VALIDATION_FAILED');
  }

  return withIdempotency({
    key: idempotencyKey,
    actorId: viewer.id,
    scope: `bookings.payments:${bookingId}`,
    handler: async () =>
      dataSource.transaction(async (manager) => {
        const booking = await loadBooking(manager, bookingId);
        if (!isParty(booking, viewer.id) && !isPlatform(viewer)) {
          throw sbmsError('Booking not found', 404, 'BOOKING_NOT_FOUND');
        }
        if (
          !['confirmed', 'on_the_way', 'arrived', 'in_progress', 'completed', 'settled', 'disputed'].includes(
            booking.status,
          )
        ) {
          throw sbmsError('Payment cannot be recorded in the current state', 409, 'STATE_CONFLICT');
        }

        await manager.query('SELECT id FROM bookings WHERE id = ? FOR UPDATE', [bookingId]);
        const paid = await paidMinor(manager, bookingId);
        const outstanding = Number(booking.total_minor) - paid;
        if (outstanding <= 0) {
          throw sbmsError('Booking is already fully paid', 409, 'STATE_CONFLICT');
        }
        if (input.amountMinor > outstanding) {
          throw sbmsError(
            'amount_minor exceeds the outstanding balance',
            400,
            'AMOUNT_EXCEEDS_BALANCE',
            { outstanding_minor: outstanding },
          );
        }

        const clientSide = viewer.id === booking.client_id || viewer.id === booking.broker_id;
        const payerId = clientSide ? viewer.id : booking.client_id;
        const paymentId = uuidv4();
        await manager.query(
          `INSERT INTO payments
             (id, booking_id, payer_id, amount_minor, refunded_minor, currency,
              method, status, gateway_ref, provider_ref, idempotency_key, completed_at)
           VALUES (?, ?, ?, ?, 0, ?, ?, 'completed', ?, ?, ?, NOW(3))`,
          [
            paymentId,
            bookingId,
            payerId,
            input.amountMinor,
            booking.currency ?? 'ETB',
            input.method,
            input.reference ?? null,
            input.reference ?? null,
            idempotencyKey ?? `direct:${paymentId}`,
          ],
        );

        const rows = await manager.query('SELECT * FROM payments WHERE id = ? LIMIT 1', [paymentId]);
        return rows[0];
      }),
  }).then((result) => ({ payment: result.value, replayed: result.replayed }));
}

export async function listBookingPayments(
  viewer: BookingViewer,
  bookingId: string,
): Promise<unknown[]> {
  const booking = await loadBooking(dataSource, bookingId);
  if (!isParty(booking, viewer.id) && !isPlatform(viewer)) {
    throw sbmsError('Booking not found', 404, 'BOOKING_NOT_FOUND');
  }
  return dataSource.query(
    `SELECT id, booking_id, payer_id, amount_minor, refunded_minor, currency,
            method, status, completed_at, created_at
     FROM payments WHERE booking_id = ? ORDER BY created_at DESC`,
    [bookingId],
  );
}

export async function listMyPayments(viewer: BookingViewer): Promise<unknown[]> {
  return dataSource.query(
    `SELECT p.id, p.booking_id, p.payer_id, p.amount_minor, p.refunded_minor,
            p.currency, p.method, p.status, p.completed_at, p.created_at
     FROM payments p
     JOIN bookings b ON b.id = p.booking_id
     WHERE p.payer_id = ?
        OR b.provider_user_id = ?
        OR b.assigned_staff_id = ?
        OR b.broker_id = ?
     ORDER BY p.created_at DESC
     LIMIT 200`,
    [viewer.id, viewer.id, viewer.id, viewer.id],
  );
}

export async function getPayment(
  viewer: BookingViewer,
  paymentId: string,
): Promise<unknown> {
  const rows = await dataSource.query(
    `SELECT p.*, b.client_id, b.provider_user_id, b.assigned_staff_id, b.broker_id
     FROM payments p JOIN bookings b ON b.id = p.booking_id
     WHERE p.id = ? LIMIT 1`,
    [paymentId],
  );
  if (!rows.length) throw sbmsError('Payment not found', 404, 'PAYMENT_NOT_FOUND');
  const row = rows[0];
  if (!isParty(row, viewer.id) && !isPlatform(viewer)) {
    throw sbmsError('Payment not found', 404, 'PAYMENT_NOT_FOUND');
  }
  const copy = { ...row };
  delete copy.client_id;
  delete copy.provider_user_id;
  delete copy.assigned_staff_id;
  delete copy.broker_id;
  return copy;
}

export async function refundPayment(
  viewer: BookingViewer,
  idempotencyKey: string | undefined,
  paymentId: string,
  input: { amountMinor: number; reason?: string; issueId?: string },
): Promise<{ refund: unknown; replayed: boolean }> {
  if (!isPlatform(viewer)) {
    throw sbmsError('Only support or an administrator may refund a payment', 403, 'FORBIDDEN');
  }
  if (!Number.isInteger(input.amountMinor) || input.amountMinor <= 0) {
    throw sbmsError('amount_minor must be a positive integer', 400, 'VALIDATION_FAILED');
  }

  return withIdempotency({
    key: idempotencyKey,
    actorId: viewer.id,
    scope: `payments.refund:${paymentId}`,
    handler: async () =>
      dataSource.transaction(async (manager) => {
        const rows = await manager.query(
          'SELECT * FROM payments WHERE id = ? LIMIT 1 FOR UPDATE',
          [paymentId],
        );
        if (!rows.length) throw sbmsError('Payment not found', 404, 'PAYMENT_NOT_FOUND');
        const payment = rows[0];
        const refundable = Number(payment.amount_minor) - Number(payment.refunded_minor);
        if (input.amountMinor > refundable) {
          throw sbmsError(
            'amount_minor exceeds the refundable balance',
            400,
            'AMOUNT_EXCEEDS_BALANCE',
            { refundable_minor: refundable },
          );
        }

        const refunded = Number(payment.refunded_minor) + input.amountMinor;
        const status = refunded >= Number(payment.amount_minor) ? 'refunded' : 'partial_refund';
        await manager.query(
          'UPDATE payments SET refunded_minor = ?, status = ?, updated_at = NOW(3) WHERE id = ?',
          [refunded, status, paymentId],
        );

        const balanceRows = await manager.query(
          `SELECT COALESCE(SUM(CASE WHEN direction = 'credit' THEN amount_minor ELSE -amount_minor END), 0) AS balance
           FROM ledger_entries WHERE party_id = ?`,
          [payment.payer_id],
        );
        const balanceAfter = Number(balanceRows[0]?.balance ?? 0) + input.amountMinor;

        await manager.query(
          `INSERT INTO ledger_entries
             (id, entry_key, type, reference_id, reference_type, party_id,
              amount_minor, direction, balance_after_minor, currency, description)
           VALUES (?, ?, 'refund', ?, 'payment', ?, ?, 'credit', ?, ?, ?)`,
          [
            uuidv4(),
            `refund:${paymentId}:${uuidv4()}`,
            paymentId,
            payment.payer_id,
            input.amountMinor,
            balanceAfter,
            payment.currency ?? 'ETB',
            input.reason ?? 'Payment refund',
          ],
        );

        const updated = await manager.query('SELECT * FROM payments WHERE id = ? LIMIT 1', [paymentId]);
        return updated[0];
      }),
  }).then((result) => ({ refund: result.value, replayed: result.replayed }));
}

export async function getLedger(viewer: BookingViewer): Promise<unknown> {
  const rows = await dataSource.query(
    `SELECT id, entry_key, type, reference_id, reference_type, amount_minor,
            direction, balance_after_minor, currency, description, occurred_at
     FROM ledger_entries WHERE party_id = ? ORDER BY occurred_at ASC, id ASC LIMIT 500`,
    [viewer.id],
  );
  return { entries: rows, balance_minor: rows.length ? rows[rows.length - 1].balance_after_minor : 0 };
}
