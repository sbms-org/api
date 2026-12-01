import { Router } from 'express';
import { body } from 'express-validator';
import { validate } from '../../middlewares/validate.handler';
import { sbmsAuth } from '../../middlewares/sbms-auth';
import { requirePermission } from '../../middlewares/sbms-rbac';
import CatalogController from '../../controllers/sbms/catalog.controller';

const router: Router = Router();

// Categories
router.get('/categories', CatalogController.listCategories);
router.get('/categories/:id', CatalogController.getCategory);
router.post('/categories', sbmsAuth, requirePermission('configure_platform_fees'), validate([
  body('slug').notEmpty(), body('name_en').notEmpty(),
]), CatalogController.createCategory);
router.patch('/categories/:id', sbmsAuth, requirePermission('configure_platform_fees'), CatalogController.updateCategory);

// Services
router.get('/services', CatalogController.listServices);
router.get('/services/:id', CatalogController.getService);
router.post('/services', sbmsAuth, requirePermission('manage_profile_services'), validate([
  body('category_id').notEmpty(), body('title').notEmpty(), body('base_price_minor').isInt({ min: 0 }),
]), CatalogController.createService);
router.patch('/services/:id', sbmsAuth, requirePermission('manage_profile_services'), CatalogController.updateService);
router.delete('/services/:id', sbmsAuth, requirePermission('manage_profile_services'), CatalogController.deactivateService);

export const SbmsCatalogRouter: Router = router;
