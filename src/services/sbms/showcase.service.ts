/**
 * src/services/sbms/showcase.service.ts
 *
 * Work posts, media, client consent and moderation (FR 38-49, 51).
 *
 * Consent is append-only: a decision never updates an existing row, it inserts
 * a new record whose `supersedes_id` points at the previous decision.
 * Publishing a verified job requires a current granted/limited consent for the
 * post's frozen media version.
 */

import jwt from 'jwt-simple';
import { v4 as uuidv4 } from 'uuid';
import { dataSource } from '../../configurations/db.config';
import { config } from '../../configurations/env.config';
import { sbmsError } from '../../utils/sbms-errors';
import { BookingViewer } from './bookings.service';

interface QueryManager {
  query(sql: string, params?: unknown[]): Promise<any>;
}

const PLATFORM_ROLES = new Set(['support_agent', 'administrator']);
const CONSENT_DECISIONS = new Set(['granted', 'limited', 'declined']);
const POST_STATUSES = new Set([
  'draft',
  'consent_pending',
  'consent_requested',
  'published',
  'archived',
  'flagged',
  'hidden',
  'consent_declined',
  'consent_revoked',
  'removed',
  'checking',
  'consent_granted',
]);

function isPlatform(viewer: BookingViewer): boolean {
  return viewer.roles.some((role) => PLATFORM_ROLES.has(role));
}

async function loadPost(manager: QueryManager, postId: string): Promise<Record<string, any>> {
  const rows = await manager.query('SELECT * FROM work_posts WHERE id = ? LIMIT 1', [postId]);
  if (!rows.length) throw sbmsError('Work post not found', 404, 'POST_NOT_FOUND');
  return rows[0];
}

async function assertPostOwner(
  manager: QueryManager,
  post: Record<string, any>,
  viewer: BookingViewer,
): Promise<void> {
  if (post.provider_user_id === viewer.id) return;
  if (post.company_id) {
    const membership = await manager.query(
      `SELECT id FROM company_members
       WHERE company_id = ? AND user_id = ? AND status = 'active'
         AND member_role IN ('owner','manager') LIMIT 1`,
      [post.company_id, viewer.id],
    );
    if (membership.length) return;
  }
  throw sbmsError('Work post not found', 404, 'POST_NOT_FOUND');
}

async function latestConsent(
  manager: QueryManager,
  postId: string,
): Promise<Record<string, any> | null> {
  const rows = await manager.query(
    `SELECT cr.* FROM consent_records cr
     WHERE cr.post_id = ?
       AND NOT EXISTS (SELECT 1 FROM consent_records newer WHERE newer.supersedes_id = cr.id)
     ORDER BY cr.decided_at DESC LIMIT 1`,
    [postId],
  );
  return rows[0] ?? null;
}

/**
 * Consent only covers the media version it was granted for. Adding or removing
 * media resets a verified job to `consent_pending`, so a stale grant must not
 * unlock publishing or unhiding.
 */
function hasCurrentConsent(
  post: Record<string, any>,
  consent: Record<string, any> | null,
): boolean {
  if (!consent || !['granted', 'limited'].includes(consent.decision)) return false;
  return ![
    'consent_pending',
    'consent_requested',
    'consent_declined',
    'consent_revoked',
  ].includes(post.status);
}

function projectPost(post: Record<string, any>, media: unknown[], consent: Record<string, any> | null) {
  return {
    id: post.id,
    provider_user_id: post.provider_user_id,
    company_id: post.company_id,
    service_id: post.service_id,
    category_id: post.category_id,
    booking_id: post.source_booking_id ?? null,
    type: post.source_booking_id ? 'verified_job' : 'sample',
    title_en: post.title_en,
    title_am: post.title_am,
    caption: post.caption,
    description_en: post.description_en,
    description_am: post.description_am,
    status: post.status,
    is_remote: Boolean(post.is_remote),
    media_version: post.media_version,
    counts: {
      likes: Number(post.like_count ?? 0),
      saves: Number(post.save_count ?? 0),
      views: Number(post.view_count ?? 0),
    },
    media,
    consent: consent
      ? {
          id: consent.id,
          decision: consent.decision,
          method: consent.method,
          supersedes_id: consent.supersedes_id,
          decided_at: consent.decided_at,
          expires_at: consent.expires_at,
        }
      : null,
    created_at: post.created_at,
    updated_at: post.updated_at,
  };
}

