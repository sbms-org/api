import { Request, Response, NextFunction } from 'express';
import * as EngagementService from '../../services/sbms/engagement.service';
import { BookingViewer } from '../../services/sbms/bookings.service';
import { SbmsApiResponse } from '../../utils/SbmsApiResponse';

function viewer(req: Request): BookingViewer {
  const user = req.sbmsUser!;
  return { id: user.id, roles: user.roles };
}

const EngagementController = {
  async createModeProposal(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(
        req,
        res,
        await EngagementService.createModeProposal(String(req.params.bookingId), viewer(req), {
          toMode: req.body.to_mode,
          reason: req.body.reason,
          meetingPlaceId: req.body.meeting_place_id,
          lat: req.body.lat,
          lng: req.body.lng,
          addressText: req.body.address_text,
        }),
        201,
      );
    } catch (err) { return next(err); }
  },

  async listModeProposals(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(
        req,
        res,
        await EngagementService.listModeProposals(String(req.params.bookingId), viewer(req)),
      );
    } catch (err) { return next(err); }
  },

  async acceptModeProposal(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(
        req,
        res,
        await EngagementService.decideModeProposal(
          String(req.params.bookingId),
          String(req.params.proposalId),
          viewer(req),
          true,
        ),
      );
    } catch (err) { return next(err); }
  },

  async rejectModeProposal(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(
        req,
        res,
        await EngagementService.decideModeProposal(
          String(req.params.bookingId),
          String(req.params.proposalId),
          viewer(req),
          false,
        ),
      );
    } catch (err) { return next(err); }
  },

  async onTheWay(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(
        req,
        res,
        await EngagementService.startOnTheWay(String(req.params.bookingId), viewer(req)),
      );
    } catch (err) { return next(err); }
  },

  async createCheckInCode(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(
        req,
        res,
        await EngagementService.createCheckInCode(
          String(req.params.bookingId),
          viewer(req),
          req.body.type,
        ),
        201,
      );
    } catch (err) { return next(err); }
  },

  async checkIn(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(
        req,
        res,
        await EngagementService.checkIn(String(req.params.bookingId), viewer(req), {
          type: req.body.type,
          code: req.body.code,
          lat: req.body.lat,
          lng: req.body.lng,
          accuracyM: req.body.accuracy_m,
        }),
        201,
      );
    } catch (err) { return next(err); }
  },

  async createThirdLocation(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(
        req,
        res,
        await EngagementService.createThirdLocationProposal(
          String(req.params.bookingId),
          viewer(req),
          {
            meetingPlaceId: req.body.meeting_place_id,
            lat: req.body.lat,
            lng: req.body.lng,
            name: req.body.name,
            address: req.body.address,
            note: req.body.note,
          },
        ),
        201,
      );
    } catch (err) { return next(err); }
  },

  async listThirdLocation(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(
        req,
        res,
        await EngagementService.listThirdLocationProposals(
          String(req.params.bookingId),
          viewer(req),
        ),
      );
    } catch (err) { return next(err); }
  },

  async acceptThirdLocation(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(
        req,
        res,
        await EngagementService.decideThirdLocationProposal(
          String(req.params.bookingId),
          String(req.params.proposalId),
          viewer(req),
          true,
        ),
      );
    } catch (err) { return next(err); }
  },

  async rejectThirdLocation(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(
        req,
        res,
        await EngagementService.decideThirdLocationProposal(
          String(req.params.bookingId),
          String(req.params.proposalId),
          viewer(req),
          false,
        ),
      );
    } catch (err) { return next(err); }
  },

  async suggestedPlaces(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(
        req,
        res,
        await EngagementService.suggestedMeetingPlaces(String(req.params.bookingId), viewer(req)),
      );
    } catch (err) { return next(err); }
  },

  async createLocationShare(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(
        req,
        res,
        await EngagementService.createLocationShare(String(req.params.bookingId), viewer(req), {
          lat: req.body.lat,
          lng: req.body.lng,
          accuracyM: req.body.accuracy_m,
        }),
        201,
      );
    } catch (err) { return next(err); }
  },

  async updateLocationShare(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(
        req,
        res,
        await EngagementService.updateLocationShare(
          String(req.params.bookingId),
          String(req.params.shareId),
          viewer(req),
          { lat: req.body.lat, lng: req.body.lng, accuracyM: req.body.accuracy_m },
        ),
      );
    } catch (err) { return next(err); }
  },

  async stopLocationShare(req: Request, res: Response, next: NextFunction) {
    try {
      await EngagementService.stopLocationShare(
        String(req.params.bookingId),
        String(req.params.shareId),
        viewer(req),
      );
      return SbmsApiResponse.success(req, res, null, 204);
    } catch (err) { return next(err); }
  },

  async latestLocation(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(
        req,
        res,
        await EngagementService.getLatestLocation(String(req.params.bookingId), viewer(req)),
      );
    } catch (err) { return next(err); }
  },

  async eta(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(
        req,
        res,
        await EngagementService.getEta(String(req.params.bookingId), viewer(req)),
      );
    } catch (err) { return next(err); }
  },

  async createIssue(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(
        req,
        res,
        await EngagementService.createBookingIssue(String(req.params.bookingId), viewer(req), {
          title: req.body.title,
          description: req.body.description,
          priority: req.body.priority,
        }),
        201,
      );
    } catch (err) { return next(err); }
  },

  async listReviews(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(
        req,
        res,
        await EngagementService.listBookingReviews(String(req.params.bookingId), viewer(req)),
      );
    } catch (err) { return next(err); }
  },

  async createReview(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(
        req,
        res,
        await EngagementService.createBookingReview(String(req.params.bookingId), viewer(req), {
          rating: req.body.rating,
          comment: req.body.comment,
        }),
        201,
      );
    } catch (err) { return next(err); }
  },

  async listRecurring(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(
        req,
        res,
        await EngagementService.listRecurringBookings(viewer(req)),
      );
    } catch (err) { return next(err); }
  },

  async createRecurring(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(
        req,
        res,
        await EngagementService.createRecurringBooking(viewer(req), {
          bookingId: req.body.booking_id,
          rrule: req.body.rrule,
          startsOn: req.body.starts_on,
          endsOn: req.body.ends_on,
          nextRunAt: req.body.next_run_at,
        }),
        201,
      );
    } catch (err) { return next(err); }
  },

  async updateRecurring(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(
        req,
        res,
        await EngagementService.updateRecurringBooking(
          String(req.params.recurringId),
          viewer(req),
          { status: req.body.status, rrule: req.body.rrule, nextRunAt: req.body.next_run_at },
        ),
      );
    } catch (err) { return next(err); }
  },

  async deleteRecurring(req: Request, res: Response, next: NextFunction) {
    try {
      await EngagementService.deleteRecurringBooking(String(req.params.recurringId), viewer(req));
      return SbmsApiResponse.success(req, res, null, 204);
    } catch (err) { return next(err); }
  },

  async listWaitingList(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(
        req,
        res,
        await EngagementService.listWaitingList(viewer(req)),
      );
    } catch (err) { return next(err); }
  },

  async createWaitingList(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(
        req,
        res,
        await EngagementService.createWaitingListEntry(viewer(req), {
          serviceId: req.body.service_id,
          desiredFrom: req.body.desired_from,
          desiredTo: req.body.desired_to,
          providerId: req.body.provider_id,
          providerUserId: req.body.provider_user_id,
          note: req.body.note,
        }),
        201,
      );
    } catch (err) { return next(err); }
  },

  async deleteWaitingList(req: Request, res: Response, next: NextFunction) {
    try {
      await EngagementService.deleteWaitingListEntry(String(req.params.entryId), viewer(req));
      return SbmsApiResponse.success(req, res, null, 204);
    } catch (err) { return next(err); }
  },
};

export default EngagementController;
