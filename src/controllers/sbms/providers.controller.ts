import { Request, Response, NextFunction } from 'express';
import * as ProvidersService from '../../services/sbms/providers.service';
import { SbmsApiResponse } from '../../utils/SbmsApiResponse';

const queryString = (value: unknown): string | undefined =>
  typeof value === 'string' ? value : undefined;

const ProvidersController = {
  async search(req: Request, res: Response, next: NextFunction) {
    try {
      const result = await ProvidersService.searchProviders({
        lat: queryString(req.query.lat),
        lng: queryString(req.query.lng),
        radiusKm: queryString(req.query.radius_km),
        categoryId: queryString(req.query.category_id),
        isAvailable: queryString(req.query.is_available),
        minRating: queryString(req.query.min_rating),
        limit: queryString(req.query.limit) ? Number(req.query.limit) : undefined,
      }) as { data: unknown[]; meta: Record<string, unknown> };
      return SbmsApiResponse.success(req, res, result.data, 200, result.meta);
    } catch (err) { return next(err); }
  },

  async getProfile(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(
        req,
        res,
        await ProvidersService.getProviderProfile(String(req.params.id)),
      );
    } catch (err) { return next(err); }
  },

  async getReviews(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(
        req,
        res,
        await ProvidersService.getProviderReviews(
          String(req.params.id),
          queryString(req.query.limit) ? Number(req.query.limit) : undefined,
          queryString(req.query.offset) ? Number(req.query.offset) : undefined,
        ),
      );
    } catch (err) { return next(err); }
  },

  async getMyProfile(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(
        req,
        res,
        await ProvidersService.getMyProviderProfile(req.sbmsUser!.id),
      );
    } catch (err) { return next(err); }
  },

  async upsertMyProfile(req: Request, res: Response, next: NextFunction) {
    try {
      const {
        display_name, bio, years_experience, service_radius_m,
        home_lat, home_lng, is_available, accepting_bookings, is_public,
      } = req.body;
      const existing = await ProvidersService.getMyProviderProfile(req.sbmsUser!.id);
      if (!existing) {
        return SbmsApiResponse.success(
          req,
          res,
          await ProvidersService.createMyProviderProfile(req.sbmsUser!.id, {
            displayName: display_name,
            bio,
            yearsExperience: years_experience,
            serviceRadiusM: service_radius_m,
            homeLat: home_lat,
            homeLng: home_lng,
          }),
          201,
        );
      }
      return SbmsApiResponse.success(
        req,
        res,
        await ProvidersService.updateMyProviderProfile(req.sbmsUser!.id, {
          displayName: display_name,
          bio,
          yearsExperience: years_experience,
          serviceRadiusM: service_radius_m,
          homeLat: home_lat,
          homeLng: home_lng,
          isAvailable: is_available,
          acceptingBookings: accepting_bookings,
          isPublic: is_public,
        }),
      );
    } catch (err) { return next(err); }
  },

  async listAreas(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(req, res, await ProvidersService.listServiceAreas(req.sbmsUser!.id));
    } catch (err) { return next(err); }
  },

  async addArea(req: Request, res: Response, next: NextFunction) {
    try {
      const { kind, center_lat, center_lng, radius_m, radius_km, is_default } = req.body;
      return SbmsApiResponse.success(req, res, await ProvidersService.addServiceArea(req.sbmsUser!.id, {
        kind, centerLat: center_lat, centerLng: center_lng,
        radiusM: radius_m, radiusKm: radius_km, isDefault: is_default,
      }), 201);
    } catch (err) { return next(err); }
  },

  async updateArea(req: Request, res: Response, next: NextFunction) {
    try {
      const { kind, center_lat, center_lng, radius_m, radius_km, is_default } = req.body;
      return SbmsApiResponse.success(req, res, await ProvidersService.updateServiceArea(
        req.sbmsUser!.id,
        String(req.params.id),
        { kind, centerLat: center_lat, centerLng: center_lng, radiusM: radius_m, radiusKm: radius_km, isDefault: is_default },
      ));
    } catch (err) { return next(err); }
  },

  async removeArea(req: Request, res: Response, next: NextFunction) {
    try {
      await ProvidersService.removeServiceArea(req.sbmsUser!.id, String(req.params.id));
      return SbmsApiResponse.success(req, res, null, 204);
    } catch (err) { return next(err); }
  },

  async listHours(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(req, res, await ProvidersService.listWorkingHours(req.sbmsUser!.id));
    } catch (err) { return next(err); }
  },

  async setHours(req: Request, res: Response, next: NextFunction) {
    try {
      const hours = (req.body.hours as Array<{ weekday: number; start_min: number; end_min: number; slot_min?: number }>)
        .map((h) => ({ weekday: h.weekday, startMin: h.start_min, endMin: h.end_min, slotMin: h.slot_min }));
      return SbmsApiResponse.success(req, res, await ProvidersService.setWorkingHours(req.sbmsUser!.id, hours));
    } catch (err) { return next(err); }
  },

  async submitMyVerification(req: Request, res: Response, next: NextFunction) {
    try {
      const { type, level_requested, document_url } = req.body;
      return SbmsApiResponse.success(req, res, await ProvidersService.submitMyVerification(
        req.sbmsUser!.id,
        { type, levelRequested: level_requested, documentUrl: document_url },
      ), 201);
    } catch (err) { return next(err); }
  },

  async getMyVerifications(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(req, res, await ProvidersService.getMyVerifications(req.sbmsUser!.id));
    } catch (err) { return next(err); }
  },

  async getMyBadges(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(req, res, await ProvidersService.getMyBadges(req.sbmsUser!.id));
    } catch (err) { return next(err); }
  },

  async getStats(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(req, res, await ProvidersService.getProviderStats(req.sbmsUser!.id));
    } catch (err) { return next(err); }
  },
};

export default ProvidersController;
