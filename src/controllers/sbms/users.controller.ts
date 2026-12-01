import { Request, Response, NextFunction } from 'express';
import * as UsersService from '../../services/sbms/users.service';
import { ApiResponse } from '../../utils/ApiResponse';

const queryString = (value: unknown): string | undefined =>
  typeof value === 'string' ? value : undefined;

const UsersController = {
  async listUsers(req: Request, res: Response, next: NextFunction) {
    try {
      const limit = queryString(req.query.limit);
      const cursor = queryString(req.query.cursor);
      const role = queryString(req.query.role);
      const is_active = queryString(req.query.is_active);
      const search = queryString(req.query.search);
      const result = await UsersService.listUsers({ limit: limit ? Number(limit) : undefined, cursor, role, isActive: is_active, search });
      return ApiResponse.success(res, result, 'Users listed');
    } catch (err) { return next(err); }
  },

  async getUser(req: Request, res: Response, next: NextFunction) {
    try {
      const user = await UsersService.getUser(String(req.params.id));
      return ApiResponse.success(res, user, 'User retrieved');
    } catch (err) { return next(err); }
  },

  async updateUser(req: Request, res: Response, next: NextFunction) {
    try {
      const { is_active, full_name, email } = req.body;
      const user = await UsersService.updateUser(String(req.params.id), { isActive: is_active, fullName: full_name, email });
      return ApiResponse.success(res, user, 'User updated');
    } catch (err) { return next(err); }
  },

  async suspendUser(req: Request, res: Response, next: NextFunction) {
    try {
      await UsersService.suspendUser(String(req.params.id));
      return ApiResponse.success(res, null, 'User suspended');
    } catch (err) { return next(err); }
  },

  async grantRole(req: Request, res: Response, next: NextFunction) {
    try {
      const { role_id, company_id } = req.body;
      const result = await UsersService.grantRole(String(req.params.id), role_id, req.sbmsUser!.id, company_id);
      return ApiResponse.success(res, result, 'Role granted', 201);
    } catch (err) { return next(err); }
  },

  async revokeRole(req: Request, res: Response, next: NextFunction) {
    try {
      await UsersService.revokeRole(String(req.params.id), String(req.params.roleId), req.sbmsUser!.id);
      return ApiResponse.success(res, null, 'Role revoked');
    } catch (err) { return next(err); }
  },

  async listRoles(req: Request, res: Response, next: NextFunction) {
    try {
      const roles = await UsersService.listRoles();
      return ApiResponse.success(res, roles, 'Roles listed');
    } catch (err) { return next(err); }
  },

  async listPermissions(req: Request, res: Response, next: NextFunction) {
    try {
      const perms = await UsersService.listPermissions();
      return ApiResponse.success(res, perms, 'Permissions listed');
    } catch (err) { return next(err); }
  },

  async listRolePermissions(req: Request, res: Response, next: NextFunction) {
    try {
      const perms = await UsersService.listRolePermissions(String(req.params.id));
      return ApiResponse.success(res, perms, 'Role permissions listed');
    } catch (err) { return next(err); }
  },
};

export default UsersController;
