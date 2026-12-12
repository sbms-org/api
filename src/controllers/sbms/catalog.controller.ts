import { Request, Response, NextFunction } from 'express';
import * as CatalogService from '../../services/sbms/catalog.service';
import { dataSource } from '../../configurations/db.config';
import { SbmsApiResponse } from '../../utils/SbmsApiResponse';

const queryString = (value: unknown): string | undefined =>
  typeof value === 'string' ? value : undefined;

const CatalogController = {
  async listCategories(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(req, res, await CatalogService.listCategories());
    } catch (err) { return next(err); }
  },

  async getCategory(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(req, res, await CatalogService.getCategory(String(req.params.id)));
    } catch (err) { return next(err); }
  },

  async listServiceTypes(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(req, res, await CatalogService.listServiceTypes({
        categoryId: queryString(req.query.category_id),
      }));
    } catch (err) { return next(err); }
  },

  async getServiceType(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(req, res, await CatalogService.getServiceType(String(req.params.id)));
    } catch (err) { return next(err); }
  },

  async createCategory(req: Request, res: Response, next: NextFunction) {
    try {
      const { slug, name_en, name_am, parent_id, icon_url, sort_order } = req.body;
      return SbmsApiResponse.success(
        req,
        res,
        await CatalogService.createCategory({
          slug, nameEn: name_en, nameAm: name_am,
          parentId: parent_id, iconUrl: icon_url, sortOrder: sort_order,
        }),
        201,
      );
    } catch (err) { return next(err); }
  },

  async updateCategory(req: Request, res: Response, next: NextFunction) {
    try {
      const { name_en, name_am, icon_url, is_active, sort_order } = req.body;
      return SbmsApiResponse.success(req, res, await CatalogService.updateCategory(
        String(req.params.id),
        { nameEn: name_en, nameAm: name_am, iconUrl: icon_url, isActive: is_active, sortOrder: sort_order },
      ));
    } catch (err) { return next(err); }
  },

  async listServices(req: Request, res: Response, next: NextFunction) {
    try {
      const limit = queryString(req.query.limit);
      return SbmsApiResponse.success(req, res, await CatalogService.listServices({
        categoryId: queryString(req.query.category_id),
        providerId: queryString(req.query.provider_id),
        serviceTypeId: queryString(req.query.service_type_id),
        isRemote: queryString(req.query.is_remote),
        minPrice: queryString(req.query.min_price),
        maxPrice: queryString(req.query.max_price),
        limit: limit ? Number(limit) : undefined,
        cursor: queryString(req.query.cursor),
      }));
    } catch (err) { return next(err); }
  },

  async getService(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(req, res, await CatalogService.getService(String(req.params.id)));
    } catch (err) { return next(err); }
  },

  async createService(req: Request, res: Response, next: NextFunction) {
    try {
      const userId = req.sbmsUser!.id;
      const ppRows = await dataSource.query(
        'SELECT id FROM provider_profiles WHERE user_id = ? LIMIT 1',
        [userId],
      );
      if (!ppRows?.length) {
        return SbmsApiResponse.error(req, res, 400, 'NO_PROVIDER_PROFILE', 'Provider profile required');
      }
      const {
        category_id, service_type_id, pricing_model,
        base_price_minor, duration_min, is_remote,
      } = req.body;
      return SbmsApiResponse.success(
        req,
        res,
        await CatalogService.createService(ppRows[0].id, {
          serviceTypeId: service_type_id,
          categoryId: category_id,
          pricingModel: pricing_model,
          basePriceMinor: base_price_minor,
          durationMin: duration_min,
          isRemote: is_remote,
        }),
        201,
      );
    } catch (err) { return next(err); }
  },

  async updateService(req: Request, res: Response, next: NextFunction) {
    try {
      const {
        service_type_id, base_price_minor, duration_min, is_remote, pricing_model,
      } = req.body;
      return SbmsApiResponse.success(req, res, await CatalogService.updateService(
        String(req.params.id),
        req.sbmsUser!.id,
        {
          serviceTypeId: service_type_id,
          basePriceMinor: base_price_minor,
          durationMin: duration_min,
          isRemote: is_remote,
          pricingModel: pricing_model,
        },
      ));
    } catch (err) { return next(err); }
  },

  async deactivateService(req: Request, res: Response, next: NextFunction) {
    try {
      await CatalogService.deactivateService(String(req.params.id), req.sbmsUser!.id);
      return SbmsApiResponse.success(req, res, null, 204);
    } catch (err) { return next(err); }
  },
};

export default CatalogController;