export async function createWorkPost(
  viewer: BookingViewer,
  input: {
    bookingId?: string;
    serviceId?: string;
    categoryId?: string;
    companyId?: string;
    titleEn?: string;
    titleAm?: string;
    caption?: string;
    descriptionEn?: string;
    descriptionAm?: string;
    isRemote?: boolean;
    status?: string;
  },
): Promise<unknown> {
  if (input.companyId) {
    const membership = await dataSource.query(
      `SELECT id FROM company_members
       WHERE company_id = ? AND user_id = ? AND status = 'active'
         AND member_role IN ('owner','manager','staff') LIMIT 1`,
      [input.companyId, viewer.id],
    );
    if (!membership.length) {
      throw sbmsError('Company not found', 404, 'COMPANY_NOT_FOUND');
    }
  }

  let serviceId = input.serviceId ?? null;
  let categoryId = input.categoryId ?? null;
  if (input.bookingId) {
    const booking = await dataSource.query(
      `SELECT id, client_id, provider_user_id, assigned_staff_id, service_id, status
       FROM bookings WHERE id = ? LIMIT 1`,
      [input.bookingId],
    );
    if (!booking.length) throw sbmsError('Booking not found', 404, 'BOOKING_NOT_FOUND');
    const row = booking[0];
    if (![row.provider_user_id, row.assigned_staff_id, row.client_id].includes(viewer.id) && !isPlatform(viewer)) {
      throw sbmsError('Booking not found', 404, 'BOOKING_NOT_FOUND');
    }
    if (!['completed', 'settled'].includes(row.status)) {
      throw sbmsError('Only a completed booking can back a verified work post', 409, 'STATE_CONFLICT');
    }
    const existingPost = await dataSource.query(
      `SELECT id FROM work_posts
       WHERE source_booking_id = ? AND status <> 'removed' LIMIT 1`,
      [input.bookingId],
    );
    if (existingPost.length) {
      throw sbmsError(
        'A work post already exists for this booking',
        409,
        'STATE_CONFLICT',
      );
    }
    serviceId = serviceId ?? row.service_id;
    if (serviceId) {
      const service = await dataSource.query('SELECT category_id FROM services WHERE id = ? LIMIT 1', [serviceId]);
      categoryId = categoryId ?? service[0]?.category_id ?? null;
    }
  }

  let status = input.status && POST_STATUSES.has(input.status) ? input.status : 'draft';
  // A booking-backed post can never start published: publishing is gated on
  // client consent, so create it in the consent-pending state instead of
  // letting a caller bypass `publishWorkPost`.
  if (input.bookingId && status === 'published') {
    status = 'consent_pending';
  }
  const id = uuidv4();
  await dataSource.query(
    `INSERT INTO work_posts
       (id, provider_user_id, company_id, service_id, category_id, source_booking_id,
        title_en, title_am, caption, description_en, description_am, is_remote, status)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      viewer.id,
      input.companyId ?? null,
      serviceId,
      categoryId,
      input.bookingId ?? null,
      input.titleEn ?? null,
      input.titleAm ?? null,
      input.caption ?? null,
      input.descriptionEn ?? null,
      input.descriptionAm ?? null,
      input.isRemote ? 1 : 0,
      status,
    ],
  );
  return getWorkPost(id, viewer);
}

export async function getWorkPost(postId: string, viewer: BookingViewer): Promise<unknown> {
  const post = await loadPost(dataSource, postId);
  const media = await dataSource.query(
    'SELECT * FROM work_post_media WHERE post_id = ? ORDER BY sort_order, created_at',
    [postId],
  );
  const consent = await latestConsent(dataSource, postId);

  const visible =
    post.provider_user_id === viewer.id ||
    post.status === 'published' ||
    isPlatform(viewer) ||
    (post.company_id &&
      (await dataSource.query(
        `SELECT id FROM company_members WHERE company_id = ? AND user_id = ? AND status = 'active' LIMIT 1`,
        [post.company_id, viewer.id],
      )).length > 0);
  if (!visible) throw sbmsError('Work post not found', 404, 'POST_NOT_FOUND');

  return projectPost(post, media, consent);
}

export async function listMyWorkPosts(
  viewer: BookingViewer,
  filters: { status?: string; limit?: number; cursor?: string },
): Promise<unknown> {
  const conditions = ['wp.provider_user_id = ?'];
  const params: unknown[] = [viewer.id];
  if (filters.status) {
    conditions.push('wp.status = ?');
    params.push(filters.status);
  }
  if (filters.cursor) {
    conditions.push('wp.created_at < ?');
    params.push(new Date(filters.cursor));
  }
  const limit = Math.min(Math.max(filters.limit ?? 20, 1), 100);
  const rows = await dataSource.query(
    `SELECT wp.* FROM work_posts wp
     WHERE ${conditions.join(' AND ')}
     ORDER BY wp.created_at DESC LIMIT ?`,
    [...params, limit + 1],
  );
  const page = rows.slice(0, limit);
  const items = await Promise.all(
    page.map(async (post: Record<string, any>) => {
      const media = await dataSource.query(
        'SELECT * FROM work_post_media WHERE post_id = ? ORDER BY sort_order',
        [post.id],
      );
      return projectPost(post, media, await latestConsent(dataSource, post.id));
    }),
  );
  return {
    items,
    next_cursor: rows.length > limit ? page[page.length - 1].created_at : null,
  };
}

export async function listWorkPosts(filters: {
  providerId?: string;
  providerUserId?: string;
  categoryId?: string;
  limit?: number;
  cursor?: string;
}): Promise<unknown> {
  const conditions = ["wp.status = 'published'"];
  const params: unknown[] = [];
  if (filters.providerUserId) {
    conditions.push('wp.provider_user_id = ?');
    params.push(filters.providerUserId);
  }
  if (filters.providerId) {
    conditions.push('pp.id = ?');
    params.push(filters.providerId);
  }
  if (filters.categoryId) {
    conditions.push('wp.category_id = ?');
    params.push(filters.categoryId);
  }
  if (filters.cursor) {
    conditions.push('wp.created_at < ?');
    params.push(new Date(filters.cursor));
  }
  const limit = Math.min(Math.max(filters.limit ?? 20, 1), 100);
  const rows = await dataSource.query(
    `SELECT wp.*, pp.id AS provider_id, pp.display_name AS provider_display_name,
            pp.avg_rating AS provider_rating,
            pp.verification_level AS provider_verification_level
       FROM work_posts wp
       JOIN provider_profiles pp ON pp.user_id = wp.provider_user_id
      WHERE ${conditions.join(' AND ')}
      ORDER BY wp.created_at DESC
      LIMIT ?`,
    [...params, limit + 1],
  );
  const page = rows.slice(0, limit);
  const items = await Promise.all(
    page.map(async (post: Record<string, any>) => {
      const media = await dataSource.query(
        'SELECT * FROM work_post_media WHERE post_id = ? ORDER BY sort_order',
        [post.id],
      );
      return {
        ...projectPost(post, media, await latestConsent(dataSource, post.id)),
        provider: {
          id: post.provider_id,
          user_id: post.provider_user_id,
          display_name: post.provider_display_name,
          rating_avg: post.provider_rating,
          verification_level: post.provider_verification_level,
        },
      };
    }),
  );
  return {
    items,
    next_cursor: rows.length > limit ? page[page.length - 1].created_at : null,
  };
}

export async function updateWorkPost(
  postId: string,
  viewer: BookingViewer,
  input: Partial<{
    titleEn: string;
    titleAm: string;
    caption: string;
    descriptionEn: string;
    descriptionAm: string;
    isRemote: boolean;
    status: string;
  }>,
): Promise<unknown> {
  const post = await loadPost(dataSource, postId);
  await assertPostOwner(dataSource, post, viewer);

  const fields: string[] = [];
  const values: unknown[] = [];
  if (input.titleEn !== undefined) { fields.push('title_en = ?'); values.push(input.titleEn); }
  if (input.titleAm !== undefined) { fields.push('title_am = ?'); values.push(input.titleAm); }
  if (input.caption !== undefined) { fields.push('caption = ?'); values.push(input.caption); }
  if (input.descriptionEn !== undefined) { fields.push('description_en = ?'); values.push(input.descriptionEn); }
  if (input.descriptionAm !== undefined) { fields.push('description_am = ?'); values.push(input.descriptionAm); }
  if (input.isRemote !== undefined) { fields.push('is_remote = ?'); values.push(input.isRemote ? 1 : 0); }
  if (input.status !== undefined) {
    if (!POST_STATUSES.has(input.status)) {
      throw sbmsError('Invalid work post status', 400, 'VALIDATION_FAILED');
    }
    // Updating the status must not sidestep the consent gate used by
    // `publishWorkPost`.
    if (input.status === 'published' && post.source_booking_id) {
      const consent = await latestConsent(dataSource, postId);
      if (!hasCurrentConsent(post, consent)) {
        throw sbmsError(
          'Consent must be granted before publishing a verified job',
          409,
          'STATE_CONFLICT',
        );
      }
    }
    fields.push('status = ?');
    values.push(input.status);
  }
  if (!fields.length) throw sbmsError('No fields to update', 400, 'NO_FIELDS');

  values.push(postId);
  await dataSource.query(
    `UPDATE work_posts SET ${fields.join(', ')}, updated_at = NOW(3) WHERE id = ?`,
    values,
  );
  return getWorkPost(postId, viewer);
}

export async function deleteWorkPost(postId: string, viewer: BookingViewer): Promise<void> {
  const post = await loadPost(dataSource, postId);
  await assertPostOwner(dataSource, post, viewer);
  await dataSource.query(
    `UPDATE work_posts SET status = 'removed', updated_at = NOW(3) WHERE id = ?`,
    [postId],
  );
}

export async function addMedia(
  postId: string,
  viewer: BookingViewer,
  items: Array<{ url: string; mediaType?: string; durationSeconds?: number; isBefore?: boolean; sortOrder?: number }>,
): Promise<unknown> {
  const post = await loadPost(dataSource, postId);
  await assertPostOwner(dataSource, post, viewer);

  const existing = await dataSource.query(
    'SELECT media_type FROM work_post_media WHERE post_id = ?',
    [postId],
  );
  const total = existing.length + items.length;
  const videos =
    existing.filter((row: { media_type: string }) => row.media_type === 'video').length +
    items.filter((item) => item.mediaType === 'video').length;

  if (total > 10) throw sbmsError('A post may hold at most 10 media items', 400, 'VALIDATION_FAILED');
  if (videos > 3) throw sbmsError('A post may hold at most 3 videos', 400, 'VALIDATION_FAILED');
  for (const item of items) {
    if (item.mediaType === 'video' && (item.durationSeconds ?? 0) > 60) {
      throw sbmsError('Videos must be 60 seconds or shorter', 400, 'VALIDATION_FAILED');
    }
  }

  await dataSource.transaction(async (manager) => {
    for (const [index, item] of items.entries()) {
      await manager.query(
        `INSERT INTO work_post_media
           (id, post_id, url, media_type, duration_seconds, is_before, sort_order)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [
          uuidv4(),
          postId,
          item.url,
          item.mediaType === 'video' ? 'video' : 'image',
          item.durationSeconds ?? null,
          item.isBefore === undefined ? null : item.isBefore ? 1 : 0,
          item.sortOrder ?? existing.length + index,
        ],
      );
    }
    await manager.query(
      `UPDATE work_posts
       SET media_version = media_version + 1,
           status = CASE WHEN source_booking_id IS NULL THEN status ELSE 'consent_pending' END,
           updated_at = NOW(3)
       WHERE id = ?`,
      [postId],
    );
  });
  return getWorkPost(postId, viewer);
}

