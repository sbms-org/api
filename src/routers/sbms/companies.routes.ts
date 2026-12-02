import { Router } from 'express';
import { body } from 'express-validator';
import { sbmsAuth } from '../../middlewares/sbms-auth';
import { requirePermission } from '../../middlewares/sbms-rbac';
import { sbmsValidate } from '../../middlewares/sbms-validate';
import { sbmsErrorHandler } from '../../middlewares/sbms-error-handler';
import CompaniesController from '../../controllers/sbms/companies.controller';

const router: Router = Router();
const team = [sbmsAuth, requirePermission('manage_profile_services')];

router.post(
  '/companies/invites/:token/accept',
  sbmsAuth,
  CompaniesController.acceptInvite,
);

router.get('/companies/:companyId', ...team, CompaniesController.get);
router.patch(
  '/companies/:companyId',
  ...team,
  sbmsValidate([
    body('name').optional().isString().trim().isLength({ min: 1, max: 150 }),
    body('country').optional().isString().isLength({ min: 2, max: 2 }),
    body('lat').optional().isFloat({ min: -90, max: 90 }),
    body('lng').optional().isFloat({ min: -180, max: 180 }),
  ]),
  CompaniesController.update,
);
router.post(
  '/companies/:companyId/invites',
  ...team,
  sbmsValidate([
    body('member_role').isIn(['owner', 'manager', 'staff']),
    body('expires_in_hours').optional().isInt({ min: 1, max: 720 }),
  ]),
  CompaniesController.createInvite,
);
router.get('/companies/:companyId/members', ...team, CompaniesController.listMembers);
router.patch(
  '/companies/:companyId/members/:userId',
  ...team,
  sbmsValidate([
    body('member_role').optional().isIn(['owner', 'manager', 'staff']),
    body('status').optional().isIn(['active', 'removed']),
  ]),
  CompaniesController.updateMember,
);
router.delete(
  '/companies/:companyId/members/:userId',
  ...team,
  CompaniesController.removeMember,
);

router.use(sbmsErrorHandler);

export const SbmsCompaniesRouter: Router = router;
