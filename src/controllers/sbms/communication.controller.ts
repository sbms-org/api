import { Request, Response, NextFunction } from 'express';
import * as CommunicationService from '../../services/sbms/communication.service';
import { BookingViewer } from '../../services/sbms/bookings.service';
import { SbmsApiResponse } from '../../utils/SbmsApiResponse';

function viewer(req: Request): BookingViewer {
  const user = req.sbmsUser!;
  return { id: user.id, roles: user.roles };
}

const str = (value: unknown): string | undefined =>
  typeof value === 'string' ? value : undefined;

const CommunicationController = {
  async listConversations(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(
        req,
        res,
        await CommunicationService.listConversations(viewer(req)),
      );
    } catch (err) { return next(err); }
  },

  async createConversation(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(
        req,
        res,
        await CommunicationService.createConversation(viewer(req), {
          contextType: req.body.context_type,
          contextId: req.body.context_id,
        }),
        201,
      );
    } catch (err) { return next(err); }
  },

  async getConversation(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(
        req,
        res,
        await CommunicationService.getConversation(String(req.params.conversationId), viewer(req)),
      );
    } catch (err) { return next(err); }
  },

  async listMessages(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(
        req,
        res,
        await CommunicationService.listMessages(String(req.params.conversationId), viewer(req), {
          beforeId: str(req.query.before_id),
          afterId: str(req.query.after_id),
          limit: str(req.query.limit) ? Number(req.query.limit) : undefined,
        }),
      );
    } catch (err) { return next(err); }
  },

  async postMessage(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(
        req,
        res,
        await CommunicationService.postMessage(String(req.params.conversationId), viewer(req), {
          content: req.body.body ?? req.body.content,
          mediaUrl: req.body.media_url,
          mediaType: req.body.media_type,
        }),
        201,
      );
    } catch (err) { return next(err); }
  },

  async editMessage(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(
        req,
        res,
        await CommunicationService.editMessage(
          String(req.params.conversationId),
          String(req.params.messageId),
          viewer(req),
          String(req.body.content),
        ),
      );
    } catch (err) { return next(err); }
  },

  async deleteMessage(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(
        req,
        res,
        await CommunicationService.deleteMessage(
          String(req.params.conversationId),
          String(req.params.messageId),
          viewer(req),
        ),
      );
    } catch (err) { return next(err); }
  },

  async markRead(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(
        req,
        res,
        await CommunicationService.markRead(
          String(req.params.conversationId),
          viewer(req),
          req.body.last_read_message_id,
        ),
      );
    } catch (err) { return next(err); }
  },

  async mute(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(
        req,
        res,
        await CommunicationService.muteConversation(
          String(req.params.conversationId),
          viewer(req),
          req.body.muted_until ?? null,
        ),
      );
    } catch (err) { return next(err); }
  },

  async createContactShare(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(
        req,
        res,
        await CommunicationService.createContactShareRequest(
          String(req.params.bookingId),
          viewer(req),
          req.body.recipient_id,
        ),
        201,
      );
    } catch (err) { return next(err); }
  },

  async decideContactShare(req: Request, res: Response, next: NextFunction) {
    try {
      const action = req.path.endsWith('/grant')
        ? 'grant'
        : req.path.endsWith('/decline')
          ? 'decline'
          : 'revoke';
      return SbmsApiResponse.success(
        req,
        res,
        await CommunicationService.decideContactShare(
          String(req.params.requestId),
          viewer(req),
          action,
        ),
      );
    } catch (err) { return next(err); }
  },

  async listNotifications(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(
        req,
        res,
        await CommunicationService.listNotifications(viewer(req), {
          unread: req.query.unread === 'true',
          channel: str(req.query.channel),
          type: str(req.query.type),
          limit: str(req.query.limit) ? Number(req.query.limit) : undefined,
          cursor: str(req.query.cursor),
        }),
      );
    } catch (err) { return next(err); }
  },

  async unreadCount(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(
        req,
        res,
        await CommunicationService.getUnreadNotificationCount(viewer(req)),
      );
    } catch (err) { return next(err); }
  },

  async readNotification(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(
        req,
        res,
        await CommunicationService.markNotificationRead(
          String(req.params.notificationId),
          viewer(req),
        ),
      );
    } catch (err) { return next(err); }
  },

  async readAll(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(
        req,
        res,
        await CommunicationService.markAllNotificationsRead(viewer(req)),
      );
    } catch (err) { return next(err); }
  },

  async getPreferences(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(
        req,
        res,
        await CommunicationService.getNotificationPreferences(viewer(req)),
      );
    } catch (err) { return next(err); }
  },

  async replacePreferences(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(
        req,
        res,
        await CommunicationService.replaceNotificationPreferences(viewer(req), {
          pushEnabled: req.body.push_enabled,
          smsEnabled: req.body.sms_enabled,
          emailEnabled: req.body.email_enabled,
          bookingUpdates: req.body.booking_updates,
          marketing: req.body.marketing,
          quietHours: req.body.quiet_hours,
        }),
      );
    } catch (err) { return next(err); }
  },

  async registerDevice(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(
        req,
        res,
        await CommunicationService.registerDevice(viewer(req), {
          pushToken: req.body.push_token,
          platform: req.body.platform,
          deviceFingerprint: req.body.device_fingerprint,
          appVersion: req.body.app_version,
        }),
        201,
      );
    } catch (err) { return next(err); }
  },

  async revokeDevice(req: Request, res: Response, next: NextFunction) {
    try {
      await CommunicationService.revokeDevice(String(req.params.deviceId), viewer(req));
      return SbmsApiResponse.success(req, res, null, 204);
    } catch (err) { return next(err); }
  },

  async listTemplates(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(
        req,
        res,
        await CommunicationService.listNotificationTemplates(),
      );
    } catch (err) { return next(err); }
  },

  async createTemplate(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(
        req,
        res,
        await CommunicationService.createNotificationTemplate({
          code: req.body.code,
          type: req.body.type,
          channel: req.body.channel,
          locale: req.body.locale,
          titleEn: req.body.title_en,
          bodyEn: req.body.body_en,
          titleAm: req.body.title_am,
          bodyAm: req.body.body_am,
        }),
        201,
      );
    } catch (err) { return next(err); }
  },

  async updateTemplate(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(
        req,
        res,
        await CommunicationService.updateNotificationTemplate(
          String(req.params.templateId),
          {
            titleEn: req.body.title_en,
            bodyEn: req.body.body_en,
            titleAm: req.body.title_am,
            bodyAm: req.body.body_am,
            isActive: req.body.is_active,
          },
        ),
      );
    } catch (err) { return next(err); }
  },
};

export default CommunicationController;
