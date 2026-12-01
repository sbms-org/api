import { Router } from 'express';
import { body } from 'express-validator';
import { validate } from '../../middlewares/validate.handler';
import { sbmsAuth } from '../../middlewares/sbms-auth';
import { requirePermission } from '../../middlewares/sbms-rbac';
import ProvidersController from '../../controllers/sbms/providers.controller';

const router: Router = Router();

router.get('/', ProvidersController.search);
router.get('/me/stats', sbmsAuth, requirePermission('view_own_reports'), ProvidersController.getStats);
router.get('/me', sbmsAuth, ProvidersController.getMyProfile);
router.post('/me', sbmsAuth, requirePermission('manage_profile_services'), validate([
  body('display_name').notEmpty(),
]), ProvidersController.createMyProfile);
router.put('/me', sbmsAuth, requirePermission('manage_profile_services'), ProvidersController.updateMyProfile);
router.post('/me/areas', sbmsAuth, requirePermission('manage_profile_services'), validate([
  body('kind').isIn(['radius', 'polygon']),
]), ProvidersController.addArea);
router.delete('/me/areas/:id', sbmsAuth, requirePermission('manage_profile_services'), ProvidersController.removeArea);
router.put('/me/hours', sbmsAuth, requirePermission('manage_profile_services'), validate([
  body('hours').isArray(),
]), ProvidersController.setHours);
router.post('/:id/verify', sbmsAuth, requirePermission('verify_providers_brokers'), ProvidersController.submitVerification);
router.get('/:id', ProvidersController.getProfile);

export const SbmsProvidersRouter: Router = router;
