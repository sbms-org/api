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
    `SELECT id, client_id, provider_id, provider_user_id, assigned_staff_id, broker_id, company_id,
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

async function appendLedger(
  manager: QueryManager,
  input: {
    entryKey: string;
    type: string;
    referenceId: string;
    referenceType: string;
    partyId: string;
    amountMinor: number;
    direction: 'credit' | 'debit';
    currency: string;
    description?: string;
  },
): Promise<void> {
  const balanceRows = await manager.query(
    `SELECT COALESCE(SUM(CASE WHEN direction = 'credit' THEN amount_minor ELSE -amount_minor END), 0) AS balance
     FROM ledger_entries WHERE party_id = ?`,
    [input.partyId],
  );
  const delta = input.direction === 'credit' ? input.amountMinor : -input.amountMinor;
  const balanceAfter = Number(balanceRows[0]?.balance ?? 0) + delta;
  await manager.query(
    `INSERT IGNORE INTO ledger_entries
       (id, entry_key, type, reference_id, reference_type, party_id,
        amount_minor, direction, balance_after_minor, currency, description)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      uuidv4(),
      input.entryKey,
      input.type,
      input.referenceId,
      input.referenceType,
      input.partyId,
      input.amountMinor,
      input.direction,
      balanceAfter,
      input.currency,
      input.description ?? null,
    ],
  );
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

        // Settlement: platform fee and broker commission come out of the
        // payment; the remainder is credited to the provider's ledger.
        const feeRows = await manager.query(
          `SELECT platform_fee_bps FROM fee_rules
           WHERE is_active = 1 AND effective_from <= NOW(3)
             AND (scope_type = 'global' OR (scope_type = 'provider' AND scope_id = ?))
           ORDER BY (scope_type = 'global') ASC, effective_from DESC LIMIT 1`,
          [booking.provider_id ?? ''],
        );
        const platformFeeBps = Number(feeRows[0]?.platform_fee_bps ?? 0);
        const platformFeeMinor = Math.floor((input.amountMinor * platformFeeBps) / 10000);

        let brokerCommissionMinor = 0;
        if (booking.broker_id && booking.provider_id) {
          const linkRows = await manager.query(
            `SELECT commission_bps FROM broker_links
             WHERE broker_id = ? AND provider_id = ? LIMIT 1`,
            [booking.broker_id, booking.provider_id],
          );
          brokerCommissionMinor = Math.floor(
            (input.amountMinor * Number(linkRows[0]?.commission_bps ?? 0)) / 10000,
          );
        }

        const providerEarningMinor = Math.max(
          0,
          input.amountMinor - platformFeeMinor - brokerCommissionMinor,
        );
        const currency = booking.currency ?? 'ETB';

        await appendLedger(manager, {
          entryKey: `payment:${paymentId}:provider`,
          type: 'earning',
          referenceId: paymentId,
          referenceType: 'payment',
          partyId: booking.provider_user_id,
          amountMinor: providerEarningMinor,
          direction: 'credit',
          currency,
          description: `Earning for booking ${bookingId}`,
        });
        if (booking.broker_id && brokerCommissionMinor > 0) {
          await appendLedger(manager, {
            entryKey: `payment:${paymentId}:broker`,
            type: 'commission',
            referenceId: paymentId,
            referenceType: 'payment',
            partyId: booking.broker_id,
            amountMinor: brokerCommissionMinor,
            direction: 'credit',
            currency,
            description: `Commission for booking ${bookingId}`,
          });
        }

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

