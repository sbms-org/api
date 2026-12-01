/**
 * src/services/sbms/catalog.service.ts
 *
 * Service categories and services CRUD.
 */

import { v4 as uuidv4 } from 'uuid';
import { dataSource } from '../../configurations/db.config';

function makeError(msg: string, status: number, errorCode: string): Error & { status: number; errorCode: string } {
  const e = new Error(msg) as Error & { status: number; errorCode: string };
  e.status = status; e.errorCode = errorCode; return e;
}

// -------------------------------------------------------------------------
// Categories
// -------------------------------------------------------------------------

export async function listCategories(): Promise<unknown[]> {
  return dataSource.query(
    'SELECT id, slug, name_en, name_am, icon_url, sort_order FROM categories WHERE is_active = 1 AND parent_id IS NULL ORDER BY sort_order, name_en',
  );
}

export async function getCategory(id: string): Promise<unknown> {
  const rows = await dataSource.query('SELECT * FROM categories WHERE id = ? LIMIT 1', [id]);
  if (!rows?.length) throw makeError('Category not found', 404, 'CATEGORY_NOT_FOUND');
  const cat = rows[0];
  const children = await dataSource.query(
    'SELECT id, slug, name_en, name_am, icon_url, sort_order FROM categories WHERE parent_id = ? AND is_active = 1 ORDER BY sort_order',
    [id],
  );
  return { ...cat, children };
}

export async function createCategory(data: {
  slug: string; nameEn: string; nameAm?: string; parentId?: string; iconUrl?: string; sortOrder?: number;
}): Promise<unknown> {
  const id = uuidv4();
  await dataSource.query(
    'INSERT INTO categories (id, parent_id, slug, name_en, name_am, icon_url, is_active, active, sort_order) VALUES (?, ?, ?, ?, ?, ?, 1, 1, ?)',
    [id, data.parentId ?? null, data.slug, data.nameEn, data.nameAm ?? null, data.iconUrl ?? null, data.sortOrder ?? 0],
  );
  return getCategory(id);
}

export async function updateCategory(id: string, data: {
  nameEn?: string; nameAm?: string; iconUrl?: string; isActive?: boolean; sortOrder?: number;
}): Promise<unknown> {
  const fields: string[] = [];
  const values: unknown[] = [];
  if (data.nameEn !== undefined) { fields.push('name_en = ?'); values.push(data.nameEn); }
  if (data.nameAm !== undefined) { fields.push('name_am = ?'); values.push(data.nameAm); }
  if (data.iconUrl !== undefined) { fields.push('icon_url = ?'); values.push(data.iconUrl); }
  if (data.isActive !== undefined) { fields.push('is_active = ?'); values.push(data.isActive ? 1 : 0); }
  if (data.sortOrder !== undefined) { fields.push('sort_order = ?'); values.push(data.sortOrder); }
  if (!fields.length) throw makeError('No fields', 400, 'NO_FIELDS');
  values.push(id);
  await dataSource.query(`UPDATE categories SET ${fields.join(', ')}, updated_at = NOW(3) WHERE id = ?`, values);
  return getCategory(id);
}

// -------------------------------------------------------------------------
// Services
// -------------------------------------------------------------------------

export async function listServices(filters: {
  categoryId?: string; providerId?: string; isRemote?: string; minPrice?: string; maxPrice?: string;
  limit?: number; cursor?: string;
}): Promise<unknown> {
  const limit = Math.min(Number(filters.limit ?? 20), 100);
  const conditions: string[] = ['s.is_active = 1', 's.deleted_at IS NULL'];
  const params: unknown[] = [];

  if (filters.categoryId) { conditions.push('s.category_id = ?'); params.push(filters.categoryId); }
  if (filters.providerId) { conditions.push('s.provider_id = ?'); params.push(filters.providerId); }
  if (filters.isRemote !== undefined) { conditions.push('s.is_remote = ?'); params.push(filters.isRemote === 'true' ? 1 : 0); }
  if (filters.minPrice) { conditions.push('s.base_price_minor >= ?'); params.push(Number(filters.minPrice)); }
  if (filters.maxPrice) { conditions.push('s.base_price_minor <= ?'); params.push(Number(filters.maxPrice)); }

  const where = `WHERE ${conditions.join(' AND ')}`;
  const data = await dataSource.query(
    `SELECT s.id, s.title, s.description, s.base_price_minor, s.currency, s.duration_min,
            s.is_remote, s.provider_id, s.category_id, s.created_at
     FROM services s ${where} ORDER BY s.sort_order ASC LIMIT ?`,
    [...params, limit],
  );
  return { data, meta: { limit } };
}