export async function removeMedia(
  postId: string,
  mediaId: string,
  viewer: BookingViewer,
): Promise<void> {
  const post = await loadPost(dataSource, postId);
  await assertPostOwner(dataSource, post, viewer);

  await dataSource.transaction(async (manager) => {
    const rows = await manager.query(
      'SELECT id FROM work_post_media WHERE id = ? AND post_id = ? LIMIT 1',
      [mediaId, postId],
    );
    if (!rows.length) throw sbmsError('Media not found', 404, 'MEDIA_NOT_FOUND');
    await manager.query('DELETE FROM work_post_media WHERE id = ?', [mediaId]);
    await manager.query(
      `UPDATE work_posts
       SET media_version = media_version + 1,
           status = CASE WHEN source_booking_id IS NULL THEN status ELSE 'consent_pending' END,
           updated_at = NOW(3)
       WHERE id = ?`,
      [postId],
    );
  });
}

export async function requestConsent(
  postId: string,
  viewer: BookingViewer,
  input: { clientId?: string; expiresAt?: string },
): Promise<unknown> {
  const post = await loadPost(dataSource, postId);
  await assertPostOwner(dataSource, post, viewer);
  if (!post.source_booking_id) {
    throw sbmsError('Consent only applies to a verified job backed by a booking', 409, 'STATE_CONFLICT');
  }

  const booking = await dataSource.query(
    'SELECT client_id FROM bookings WHERE id = ? LIMIT 1',
    [post.source_booking_id],
  );
  if (!booking.length) throw sbmsError('Source booking not found', 404, 'BOOKING_NOT_FOUND');
  const clientId = input.clientId ?? booking[0].client_id;
  if (clientId !== booking[0].client_id) {
    throw sbmsError('Consent must be requested from the booking client', 400, 'VALIDATION_FAILED');
  }

  // return dataSource.transaction(async (manager) => {
  //   const previous = await latestConsent(manager, postId);
  //   if (hasCurrentConsent(post, previous)) {
  //     throw sbmsError('Consent is already granted for this version', 409, 'STATE_CONFLICT');
  //   }
  //   const id = uuidv4();
  //   await manager.query(
  //     `INSERT INTO consent_records
  //        (id, post_id, client_id, booking_id, decision, supersedes_id, method, expires_at)
  //      VALUES (?, ?, ?, ?, 'pending', ?, 'in_app', ?)`,
  //     [id, postId, clientId, post.source_booking_id, previous?.id ?? null, input.expiresAt ?? null],
  //   );
  //   await manager.query(
  //     `UPDATE work_posts SET status = 'consent_requested', updated_at = NOW(3) WHERE id = ?`,
  //     [postId],
  //   );
  //   return getConsent(id, viewer);
  // });
    const consentId = uuidv4();

  await dataSource.transaction(async (manager) => {
    const previous = await latestConsent(manager, postId);
    if (hasCurrentConsent(post, previous)) {
      throw sbmsError('Consent is already granted for this version', 409, 'STATE_CONFLICT');
    }
    await manager.query(
      `INSERT INTO consent_records
         (id, post_id, client_id, booking_id, decision, supersedes_id, method, expires_at)
       VALUES (?, ?, ?, ?, 'pending', ?, 'in_app', ?)`,
      [
        consentId,
        postId,
        clientId,
        post.source_booking_id,
        previous?.id ?? null,
        input.expiresAt ?? null,
      ],
    );
    await manager.query(
      `UPDATE work_posts SET status = 'consent_requested', updated_at = NOW(3) WHERE id = ?`,
      [postId],
    );
  });

  // Transaction committed — row is visible on any connection
  return getConsent(consentId, viewer);
}

