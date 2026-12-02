import { Router } from 'express';
import { body } from 'express-validator';
import { sbmsAuth } from '../../middlewares/sbms-auth';
import { requireAnyPermission, requirePermission } from '../../middlewares/sbms-rbac';
import { sbmsValidate } from '../../middlewares/sbms-validate';
import { sbmsErrorHandler } from '../../middlewares/sbms-error-handler';
import BrokerController from '../../controllers/sbms/broker.controller';

const router: Router = Router();
const broker = [sbmsAuth, requirePermission('manage_broker_roster_quotes')];

// Roster
router.get('/broker/roster', ...broker, BrokerController.listRoster);
router.post(
  '/broker/roster',
  ...broker,
  sbmsValidate([
    body('provider_id').isUUID(),
    body('commission_bps').optional().isInt({ min: 0, max: 10000 }),
  ]),
  BrokerController.addRoster,
);
router.patch('/broker/roster/:linkId', ...broker, BrokerController.updateRoster);
router.delete('/broker/roster/:linkId', ...broker, BrokerController.removeRoster);

// Requests
router.post(
  '/broker/requests',
  sbmsAuth,
  requirePermission('book_service'),
  sbmsValidate([
    body('broker_id').isUUID(),
    body('service_category_id').optional().isUUID(),
    body('expires_at').optional().isISO8601({ strict: true }),
  ]),
  BrokerController.createRequest,
);
router.get('/broker/requests', sbmsAuth, BrokerController.listRequests);
router.get('/broker/requests/:requestId', sbmsAuth, BrokerController.getRequest);
router.post('/broker/requests/:requestId/accept', ...broker, BrokerController.acceptRequest);
router.post('/broker/requests/:requestId/decline', ...broker, BrokerController.declineRequest);
router.get('/broker/requests/:requestId/suggestions', ...broker, BrokerController.suggestions);
router.post(
  '/broker/requests/:requestId/offers',
  ...broker,
  sbmsValidate([
    body('service_id').isUUID(),
    body('amount_minor').isInt({ min: 1 }),
    body('starts_at').optional().isISO8601({ strict: true }),
    body('ends_at').optional().isISO8601({ strict: true }),
    body('price_visible_to_client').optional().isBoolean(),
  ]),
  BrokerController.quote,
);
router.get(
  '/broker/commissions',
  sbmsAuth,
  requirePermission('view_own_reports'),
  BrokerController.commissions,
);

// Hiring
router.get('/job-posts', sbmsAuth, BrokerController.listJobs);
router.post(
  '/job-posts',
  sbmsAuth,
  sbmsValidate([
    body('category_id').isUUID(),
    body('title').isString().trim().isLength({ min: 1, max: 255 }),
    body('description').isString().trim().notEmpty(),
    body('budget_minor').optional().isInt({ min: 0 }),
    body('lat').optional().isFloat({ min: -90, max: 90 }),
    body('lng').optional().isFloat({ min: -180, max: 180 }),
  ]),
  BrokerController.createJob,
);
router.get('/job-posts/:jobPostId', sbmsAuth, BrokerController.getJob);
router.patch(
  '/job-posts/:jobPostId',
  sbmsAuth,
  sbmsValidate([body('status').optional().isIn(['open', 'in_progress', 'completed', 'cancelled'])]),
  BrokerController.updateJob,
);
router.post(
  '/job-posts/:jobPostId/applications',
  sbmsAuth,
  sbmsValidate([body('proposed_price_minor').optional().isInt({ min: 0 })]),
  BrokerController.apply,
);
router.get(
  '/job-posts/:jobPostId/applications',
  sbmsAuth,
  BrokerController.listApplications,
);
router.patch(
  '/applications/:applicationId',
  sbmsAuth,
  requireAnyPermission(['create_work_posts']),
  sbmsValidate([body('status').isIn(['pending', 'accepted', 'rejected', 'withdrawn'])]),
  BrokerController.updateApplication,
);
router.post(
  '/applications/:applicationId/agreement',
  sbmsAuth,
  sbmsValidate([body('agreed_price_minor').isInt({ min: 1 })]),
  BrokerController.createAgreement,
);
router.get('/agreements/:agreementId', sbmsAuth, BrokerController.getAgreement);
router.post('/agreements/:agreementId/sign', sbmsAuth, BrokerController.signAgreement);

router.use(sbmsErrorHandler);

export const SbmsBrokerRouter: Router = router;
