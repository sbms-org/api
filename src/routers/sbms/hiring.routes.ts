import { Router } from 'express';
import { body } from 'express-validator';
import { sbmsAuth } from '../../middlewares/sbms-auth';
import { requireAnyPermission } from '../../middlewares/sbms-rbac';
import { sbmsValidate } from '../../middlewares/sbms-validate';
import { sbmsErrorHandler } from '../../middlewares/sbms-error-handler';
import BrokerController from '../../controllers/sbms/broker.controller';

/**
 * Hiring subsystem (revision 2 scope): job posts, applications and agreements.
 *
 * These routes were originally mounted from the broker router. Revision 2
 * removes the broker actor but keeps hiring, so the hiring surface now has
 * its own router and the broker roster/request surface is opt-in legacy.
 */
const router: Router = Router();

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

export const SbmsHiringRouter: Router = router;
