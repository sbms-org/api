import { Router } from 'express';
import { body } from 'express-validator';
import { sbmsAuth } from '../../middlewares/sbms-auth';
import { requirePermission } from '../../middlewares/sbms-rbac';
import { sbmsValidate } from '../../middlewares/sbms-validate';
import { sbmsErrorHandler } from '../../middlewares/sbms-error-handler';
import PlacesController from '../../controllers/sbms/places.controller';

const router: Router = Router();

// Saved places (caller-owned)
router.get(
  '/saved-places',
  sbmsAuth,
  requirePermission('search_providers_browse_feed'),
  PlacesController.listSaved,
);
router.post(
  '/saved-places',
  sbmsAuth,
  requirePermission('search_providers_browse_feed'),
  sbmsValidate([
    body('lat').isFloat({ min: -90, max: 90 }),
    body('lng').isFloat({ min: -180, max: 180 }),
    body('label').optional().isString().isLength({ max: 100 }),
    body('address').optional().isString().isLength({ max: 500 }),
    body('address_text').optional().isString().isLength({ max: 255 }),
    body('landmark').optional().isString().isLength({ max: 200 }),
    body('is_default').optional().isBoolean(),
  ]),
  PlacesController.createSaved,
);
router.patch(
  '/saved-places/:placeId',
  sbmsAuth,
  requirePermission('search_providers_browse_feed'),
  sbmsValidate([
    body('lat').optional().isFloat({ min: -90, max: 90 }),
    body('lng').optional().isFloat({ min: -180, max: 180 }),
    body('is_default').optional().isBoolean(),
  ]),
  PlacesController.updateSaved,
);
router.delete(
  '/saved-places/:placeId',
  sbmsAuth,
  requirePermission('search_providers_browse_feed'),
  PlacesController.deleteSaved,
);

// Public meeting places
router.get('/meeting-places', PlacesController.listMeetingPlaces);
router.get('/meeting-places/:placeId', PlacesController.getMeetingPlace);

// Provider follows
router.post(
  '/providers/:providerId/follow',
  sbmsAuth,
  requirePermission('engage_posts'),
  PlacesController.follow,
);
router.delete(
  '/providers/:providerId/follow',
  sbmsAuth,
  requirePermission('engage_posts'),
  PlacesController.unfollow,
);
router.patch(
  '/providers/:providerId/follow',
  sbmsAuth,
  requirePermission('engage_posts'),
  sbmsValidate([body('is_favorite').isBoolean()]),
  PlacesController.favorite,
);

router.use(sbmsErrorHandler);

export const SbmsPlacesRouter: Router = router;
