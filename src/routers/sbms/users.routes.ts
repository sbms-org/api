import { Router } from 'express';
import { body } from 'express-validator';
import { validate } from '../../middlewares/validate.handler';
import { sbmsAuth } from '../../middlewares/sbms-auth';
import { requirePermission } from '../../middlewares/sbms-rbac';
import UsersController from '../../controllers/sbms/users.controller';

const router: Router = Router();
const auth = [sbmsAuth, requirePermission('configure_platform_fees')];

router.get('/', ...auth, UsersController.listUsers);
router.get('/roles', ...auth, UsersController.listRoles);
router.get('/permissions', ...auth, UsersController.listPermissions);
router.get('/roles/:id/permissions', ...auth, UsersController.listRolePermissions);
router.get('/:id', ...auth, UsersController.getUser);
router.patch('/:id', ...auth, validate([
  body('is_active').optional().isBoolean(),
  body('full_name').optional().isString(),
  body('email').optional().isEmail(),
]), UsersController.updateUser);
router.delete('/:id/suspend', ...auth, UsersController.suspendUser);
router.post('/:id/roles', ...auth, validate([
  body('role_id').notEmpty().withMessage('role_id is required'),
]), UsersController.grantRole);
router.delete('/:id/roles/:roleId', ...auth, UsersController.revokeRole);

export const SbmsUsersRouter: Router = router;
