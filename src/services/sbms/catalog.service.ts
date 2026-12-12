/**
 * src/services/sbms/catalog.service.ts
 *
 * Service categories, the curated bilingual service-type catalog, and the
 * provider services that are listed against those service types.
 */

import { v4 as uuidv4 } from 'uuid';
import { dataSource } from '../../configurations/db.config';

function makeError(msg: string, status: number, errorCode: string): Error & { status: number; errorCode: string } {
  const e = new Error(msg) as Error & { status: number; errorCode: string };
  e.status = status; e.errorCode = errorCode; return e;
}

interface ServiceTypeRow {
  id: string;
  category_id: string;
  slug: string;
  name_en: string;
  name_am: string;
  description_en: string;
  description_am: string;
}

const SERVICE_SELECT = `
  SELECT s.id,
         COALESCE(NULLIF(s.name_en, ''), s.title) AS name_en,
         COALESCE(NULLIF(s.name_am, ''), st.name_am) AS name_am,
         COALESCE(NULLIF(s.description_en, ''), s.description) AS description_en,
         COALESCE(NULLIF(s.description_am, ''), st.description_am) AS description_am,
         s.title, s.description, s.pricing_model,
         s.base_price_minor, s.currency, s.duration_min, s.is_remote,
         s.provider_id, s.category_id, s.service_type_id,
         c.name_en AS category_name_en, c.name_am AS category_name_am,
         st.slug AS service_type_slug
  FROM services s
  JOIN categories c ON c.id = s.category_id
  LEFT JOIN service_types st ON st.id = s.service_type_id
`;

// -------------------------------------------------------------------------
// Categories
// -------------------------------------------------------------------------

export async function listCategories(): Promise<unknown[]> {
  return dataSource.query(
    `SELECT c.id, c.slug, c.name_en, c.name_am, c.icon_url, c.sort_order,
            (SELECT COUNT(*) FROM service_types st
              WHERE st.category_id = c.id AND st.is_active = 1) AS service_count
     FROM categories c
     WHERE c.is_active = 1 AND c.parent_id IS NULL
     ORDER BY c.sort_order, c.name_en`,
  );
}

