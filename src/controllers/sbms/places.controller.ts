import { Request, Response, NextFunction } from 'express';
import * as PlacesService from '../../services/sbms/places.service';
import { SbmsApiResponse } from '../../utils/SbmsApiResponse';

function queryNumber(value: unknown): number | undefined {
  if (typeof value !== 'string' || value === '') return undefined;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

const PlacesController = {
  async listSaved(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(
        req,
        res,
        await PlacesService.listSavedPlaces(req.sbmsUser!.id),
      );
    } catch (error) {
      return next(error);
    }
  },

  async createSaved(req: Request, res: Response, next: NextFunction) {
    try {
      const body = req.body;
      return SbmsApiResponse.success(
        req,
        res,
        await PlacesService.createSavedPlace(req.sbmsUser!.id, {
          label: body.label,
          address: body.address,
          addressText: body.address_text,
          landmark: body.landmark,
          lat: body.lat,
          lng: body.lng,
          isDefault: body.is_default,
        }),
        201,
      );
    } catch (error) {
      return next(error);
    }
  },

  async updateSaved(req: Request, res: Response, next: NextFunction) {
    try {
      const body = req.body;
      return SbmsApiResponse.success(
        req,
        res,
        await PlacesService.updateSavedPlace(req.sbmsUser!.id, String(req.params.placeId), {
          label: body.label,
          address: body.address,
          addressText: body.address_text,
          landmark: body.landmark,
          lat: body.lat,
          lng: body.lng,
          isDefault: body.is_default,
        }),
      );
    } catch (error) {
      return next(error);
    }
  },

  async deleteSaved(req: Request, res: Response, next: NextFunction) {
    try {
      await PlacesService.deleteSavedPlace(req.sbmsUser!.id, String(req.params.placeId));
      return SbmsApiResponse.success(req, res, null, 204);
    } catch (error) {
      return next(error);
    }
  },

  async listMeetingPlaces(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(
        req,
        res,
        await PlacesService.listMeetingPlaces({
          lat: queryNumber(req.query.lat),
          lng: queryNumber(req.query.lng),
          radiusM: queryNumber(req.query.radius_m),
          category: typeof req.query.category === 'string' ? req.query.category : undefined,
          limit: queryNumber(req.query.limit),
        }),
      );
    } catch (error) {
      return next(error);
    }
  },

  async getMeetingPlace(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(
        req,
        res,
        await PlacesService.getMeetingPlace(String(req.params.placeId)),
      );
    } catch (error) {
      return next(error);
    }
  },

  async follow(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(
        req,
        res,
        await PlacesService.followProvider(
          req.sbmsUser!.id,
          String(req.params.providerId),
        ),
        201,
      );
    } catch (error) {
      return next(error);
    }
  },

  async unfollow(req: Request, res: Response, next: NextFunction) {
    try {
      await PlacesService.unfollowProvider(
        req.sbmsUser!.id,
        String(req.params.providerId),
      );
      return SbmsApiResponse.success(req, res, null, 204);
    } catch (error) {
      return next(error);
    }
  },

  async favorite(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(
        req,
        res,
        await PlacesService.setFavorite(
          req.sbmsUser!.id,
          String(req.params.providerId),
          req.body.is_favorite === true,
        ),
      );
    } catch (error) {
      return next(error);
    }
  },
};

export default PlacesController;
