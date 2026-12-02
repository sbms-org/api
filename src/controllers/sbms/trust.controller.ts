import { Request, Response, NextFunction } from 'express';
import * as TrustService from '../../services/sbms/trust.service';
import { BookingViewer } from '../../services/sbms/bookings.service';
import { SbmsApiResponse } from '../../utils/SbmsApiResponse';

function viewer(req: Request): BookingViewer {
  const user = req.sbmsUser!;
  return { id: user.id, roles: user.roles };
}

const str = (value: unknown): string | undefined =>
  typeof value === 'string' ? value : undefined;

const TrustController = {
  async listContacts(req: Request, res: Response, next: NextFunction) {
    try { return SbmsApiResponse.success(req, res, await TrustService.listTrustedContacts(viewer(req))); }
    catch (err) { return next(err); }
  },
  async addContact(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(req, res, await TrustService.addTrustedContact(viewer(req), {
        name: req.body.name, phone: req.body.phone, relationship: req.body.relationship,
      }), 201);
    } catch (err) { return next(err); }
  },
  async updateContact(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(req, res, await TrustService.updateTrustedContact(
        String(req.params.contactId), viewer(req), {
          name: req.body.name, phone: req.body.phone,
          relationship: req.body.relationship, isActive: req.body.is_active,
        },
      ));
    } catch (err) { return next(err); }
  },
  async removeContact(req: Request, res: Response, next: NextFunction) {
    try {
      await TrustService.removeTrustedContact(String(req.params.contactId), viewer(req));
      return SbmsApiResponse.success(req, res, null, 204);
    } catch (err) { return next(err); }
  },
  async triggerSos(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(req, res, await TrustService.triggerSos(viewer(req), {
        bookingId: req.body.booking_id, lat: req.body.lat, lng: req.body.lng,
      }), 201);
    } catch (err) { return next(err); }
  },
  async getSos(req: Request, res: Response, next: NextFunction) {
    try { return SbmsApiResponse.success(req, res, await TrustService.getSos(String(req.params.sosId), viewer(req))); }
    catch (err) { return next(err); }
  },
  async resolveSos(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(req, res, await TrustService.resolveSos(
        String(req.params.sosId), viewer(req), { resolution: req.body.resolution },
      ));
    } catch (err) { return next(err); }
  },
  async listBlocks(req: Request, res: Response, next: NextFunction) {
    try { return SbmsApiResponse.success(req, res, await TrustService.listBlocks(viewer(req))); }
    catch (err) { return next(err); }
  },
  async block(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(req, res, await TrustService.blockUser(viewer(req), {
        blockedId: req.body.blocked_id, reason: req.body.reason,
      }), 201);
    } catch (err) { return next(err); }
  },
  async unblock(req: Request, res: Response, next: NextFunction) {
    try {
      await TrustService.unblockUser(String(req.params.blockedUserId), viewer(req));
      return SbmsApiResponse.success(req, res, null, 204);
    } catch (err) { return next(err); }
  },
  async createReport(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(req, res, await TrustService.createReport(viewer(req), {
        targetType: req.body.target_type, targetId: req.body.target_id,
        reason: req.body.reason, details: req.body.details,
      }), 201);
    } catch (err) { return next(err); }
  },
  async myReports(req: Request, res: Response, next: NextFunction) {
    try { return SbmsApiResponse.success(req, res, await TrustService.listMyReports(viewer(req))); }
    catch (err) { return next(err); }
  },
  async adminReports(req: Request, res: Response, next: NextFunction) {
    try { return SbmsApiResponse.success(req, res, await TrustService.adminListReports(str(req.query.status))); }
    catch (err) { return next(err); }
  },
  async adminUpdateReport(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(req, res, await TrustService.adminUpdateReport(
        String(req.params.reportId), viewer(req), {
          status: req.body.status, reviewerId: req.body.reviewer_id, outcome: req.body.outcome,
        },
      ));
    } catch (err) { return next(err); }
  },
  async riskFlags(req: Request, res: Response, next: NextFunction) {
    try { return SbmsApiResponse.success(req, res, await TrustService.listRiskFlags()); }
    catch (err) { return next(err); }
  },
  async reviewFlag(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(req, res, await TrustService.reviewRiskFlag(
        String(req.params.flagId), viewer(req), { action: req.body.action, note: req.body.note },
      ));
    } catch (err) { return next(err); }
  },
  async suspend(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(req, res, await TrustService.suspendAccount(
        String(req.params.userId), viewer(req), req.body.reason,
      ));
    } catch (err) { return next(err); }
  },
  async unsuspend(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(req, res, await TrustService.unsuspendAccount(
        String(req.params.userId), viewer(req),
      ));
    } catch (err) { return next(err); }
  },
  async blacklist(req: Request, res: Response, next: NextFunction) {
    try { return SbmsApiResponse.success(req, res, await TrustService.listBlacklist()); }
    catch (err) { return next(err); }
  },
  async addBlacklist(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(req, res, await TrustService.addBlacklist(viewer(req), {
        identifier: req.body.identifier, type: req.body.type,
        reason: req.body.reason, expiresAt: req.body.expires_at,
      }), 201);
    } catch (err) { return next(err); }
  },
  async removeBlacklist(req: Request, res: Response, next: NextFunction) {
    try {
      await TrustService.removeBlacklist(String(req.params.entryId));
      return SbmsApiResponse.success(req, res, null, 204);
    } catch (err) { return next(err); }
  },
};

export default TrustController;