export async function getInvoice(
  invoiceId: string,
  viewer: BookingViewer,
): Promise<unknown> {
  const rows = await dataSource.query(
    `SELECT i.*, b.client_id, b.provider_user_id, b.assigned_staff_id, b.broker_id
     FROM invoices i JOIN bookings b ON b.id = i.booking_id
     WHERE i.id = ? LIMIT 1`,
    [invoiceId],
  );
  if (!rows.length) throw sbmsError('Invoice not found', 404, 'INVOICE_NOT_FOUND');
  const invoice = rows[0];
  if (
    !isParty(invoice, viewer.id) &&
    invoice.issued_to !== viewer.id &&
    !isPlatform(viewer)
  ) {
    throw sbmsError('Invoice not found', 404, 'INVOICE_NOT_FOUND');
  }
  const copy = { ...invoice };
  delete copy.client_id;
  delete copy.provider_user_id;
  delete copy.assigned_staff_id;
  delete copy.broker_id;
  return {
    ...copy,
    pdf_url: `/api/v1/invoices/${invoiceId}/pdf`,
  };
}

async function ledgerBalance(partyId: string): Promise<number> {
  const rows = await dataSource.query(
    `SELECT COALESCE(SUM(CASE WHEN direction = 'credit' THEN amount_minor ELSE -amount_minor END), 0) AS balance
     FROM ledger_entries WHERE party_id = ?`,
    [partyId],
  );
  return Number(rows[0]?.balance ?? 0);
}

async function pendingPayouts(partyId: string): Promise<number> {
  const rows = await dataSource.query(
    `SELECT COALESCE(SUM(amount_minor), 0) AS pending FROM payouts
     WHERE provider_user_id = ? AND status IN ('pending','approved','processing')`,
    [partyId],
  );
  return Number(rows[0]?.pending ?? 0);
}

export async function getEarnings(viewer: BookingViewer): Promise<unknown> {
  const available = await ledgerBalance(viewer.id);
  const pending = await pendingPayouts(viewer.id);
  const paidRows = await dataSource.query(
    `SELECT COALESCE(SUM(amount_minor), 0) AS paid FROM payouts
     WHERE provider_user_id = ? AND status = 'completed'`,
    [viewer.id],
  );
  const earnings = await dataSource.query(
    `SELECT COALESCE(SUM(amount_minor), 0) AS total FROM ledger_entries
     WHERE party_id = ? AND type = 'earning' AND direction = 'credit'`,
    [viewer.id],
  );
  return {
    available_minor: available - pending,
    pending_payout_minor: pending,
    paid_minor: Number(paidRows[0]?.paid ?? 0),
    lifetime_earnings_minor: Number(earnings[0]?.total ?? 0),
    currency: 'ETB',
  };
}

export async function createPayout(
  viewer: BookingViewer,
  idempotencyKey: string | undefined,
  input: { amountMinor: number },
): Promise<{ payout: unknown; replayed: boolean }> {
  if (!Number.isInteger(input.amountMinor) || input.amountMinor <= 0) {
    throw sbmsError('amount_minor must be a positive integer', 400, 'VALIDATION_FAILED');
  }
  return withIdempotency({
    key: idempotencyKey,
    actorId: viewer.id,
    scope: 'payouts.create',
    handler: async () =>
      dataSource.transaction(async (manager) => {
        const available = await ledgerBalance(viewer.id);
        const pending = await pendingPayouts(viewer.id);
        const withdrawable = available - pending;
        if (input.amountMinor > withdrawable) {
          throw sbmsError(
            'amount_minor exceeds the available balance',
            400,
            'AMOUNT_EXCEEDS_BALANCE',
            { available_minor: withdrawable },
          );
        }
        const id = uuidv4();
        await manager.query(
          `INSERT INTO payouts (id, provider_user_id, amount_minor, status)
           VALUES (?, ?, ?, 'pending')`,
          [id, viewer.id, input.amountMinor],
        );
        const rows = await manager.query('SELECT * FROM payouts WHERE id = ?', [id]);
        return rows[0];
      }),
  }).then((result) => ({ payout: result.value, replayed: result.replayed }));
}

export async function listPayouts(viewer: BookingViewer): Promise<unknown[]> {
  if (isPlatform(viewer)) {
    return dataSource.query('SELECT * FROM payouts ORDER BY requested_at DESC LIMIT 200');
  }
  return dataSource.query(
    'SELECT * FROM payouts WHERE provider_user_id = ? ORDER BY requested_at DESC',
    [viewer.id],
  );
}