export async function publishWorkPost(postId: string, viewer: BookingViewer): Promise<unknown> {
  const post = await loadPost(dataSource, postId);
  await assertPostOwner(dataSource, post, viewer);

  if (post.source_booking_id) {
    const consent = await latestConsent(dataSource, postId);
    if (!hasCurrentConsent(post, consent)) {
      throw sbmsError('Consent must be granted before publishing a verified job', 409, 'STATE_CONFLICT');
    }
  }

  await dataSource.query(
    `UPDATE work_posts SET status = 'published', updated_at = NOW(3) WHERE id = ?`,
    [postId],
  );
  return getWorkPost(postId, viewer);
}

export async function hideWorkPost(
  postId: string,
  viewer: BookingViewer,
  hidden: boolean,
): Promise<unknown> {
  const post = await loadPost(dataSource, postId);
  await assertPostOwner(dataSource, post, viewer);

  if (!hidden) {
    if (post.source_booking_id) {
      const consent = await latestConsent(dataSource, postId);
      if (!hasCurrentConsent(post, consent)) {
        throw sbmsError('Consent is not valid for this version', 409, 'STATE_CONFLICT');
      }
    }
    await dataSource.query(
      `UPDATE work_posts SET status = 'published', updated_at = NOW(3) WHERE id = ?`,
      [postId],
    );
  } else {
    await dataSource.query(
      `UPDATE work_posts SET status = 'hidden', updated_at = NOW(3) WHERE id = ?`,
      [postId],
    );
  }
  return getWorkPost(postId, viewer);
}

