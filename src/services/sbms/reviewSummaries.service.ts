/**
 * src/services/sbms/reviewSummaries.service.ts
 *
 * Provider review listing plus the AI summary cache and job runner.
 *
 * Rules:
 *  - GET paths never call an AI provider; they only read the cache and
 *    compute a staleness flag from the current review hash.
 *  - Create generates only when no cached summary exists.
 *  - Update regenerates only when the review hash changed, unless force=true.
 *  - Concurrent requests for the same provider share one in-flight job.
 *  - Batch jobs run in small chunks and report per-provider outcomes.
 *  - Generation goes through reviewSummarizerRouter (ai_model first,
 *    Cloudflare Workers AI fallback). Source, fallback flag and model version
 *    are persisted alongside the summary text.
 */

import { dataSource } from '../../configurations/db.config';
import { sbmsError } from '../../utils/sbms-errors';
import {
  ReviewInput,
  computeReviewsHash,
} from './reviewSummarizer.service';
import {
  SummarySource,
  isAnyReviewSummarizerConfigured,
  summarizeProviderReviews,
} from './reviewSummarizerRouter.service';

export interface SummaryRow {
  provider_id: string;
  reviews_hash: string;
  review_count: number;
  summary_text: string;
  model_used: string;
  summary_source?: SummarySource | string;
  fallback_used?: number | boolean;
  created_at?: string | Date;
  updated_at?: string | Date;
  display_name?: string;
  avg_rating?: string | number;
  /** Present on API responses: ai_model or workers_ai. */
  source?: SummarySource;
  /** Present on API responses: true when Workers AI fallback was used. */
  fallbackUsed?: boolean;
  /** Present on API responses: equals model_used. */
  modelVersion?: string;
}

export interface SummaryJobResult {
  status: 'created' | 'updated' | 'skipped' | 'no_reviews';
  data?: SummaryRow;
}

function presentSummaryRow(row: SummaryRow): SummaryRow {
  const source: SummarySource =
    row.summary_source === 'ai_model' ? 'ai_model' : 'workers_ai';
  return {
    ...row,
    source,
    fallbackUsed: Boolean(Number(row.fallback_used ?? 0)),
    modelVersion: row.model_used,
  };
}

interface ProviderRow {
  id: string;
  user_id: string;
  display_name: string;
}

const inFlightJobs = new Map<string, Promise<SummaryJobResult>>();

async function getProvider(providerId: string): Promise<ProviderRow> {
  const rows = await dataSource.query(
    `SELECT pp.id, pp.user_id, pp.display_name
       FROM provider_profiles pp WHERE pp.id = ? LIMIT 1`,
    [providerId],
  );
  if (!rows.length) {
    throw sbmsError('Provider not found', 404, 'PROVIDER_NOT_FOUND');
  }
  return rows[0] as ProviderRow;
}

async function getReviewInputs(providerId: string): Promise<ReviewInput[]> {
  return dataSource.query(
    `SELECT r.id, r.rating, r.comment
       FROM reviews r
       JOIN provider_profiles pp ON pp.user_id = r.reviewee_id
      WHERE pp.id = ? AND r.is_published = 1
      ORDER BY r.created_at DESC`,
    [providerId],
  ) as Promise<ReviewInput[]>;
}

async function getCachedSummary(providerId: string): Promise<SummaryRow | null> {
  const rows = await dataSource.query(
    `SELECT provider_id, reviews_hash, review_count, summary_text, model_used,
            summary_source, fallback_used, created_at, updated_at
       FROM provider_review_summaries WHERE provider_id = ? LIMIT 1`,
    [providerId],
  );
  return (rows[0] as SummaryRow | undefined) ?? null;
}

/**
 * Published client reviews for the public provider profile. Includes the
 * reviewer's display name and avatar, plus the service that was reviewed.
 */
