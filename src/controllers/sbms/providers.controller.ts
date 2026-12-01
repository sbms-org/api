import { Request, Response, NextFunction } from 'express';
import * as ProvidersService from '../../services/sbms/providers.service';
import { ApiResponse } from '../../utils/ApiResponse';

const queryString = (value: unknown): string | undefined =>
  typeof value === 'string' ? value : undefined;

const ProvidersController = {
  async search(req: Request, res: Response, next: NextFunction) {
    try {
      const lat = queryString(req.query.lat);
      const lng = queryString(req.query.lng);
      const radius_km = queryString(req.query.radius_km);
      const category_id = queryString(req.query.category_id);
      const is_available = queryString(req.query.is_available);
      const min_rating = queryString(req.query.min_rating);
      const limit = queryString(req.query.limit);
      return ApiResponse.success(res, await ProvidersService.searchProviders({ lat, lng, radiusKm: radius_km, categoryId: category_id, isAvailable: is_available, minRating: min_rating, limit: limit ? Number(limit) : undefined }), 'Providers listed');
    } catch (err) { return next(err); }
  },
  async getProfile(req: Request, res: Response, next: NextFunction) {
    try { return ApiResponse.success(res, await ProvidersService.getProviderProfile(String(req.params.id)), 'Provider retrieved'); }
    catch (err) { return next(err); }
  },
  async getMyProfile(req: Request, res: Response, next: NextFunction) {
    try { return ApiResponse.success(res, await ProvidersService.getMyProviderProfile(req.sbmsUser!.id), 'Profile retrieved'); }
    catch (err) { return next(err); }
  },
  async createMyProfile(req: Request, res: Response, next: NextFunction) {
    try {
      const { display_name, bio, years_experience, service_radius_m, home_lat, home_lng } = req.body;
      return ApiResponse.success(res, await ProvidersService.createMyProviderProfile(req.sbmsUser!.id, { displayName: display_name, bio, yearsExperience: years_experience, serviceRadiusM: service_radius_m, homeLat: home_lat, homeLng: home_lng }), 'Profile created', 201);
    } catch (err) { return next(err); }
  },
  async updateMyProfile(req: Request, res: Response, next: NextFunction) {
    try {
      const { display_name, bio, years_experience, service_radius_m, home_lat, home_lng, is_available, accepting_bookings } = req.body;
      return ApiResponse.success(res, await ProvidersService.updateMyProviderProfile(req.sbmsUser!.id, { displayName: display_name, bio, yearsExperience: years_experience, serviceRadiusM: service_radius_m, homeLat: home_lat, homeLng: home_lng, isAvailable: is_available, acceptingBookings: accepting_bookings }), 'Profile updated');
    } catch (err) { return next(err); }
  },
  async addArea(req: Request, res: Response, next: NextFunction) {
    try {
      const { kind, center_lat, center_lng, radius_m, radius_km, is_default } = req.body;
      return ApiResponse.success(res, await ProvidersService.addServiceArea(req.sbmsUser!.id, { kind, centerLat: center_lat, centerLng: center_lng, radiusM: radius_m, radiusKm: radius_km, isDefault: is_default }), 'Area added', 201);
    } catch (err) { return next(err); }
  },
  async removeArea(req: Request, res: Response, next: NextFunction) {
    try {
      await ProvidersService.removeServiceArea(req.sbmsUser!.id, String(req.params.id));
      return ApiResponse.success(res, null, 'Area removed');
    } catch (err) { return next(err); }
  },
  async setHours(req: Request, res: Response, next: NextFunction) {
    try {
      const hours = (req.body.hours as Array<{ weekday: number; start_min: number; end_min: number; slot_min?: number }>)
        .map(h => ({ weekday: h.weekday, startMin: h.start_min, endMin: h.end_min, slotMin: h.slot_min }));
      return ApiResponse.success(res, await ProvidersService.setWorkingHours(req.sbmsUser!.id, hours), 'Working hours set');
    } catch (err) { return next(err); }
  },
  async submitVerification(req: Request, res: Response, next: NextFunction) {
    try {
      const { type, level_requested, document_url } = req.body;
      return ApiResponse.success(res, await ProvidersService.submitVerification(String(req.params.id), req.sbmsUser!.id, { type, levelRequested: level_requested, documentUrl: document_url }), 'Verification submitted', 201);
    } catch (err) { return next(err); }
  },
  async getStats(req: Request, res: Response, next: NextFunction) {
    try { return ApiResponse.success(res, await ProvidersService.getProviderStats(req.sbmsUser!.id), 'Stats retrieved'); }
    catch (err) { return next(err); }
  },
};

export default ProvidersController;
