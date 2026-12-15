import { Router } from 'express';
import { body } from 'express-validator';
import { sbmsAuth } from '../../middlewares/sbms-auth';
import { requirePermission } from '../../middlewares/sbms-rbac';
import { sbmsValidate } from '../../middlewares/sbms-validate';
import { sbmsErrorHandler } from '../../middlewares/sbms-error-handler';
import UsersController from '../../controllers/sbms/users.controller';

const router: Router = Router();

// `manage_users` is held by administrators (any) and support agents (limited).
// The service itself enforces the row/role scope: support may only create,
// edit and suspend client/provider accounts.
const manager = [sbmsAuth, requirePermission('manage_users')];

router.get('/', ...manager, UsersController.listUsers);
router.post(
  '/',
  ...manager,
  sbmsValidate([
    body('full_name').isString().trim().isLength({ min: 1, max: 255 }),
    body('email').optional({ nullable: true }).isEmail(),
    body('phone').optional({ nullable: true }).isString().trim().isLength({ min: 5, max: 20 }),
    body('password').isString().isLength({ min: 8, max: 128 }),
    body('role_codes').isArray({ min: 1 }),
    body('role_codes.*').isIn([
      'client',
      'provider',
      'support_agent',
      'administrator',
    ]),
  ]),
  UsersController.createUser,
);
router.get('/roles', ...manager, UsersController.listRoles);
router.get('/permissions', ...manager, UsersController.listPermissions);
router.get('/roles/:id/permissions', ...manager, UsersController.listRolePermissions);
router.get('/:id', ...manager, UsersController.getUser);
router.patch(
  '/:id',
  ...manager,
  sbmsValidate([
    body('is_active').optional().isBoolean(),
    body('full_name').optional().isString().isLength({ min: 1, max: 255 }),
    body('email').optional().isEmail(),
  ]),
  UsersController.updateUser,
);
router.post('/:id/suspend', ...manager, UsersController.suspendUser);
router.post('/:id/unsuspend', ...manager, UsersController.unsuspendUser);
router.put(
  '/:id/roles',
  ...manager,
  sbmsValidate([body('role_ids').isArray({ min: 1 }), body('role_ids.*').isUUID()]),
  UsersController.replaceRoles,
);
router.post(
  '/:id/roles',
  ...manager,
  sbmsValidate([body('role_id').isUUID()]),
  UsersController.grantRole,
);
router.delete('/:id/roles/:roleId', ...manager, UsersController.revokeRole);

router.use(sbmsErrorHandler);

export const SbmsUsersRouter: Router = router;