export async function hideComment(
  postId: string,
  commentId: string,
  viewer: BookingViewer,
): Promise<unknown> {
  const rows = await dataSource.query(
    `SELECT pe.*, wp.provider_user_id
     FROM post_engagements pe JOIN work_posts wp ON wp.id = pe.post_id
     WHERE pe.id = ? AND pe.post_id = ? AND pe.type = 'comment' LIMIT 1`,
    [commentId, postId],
  );
  if (!rows.length) throw sbmsError('Comment not found', 404, 'COMMENT_NOT_FOUND');
  const comment = rows[0];
  const isAuthor = comment.user_id === viewer.id;
  const isOwner = comment.provider_user_id === viewer.id;
  if (!isAuthor && !isOwner && !isPlatform(viewer)) {
    throw sbmsError('Comment not found', 404, 'COMMENT_NOT_FOUND');
  }
  await dataSource.query(
    'UPDATE post_engagements SET is_hidden = 1 WHERE id = ?',
    [commentId],
  );
  return { id: commentId, is_hidden: true };
}

export async function getPostPerformance(
  postId: string,
  viewer: BookingViewer,
): Promise<unknown> {
  const post = await loadPost(dataSource, postId);
  await assertPostOwner(dataSource, post, viewer);
  const engagement = await dataSource.query(
    `SELECT type, COUNT(*) AS count FROM post_engagements
     WHERE post_id = ? AND is_hidden = 0 GROUP BY type`,
    [postId],
  );
  const bookings = await dataSource.query(
    `SELECT COUNT(*) AS count FROM bookings WHERE source_post_id = ?`,
    [postId],
  );
  const metrics: Record<string, number> = {};
  for (const row of engagement) metrics[row.type] = Number(row.count);
  return {
    post_id: postId,
    views: metrics.view ?? Number(post.view_count ?? 0),
    likes: metrics.like ?? Number(post.like_count ?? 0),
    saves: metrics.save ?? Number(post.save_count ?? 0),
    comments: metrics.comment ?? 0,
    shares: metrics.share ?? 0,
    bookings: Number(bookings[0]?.count ?? 0),
  };
}

