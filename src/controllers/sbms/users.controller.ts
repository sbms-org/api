import { Request, Response, NextFunction } from 'express';
import * as UsersService from '../../services/sbms/users.service';
import { SbmsApiResponse } from '../../utils/SbmsApiResponse';

const queryString = (value: unknown): string | undefined =>
  typeof value === 'string' ? value : undefined;

const UsersController = {
  async listUsers(req: Request, res: Response, next: NextFunction) {
    try {
      const limit = queryString(req.query.limit);
      return SbmsApiResponse.success(req, res, await UsersService.listUsers({
        limit: limit ? Number(limit) : undefined,
        cursor: queryString(req.query.cursor),
        role: queryString(req.query.role),
        isActive: queryString(req.query.is_active),
        search: queryString(req.query.search),
      }));
    } catch (err) { return next(err); }
  },

  async getUser(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(req, res, await UsersService.getUser(String(req.params.id)));
    } catch (err) { return next(err); }
  },

  async updateUser(req: Request, res: Response, next: NextFunction) {
    try {
      const { is_active, full_name, email } = req.body;
      return SbmsApiResponse.success(req, res, await UsersService.updateUser(
        String(req.params.id),
        { isActive: is_active, fullName: full_name, email },
      ));
    } catch (err) { return next(err); }
  },

  async suspendUser(req: Request, res: Response, next: NextFunction) {
    try {
      await UsersService.suspendUser(String(req.params.id));
      return SbmsApiResponse.success(req, res, null, 204);
    } catch (err) { return next(err); }
  },

  async unsuspendUser(req: Request, res: Response, next: NextFunction) {
    try {
      await UsersService.unsuspendUser(String(req.params.id));
      return SbmsApiResponse.success(req, res, null, 204);
    } catch (err) { return next(err); }
  },

  async grantRole(req: Request, res: Response, next: NextFunction) {
    try {
      const { role_id, company_id } = req.body;
      return SbmsApiResponse.success(req, res, await UsersService.grantRole(
        String(req.params.id), role_id, req.sbmsUser!.id, company_id,
      ), 201);
    } catch (err) { return next(err); }
  },

  async replaceRoles(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(req, res, await UsersService.replaceRoles(
        String(req.params.id),
        req.body.role_ids,
        req.sbmsUser!.id,
      ));
    } catch (err) { return next(err); }
  },

  async revokeRole(req: Request, res: Response, next: NextFunction) {
    try {
      await UsersService.revokeRole(String(req.params.id), String(req.params.roleId), req.sbmsUser!.id);
      return SbmsApiResponse.success(req, res, null, 204);
    } catch (err) { return next(err); }
  },

  async listRoles(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(req, res, await UsersService.listRoles());
    } catch (err) { return next(err); }
  },

  async listPermissions(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(req, res, await UsersService.listPermissions());
    } catch (err) { return next(err); }
  },

  async listRolePermissions(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(req, res, await UsersService.listRolePermissions(String(req.params.id)));
    } catch (err) { return next(err); }
  },
};

export default UsersController;
