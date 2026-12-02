import { Router } from 'express';
import { body } from 'express-validator';
import { sbmsAuth } from '../../middlewares/sbms-auth';
import { requirePermission } from '../../middlewares/sbms-rbac';
import { sbmsValidate } from '../../middlewares/sbms-validate';
import { sbmsErrorHandler } from '../../middlewares/sbms-error-handler';
import UsersController from '../../controllers/sbms/users.controller';

const router: Router = Router();
const admin = [sbmsAuth, requirePermission('configure_platform_fees')];

router.get('/', ...admin, UsersController.listUsers);
router.get('/roles', ...admin, UsersController.listRoles);
router.get('/permissions', ...admin, UsersController.listPermissions);
router.get('/roles/:id/permissions', ...admin, UsersController.listRolePermissions);
router.get('/:id', ...admin, UsersController.getUser);
router.patch(
  '/:id',
  ...admin,
  sbmsValidate([
    body('is_active').optional().isBoolean(),
    body('full_name').optional().isString().isLength({ min: 1, max: 255 }),
    body('email').optional().isEmail(),
  ]),
  UsersController.updateUser,
);
router.post('/:id/suspend', ...admin, UsersController.suspendUser);
router.post('/:id/unsuspend', ...admin, UsersController.unsuspendUser);
router.put(
  '/:id/roles',
  ...admin,
  sbmsValidate([body('role_ids').isArray({ min: 1 }), body('role_ids.*').isUUID()]),
  UsersController.replaceRoles,
);
router.post(
  '/:id/roles',
  ...admin,
  sbmsValidate([body('role_id').isUUID()]),
  UsersController.grantRole,
);
router.delete('/:id/roles/:roleId', ...admin, UsersController.revokeRole);

router.use(sbmsErrorHandler);

export const SbmsUsersRouter: Router = router;