export async function listMyConsents(
  viewer: BookingViewer,
  status?: string,
): Promise<unknown[]> {
  const conditions = ['cr.client_id = ?'];
  const params: unknown[] = [viewer.id];
  if (status) {
    conditions.push('cr.decision = ?');
    params.push(status);
  }
  return dataSource.query(
    `SELECT cr.*, wp.caption, wp.status AS post_status, wp.media_version,
            COALESCE(NULLIF(pp.display_name, ''), NULLIF(pu.full_name, ''), 'Provider')
              AS provider_display_name
     FROM consent_records cr
     JOIN work_posts wp ON wp.id = cr.post_id
     LEFT JOIN provider_profiles pp ON pp.user_id = wp.provider_user_id
     LEFT JOIN users pu ON pu.id = wp.provider_user_id
     WHERE ${conditions.join(' AND ')}
       AND NOT EXISTS (SELECT 1 FROM consent_records newer WHERE newer.supersedes_id = cr.id)
       AND (cr.decision <> 'pending' OR wp.status = 'consent_requested')
     ORDER BY cr.decided_at DESC`,
    params,
  );
}

export async function getConsent(
  consentId: string,
  viewer: BookingViewer,
): Promise<unknown> {
  const rows = await dataSource.query(
    `SELECT cr.*, wp.provider_user_id, wp.company_id, wp.media_version, wp.caption,
            wp.status AS post_status,
            COALESCE(NULLIF(pp.display_name, ''), NULLIF(pu.full_name, ''), 'Provider')
              AS provider_display_name
     FROM consent_records cr
     JOIN work_posts wp ON wp.id = cr.post_id
     LEFT JOIN provider_profiles pp ON pp.user_id = wp.provider_user_id
     LEFT JOIN users pu ON pu.id = wp.provider_user_id
     WHERE cr.id = ? LIMIT 1`,
    [consentId],
  );
  if (!rows.length) throw sbmsError('Consent not found', 404, 'CONSENT_NOT_FOUND');
  const consent = rows[0];

  let allowed = consent.client_id === viewer.id || isPlatform(viewer);
  if (!allowed) {
    if (consent.provider_user_id === viewer.id) allowed = true;
    else if (consent.company_id) {
      const membership = await dataSource.query(
        `SELECT id FROM company_members WHERE company_id = ? AND user_id = ? AND status = 'active'
         AND member_role IN ('owner','manager') LIMIT 1`,
        [consent.company_id, viewer.id],
      );
      allowed = membership.length > 0;
    }
  }
  if (!allowed) throw sbmsError('Consent not found', 404, 'CONSENT_NOT_FOUND');

  const media = await dataSource.query(
    'SELECT id, url, media_type, is_before, sort_order FROM work_post_media WHERE post_id = ? ORDER BY sort_order',
    [consent.post_id],
  );
  return { ...consent, media };
}