export async function getPublicProviderReviews(
  providerId: string,
  opts: { limit?: number; offset?: number } = {},
): Promise<{ items: unknown[]; total: number; limit: number; offset: number; has_more: boolean }> {
  const provider = await getProvider(providerId);
  const limit = Math.min(Math.max(Number(opts.limit ?? 50), 1), 200);
  const offset = Math.max(Number(opts.offset ?? 0), 0);

  const items = await dataSource.query(
    `SELECT r.id, r.booking_id, r.rating, r.comment, r.created_at,
            COALESCE(NULLIF(u.full_name, ''), 'Client') AS reviewer_name,
            u.avatar_url AS reviewer_avatar_url,
            s.title AS service_title
       FROM reviews r
       JOIN users u ON u.id = r.reviewer_id
       LEFT JOIN bookings b ON b.id = r.booking_id
       LEFT JOIN services s ON s.id = b.service_id
      WHERE r.reviewee_id = ? AND r.is_published = 1
      ORDER BY r.created_at DESC
      LIMIT ? OFFSET ?`,
    [provider.user_id, limit, offset],
  );

  const countRows = await dataSource.query(
    `SELECT COUNT(*) AS total FROM reviews
      WHERE reviewee_id = ? AND is_published = 1`,
    [provider.user_id],
  );
  const total = Number(countRows[0]?.total ?? 0);

  return {
    items,
    total,
    limit,
    offset,
    has_more: offset + items.length < total,
  };
}

/** DB-only read. Never calls the AI provider. */
export async function getProviderReviewSummary(providerId: string): Promise<SummaryRow & {
  is_stale: boolean;
  current_review_count: number;
}> {
  await getProvider(providerId);
  const cached = await getCachedSummary(providerId);
  if (!cached) {
    throw sbmsError('No summary has been generated for this provider', 404, 'SUMMARY_NOT_FOUND');
  }

  const reviews = await getReviewInputs(providerId);
  const isStale = reviews.length > 0
    && computeReviewsHash(reviews) !== cached.reviews_hash;

  return {
    ...presentSummaryRow(cached),
    is_stale: isStale,
    current_review_count: reviews.length,
  };
}

/** DB-only list for operational dashboards. */
export async function listProviderReviewSummaries(
  page = 1,
  limit = 20,
): Promise<{ page: number; limit: number; total: number; items: SummaryRow[] }> {
  const safePage = Math.max(1, Number(page) || 1);
  const safeLimit = Math.min(Math.max(1, Number(limit) || 20), 100);
  const offset = (safePage - 1) * safeLimit;

  const rows = await dataSource.query(
    `SELECT s.provider_id, s.reviews_hash, s.review_count, s.summary_text,
            s.model_used, s.summary_source, s.fallback_used,
            s.created_at, s.updated_at,
            pp.display_name, pp.avg_rating
       FROM provider_review_summaries s
       JOIN provider_profiles pp ON pp.id = s.provider_id
      ORDER BY s.updated_at DESC
      LIMIT ? OFFSET ?`,
    [safeLimit, offset],
  ) as SummaryRow[];
  const items = rows.map(presentSummaryRow);

  const countRows = await dataSource.query(
    'SELECT COUNT(*) AS total FROM provider_review_summaries',
  );

  return {
    page: safePage,
    limit: safeLimit,
    total: Number(countRows[0]?.total ?? 0),
    items,
  };
}

