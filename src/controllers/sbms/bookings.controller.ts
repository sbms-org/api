import { Request, Response, NextFunction } from 'express';
import * as BookingsService from '../../services/sbms/bookings.service';
import { SbmsApiResponse } from '../../utils/SbmsApiResponse';

function viewer(req: Request): BookingsService.BookingViewer {
  const user = req.sbmsUser!;
  return { id: user.id, roles: user.roles };
}

function idempotencyKey(req: Request): string | undefined {
  return req.get('idempotency-key') ?? undefined;
}

const BookingsController = {
  async create(req: Request, res: Response, next: NextFunction) {
    try {
      const body = req.body;
      const result = await BookingsService.createBooking(viewer(req), idempotencyKey(req), {
        serviceId: body.service_id,
        startsAt: body.starts_at,
        endsAt: body.ends_at,
        scheduledStart: body.scheduled_start,
        scheduledEnd: body.scheduled_end,
        mode: body.mode,
        meetingPlaceId: body.meeting_place_id,
        lat: body.lat,
        lng: body.lng,
        landmark: body.landmark,
        addressText: body.address_text,
        note: body.note,
        sourcePostId: body.source_post_id,
        brokerRequestId: body.broker_request_id,
        clientId: body.client_id,
        assignedStaffId: body.assigned_staff_id,
        travelFeeMinor: body.travel_fee_minor,
      });
      return SbmsApiResponse.success(req, res, result.booking, 201);
    } catch (error) {
      return next(error);
    }
  },

  async list(req: Request, res: Response, next: NextFunction) {
    try {
      const result = await BookingsService.listBookings(viewer(req), {
        status: typeof req.query.status === 'string' ? req.query.status : undefined,
        from: typeof req.query.from === 'string' ? req.query.from : undefined,
        to: typeof req.query.to === 'string' ? req.query.to : undefined,
        limit: typeof req.query.limit === 'string' ? Number(req.query.limit) : undefined,
        cursor: typeof req.query.cursor === 'string' ? req.query.cursor : undefined,
      });
      return SbmsApiResponse.success(req, res, result);
    } catch (error) {
      return next(error);
    }
  },

  async get(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(
        req,
        res,
        await BookingsService.getBooking(viewer(req), String(req.params.bookingId)),
      );
    } catch (error) {
      return next(error);
    }
  },

  async timeline(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(
        req,
        res,
        await BookingsService.getTimeline(viewer(req), String(req.params.bookingId)),
      );
    } catch (error) {
      return next(error);
    }
  },

  async actions(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(
        req,
        res,
        await BookingsService.getAvailableActions(viewer(req), String(req.params.bookingId)),
      );
    } catch (error) {
      return next(error);
    }
  },

  async createOffer(req: Request, res: Response, next: NextFunction) {
    try {
      const body = req.body;
      return SbmsApiResponse.success(
        req,
        res,
        await BookingsService.createOffer(viewer(req), String(req.params.bookingId), {
          amountMinor: body.amount_minor,
          terms: body.terms,
          message: body.message,
          expiresAt: body.expires_at,
          priceVisibleToClient: body.price_visible_to_client,
          offerType: body.offer_type,
        }),
        201,
      );
    } catch (error) {
      return next(error);
    }
  },

  async listOffers(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(
        req,
        res,
        await BookingsService.listOffers(viewer(req), String(req.params.bookingId)),
      );
    } catch (error) {
      return next(error);
    }
  },

  async acceptOffer(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(
        req,
        res,
        await BookingsService.acceptOffer(
          viewer(req),
          String(req.params.bookingId),
          String(req.params.offerId),
        ),
      );
    } catch (error) {
      return next(error);
    }
  },

  async rejectOffer(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(
        req,
        res,
        await BookingsService.rejectOffer(
          viewer(req),
          String(req.params.bookingId),
          String(req.params.offerId),
        ),
      );
    } catch (error) {
      return next(error);
    }
  },

  async withdrawOffer(req: Request, res: Response, next: NextFunction) {
    try {
      await BookingsService.withdrawOffer(
        viewer(req),
        String(req.params.bookingId),
        String(req.params.offerId),
      );
      return SbmsApiResponse.success(req, res, null, 204);
    } catch (error) {
      return next(error);
    }
  },

  async confirm(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(
        req,
        res,
        await BookingsService.confirmBooking(
          viewer(req),
          String(req.params.bookingId),
          req.body.note,
        ),
      );
    } catch (error) {
      return next(error);
    }
  },

  async decline(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(
        req,
        res,
        await BookingsService.declineBooking(
          viewer(req),
          String(req.params.bookingId),
          req.body.reason,
        ),
      );
    } catch (error) {
      return next(error);
    }
  },

  async cancel(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(
        req,
        res,
        await BookingsService.cancelBooking(
          viewer(req),
          String(req.params.bookingId),
          req.body.reason,
        ),
      );
    } catch (error) {
      return next(error);
    }
  },

  async reschedule(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(
        req,
        res,
        await BookingsService.rescheduleBooking(
          viewer(req),
          String(req.params.bookingId),
          { startsAt: req.body.starts_at, endsAt: req.body.ends_at },
        ),
      );
    } catch (error) {
      return next(error);
    }
  },

  async noShow(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(
        req,
        res,
        await BookingsService.markNoShow(
          viewer(req),
          String(req.params.bookingId),
          req.body.reason,
        ),
      );
    } catch (error) {
      return next(error);
    }
  },
};

export default BookingsController;