async function appendConsentDecision(
  consentId: string,
  viewer: BookingViewer,
  decision: string,
  method: 'in_app' | 'qr',
  expiresAt?: string,
): Promise<unknown> {
  if (!CONSENT_DECISIONS.has(decision)) {
    throw sbmsError('Invalid consent decision', 400, 'VALIDATION_FAILED');
  }
  const rows = await dataSource.query(
    `SELECT cr.*, wp.source_booking_id, wp.status AS post_status
     FROM consent_records cr
     JOIN work_posts wp ON wp.id = cr.post_id WHERE cr.id = ? LIMIT 1`,
    [consentId],
  );
  if (!rows.length) throw sbmsError('Consent not found', 404, 'CONSENT_NOT_FOUND');
  const consent = rows[0];
  // OQ-06/OQ-44: the grant exists on client and provider rows, but only the
  // booking's client party may decide. A provider or administrator gets 403.
  if (consent.client_id !== viewer.id) {
    throw sbmsError('Only the client of this booking may decide consent', 403, 'FORBIDDEN');
  }
  const latest = await latestConsent(dataSource, consent.post_id);
  if (!latest || latest.id !== consentId) {
    throw sbmsError('This consent has already been superseded', 409, 'STATE_CONFLICT');
  }
  // A media change between the request and the decision resets the post to
  // `consent_pending`, which makes the pending request stale.
  if (consent.decision !== 'pending' || consent.post_status !== 'consent_requested') {
    throw sbmsError('This consent request is no longer current', 409, 'STATE_CONFLICT');
  }

  const id = uuidv4();
  return dataSource.transaction(async (manager) => {
    await manager.query(
      `INSERT INTO consent_records
         (id, post_id, client_id, booking_id, decision, supersedes_id, method, expires_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        consent.post_id,
        consent.client_id,
        consent.booking_id,
        decision,
        consentId,
        method,
        expiresAt ?? null,
      ],
    );

    if (decision === 'granted' || decision === 'limited') {
      await manager.query(
        `UPDATE work_posts SET status = 'consent_granted', updated_at = NOW(3) WHERE id = ?`,
        [consent.post_id],
      );
    } else {
      await manager.query(
        `UPDATE work_posts
         SET status = 'consent_declined', updated_at = NOW(3)
         WHERE id = ? AND status NOT IN ('published')`,
        [consent.post_id],
      );
    }
    return getConsent(id, viewer);
  });
}

export async function decideConsent(
  consentId: string,
  viewer: BookingViewer,
  input: { decision: string; expiresAt?: string },
): Promise<unknown> {
  return appendConsentDecision(consentId, viewer, input.decision, 'in_app', input.expiresAt);
}

export async function withdrawConsent(
  consentId: string,
  viewer: BookingViewer,
): Promise<unknown> {
  const rows = await dataSource.query(
    'SELECT id, post_id, client_id, booking_id FROM consent_records WHERE id = ? LIMIT 1',
    [consentId],
  );
  if (!rows.length) throw sbmsError('Consent not found', 404, 'CONSENT_NOT_FOUND');
  if (rows[0].client_id !== viewer.id) {
    throw sbmsError('Only the client of this booking may withdraw consent', 403, 'FORBIDDEN');
  }
  const consent = rows[0];
  
  const id = uuidv4();
  return dataSource.transaction(async (manager) => {
    await manager.query(
      `INSERT INTO consent_records
         (id, post_id, client_id, booking_id, decision, supersedes_id, method)
       VALUES (?, ?, ?, ?, 'revoked', ?, 'in_app')`,
      [id, consent.post_id, consent.client_id, consent.booking_id, consentId],
    );
    await manager.query(
      `UPDATE work_posts SET status = 'consent_revoked', updated_at = NOW(3) WHERE id = ?`,
      [consent.post_id],
    );
    return getConsent(id, viewer);
  });
}

interface ConsentQrPayload {
  typ: 'consent_qr';
  consent_id: string;
  post_id: string;
  exp: number;
}

export async function createConsentQr(
  postId: string,
  viewer: BookingViewer,
): Promise<{ token: string; expires_at: string }> {
  const post = await loadPost(dataSource, postId);
  await assertPostOwner(dataSource, post, viewer);
  if (!post.source_booking_id) {
    throw sbmsError('Consent only applies to a verified job', 409, 'STATE_CONFLICT');
  }
  const consent = await latestConsent(dataSource, postId);
  if (!consent || consent.decision !== 'pending') {
    throw sbmsError('A pending consent request is required first', 409, 'STATE_CONFLICT');
  }
  const exp = Math.floor(Date.now() / 1000) + 600;
  const payload: ConsentQrPayload = {
    typ: 'consent_qr',
    consent_id: consent.id,
    post_id: postId,
    exp,
  };
  return {
    token: jwt.encode(payload, config.jwt.secret),
    expires_at: new Date(exp * 1000).toISOString(),
  };
}

function decodeConsentQr(token: string): ConsentQrPayload {
  let payload: ConsentQrPayload;
  try {
    payload = jwt.decode(token, config.jwt.secret) as ConsentQrPayload;
  } catch {
    throw sbmsError('Consent QR token is invalid or expired', 400, 'CONSENT_QR_INVALID');
  }
  if (
    payload.typ !== 'consent_qr' ||
    !payload.consent_id ||
    !payload.post_id ||
    !payload.exp ||
    payload.exp <= Math.floor(Date.now() / 1000)
  ) {
    throw sbmsError('Consent QR token is invalid or expired', 400, 'CONSENT_QR_INVALID');
  }
  return payload;
}

export async function getConsentQr(token: string): Promise<unknown> {
  const payload = decodeConsentQr(token);
  const rows = await dataSource.query(
    `SELECT cr.*, wp.caption, wp.media_version FROM consent_records cr
     JOIN work_posts wp ON wp.id = cr.post_id WHERE cr.id = ? AND cr.post_id = ? LIMIT 1`,
    [payload.consent_id, payload.post_id],
  );
  if (!rows.length) throw sbmsError('Consent not found', 404, 'CONSENT_NOT_FOUND');
  const media = await dataSource.query(
    'SELECT id, url, media_type, is_before FROM work_post_media WHERE post_id = ? ORDER BY sort_order',
    [payload.post_id],
  );
  return { ...rows[0], media };
}

export async function decideConsentQr(
  token: string,
  viewer: BookingViewer,
  input: { decision: string },
): Promise<unknown> {
  const payload = decodeConsentQr(token);
  return appendConsentDecision(payload.consent_id, viewer, input.decision, 'qr');
}

export async function listCompanyWorkPosts(
  companyId: string,
  viewer: BookingViewer,
  status?: string,
): Promise<unknown[]> {
  const membership = await dataSource.query(
    `SELECT id, member_role FROM company_members
     WHERE company_id = ? AND user_id = ? AND status = 'active' LIMIT 1`,
    [companyId, viewer.id],
  );
  if (!membership.length && !isPlatform(viewer)) {
    throw sbmsError('Company not found', 404, 'COMPANY_NOT_FOUND');
  }
  const conditions = ['company_id = ?'];
  const params: unknown[] = [companyId];
  if (status) {
    conditions.push('status = ?');
    params.push(status);
  }
  return dataSource.query(
    `SELECT * FROM work_posts WHERE ${conditions.join(' AND ')} ORDER BY created_at DESC`,
    params,
  );
}

export async function reviewCompanyWorkPost(
  postId: string,
  viewer: BookingViewer,
  approve: boolean,
  reason?: string,
): Promise<unknown> {
  const post = await loadPost(dataSource, postId);
  if (!post.company_id) throw sbmsError('Work post not found', 404, 'POST_NOT_FOUND');
  const membership = await dataSource.query(
    `SELECT id FROM company_members WHERE company_id = ? AND user_id = ? AND status = 'active'
     AND member_role IN ('owner','manager') LIMIT 1`,
    [post.company_id, viewer.id],
  );
  if (!membership.length && !isPlatform(viewer)) {
    throw sbmsError('Work post not found', 404, 'POST_NOT_FOUND');
  }
  if (approve) {
    await dataSource.query(
      `UPDATE work_posts SET status = CASE WHEN source_booking_id IS NULL THEN 'published' ELSE 'consent_pending' END,
       updated_at = NOW(3) WHERE id = ?`,
      [postId],
    );
  } else {
    await dataSource.query(
      `UPDATE work_posts SET status = 'draft', updated_at = NOW(3) WHERE id = ?`,
      [postId],
    );
    await dataSource.query(
      `INSERT INTO moderation_actions (id, target_type, target_id, actor_id, action, reason)
       VALUES (?, 'work_post', ?, ?, 'company_reject', ?)`,
      [uuidv4(), postId, viewer.id, reason ?? null],
    );
  }
  return getWorkPost(postId, viewer);
}

export async function adminModerationQueue(
  status?: string,
  reason?: string,
): Promise<unknown[]> {
  const conditions: string[] = [];
  const params: unknown[] = [];
  if (status) {
    conditions.push('status = ?');
    params.push(status);
  } else {
    conditions.push("status IN ('flagged','checking','consent_revoked')");
  }
  if (reason) {
    conditions.push('status = ?');
    params.push(reason);
  }
  return dataSource.query(
    `SELECT * FROM work_posts WHERE ${conditions.join(' AND ')} ORDER BY updated_at DESC LIMIT 200`,
    params,
  );
}

export async function adminModerateWorkPost(
  postId: string,
  viewer: BookingViewer,
  approve: boolean,
  reason?: string,
): Promise<unknown> {
  if (!isPlatform(viewer)) throw sbmsError('Forbidden', 403, 'FORBIDDEN');
  await loadPost(dataSource, postId);
  const action = approve ? 'approve' : 'reject';
  await dataSource.transaction(async (manager) => {
    await manager.query(
      `UPDATE work_posts SET status = ?, updated_at = NOW(3) WHERE id = ?`,
      [approve ? 'published' : 'removed', postId],
    );
    await manager.query(
      `INSERT INTO moderation_actions (id, target_type, target_id, actor_id, action, reason)
       VALUES (?, 'work_post', ?, ?, ?, ?)`,
      [uuidv4(), postId, viewer.id, action, reason ?? null],
    );
  });
  return getWorkPost(postId, viewer);
}

export async function adminCommentQueue(): Promise<unknown[]> {
  return dataSource.query(
    `SELECT pe.*, wp.provider_user_id FROM post_engagements pe
     JOIN work_posts wp ON wp.id = pe.post_id
     WHERE pe.type = 'comment' AND pe.is_hidden = 0
     ORDER BY pe.created_at DESC LIMIT 200`,
  );
}

export async function adminHideComment(
  commentId: string,
  viewer: BookingViewer,
): Promise<unknown> {
  if (!isPlatform(viewer)) throw sbmsError('Forbidden', 403, 'FORBIDDEN');
  const rows = await dataSource.query(
    `SELECT id, post_id FROM post_engagements WHERE id = ? AND type = 'comment' LIMIT 1`,
    [commentId],
  );
  if (!rows.length) throw sbmsError('Comment not found', 404, 'COMMENT_NOT_FOUND');
  await dataSource.transaction(async (manager) => {
    await manager.query('UPDATE post_engagements SET is_hidden = 1 WHERE id = ?', [commentId]);
    await manager.query(
      `INSERT INTO moderation_actions (id, target_type, target_id, actor_id, action, reason)
       VALUES (?, 'comment', ?, ?, 'hide', NULL)`,
      [uuidv4(), commentId, viewer.id],
    );
  });
  return { id: commentId, is_hidden: true };
}

export async function adminReportsQueue(status?: string): Promise<unknown[]> {
  const params: unknown[] = [];
  let clause = '';
  if (status) {
    clause = 'WHERE status = ?';
    params.push(status);
  }
  return dataSource.query(
    `SELECT * FROM reports ${clause} ORDER BY created_at DESC LIMIT 200`,
    params,
  );
}
