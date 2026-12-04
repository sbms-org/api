import { Request, Response, NextFunction } from 'express';
import * as PaymentsService from '../../services/sbms/payments.service';
import { BookingViewer } from '../../services/sbms/bookings.service';
import { SbmsApiResponse } from '../../utils/SbmsApiResponse';

function viewer(req: Request): BookingViewer {
  const user = req.sbmsUser!;
  return { id: user.id, roles: user.roles };
}

function idempotencyKey(req: Request): string | undefined {
  return req.get('idempotency-key') ?? undefined;
}

const PaymentsController = {
  async recordForBooking(req: Request, res: Response, next: NextFunction) {
    try {
      const result = await PaymentsService.recordPayment(
        viewer(req),
        idempotencyKey(req),
        String(req.params.bookingId),
        {
          amountMinor: req.body.amount_minor,
          method: req.body.method,
          kind: req.body.kind,
          reference: req.body.reference,
        },
      );
      return SbmsApiResponse.success(req, res, result.payment, 201);
    } catch (error) {
      return next(error);
    }
  },

  async listForBooking(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(
        req,
        res,
        await PaymentsService.listBookingPayments(viewer(req), String(req.params.bookingId)),
      );
    } catch (error) {
      return next(error);
    }
  },

  async listMine(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(
        req,
        res,
        await PaymentsService.listMyPayments(viewer(req)),
      );
    } catch (error) {
      return next(error);
    }
  },

  async get(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(
        req,
        res,
        await PaymentsService.getPayment(viewer(req), String(req.params.paymentId)),
      );
    } catch (error) {
      return next(error);
    }
  },

  async refund(req: Request, res: Response, next: NextFunction) {
    try {
      const result = await PaymentsService.refundPayment(
        viewer(req),
        idempotencyKey(req),
        String(req.params.paymentId),
        {
          amountMinor: req.body.amount_minor,
          reason: req.body.reason,
          issueId: req.body.issue_id,
        },
      );
      return SbmsApiResponse.success(req, res, result.refund, 201);
    } catch (error) {
      return next(error);
    }
  },

  async ledger(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(
        req,
        res,
        await PaymentsService.getLedger(viewer(req)),
      );
    } catch (error) {
      return next(error);
    }
  },

  async getInvoice(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(
        req,
        res,
        await PaymentsService.getInvoice(String(req.params.invoiceId), viewer(req)),
      );
    } catch (error) { return next(error); }
  },

  async getBookingInvoice(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(
        req,
        res,
        await PaymentsService.getBookingInvoice(String(req.params.bookingId), viewer(req)),
      );
    } catch (error) { return next(error); }
  },

  async earnings(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(
        req,
        res,
        await PaymentsService.getEarnings(viewer(req)),
      );
    } catch (error) { return next(error); }
  },

  async createPayout(req: Request, res: Response, next: NextFunction) {
    try {
      const result = await PaymentsService.createPayout(
        viewer(req),
        idempotencyKey(req),
        { amountMinor: req.body.amount_minor },
      );
      return SbmsApiResponse.success(req, res, result.payout, 201);
    } catch (error) { return next(error); }
  },

  async listPayouts(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(req, res, await PaymentsService.listPayouts(viewer(req)));
    } catch (error) { return next(error); }
  },

  async getPayout(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(
        req,
        res,
        await PaymentsService.getPayout(String(req.params.payoutId), viewer(req)),
      );
    } catch (error) { return next(error); }
  },

  async cancelPayout(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(
        req,
        res,
        await PaymentsService.cancelPayout(String(req.params.payoutId), viewer(req)),
      );
    } catch (error) { return next(error); }
  },

  async decidePayout(req: Request, res: Response, next: NextFunction) {
    try {
      const action = req.path.endsWith('/approve')
        ? 'approve'
        : req.path.endsWith('/reject')
          ? 'reject'
          : 'mark-paid';
      return SbmsApiResponse.success(
        req,
        res,
        await PaymentsService.decidePayout(
          String(req.params.payoutId),
          viewer(req),
          action,
          { reference: req.body.reference, reason: req.body.reason },
        ),
      );
    } catch (error) { return next(error); }
  },

  async listFeeRules(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(req, res, await PaymentsService.listFeeRules());
    } catch (error) { return next(error); }
  },

  async createFeeRule(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(
        req,
        res,
        await PaymentsService.createFeeRule({
          name: req.body.name,
          scopeType: req.body.scope_type,
          scopeId: req.body.scope_id,
          platformFeeBps: req.body.platform_fee_bps,
          providerRateBps: req.body.provider_rate_bps,
          brokerRateBps: req.body.broker_rate_bps,
          effectiveFrom: req.body.effective_from,
        }),
        201,
      );
    } catch (error) { return next(error); }
  },

  async updateFeeRule(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(
        req,
        res,
        await PaymentsService.updateFeeRule(String(req.params.ruleId), {
          isActive: req.body.is_active,
          effectiveFrom: req.body.effective_from,
          platformFeeBps: req.body.platform_fee_bps,
        }),
      );
    } catch (error) { return next(error); }
  },
};

export default PaymentsController;