async function runJobInternal(
  providerId: string,
  options: { mode: 'create' | 'update'; force?: boolean },
): Promise<SummaryJobResult> {
  const provider = await getProvider(providerId);
  const reviews = await getReviewInputs(providerId);
  if (reviews.length === 0) {
    return { status: 'no_reviews' };
  }

  const currentHash = computeReviewsHash(reviews);
  const cached = await getCachedSummary(providerId);

  if (options.mode === 'create' && cached) {
    return { status: 'skipped', data: presentSummaryRow(cached) };
  }
  if (
    options.mode === 'update'
    && cached
    && cached.reviews_hash === currentHash
    && !options.force
  ) {
    return { status: 'skipped', data: presentSummaryRow(cached) };
  }
  if (!isAnyReviewSummarizerConfigured()) {
    throw sbmsError(
      'AI review summaries are not configured yet',
      503,
      'AI_NOT_CONFIGURED',
    );
  }

  const routed = await summarizeProviderReviews(
    providerId,
    provider.display_name,
    reviews,
  );

  await dataSource.query(
    `INSERT INTO provider_review_summaries
       (provider_id, reviews_hash, review_count, summary_text, model_used,
        summary_source, fallback_used)
     VALUES (?, ?, ?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE
       reviews_hash = VALUES(reviews_hash),
       review_count = VALUES(review_count),
       summary_text = VALUES(summary_text),
       model_used = VALUES(model_used),
       summary_source = VALUES(summary_source),
       fallback_used = VALUES(fallback_used),
       updated_at = CURRENT_TIMESTAMP(3)`,
    [
      providerId,
      currentHash,
      reviews.length,
      routed.summary,
      routed.modelVersion,
      routed.source,
      routed.fallbackUsed ? 1 : 0,
    ],
  );

  const saved = await getCachedSummary(providerId);
  return {
    status: cached ? 'updated' : 'created',
    data: saved ? presentSummaryRow(saved) : undefined,
  };
}

export async function runSummaryJob(
  providerId: string,
  options: { mode: 'create' | 'update'; force?: boolean },
): Promise<SummaryJobResult> {
  const existing = inFlightJobs.get(providerId);
  if (existing) {
    const result = await existing;
    return result.status === 'no_reviews'
      ? result
      : { status: 'skipped', data: result.data };
  }

  const job = runJobInternal(providerId, options);
  inFlightJobs.set(providerId, job);
  try {
    return await job;
  } finally {
    inFlightJobs.delete(providerId);
  }
}

export interface BatchSummaryReport {
  total: number;
  succeeded: Array<{
    providerId: string;
    status: SummaryJobResult['status'];
    summary?: SummaryRow;
    source?: SummarySource;
    fallbackUsed?: boolean;
    modelVersion?: string;
  }>;
  failed: Array<{ providerId: string; error: string }>;
}

export async function runBatchSummaryJobs(
  targetIds: string[] | 'ALL',
  options: { mode: 'create' | 'update'; force?: boolean; concurrency?: number },
): Promise<BatchSummaryReport> {
  let ids: string[];
  if (targetIds === 'ALL') {
    const rows = await dataSource.query(
      'SELECT id FROM provider_profiles ORDER BY created_at ASC',
    );
    ids = (rows as Array<{ id: string }>).map((row) => row.id);
  } else {
    ids = [...new Set(targetIds.map(String).filter(Boolean))];
  }

  const concurrency = Math.min(Math.max(1, Number(options.concurrency ?? 3)), 5);
  const succeeded: BatchSummaryReport['succeeded'] = [];
  const failed: BatchSummaryReport['failed'] = [];

  for (let index = 0; index < ids.length; index += concurrency) {
    const chunk = ids.slice(index, index + concurrency);
    const settled = await Promise.allSettled(
      chunk.map((providerId) => runSummaryJob(providerId, {
        mode: options.mode,
        force: options.force,
      })),
    );

    settled.forEach((result, offset) => {
      const providerId = chunk[offset];
      if (result.status === 'fulfilled') {
        succeeded.push({
          providerId,
          status: result.value.status,
          summary: result.value.data,
          source: result.value.data?.source,
          fallbackUsed: result.value.data?.fallbackUsed,
          modelVersion: result.value.data?.modelVersion,
        });
      } else {
        failed.push({
          providerId,
          error: result.reason instanceof Error ? result.reason.message : 'Unknown error',
        });
      }
    });
  }

  return { total: ids.length, succeeded, failed };
}
