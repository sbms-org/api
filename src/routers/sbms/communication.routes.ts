import { Router } from 'express';
import { body } from 'express-validator';
import { sbmsAuth } from '../../middlewares/sbms-auth';
import { requirePermission } from '../../middlewares/sbms-rbac';
import { sbmsValidate } from '../../middlewares/sbms-validate';
import { sbmsErrorHandler } from '../../middlewares/sbms-error-handler';
import CommunicationController from '../../controllers/sbms/communication.controller';

const router: Router = Router();

router.get('/conversations', sbmsAuth, CommunicationController.listConversations);
router.post(
  '/conversations',
  sbmsAuth,
  sbmsValidate([
    body('context_type').isIn(['booking', 'support', 'broadcast']),
    body('context_id').optional().isUUID(),
  ]),
  CommunicationController.createConversation,
);
router.get('/conversations/:conversationId', sbmsAuth, CommunicationController.getConversation);
router.get('/conversations/:conversationId/messages', sbmsAuth, CommunicationController.listMessages);
router.post(
  '/conversations/:conversationId/messages',
  sbmsAuth,
  sbmsValidate([
    body('type').optional().isString(),
    body('body').optional().isString(),
    body('media_url').optional().isURL({ require_protocol: true }),
  ]),
  CommunicationController.postMessage,
);
router.patch(
  '/conversations/:conversationId/messages/:messageId',
  sbmsAuth,
  sbmsValidate([
    body('content').isString().trim().isLength({ min: 1, max: 4000 }),
  ]),
  CommunicationController.editMessage,
);
router.delete(
  '/conversations/:conversationId/messages/:messageId',
  sbmsAuth,
  CommunicationController.deleteMessage,
);
router.post(
  '/conversations/:conversationId/read',
  sbmsAuth,
  CommunicationController.markRead,
);
router.patch(
  '/conversations/:conversationId/participants/me',
  sbmsAuth,
  sbmsValidate([body('muted_until').optional({ nullable: true }).isISO8601({ strict: true })]),
  CommunicationController.mute,
);

router.post(
  '/bookings/:bookingId/contact-share-requests',
  sbmsAuth,
  sbmsValidate([body('recipient_id').isUUID()]),
  CommunicationController.createContactShare,
);
router.post('/contact-share-requests/:requestId/grant', sbmsAuth, CommunicationController.decideContactShare);
router.post('/contact-share-requests/:requestId/decline', sbmsAuth, CommunicationController.decideContactShare);
router.post('/contact-share-requests/:requestId/revoke', sbmsAuth, CommunicationController.decideContactShare);

router.get('/notifications', sbmsAuth, CommunicationController.listNotifications);
router.get('/notifications/unread-count', sbmsAuth, CommunicationController.unreadCount);
router.patch(
  '/notifications/:notificationId/read',
  sbmsAuth,
  CommunicationController.readNotification,
);
router.post('/notifications/read-all', sbmsAuth, CommunicationController.readAll);

router.get('/notification-preferences', sbmsAuth, CommunicationController.getPreferences);
router.put('/notification-preferences', sbmsAuth, CommunicationController.replacePreferences);

router.post(
  '/devices',
  sbmsAuth,
  sbmsValidate([
    body('push_token').isString().notEmpty(),
    body('platform').optional().isIn(['android', 'ios', 'web', 'admin', 'api']),
  ]),
  CommunicationController.registerDevice,
);
router.delete('/devices/:deviceId', sbmsAuth, CommunicationController.revokeDevice);

const admin = [sbmsAuth, requirePermission('configure_platform')];
router.get('/admin/notification-templates', ...admin, CommunicationController.listTemplates);
router.post(
  '/admin/notification-templates',
  ...admin,
  sbmsValidate([
    body('code').isString().notEmpty(),
    body('type').isString().notEmpty(),
    body('title_en').isString().notEmpty(),
    body('body_en').isString().notEmpty(),
  ]),
  CommunicationController.createTemplate,
);
router.patch(
  '/admin/notification-templates/:templateId',
  ...admin,
  CommunicationController.updateTemplate,
);

router.use(sbmsErrorHandler);

export const SbmsCommunicationRouter: Router = router;