export async function getCategory(id: string): Promise<unknown> {
  const rows = await dataSource.query('SELECT * FROM categories WHERE id = ? LIMIT 1', [id]);
  if (!rows?.length) throw makeError('Category not found', 404, 'CATEGORY_NOT_FOUND');
  const cat = rows[0];
  const [children, serviceTypes] = await Promise.all([
    dataSource.query(
      'SELECT id, slug, name_en, name_am, icon_url, sort_order FROM categories WHERE parent_id = ? AND is_active = 1 ORDER BY sort_order',
      [id],
    ),
    dataSource.query(
      `SELECT id, slug, name_en, name_am, description_en, description_am, sort_order
       FROM service_types WHERE category_id = ? AND is_active = 1 ORDER BY sort_order, name_en`,
      [id],
    ),
  ]);
  return { ...cat, children, service_types: serviceTypes };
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
// Service type catalog
// -------------------------------------------------------------------------

export async function listServiceTypes(filters: {
  categoryId?: string; includeInactive?: boolean;
}): Promise<unknown[]> {
  const conditions: string[] = ['st.is_active = 1', 'c.is_active = 1'];
  const params: unknown[] = [];
  if (filters.categoryId) {
    conditions.push('st.category_id = ?');
    params.push(filters.categoryId);
  }
  return dataSource.query(
    `SELECT st.id, st.category_id, st.slug, st.name_en, st.name_am,
            st.description_en, st.description_am, st.sort_order,
            c.slug AS category_slug, c.name_en AS category_name_en,
            c.name_am AS category_name_am
     FROM service_types st
     JOIN categories c ON c.id = st.category_id
     WHERE ${conditions.join(' AND ')}
     ORDER BY c.sort_order, st.sort_order, st.name_en`,
    params,
  );
}

export async function getServiceType(id: string): Promise<unknown> {
  const rows = await dataSource.query(
    `SELECT st.*, c.slug AS category_slug, c.name_en AS category_name_en,
            c.name_am AS category_name_am
     FROM service_types st
     JOIN categories c ON c.id = st.category_id
     WHERE st.id = ? LIMIT 1`,
    [id],
  );
  if (!rows?.length) throw makeError('Service type not found', 404, 'SERVICE_TYPE_NOT_FOUND');
  return rows[0];
}

async function loadServiceTypeForCreate(id: string): Promise<ServiceTypeRow> {
  const rows: ServiceTypeRow[] = await dataSource.query(
    'SELECT * FROM service_types WHERE id = ? AND is_active = 1 LIMIT 1',
    [id],
  );
  if (!rows.length) throw makeError('Service type not found', 404, 'SERVICE_TYPE_NOT_FOUND');
  return rows[0];
}

// -------------------------------------------------------------------------
// Provider services
// -------------------------------------------------------------------------

export async function listServices(filters: {
  categoryId?: string; providerId?: string; serviceTypeId?: string;
  isRemote?: string; minPrice?: string; maxPrice?: string;
  limit?: number; cursor?: string;
}): Promise<unknown> {
  const limit = Math.min(Number(filters.limit ?? 20), 100);
  const conditions: string[] = ['s.is_active = 1', 's.deleted_at IS NULL'];
  const params: unknown[] = [];

  if (filters.categoryId) { conditions.push('s.category_id = ?'); params.push(filters.categoryId); }
  if (filters.providerId) { conditions.push('s.provider_id = ?'); params.push(filters.providerId); }
  if (filters.serviceTypeId) { conditions.push('s.service_type_id = ?'); params.push(filters.serviceTypeId); }
  if (filters.isRemote !== undefined) { conditions.push('s.is_remote = ?'); params.push(filters.isRemote === 'true' ? 1 : 0); }
  if (filters.minPrice) { conditions.push('s.base_price_minor >= ?'); params.push(Number(filters.minPrice)); }
  if (filters.maxPrice) { conditions.push('s.base_price_minor <= ?'); params.push(Number(filters.maxPrice)); }

  const where = `WHERE ${conditions.join(' AND ')}`;
  const data = await dataSource.query(
    `${SERVICE_SELECT} ${where}
     ORDER BY c.sort_order, s.sort_order ASC, s.created_at DESC LIMIT ?`,
    [...params, limit],
  );
  return { data, meta: { limit } };
}

export async function getService(id: string): Promise<unknown> {
  const rows = await dataSource.query(`${SERVICE_SELECT} WHERE s.id = ? LIMIT 1`, [id]);
  if (!rows?.length) throw makeError('Service not found', 404, 'SERVICE_NOT_FOUND');
  const [media, packages, addons] = await Promise.all([
    dataSource.query('SELECT * FROM service_media WHERE service_id = ? ORDER BY sort_order', [id]),
    dataSource.query('SELECT * FROM service_packages WHERE service_id = ? AND is_active = 1 ORDER BY sort_order', [id]),
    dataSource.query('SELECT * FROM service_addons WHERE service_id = ? AND is_active = 1', [id]),
  ]);
  return { ...rows[0], media, packages, addons };
}

export async function createService(providerProfileId: string, data: {
  serviceTypeId: string; categoryId?: string;
  basePriceMinor?: number | null; durationMin?: number | null;
  isRemote?: boolean; pricingModel?: string;
}): Promise<unknown> {
  const serviceType = await loadServiceTypeForCreate(data.serviceTypeId);
  if (data.categoryId && data.categoryId !== serviceType.category_id) {
    throw makeError('The selected service does not belong to that category', 400, 'CATEGORY_MISMATCH');
  }

  const duplicate = await dataSource.query(
    `SELECT id FROM services
     WHERE provider_id = ? AND service_type_id = ? AND is_active = 1 AND deleted_at IS NULL
     LIMIT 1`,
    [providerProfileId, serviceType.id],
  );
  if (duplicate?.length) {
    throw makeError('This service is already listed on your profile', 409, 'SERVICE_ALREADY_LISTED');
  }

  const id = uuidv4();
  const pricingModel = data.pricingModel
    ?? (data.basePriceMinor == null ? 'quote' : 'fixed');
  await dataSource.query(
    `INSERT INTO services
       (id, provider_id, category_id, service_type_id, title, name_en, name_am,
        description, description_en, description_am, pricing_model, base_price_minor,
        duration_min, is_remote, is_active, active)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 1)`,
    [
      id,
      providerProfileId,
      serviceType.category_id,
      serviceType.id,
      serviceType.name_en,
      serviceType.name_en,
      serviceType.name_am,
      serviceType.description_en,
      serviceType.description_en,
      serviceType.description_am,
      pricingModel,
      data.basePriceMinor ?? null,
      data.durationMin ?? null,
      data.isRemote ? 1 : 0,
    ],
  );
  return getService(id);
}

export async function updateService(id: string, actorId: string, data: Partial<{
  serviceTypeId: string; basePriceMinor: number | null; durationMin: number | null;
  isRemote: boolean; pricingModel: string;
}>): Promise<unknown> {
  const rows = await dataSource.query(
    'SELECT s.id FROM services s JOIN provider_profiles pp ON pp.id = s.provider_id WHERE s.id = ? AND pp.user_id = ? LIMIT 1',
    [id, actorId],
  );
  if (!rows?.length) throw makeError('Not found or not your service', 403, 'FORBIDDEN');

  const fields: string[] = [];
  const values: unknown[] = [];

  if (data.serviceTypeId !== undefined) {
    const serviceType = await loadServiceTypeForCreate(data.serviceTypeId);
    fields.push(
      'service_type_id = ?', 'category_id = ?', 'title = ?',
      'name_en = ?', 'name_am = ?',
      'description = ?', 'description_en = ?', 'description_am = ?',
    );
    values.push(
      serviceType.id, serviceType.category_id, serviceType.name_en,
      serviceType.name_en, serviceType.name_am,
      serviceType.description_en, serviceType.description_en, serviceType.description_am,
    );
  }
  if (data.basePriceMinor !== undefined) {
    fields.push('base_price_minor = ?');
    values.push(data.basePriceMinor);
    if (data.basePriceMinor == null && data.pricingModel === undefined) {
      fields.push('pricing_model = ?');
      values.push('quote');
    }
  }
  if (data.durationMin !== undefined) { fields.push('duration_min = ?'); values.push(data.durationMin); }
  if (data.isRemote !== undefined) { fields.push('is_remote = ?'); values.push(data.isRemote ? 1 : 0); }
  if (data.pricingModel !== undefined) { fields.push('pricing_model = ?'); values.push(data.pricingModel); }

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
