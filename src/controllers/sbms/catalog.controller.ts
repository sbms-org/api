import { Request, Response, NextFunction } from 'express';
import * as CatalogService from '../../services/sbms/catalog.service';
import { ApiResponse } from '../../utils/ApiResponse';

const queryString = (value: unknown): string | undefined =>
  typeof value === 'string' ? value : undefined;

const CatalogController = {
  async listCategories(req: Request, res: Response, next: NextFunction) {
    try { return ApiResponse.success(res, await CatalogService.listCategories(), 'Categories listed'); }
    catch (err) { return next(err); }
  },
  async getCategory(req: Request, res: Response, next: NextFunction) {
    try { return ApiResponse.success(res, await CatalogService.getCategory(String(req.params.id)), 'Category retrieved'); }
    catch (err) { return next(err); }
  },
  async createCategory(req: Request, res: Response, next: NextFunction) {
    try {
      const { slug, name_en, name_am, parent_id, icon_url, sort_order } = req.body;
      return ApiResponse.success(res, await CatalogService.createCategory({ slug, nameEn: name_en, nameAm: name_am, parentId: parent_id, iconUrl: icon_url, sortOrder: sort_order }), 'Category created', 201);
    } catch (err) { return next(err); }
  },
  async updateCategory(req: Request, res: Response, next: NextFunction) {
    try {
      const { name_en, name_am, icon_url, is_active, sort_order } = req.body;
      return ApiResponse.success(res, await CatalogService.updateCategory(String(req.params.id), { nameEn: name_en, nameAm: name_am, iconUrl: icon_url, isActive: is_active, sortOrder: sort_order }), 'Category updated');
    } catch (err) { return next(err); }
  },
  async listServices(req: Request, res: Response, next: NextFunction) {
    try {
      const category_id = queryString(req.query.category_id);
      const provider_id = queryString(req.query.provider_id);
      const is_remote = queryString(req.query.is_remote);
      const min_price = queryString(req.query.min_price);
      const max_price = queryString(req.query.max_price);
      const limit = queryString(req.query.limit);
      const cursor = queryString(req.query.cursor);
      return ApiResponse.success(res, await CatalogService.listServices({ categoryId: category_id, providerId: provider_id, isRemote: is_remote, minPrice: min_price, maxPrice: max_price, limit: limit ? Number(limit) : undefined, cursor }), 'Services listed');
    } catch (err) { return next(err); }
  },
  async getService(req: Request, res: Response, next: NextFunction) {
    try { return ApiResponse.success(res, await CatalogService.getService(String(req.params.id)), 'Service retrieved'); }
    catch (err) { return next(err); }
  },
  async createService(req: Request, res: Response, next: NextFunction) {
    try {
      const userId = req.sbmsUser!.id;
      // Get provider profile id for user
      const ppRows = await (await import('../../configurations/db.config')).dataSource.query('SELECT id FROM provider_profiles WHERE user_id = ? LIMIT 1', [userId]);
      if (!ppRows?.length) { return ApiResponse.error(res, 'Provider profile required', 400, 'NO_PROVIDER_PROFILE'); }
      const { category_id, title, description, pricing_model, base_price_minor, duration_min, is_remote } = req.body;
      return ApiResponse.success(res, await CatalogService.createService(ppRows[0].id, { categoryId: category_id, title, description, pricingModel: pricing_model, basePriceMinor: base_price_minor, durationMin: duration_min, isRemote: is_remote }), 'Service created', 201);
    } catch (err) { return next(err); }
  },
  async updateService(req: Request, res: Response, next: NextFunction) {
    try {
      const { title, description, base_price_minor, duration_min, is_remote, category_id } = req.body;
      return ApiResponse.success(res, await CatalogService.updateService(String(req.params.id), req.sbmsUser!.id, { title, description, basePriceMinor: base_price_minor, durationMin: duration_min, isRemote: is_remote, categoryId: category_id }), 'Service updated');
    } catch (err) { return next(err); }
  },
  async deactivateService(req: Request, res: Response, next: NextFunction) {
    try {
      await CatalogService.deactivateService(String(req.params.id), req.sbmsUser!.id);
      return ApiResponse.success(res, null, 'Service deactivated');
    } catch (err) { return next(err); }
  },
};

export default CatalogController;
