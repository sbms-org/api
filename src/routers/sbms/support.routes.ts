import { Router } from 'express';
import { body } from 'express-validator';
import { sbmsAuth } from '../../middlewares/sbms-auth';
import { requirePermission } from '../../middlewares/sbms-rbac';
import { sbmsValidate } from '../../middlewares/sbms-validate';
import { sbmsErrorHandler } from '../../middlewares/sbms-error-handler';
import SupportController from '../../controllers/sbms/support.controller';

const router: Router = Router();
const reporter = [sbmsAuth, requirePermission('create_issues_reports')];
const handler = [sbmsAuth, requirePermission('handle_issues_reports')];

// Issues
router.post(
  '/issues',
  ...reporter,
  sbmsValidate([
    body('booking_id').optional().isUUID(),
    body('title').isString().trim().isLength({ min: 1, max: 255 }),
    body('description').isString().trim().notEmpty(),
    body('priority').optional().isIn(['normal', 'high', 'urgent']),
  ]),
  SupportController.createIssue,
);
router.get('/issues', sbmsAuth, SupportController.listIssues);
router.get('/issues/:issueId', sbmsAuth, SupportController.getIssue);
router.patch(
  '/issues/:issueId',
  ...handler,
  sbmsValidate([
    body('status').optional().isIn(['new', 'in_review', 'waiting_for_user', 'escalated', 'resolved', 'dismissed', 'closed', 'reopened']),
    body('priority').optional().isIn(['normal', 'high', 'urgent']),
  ]),
  SupportController.updateIssue,
);
router.get('/issues/:issueId/messages', sbmsAuth, SupportController.listMessages);
router.post(
  '/issues/:issueId/messages',
  sbmsAuth,
  sbmsValidate([
    body('content').isString().trim().notEmpty(),
    body('visibility').optional().isIn(['public', 'internal']),
  ]),
  SupportController.postMessage,
);
router.patch(
  '/issues/:issueId/messages/:messageId',
  sbmsAuth,
  sbmsValidate([body('content').isString().trim().isLength({ min: 1, max: 8000 })]),
  SupportController.updateMessage,
);
router.delete(
  '/issues/:issueId/messages/:messageId',
  sbmsAuth,
  SupportController.deleteMessage,
);
router.post(
  '/issues/:issueId/resolve',
  ...handler,
  sbmsValidate([
    body('outcome').isIn(['resolved', 'refund', 'partial_refund', 'warning', 'suspension']),
    body('refund_amount_minor').optional().isInt({ min: 1 }),
  ]),
  SupportController.resolve,
);
router.post('/issues/:issueId/close', sbmsAuth, SupportController.close);
router.post('/issues/:issueId/reopen', ...reporter, SupportController.reopen);
router.get('/issues/:issueId/sla', ...handler, SupportController.sla);

// Knowledge base
router.get('/kb-articles', SupportController.listKb);
router.get('/kb-articles/:slug', SupportController.getKb);

// Reviews
router.get('/reviews/me', sbmsAuth, SupportController.myReviews);
router.get('/me/reviews', sbmsAuth, SupportController.receivedReviews);
router.post(
  '/reviews/:reviewId/report',
  ...reporter,
  sbmsValidate([body('reason').isString().trim().notEmpty()]),
  SupportController.reportReview,
);

// Surveys
router.get('/surveys', sbmsAuth, SupportController.listSurveys);
router.get('/me/surveys', sbmsAuth, SupportController.mySurveys);
router.post(
  '/surveys/:surveyId/responses',
  sbmsAuth,
  sbmsValidate([
    body('answers').isArray({ min: 1 }),
    body('answers.*.question_id').isUUID(),
    body('answers.*.rating').optional().isInt({ min: 1, max: 5 }),
  ]),
  SupportController.respond,
);
router.post(
  '/surveys',
  sbmsAuth,
  requirePermission('manage_profile_services'),
  sbmsValidate([body('title').isString().trim().isLength({ min: 1, max: 150 })]),
  SupportController.createSurvey,
);
router.get('/surveys/:surveyId', sbmsAuth, SupportController.getSurvey);
router.patch(
  '/surveys/:surveyId',
  sbmsAuth,
  requirePermission('manage_profile_services'),
  sbmsValidate([
    body('title').optional().isString().trim().isLength({ min: 1, max: 150 }),
    body('status').optional().isIn(['draft', 'active', 'closed']),
  ]),
  SupportController.updateSurvey,
);
router.post(
  '/surveys/:surveyId/questions',
  sbmsAuth,
  requirePermission('manage_profile_services'),
  sbmsValidate([
    body('prompt').isString().trim().notEmpty(),
    body('input_type').optional().isIn(['rating', 'text', 'select']),
  ]),
  SupportController.addQuestion,
);
router.patch(
  '/surveys/:surveyId/questions/:questionId',
  sbmsAuth,
  requirePermission('manage_profile_services'),
  SupportController.updateQuestion,
);
router.delete(
  '/surveys/:surveyId/questions/:questionId',
  sbmsAuth,
  requirePermission('manage_profile_services'),
  SupportController.deleteQuestion,
);
router.get(
  '/surveys/:surveyId/results',
  sbmsAuth,
  requirePermission('view_own_reports'),
  SupportController.results,
);

router.use(sbmsErrorHandler);

export const SbmsSupportRouter: Router = router;