export async function getPayout(payoutId: string, viewer: BookingViewer): Promise<unknown> {
  const rows = await dataSource.query('SELECT * FROM payouts WHERE id = ? LIMIT 1', [payoutId]);
  if (!rows.length) throw sbmsError('Payout not found', 404, 'PAYOUT_NOT_FOUND');
  if (rows[0].provider_user_id !== viewer.id && !isPlatform(viewer)) {
    throw sbmsError('Payout not found', 404, 'PAYOUT_NOT_FOUND');
  }
  return rows[0];
}

export async function cancelPayout(
  payoutId: string,
  viewer: BookingViewer,
): Promise<unknown> {
  const payout = (await getPayout(payoutId, viewer)) as Record<string, any>;
  if (payout.provider_user_id !== viewer.id) {
    throw sbmsError('Payout not found', 404, 'PAYOUT_NOT_FOUND');
  }
  if (payout.status !== 'pending') {
    throw sbmsError('Only a pending payout can be cancelled', 409, 'STATE_CONFLICT');
  }
  await dataSource.query(
    `UPDATE payouts SET status = 'cancelled', processed_at = NOW(3) WHERE id = ?`,
    [payoutId],
  );
  return getPayout(payoutId, viewer);
}

export async function decidePayout(
  payoutId: string,
  viewer: BookingViewer,
  action: 'approve' | 'reject' | 'mark-paid',
  input: { reference?: string; reason?: string },
): Promise<unknown> {
  if (!isPlatform(viewer)) throw sbmsError('Forbidden', 403, 'FORBIDDEN');
  const rows = await dataSource.query('SELECT * FROM payouts WHERE id = ? LIMIT 1', [payoutId]);
  if (!rows.length) throw sbmsError('Payout not found', 404, 'PAYOUT_NOT_FOUND');
  const payout = rows[0];

  if (action === 'approve') {
    if (payout.status !== 'pending') {
      throw sbmsError('Only a pending payout can be approved', 409, 'STATE_CONFLICT');
    }
    await dataSource.query(
      `UPDATE payouts SET status = 'approved', processed_by = ?, processed_at = NOW(3) WHERE id = ?`,
      [viewer.id, payoutId],
    );
  } else if (action === 'reject') {
    if (!['pending', 'approved'].includes(payout.status)) {
      throw sbmsError('Payout cannot be rejected in its current state', 409, 'STATE_CONFLICT');
    }
    if (!input.reason) throw sbmsError('reason is required', 400, 'VALIDATION_FAILED');
    await dataSource.query(
      `UPDATE payouts
       SET status = 'rejected', processed_by = ?, processed_at = NOW(3), reference = ? WHERE id = ?`,
      [viewer.id, input.reason, payoutId],
    );
  } else {
    if (!['approved', 'processing'].includes(payout.status)) {
      throw sbmsError('Payout must be approved before it is marked paid', 409, 'STATE_CONFLICT');
    }
    await dataSource.transaction(async (manager) => {
      await manager.query(
        `UPDATE payouts
         SET status = 'completed', processed_by = ?, processed_at = NOW(3), reference = ? WHERE id = ?`,
        [viewer.id, input.reference ?? null, payoutId],
      );
      await appendLedger(manager, {
        entryKey: `payout:${payoutId}:provider`,
        type: 'payout',
        referenceId: payoutId,
        referenceType: 'payout',
        partyId: payout.provider_user_id,
        amountMinor: Number(payout.amount_minor),
        direction: 'debit',
        currency: payout.currency ?? 'ETB',
        description: `Payout ${payoutId}`,
      });
    });
  }
  return getPayout(payoutId, viewer);
}

export async function listFeeRules(): Promise<unknown[]> {
  return dataSource.query('SELECT * FROM fee_rules ORDER BY effective_from DESC, created_at DESC');
}

