import { Request, Response, NextFunction } from 'express';
import * as ShowcaseService from '../../services/sbms/showcase.service';
import { BookingViewer } from '../../services/sbms/bookings.service';
import { SbmsApiResponse } from '../../utils/SbmsApiResponse';

function viewer(req: Request): BookingViewer {
  const user = req.sbmsUser!;
  return { id: user.id, roles: user.roles };
}

const str = (value: unknown): string | undefined =>
  typeof value === 'string' ? value : undefined;

const ShowcaseController = {
  async create(req: Request, res: Response, next: NextFunction) {
    try {
      const b = req.body;
      return SbmsApiResponse.success(
        req,
        res,
        await ShowcaseService.createWorkPost(viewer(req), {
          bookingId: b.booking_id,
          serviceId: b.service_id,
          categoryId: b.category_id,
          companyId: b.company_id,
          titleEn: b.title_en,
          titleAm: b.title_am,
          caption: b.caption,
          descriptionEn: b.description_en,
          descriptionAm: b.description_am,
          isRemote: b.is_remote,
          status: b.status,
        }),
        201,
      );
    } catch (err) { return next(err); }
  },

  async listMine(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(
        req,
        res,
        await ShowcaseService.listMyWorkPosts(viewer(req), {
          status: str(req.query.status),
          limit: str(req.query.limit) ? Number(req.query.limit) : undefined,
          cursor: str(req.query.cursor),
        }),
      );
    } catch (err) { return next(err); }
  },

  async listFeed(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(
        req,
        res,
        await ShowcaseService.listWorkPosts({
          providerId: str(req.query.provider_id),
          providerUserId: str(req.query.provider_user_id),
          categoryId: str(req.query.category_id),
          limit: str(req.query.limit) ? Number(req.query.limit) : undefined,
          cursor: str(req.query.cursor),
        }),
      );
    } catch (err) { return next(err); }
  },

  async get(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(
        req,
        res,
        await ShowcaseService.getWorkPost(String(req.params.postId), viewer(req)),
      );
    } catch (err) { return next(err); }
  },

  async update(req: Request, res: Response, next: NextFunction) {
    try {
      const b = req.body;
      return SbmsApiResponse.success(
        req,
        res,
        await ShowcaseService.updateWorkPost(String(req.params.postId), viewer(req), {
          titleEn: b.title_en,
          titleAm: b.title_am,
          caption: b.caption,
          descriptionEn: b.description_en,
          descriptionAm: b.description_am,
          isRemote: b.is_remote,
          status: b.status,
        }),
      );
    } catch (err) { return next(err); }
  },

  async remove(req: Request, res: Response, next: NextFunction) {
    try {
      await ShowcaseService.deleteWorkPost(String(req.params.postId), viewer(req));
      return SbmsApiResponse.success(req, res, null, 204);
    } catch (err) { return next(err); }
  },

  async addMedia(req: Request, res: Response, next: NextFunction) {
    try {
      const items = (req.body.items as Array<Record<string, unknown>>).map((item) => ({
        url: String(item.url),
        mediaType: item.media_type as string | undefined,
        durationSeconds: item.duration_seconds as number | undefined,
        isBefore: item.is_before as boolean | undefined,
        sortOrder: item.sort_order as number | undefined,
      }));
      return SbmsApiResponse.success(
        req,
        res,
        await ShowcaseService.addMedia(String(req.params.postId), viewer(req), items),
        201,
      );
    } catch (err) { return next(err); }
  },

  async removeMedia(req: Request, res: Response, next: NextFunction) {
    try {
      await ShowcaseService.removeMedia(
        String(req.params.postId),
        String(req.params.mediaId),
        viewer(req),
      );
      return SbmsApiResponse.success(req, res, null, 204);
    } catch (err) { return next(err); }
  },

  async requestConsent(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(
        req,
        res,
        await ShowcaseService.requestConsent(String(req.params.postId), viewer(req), {
          clientId: req.body.client_id,
          expiresAt: req.body.expires_at,
        }),
        201,
      );
    } catch (err) { return next(err); }
  },

  async publish(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(
        req,
        res,
        await ShowcaseService.publishWorkPost(String(req.params.postId), viewer(req)),
      );
    } catch (err) { return next(err); }
  },

  async hide(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(
        req,
        res,
        await ShowcaseService.hideWorkPost(String(req.params.postId), viewer(req), true),
      );
    } catch (err) { return next(err); }
  },

  async unhide(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(
        req,
        res,
        await ShowcaseService.hideWorkPost(String(req.params.postId), viewer(req), false),
      );
    } catch (err) { return next(err); }
  },

  async hideComment(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(
        req,
        res,
        await ShowcaseService.hideComment(
          String(req.params.postId),
          String(req.params.commentId),
          viewer(req),
        ),
      );
    } catch (err) { return next(err); }
  },

  async performance(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(
        req,
        res,
        await ShowcaseService.getPostPerformance(String(req.params.postId), viewer(req)),
      );
    } catch (err) { return next(err); }
  },

  async listConsents(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(
        req,
        res,
        await ShowcaseService.listMyConsents(viewer(req), str(req.query.status)),
      );
    } catch (err) { return next(err); }
  },

  async getConsent(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(
        req,
        res,
        await ShowcaseService.getConsent(String(req.params.consentId), viewer(req)),
      );
    } catch (err) { return next(err); }
  },

  async decideConsent(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(
        req,
        res,
        await ShowcaseService.decideConsent(
          String(req.params.consentId),
          viewer(req),
          { decision: req.body.decision, expiresAt: req.body.expires_at },
        ),
      );
    } catch (err) { return next(err); }
  },

  async withdrawConsent(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(
        req,
        res,
        await ShowcaseService.withdrawConsent(String(req.params.consentId), viewer(req)),
      );
    } catch (err) { return next(err); }
  },

  async createQr(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(
        req,
        res,
        await ShowcaseService.createConsentQr(String(req.params.postId), viewer(req)),
        201,
      );
    } catch (err) { return next(err); }
  },

  async getQr(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(
        req,
        res,
        await ShowcaseService.getConsentQr(String(req.params.token)),
      );
    } catch (err) { return next(err); }
  },

  async decideQr(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(
        req,
        res,
        await ShowcaseService.decideConsentQr(
          String(req.params.token),
          viewer(req),
          { decision: req.body.decision },
        ),
      );
    } catch (err) { return next(err); }
  },

  async companyQueue(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(
        req,
        res,
        await ShowcaseService.listCompanyWorkPosts(
          String(req.params.companyId),
          viewer(req),
          str(req.query.status),
        ),
      );
    } catch (err) { return next(err); }
  },

  async companyApprove(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(
        req,
        res,
        await ShowcaseService.reviewCompanyWorkPost(
          String(req.params.postId),
          viewer(req),
          true,
        ),
      );
    } catch (err) { return next(err); }
  },

  async companyReject(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(
        req,
        res,
        await ShowcaseService.reviewCompanyWorkPost(
          String(req.params.postId),
          viewer(req),
          false,
          req.body.reason,
        ),
      );
    } catch (err) { return next(err); }
  },

  async moderationQueue(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(
        req,
        res,
        await ShowcaseService.adminModerationQueue(str(req.query.status), str(req.query.reason)),
      );
    } catch (err) { return next(err); }
  },

  async moderateApprove(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(
        req,
        res,
        await ShowcaseService.adminModerateWorkPost(
          String(req.params.postId),
          viewer(req),
          true,
        ),
      );
    } catch (err) { return next(err); }
  },

  async moderateReject(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(
        req,
        res,
        await ShowcaseService.adminModerateWorkPost(
          String(req.params.postId),
          viewer(req),
          false,
          req.body.reason,
        ),
      );
    } catch (err) { return next(err); }
  },

  async commentQueue(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(
        req,
        res,
        await ShowcaseService.adminCommentQueue(),
      );
    } catch (err) { return next(err); }
  },

  async hideCommentAdmin(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(
        req,
        res,
        await ShowcaseService.adminHideComment(String(req.params.commentId), viewer(req)),
      );
    } catch (err) { return next(err); }
  },

  async reportsQueue(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(
        req,
        res,
        await ShowcaseService.adminReportsQueue(str(req.query.status)),
      );
    } catch (err) { return next(err); }
  },
};

export default ShowcaseController;