export async function getService(id: string): Promise<unknown> {
  const rows = await dataSource.query('SELECT * FROM services WHERE id = ? LIMIT 1', [id]);
  if (!rows?.length) throw makeError('Service not found', 404, 'SERVICE_NOT_FOUND');
  const [media, packages, addons] = await Promise.all([
    dataSource.query('SELECT * FROM service_media WHERE service_id = ? ORDER BY sort_order', [id]),
    dataSource.query('SELECT * FROM service_packages WHERE service_id = ? AND is_active = 1 ORDER BY sort_order', [id]),
    dataSource.query('SELECT * FROM service_addons WHERE service_id = ? AND is_active = 1', [id]),
  ]);
  return { ...rows[0], media, packages, addons };
}

export async function createService(providerProfileId: string, data: {
  categoryId: string; title: string; description?: string; pricingModel?: string;
  basePriceMinor: number; durationMin?: number; isRemote?: boolean;
}): Promise<unknown> {
  const id = uuidv4();
  await dataSource.query(
    `INSERT INTO services (id, provider_id, category_id, title, description, pricing_model, base_price_minor, duration_min, is_remote, is_active, active)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 1)`,
    [id, providerProfileId, data.categoryId, data.title, data.description ?? null, data.pricingModel ?? 'fixed',
      data.basePriceMinor, data.durationMin ?? null, data.isRemote ? 1 : 0],
  );
  return getService(id);
}

export async function updateService(id: string, actorId: string, data: Partial<{
  title: string; description: string; basePriceMinor: number; durationMin: number; isRemote: boolean; categoryId: string;
}>): Promise<unknown> {
  // Ownership check
  const rows = await dataSource.query(
    'SELECT s.id FROM services s JOIN provider_profiles pp ON pp.id = s.provider_id WHERE s.id = ? AND pp.user_id = ? LIMIT 1',
    [id, actorId],
  );
  if (!rows?.length) throw makeError('Not found or not your service', 403, 'FORBIDDEN');

  const fields: string[] = [];
  const values: unknown[] = [];
  if (data.title !== undefined) { fields.push('title = ?'); values.push(data.title); }
  if (data.description !== undefined) { fields.push('description = ?'); values.push(data.description); }
  if (data.basePriceMinor !== undefined) { fields.push('base_price_minor = ?'); values.push(data.basePriceMinor); }
  if (data.durationMin !== undefined) { fields.push('duration_min = ?'); values.push(data.durationMin); }
  if (data.isRemote !== undefined) { fields.push('is_remote = ?'); values.push(data.isRemote ? 1 : 0); }
  if (data.categoryId !== undefined) { fields.push('category_id = ?'); values.push(data.categoryId); }

  if (!fields.length) throw makeError('No fields', 400, 'NO_FIELDS');
  values.push(id);
  await dataSource.query(`UPDATE services SET ${fields.join(', ')}, updated_at = NOW(3) WHERE id = ?`, values);
  return getService(id);
}

export async function deactivateService(id: string, actorId: string): Promise<void> {
  const rows = await dataSource.query(
    'SELECT s.id FROM services s JOIN provider_profiles pp ON pp.id = s.provider_id WHERE s.id = ? AND pp.user_id = ? LIMIT 1',
    [id, actorId],
  );
  if (!rows?.length) throw makeError('Not found or not your service', 403, 'FORBIDDEN');
  await dataSource.query('UPDATE services SET is_active = 0, deleted_at = NOW(3) WHERE id = ?', [id]);
}
