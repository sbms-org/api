import { Request, Response, NextFunction } from 'express';
import * as UsersService from '../../services/sbms/users.service';
import { SbmsApiResponse } from '../../utils/SbmsApiResponse';

const queryString = (value: unknown): string | undefined =>
  typeof value === 'string' ? value : undefined;

const actor = (req: Request): UsersService.UserActor => ({
  id: req.sbmsUser!.id,
  roles: req.sbmsUser!.roles,
});

const UsersController = {
  async listUsers(req: Request, res: Response, next: NextFunction) {
    try {
      const limit = queryString(req.query.limit);
      return SbmsApiResponse.success(req, res, await UsersService.listUsers(actor(req), {
        limit: limit ? Number(limit) : undefined,
        cursor: queryString(req.query.cursor),
        role: queryString(req.query.role),
        isActive: queryString(req.query.is_active),
        search: queryString(req.query.search),
      }));
    } catch (err) { return next(err); }
  },

  async createUser(req: Request, res: Response, next: NextFunction) {
    try {
      const b = req.body;
      return SbmsApiResponse.success(
        req,
        res,
        await UsersService.createUser(actor(req), {
          fullName: b.full_name,
          email: b.email,
          phone: b.phone,
          password: b.password,
          roleCodes: b.role_codes,
        }),
        201,
      );
    } catch (err) { return next(err); }
  },

  async getUser(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(
        req,
        res,
        await UsersService.getUser(actor(req), String(req.params.id)),
      );
    } catch (err) { return next(err); }
  },

  async updateUser(req: Request, res: Response, next: NextFunction) {
    try {
      const { is_active, full_name, email } = req.body;
      return SbmsApiResponse.success(req, res, await UsersService.updateUser(
        actor(req),
        String(req.params.id),
        { isActive: is_active, fullName: full_name, email },
      ));
    } catch (err) { return next(err); }
  },

  async suspendUser(req: Request, res: Response, next: NextFunction) {
    try {
      await UsersService.suspendUser(actor(req), String(req.params.id));
      return SbmsApiResponse.success(req, res, null, 204);
    } catch (err) { return next(err); }
  },

  async unsuspendUser(req: Request, res: Response, next: NextFunction) {
    try {
      await UsersService.unsuspendUser(actor(req), String(req.params.id));
      return SbmsApiResponse.success(req, res, null, 204);
    } catch (err) { return next(err); }
  },

  async grantRole(req: Request, res: Response, next: NextFunction) {
    try {
      const { role_id, company_id } = req.body;
      return SbmsApiResponse.success(req, res, await UsersService.grantRole(
        actor(req), String(req.params.id), role_id, company_id,
      ), 201);
    } catch (err) { return next(err); }
  },

  async replaceRoles(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(req, res, await UsersService.replaceRoles(
        actor(req),
        String(req.params.id),
        req.body.role_ids,
      ));
    } catch (err) { return next(err); }
  },

  async revokeRole(req: Request, res: Response, next: NextFunction) {
    try {
      await UsersService.revokeRole(
        actor(req),
        String(req.params.id),
        String(req.params.roleId),
      );
      return SbmsApiResponse.success(req, res, null, 204);
    } catch (err) { return next(err); }
  },

  async listRoles(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(req, res, await UsersService.listRoles(actor(req)));
    } catch (err) { return next(err); }
  },

  async listPermissions(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(req, res, await UsersService.listPermissions(actor(req)));
    } catch (err) { return next(err); }
  },

  async listRolePermissions(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(
        req,
        res,
        await UsersService.listRolePermissions(actor(req), String(req.params.id)),
      );
    } catch (err) { return next(err); }
  },
};

export default UsersController;
