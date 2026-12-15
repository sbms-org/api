import { Router } from 'express';
import { body } from 'express-validator';
import { sbmsAuth } from '../../middlewares/sbms-auth';
import { requirePermission } from '../../middlewares/sbms-rbac';
import { sbmsValidate } from '../../middlewares/sbms-validate';
import { sbmsErrorHandler } from '../../middlewares/sbms-error-handler';
import ProvidersController from '../../controllers/sbms/providers.controller';

const router: Router = Router();
const manage = [sbmsAuth, requirePermission('manage_profile_services')];

// Public / authenticated discovery
router.get(
  '/providers',
  sbmsAuth,
  requirePermission('search_providers_browse_feed'),
  ProvidersController.search,
);
router.get(
  '/providers/:id',
  sbmsAuth,
  requirePermission('search_providers_browse_feed'),
  ProvidersController.getProfile,
);
router.get(
  '/providers/:id/reviews',
  sbmsAuth,
  requirePermission('search_providers_browse_feed'),
  ProvidersController.getReviews,
);

// Own provider profile
router.get('/me/provider-profile', ...manage, ProvidersController.getMyProfile);
router.put(
  '/me/provider-profile',
  ...manage,
  sbmsValidate([body('display_name').isString().trim().isLength({ min: 1, max: 120 })]),
  ProvidersController.upsertMyProfile,
);
router.get('/me/provider-stats', ...manage, ProvidersController.getStats);

// Service areas
router.get('/me/service-areas', ...manage, ProvidersController.listAreas);
router.post(
  '/me/service-areas',
  ...manage,
  sbmsValidate([body('kind').isIn(['radius', 'polygon'])]),
  ProvidersController.addArea,
);
router.patch(
  '/me/service-areas/:id',
  ...manage,
  sbmsValidate([body('kind').optional().isIn(['radius', 'polygon'])]),
  ProvidersController.updateArea,
);
router.delete('/me/service-areas/:id', ...manage, ProvidersController.removeArea);

// Working hours
router.get('/me/working-hours', ...manage, ProvidersController.listHours);
router.put(
  '/me/working-hours',
  ...manage,
  sbmsValidate([
    body('hours').isArray(),
    body('hours.*.weekday').isInt({ min: 0, max: 6 }),
    body('hours.*.start_min').isInt({ min: 0, max: 1439 }),
    body('hours.*.end_min').isInt({ min: 1, max: 1440 }),
  ]),
  ProvidersController.setHours,
);

// Verifications and badges
router.post(
  '/verifications',
  ...manage,
  sbmsValidate([
    body('type').isString().notEmpty(),
    body('level_requested').isInt({ min: 1, max: 3 }),
    body('document_url').optional().isURL({ require_protocol: true }),
  ]),
  ProvidersController.submitMyVerification,
);
router.get('/verifications/me', ...manage, ProvidersController.getMyVerifications);
router.get('/me/badges', ...manage, ProvidersController.getMyBadges);

router.use(sbmsErrorHandler);

export const SbmsProvidersRouter: Router = router;
