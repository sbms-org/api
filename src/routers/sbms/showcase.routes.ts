import { Router } from 'express';
import { body } from 'express-validator';
import { sbmsAuth } from '../../middlewares/sbms-auth';
import { requireAnyPermission, requirePermission } from '../../middlewares/sbms-rbac';
import { sbmsValidate } from '../../middlewares/sbms-validate';
import { sbmsErrorHandler } from '../../middlewares/sbms-error-handler';
import ShowcaseController from '../../controllers/sbms/showcase.controller';

const router: Router = Router();
const own = [sbmsAuth, requirePermission('create_work_posts')];

// Work posts
router.post(
  '/work-posts',
  ...own,
  sbmsValidate([
    body('booking_id').optional().isUUID(),
    body('company_id').optional().isUUID(),
    body('caption').optional().isString().isLength({ max: 5000 }),
    body('is_remote').optional().isBoolean(),
  ]),
  ShowcaseController.create,
);
router.get('/me/work-posts', ...own, ShowcaseController.listMine);
router.get(
  '/work-posts',
  sbmsAuth,
  requirePermission('search_providers_browse_feed'),
  ShowcaseController.listFeed,
);
router.get('/work-posts/:postId', sbmsAuth, ShowcaseController.get);
router.patch(
  '/work-posts/:postId',
  ...own,
  sbmsValidate([
    body('caption').optional().isString().isLength({ max: 5000 }),
    body('is_remote').optional().isBoolean(),
  ]),
  ShowcaseController.update,
);
router.delete('/work-posts/:postId', ...own, ShowcaseController.remove);

router.post(
  '/work-posts/:postId/media',
  ...own,
  sbmsValidate([
    body('items').isArray({ min: 1, max: 10 }),
    body('items.*.url').isString().notEmpty(),
    body('items.*.media_type').optional().isIn(['image', 'video']),
    body('items.*.duration_seconds').optional().isInt({ min: 0, max: 60 }),
  ]),
  ShowcaseController.addMedia,
);
router.delete('/work-posts/:postId/media/:mediaId', ...own, ShowcaseController.removeMedia);

router.post(
  '/work-posts/:postId/request-consent',
  sbmsAuth,
  requirePermission('request_consent'),
  sbmsValidate([body('expires_at').optional().isISO8601({ strict: true })]),
  ShowcaseController.requestConsent,
);
router.post('/work-posts/:postId/publish', ...own, ShowcaseController.publish);
router.post('/work-posts/:postId/hide', ...own, ShowcaseController.hide);
router.post('/work-posts/:postId/unhide', ...own, ShowcaseController.unhide);
router.patch(
  '/work-posts/:postId/comments/:commentId',
  sbmsAuth,
  requireAnyPermission(['hide_comments', 'create_work_posts']),
  sbmsValidate([body('status').equals('hidden')]),
  ShowcaseController.hideComment,
);
router.get(
  '/work-posts/:postId/performance',
  sbmsAuth,
  requirePermission('view_own_reports'),
  ShowcaseController.performance,
);

// Consents
router.get(
  '/me/consents',
  sbmsAuth,
  requirePermission('decide_withdraw_consent'),
  ShowcaseController.listConsents,
);
router.get(
  '/consents/:consentId',
  sbmsAuth,
  requireAnyPermission(['decide_withdraw_consent', 'request_consent']),
  ShowcaseController.getConsent,
);
router.post(
  '/consents/:consentId/decide',
  sbmsAuth,
  requirePermission('decide_withdraw_consent'),
  sbmsValidate([body('decision').isIn(['granted', 'limited', 'declined'])]),
  ShowcaseController.decideConsent,
);
router.post(
  '/consents/:consentId/withdraw',
  sbmsAuth,
  requirePermission('decide_withdraw_consent'),
  ShowcaseController.withdrawConsent,
);

// Consent QR
router.post(
  '/work-posts/:postId/consent-qr',
  sbmsAuth,
  requirePermission('request_consent'),
  ShowcaseController.createQr,
);
router.get('/consent-qr/:token', ShowcaseController.getQr);
router.post(
  '/consent-qr/:token/decide',
  sbmsAuth,
  sbmsValidate([body('decision').isIn(['granted', 'limited', 'declined'])]),
  ShowcaseController.decideQr,
);

// Company review queue
router.get(
  '/company/:companyId/work-posts',
  ...own,
  ShowcaseController.companyQueue,
);
router.post(
  '/company/work-posts/:postId/approve',
  ...own,
  ShowcaseController.companyApprove,
);
router.post(
  '/company/work-posts/:postId/reject',
  ...own,
  sbmsValidate([body('reason').isString().notEmpty()]),
  ShowcaseController.companyReject,
);

// Moderation
const moderator = [sbmsAuth, requirePermission('moderate_posts_comments')];
router.get('/admin/moderation/work-posts', ...moderator, ShowcaseController.moderationQueue);
router.post(
  '/admin/moderation/work-posts/:postId/approve',
  ...moderator,
  ShowcaseController.moderateApprove,
);
router.post(
  '/admin/moderation/work-posts/:postId/reject',
  ...moderator,
  sbmsValidate([body('reason').isString().notEmpty()]),
  ShowcaseController.moderateReject,
);
router.get('/admin/moderation/comments', ...moderator, ShowcaseController.commentQueue);
router.post(
  '/admin/moderation/comments/:commentId/hide',
  ...moderator,
  ShowcaseController.hideCommentAdmin,
);
router.get('/admin/moderation/reports', ...moderator, ShowcaseController.reportsQueue);

router.use(sbmsErrorHandler);

export const SbmsShowcaseRouter: Router = router;
