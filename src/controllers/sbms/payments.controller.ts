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
};

export default PaymentsController;
