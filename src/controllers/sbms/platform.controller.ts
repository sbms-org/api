import { Request, Response, NextFunction } from 'express';
import * as PlatformService from '../../services/sbms/platform.service';
import { BookingViewer } from '../../services/sbms/bookings.service';
import { SbmsApiResponse } from '../../utils/SbmsApiResponse';

function viewer(req: Request): BookingViewer {
  const user = req.sbmsUser!;
  return { id: user.id, roles: user.roles };
}

const str = (value: unknown): string | undefined =>
  typeof value === 'string' ? value : undefined;

const PlatformController = {
  async insights(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(req, res, await PlatformService.getInsights(viewer(req), {
        from: str(req.query.from), to: str(req.query.to),
        providerId: str(req.query.provider_id), categoryId: str(req.query.category_id),
      }));
    } catch (err) { return next(err); }
  },
  async createExport(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(req, res, await PlatformService.createExport(
        viewer(req), req.get('idempotency-key') ?? undefined,
        { format: req.body.format, filters: req.body.filters },
      ), 202);
    } catch (err) { return next(err); }
  },
  async getExport(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(req, res, await PlatformService.getExport(
        String(req.params.exportId), viewer(req),
      ));
    } catch (err) { return next(err); }
  },
  async listSchedules(req: Request, res: Response, next: NextFunction) {
    try { return SbmsApiResponse.success(req, res, await PlatformService.listSchedules(viewer(req))); }
    catch (err) { return next(err); }
  },
  async createSchedule(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(req, res, await PlatformService.createSchedule(viewer(req), {
        type: req.body.type, frequency: req.body.frequency,
        recipients: req.body.recipients, nextRunAt: req.body.next_run_at,
      }), 201);
    } catch (err) { return next(err); }
  },
  async updateSchedule(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(req, res, await PlatformService.updateSchedule(
        String(req.params.scheduleId), viewer(req), {
          frequency: req.body.frequency, recipients: req.body.recipients,
          isActive: req.body.is_active, nextRunAt: req.body.next_run_at,
        },
      ));
    } catch (err) { return next(err); }
  },
  async deleteSchedule(req: Request, res: Response, next: NextFunction) {
    try {
      await PlatformService.deleteSchedule(String(req.params.scheduleId), viewer(req));
      return SbmsApiResponse.success(req, res, null, 204);
    } catch (err) { return next(err); }
  },
  async bookingReport(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(req, res, await PlatformService.getBookingReport(
        String(req.params.bookingId), viewer(req),
      ));
    } catch (err) { return next(err); }
  },
  async dashboard(req: Request, res: Response, next: NextFunction) {
    try { return SbmsApiResponse.success(req, res, await PlatformService.getDashboard()); }
    catch (err) { return next(err); }
  },
  async platformReport(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(req, res, await PlatformService.getPlatformReport({
        from: str(req.query.from), to: str(req.query.to),
      }));
    } catch (err) { return next(err); }
  },
  async verifications(req: Request, res: Response, next: NextFunction) {
    try { return SbmsApiResponse.success(req, res, await PlatformService.listVerifications(str(req.query.status))); }
    catch (err) { return next(err); }
  },
  async getVerification(req: Request, res: Response, next: NextFunction) {
    try { return SbmsApiResponse.success(req, res, await PlatformService.getVerification(String(req.params.verificationId))); }
    catch (err) { return next(err); }
  },
  async approveVerification(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(req, res, await PlatformService.decideVerification(
        String(req.params.verificationId), viewer(req), true,
        { levelGranted: req.body.level_granted },
      ));
    } catch (err) { return next(err); }
  },
  async rejectVerification(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(req, res, await PlatformService.decideVerification(
        String(req.params.verificationId), viewer(req), false,
        { rejectionReason: req.body.rejection_reason },
      ));
    } catch (err) { return next(err); }
  },
  async categories(req: Request, res: Response, next: NextFunction) {
    try { return SbmsApiResponse.success(req, res, await PlatformService.listAdminCategories()); }
    catch (err) { return next(err); }
  },
  async moveCategory(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(req, res, await PlatformService.moveCategory(
        String(req.params.categoryId), req.body.parent_id ?? null,
      ));
    } catch (err) { return next(err); }
  },
  async disableCategory(req: Request, res: Response, next: NextFunction) {
    try {
      await PlatformService.disableCategory(String(req.params.categoryId));
      return SbmsApiResponse.success(req, res, null, 204);
    } catch (err) { return next(err); }
  },
  async meetingPlaces(req: Request, res: Response, next: NextFunction) {
    try { return SbmsApiResponse.success(req, res, await PlatformService.listAdminMeetingPlaces()); }
    catch (err) { return next(err); }
  },
  async createMeetingPlace(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(req, res, await PlatformService.createMeetingPlace({
        name: req.body.name, category: req.body.category,
        lat: req.body.lat, lng: req.body.lng, city: req.body.city,
        addressText: req.body.address_text, safetyNotes: req.body.safety_notes,
        isVerifiedSafe: req.body.is_verified_safe,
      }), 201);
    } catch (err) { return next(err); }
  },
  async updateMeetingPlace(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(req, res, await PlatformService.updateMeetingPlace(
        String(req.params.placeId), {
          name: req.body.name, category: req.body.category,
          safetyNotes: req.body.safety_notes, isVerifiedSafe: req.body.is_verified_safe,
          isActive: req.body.is_active,
        },
      ));
    } catch (err) { return next(err); }
  },
  async deleteMeetingPlace(req: Request, res: Response, next: NextFunction) {
    try {
      await PlatformService.deactivateMeetingPlace(String(req.params.placeId));
      return SbmsApiResponse.success(req, res, null, 204);
    } catch (err) { return next(err); }
  },
  async settings(req: Request, res: Response, next: NextFunction) {
    try { return SbmsApiResponse.success(req, res, await PlatformService.listSettings()); }
    catch (err) { return next(err); }
  },
  async putSetting(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(req, res, await PlatformService.putSetting(
        String(req.params.key), viewer(req), String(req.body.value), req.body.description,
      ));
    } catch (err) { return next(err); }
  },
  async featureFlags(req: Request, res: Response, next: NextFunction) {
    try { return SbmsApiResponse.success(req, res, await PlatformService.listFeatureFlags()); }
    catch (err) { return next(err); }
  },
  async putFeatureFlag(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(req, res, await PlatformService.putFeatureFlag(
        String(req.params.key), viewer(req), req.body.is_enabled === true, req.body.description,
      ));
    } catch (err) { return next(err); }
  },
  async localization(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(req, res, await PlatformService.listLocalization(
        str(req.query.locale), str(req.query.prefix),
      ));
    } catch (err) { return next(err); }
  },
  async putLocalization(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(req, res, await PlatformService.putLocalization(
        String(req.params.locale), String(req.params.key), String(req.body.value),
      ));
    } catch (err) { return next(err); }
  },
  async activity(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(req, res, await PlatformService.listActivityEvents(viewer(req), {
        actorId: str(req.query.actor_id), type: str(req.query.type),
        entityType: str(req.query.entity_type), entityId: str(req.query.entity_id),
        from: str(req.query.from), to: str(req.query.to),
        limit: str(req.query.limit) ? Number(req.query.limit) : undefined,
      }));
    } catch (err) { return next(err); }
  },
  async badges(req: Request, res: Response, next: NextFunction) {
    try { return SbmsApiResponse.success(req, res, await PlatformService.listBadges()); }
    catch (err) { return next(err); }
  },
  async grantBadge(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(req, res, await PlatformService.grantBadge(
        String(req.params.providerId), viewer(req), {
          badgeType: req.body.badge_type, badgeCode: req.body.badge_code,
        },
      ), 201);
    } catch (err) { return next(err); }
  },
  async revokeBadge(req: Request, res: Response, next: NextFunction) {
    try {
      await PlatformService.revokeBadge(
        String(req.params.providerId), String(req.params.badgeId), viewer(req), req.body.reason,
      );
      return SbmsApiResponse.success(req, res, null, 204);
    } catch (err) { return next(err); }
  },
};

export default PlatformController;
