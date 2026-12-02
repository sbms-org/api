import { Request, Response, NextFunction } from 'express';
import * as CompaniesService from '../../services/sbms/companies.service';
import { BookingViewer } from '../../services/sbms/bookings.service';
import { SbmsApiResponse } from '../../utils/SbmsApiResponse';

function viewer(req: Request): BookingViewer {
  const user = req.sbmsUser!;
  return { id: user.id, roles: user.roles };
}

const CompaniesController = {
  async get(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(
        req,
        res,
        await CompaniesService.getCompany(String(req.params.companyId), viewer(req)),
      );
    } catch (error) {
      return next(error);
    }
  },

  async update(req: Request, res: Response, next: NextFunction) {
    try {
      const body = req.body;
      return SbmsApiResponse.success(
        req,
        res,
        await CompaniesService.updateCompany(String(req.params.companyId), viewer(req), {
          name: body.name,
          logoUrl: body.logo_url,
          description: body.description,
          website: body.website,
          phone: body.phone,
          address: body.address,
          city: body.city,
          country: body.country,
          lat: body.lat,
          lng: body.lng,
        }),
      );
    } catch (error) {
      return next(error);
    }
  },

  async createInvite(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(
        req,
        res,
        await CompaniesService.createInvite(String(req.params.companyId), viewer(req), {
          memberRole: req.body.member_role,
          expiresInHours: req.body.expires_in_hours,
        }),
        201,
      );
    } catch (error) {
      return next(error);
    }
  },

  async acceptInvite(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(
        req,
        res,
        await CompaniesService.acceptInvite(String(req.params.token), viewer(req)),
        201,
      );
    } catch (error) {
      return next(error);
    }
  },

  async listMembers(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(
        req,
        res,
        await CompaniesService.listMembers(String(req.params.companyId), viewer(req)),
      );
    } catch (error) {
      return next(error);
    }
  },

  async updateMember(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(
        req,
        res,
        await CompaniesService.updateMember(
          String(req.params.companyId),
          String(req.params.userId),
          viewer(req),
          { memberRole: req.body.member_role, status: req.body.status },
        ),
      );
    } catch (error) {
      return next(error);
    }
  },

  async removeMember(req: Request, res: Response, next: NextFunction) {
    try {
      await CompaniesService.removeMember(
        String(req.params.companyId),
        String(req.params.userId),
        viewer(req),
      );
      return SbmsApiResponse.success(req, res, null, 204);
    } catch (error) {
      return next(error);
    }
  },
};

export default CompaniesController;