export async function createFeeRule(
  input: {
    name?: string;
    scopeType?: string;
    scopeId?: string;
    platformFeeBps: number;
    providerRateBps?: number;
    brokerRateBps?: number;
    effectiveFrom?: string;
  },
): Promise<unknown> {
  const scopeType = input.scopeType ?? 'global';
  if (!['global', 'category', 'provider'].includes(scopeType)) {
    throw sbmsError('Invalid scope type', 400, 'VALIDATION_FAILED');
  }
  if (
    !Number.isInteger(input.platformFeeBps) ||
    input.platformFeeBps < 0 ||
    input.platformFeeBps > 10000
  ) {
    throw sbmsError('platform_fee_bps must be between 0 and 10000', 400, 'VALIDATION_FAILED');
  }
  if (scopeType !== 'global' && !input.scopeId) {
    throw sbmsError('scope_id is required for a scoped rule', 400, 'VALIDATION_FAILED');
  }
  const id = uuidv4();
  await dataSource.query(
    `INSERT INTO fee_rules
       (id, name, scope_type, scope_id, platform_fee_bps, platform_rate_bps,
        provider_rate_bps, broker_rate_bps, is_active, effective_from)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?)`,
    [
      id,
      input.name ?? 'default',
      scopeType,
      input.scopeId ?? null,
      input.platformFeeBps,
      input.platformFeeBps,
      input.providerRateBps ?? 10000,
      input.brokerRateBps ?? 0,
      input.effectiveFrom ? new Date(input.effectiveFrom) : new Date(),
    ],
  );
  const rows = await dataSource.query('SELECT * FROM fee_rules WHERE id = ?', [id]);
  return rows[0];
}

export async function updateFeeRule(
  ruleId: string,
  input: { isActive?: boolean; effectiveFrom?: string; platformFeeBps?: number },
): Promise<unknown> {
  const fields: string[] = [];
  const values: unknown[] = [];
  if (input.isActive !== undefined) { fields.push('is_active = ?'); values.push(input.isActive ? 1 : 0); }
  if (input.effectiveFrom !== undefined) { fields.push('effective_from = ?'); values.push(new Date(input.effectiveFrom)); }
  if (input.platformFeeBps !== undefined) {
    if (
      !Number.isInteger(input.platformFeeBps) ||
      input.platformFeeBps < 0 ||
      input.platformFeeBps > 10000
    ) {
      throw sbmsError('platform_fee_bps must be between 0 and 10000', 400, 'VALIDATION_FAILED');
    }
    fields.push('platform_fee_bps = ?', 'platform_rate_bps = ?');
    values.push(input.platformFeeBps, input.platformFeeBps);
  }
  if (!fields.length) throw sbmsError('No fields to update', 400, 'NO_FIELDS');
  values.push(ruleId);
  const result = await dataSource.query(
    `UPDATE fee_rules SET ${fields.join(', ')} WHERE id = ?`,
    values,
  );
  if (!result?.affectedRows) throw sbmsError('Fee rule not found', 404, 'RULE_NOT_FOUND');
  const rows = await dataSource.query('SELECT * FROM fee_rules WHERE id = ?', [ruleId]);
  return rows[0];
}

export async function getBookingInvoice(
  bookingId: string,
  viewer: BookingViewer,
): Promise<unknown> {
  const booking = await loadBooking(dataSource, bookingId);
  if (!isParty(booking, viewer.id) && !isPlatform(viewer)) {
    throw sbmsError('Booking not found', 404, 'BOOKING_NOT_FOUND');
  }
  const rows = await dataSource.query(
    `SELECT * FROM invoices WHERE booking_id = ? ORDER BY created_at DESC LIMIT 1`,
    [bookingId],
  );
  if (!rows.length) throw sbmsError('Invoice not found', 404, 'INVOICE_NOT_FOUND');
  return { ...rows[0], pdf_url: `/api/v1/invoices/${rows[0].id}/pdf` };
}
