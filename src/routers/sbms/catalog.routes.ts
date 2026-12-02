import { Router } from 'express';
import { body } from 'express-validator';
import { sbmsAuth } from '../../middlewares/sbms-auth';
import { requirePermission } from '../../middlewares/sbms-rbac';
import { sbmsValidate } from '../../middlewares/sbms-validate';
import { sbmsErrorHandler } from '../../middlewares/sbms-error-handler';
import CatalogController from '../../controllers/sbms/catalog.controller';

const router: Router = Router();

// Public categories
router.get('/categories', CatalogController.listCategories);
router.get('/categories/:id', CatalogController.getCategory);

// Admin category management
router.post(
  '/admin/categories',
  sbmsAuth,
  requirePermission('configure_platform_fees'),
  sbmsValidate([body('slug').isString().notEmpty(), body('name_en').isString().notEmpty()]),
  CatalogController.createCategory,
);
router.patch(
  '/admin/categories/:id',
  sbmsAuth,
  requirePermission('configure_platform_fees'),
  CatalogController.updateCategory,
);

// Services
router.get(
  '/services',
  sbmsAuth,
  requirePermission('search_providers_browse_feed'),
  CatalogController.listServices,
);
router.get('/services/:id', CatalogController.getService);
router.post(
  '/services',
  sbmsAuth,
  requirePermission('manage_profile_services'),
  sbmsValidate([
    body('category_id').isString().notEmpty(),
    body('title').isString().trim().notEmpty(),
    body('base_price_minor').isInt({ min: 0 }),
    body('duration_min').optional().isInt({ min: 1 }),
    body('pricing_model').optional().isIn(['fixed', 'hourly', 'per_item', 'quote']),
    body('is_remote').optional().isBoolean(),
  ]),
  CatalogController.createService,
);
router.patch(
  '/services/:id',
  sbmsAuth,
  requirePermission('manage_profile_services'),
  sbmsValidate([
    body('base_price_minor').optional().isInt({ min: 0 }),
    body('duration_min').optional().isInt({ min: 1 }),
    body('is_remote').optional().isBoolean(),
  ]),
  CatalogController.updateService,
);
router.delete(
  '/services/:id',
  sbmsAuth,
  requirePermission('manage_profile_services'),
  CatalogController.deactivateService,
);

router.use(sbmsErrorHandler);

export const SbmsCatalogRouter: Router = router;
