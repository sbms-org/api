jest.mock('../src/configurations/db.config', () => ({
  dataSource: { query: jest.fn() },
}));

import { config } from '../src/configurations/env.config';
import { dataSource } from '../src/configurations/db.config';
import { resetAiModelState } from '../src/services/sbms/aiModelSummarizer.service';
import { ReviewInput, computeReviewsHash } from '../src/services/sbms/reviewSummarizer.service';
import {
  getProviderReviewSummary,
  listProviderReviewSummaries,
  runSummaryJob,
} from '../src/services/sbms/reviewSummaries.service';

const queryMock = dataSource.query as unknown as jest.Mock;
const originalAi = { ...config.ai };
const originalFetch = global.fetch;

const reviews: ReviewInput[] = [
  { id: 'r1', rating: 5, comment: 'Very professional and punctual.' },
  { id: 'r2', rating: 2, comment: 'The tap still drips.' },
];

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

interface SavedRow {
  provider_id: string;
  reviews_hash: string;
  review_count: number;
  summary_text: string;
  model_used: string;
  summary_source: string;
  fallback_used: number;
  created_at: string;
  updated_at: string;
}

function setupQueries(options: { existing?: SavedRow | null; pii?: boolean } = {}) {
  let savedRow: SavedRow | null = options.existing ?? null;
  const insertCalls: Array<{ sql: string; params: unknown[] }> = [];

  queryMock.mockImplementation(async (sql: string, params: unknown[] = []) => {
    if (sql.includes('FROM provider_profiles pp WHERE pp.id = ?')) {
      return [{ id: 'provider-1', user_id: 'user-1', display_name: 'Demo Provider' }];
    }
    if (sql.includes('SELECT id FROM provider_profiles')) {
      return [{ id: 'provider-1' }];
    }
    if (sql.includes('FROM reviews r') && sql.includes('JOIN provider_profiles')) {
      return reviews;
    }
    if (sql.includes('INSERT INTO provider_review_summaries')) {
      insertCalls.push({ sql, params });
      const [
        providerId,
        reviewsHash,
        reviewCount,
        summaryText,
        modelUsed,
        summarySource,
        fallbackUsed,
      ] = params as [
        string,
        string,
        number,
        string,
        string,
        string,
        number,
      ];
      savedRow = {
        provider_id: providerId,
        reviews_hash: reviewsHash,
        review_count: reviewCount,
        summary_text: summaryText,
        model_used: modelUsed,
        summary_source: summarySource,
        fallback_used: fallbackUsed,
        created_at: '2026-01-01T00:00:00.000Z',
        updated_at: '2026-01-01T00:00:00.000Z',
      };
      return { affectedRows: 1 };
    }
    if (sql.includes('FROM provider_review_summaries WHERE provider_id = ?')) {
      return savedRow ? [savedRow] : [];
    }
    if (sql.includes('FROM provider_review_summaries s')) {
      return savedRow ? [{
        ...savedRow,
        display_name: 'Demo Provider',
        avg_rating: '4.0',
      }] : [];
    }
    if (sql.includes('SELECT COUNT(*) AS total FROM provider_review_summaries')) {
      return [{ total: savedRow ? 1 : 0 }];
    }
    throw new Error(`Unexpected SQL: ${sql}`);
  });

  return { getSaved: () => savedRow, insertCalls };
}

function configure(overrides: Partial<typeof config.ai> = {}): void {
  Object.assign(config.ai, {
    cfAccountId: 'cf-account',
    cfApiToken: 'cf-token',
    cfModel: '@cf/meta/llama-3.2-3b-instruct',
    timeoutMs: 25000,
    maxReviews: 40,
    maxReviewChars: 3000,
    aiModelEnabled: true,
    aiModelUrl: 'http://ai-model.test',
    aiModelApiKey: 'ai-secret',
    aiModelTimeoutMs: 1000,
    aiModelHealthTtlMs: 30000,
    aiModelFailureThreshold: 3,
    aiModelCooldownMs: 60000,
    ...overrides,
  });
}

beforeEach(() => {
  resetAiModelState();
  configure();
  queryMock.mockReset();
});

afterEach(() => {
  resetAiModelState();
  Object.assign(config.ai, originalAi);
});

afterAll(() => {
  global.fetch = originalFetch;
});

describe('review summary persistence with routed metadata', () => {
  it('stores ai_model source/fallback metadata and returns mapped fields', async () => {
    const aiSummary = '• Very professional and punctual.';
    global.fetch = jest.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith('/health')) {
        return jsonResponse({ status: 'ok', ready: true, modelVersion: 'sbrev-hybrid-v1' });
      }
      if (url.endsWith('/summarize')) {
        return jsonResponse({
          summary: aiSummary,
          modelVersion: 'sbrev-hybrid-v1',
          source: 'ai_model',
          reviewCount: reviews.length,
          bullets: 1,
          grounded: true,
        });
      }
      throw new Error(`Unexpected URL ${url}`);
    }) as unknown as typeof fetch;
    const { getSaved, insertCalls } = setupQueries();

    const created = await runSummaryJob('provider-1', { mode: 'create' });

    expect(created.status).toBe('created');
    expect(created.data).toMatchObject({
      provider_id: 'provider-1',
      summary_text: aiSummary,
      model_used: 'sbrev-hybrid-v1',
      summary_source: 'ai_model',
      fallback_used: 0,
      source: 'ai_model',
      fallbackUsed: false,
      modelVersion: 'sbrev-hybrid-v1',
    });
    expect(getSaved()).toMatchObject({
      reviews_hash: computeReviewsHash(reviews),
      review_count: 2,
      model_used: 'sbrev-hybrid-v1',
      summary_source: 'ai_model',
      fallback_used: 0,
    });
    expect(insertCalls).toHaveLength(1);
    expect(insertCalls[0].sql).toContain('summary_source');
    expect(insertCalls[0].sql).toContain('fallback_used');
    expect(insertCalls[0].params).toEqual([
      'provider-1',
      computeReviewsHash(reviews),
      2,
      aiSummary,
      'sbrev-hybrid-v1',
      'ai_model',
      0,
    ]);

    // Second create skips inference and still returns mapped source fields.
    const skipped = await runSummaryJob('provider-1', { mode: 'create' });
    expect(skipped.status).toBe('skipped');
    expect(skipped.data).toMatchObject({
      source: 'ai_model',
      fallbackUsed: false,
      modelVersion: 'sbrev-hybrid-v1',
    });
    expect(global.fetch).toHaveBeenCalledTimes(2);

    const read = await getProviderReviewSummary('provider-1');
    expect(read).toMatchObject({
      source: 'ai_model',
      fallbackUsed: false,
      modelVersion: 'sbrev-hybrid-v1',
      is_stale: false,
      current_review_count: 2,
    });

    const listed = await listProviderReviewSummaries(1, 20);
    expect(listed.total).toBe(1);
    expect(listed.items[0]).toMatchObject({
      display_name: 'Demo Provider',
      source: 'ai_model',
      fallbackUsed: false,
      modelVersion: 'sbrev-hybrid-v1',
    });
  });

  it('stores workers_ai fallback metadata when ai_model fails', async () => {
    const cfSummary = '• Cloudflare fallback summary.';
    global.fetch = jest.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith('/health')) {
        return jsonResponse({ status: 'ok', ready: true, modelVersion: 'sbrev-hybrid-v1' });
      }
      if (url.endsWith('/summarize')) {
        return new Response('upstream error', { status: 500 });
      }
      if (url.includes('api.cloudflare.com')) {
        return jsonResponse({ success: true, result: { response: cfSummary } });
      }
      throw new Error(`Unexpected URL ${url}`);
    }) as unknown as typeof fetch;
    const { getSaved } = setupQueries();

    const result = await runSummaryJob('provider-1', { mode: 'create' });

    expect(result.status).toBe('created');
    expect(result.data).toMatchObject({
      summary_text: cfSummary,
      source: 'workers_ai',
      fallbackUsed: true,
      modelVersion: config.ai.cfModel,
      model_used: config.ai.cfModel,
      summary_source: 'workers_ai',
      fallback_used: 1,
    });
    expect(getSaved()).toMatchObject({
      summary_source: 'workers_ai',
      fallback_used: 1,
      model_used: config.ai.cfModel,
    });
  });

  it('preserves Cloudflare-only metadata when AI model is not configured', async () => {
    configure({ aiModelUrl: '' });
    const cfSummary = '• Cloudflare only summary.';
    global.fetch = jest.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('api.cloudflare.com')) {
        return jsonResponse({ success: true, result: { response: cfSummary } });
      }
      throw new Error(`Unexpected URL ${url}`);
    }) as unknown as typeof fetch;
    setupQueries();

    const result = await runSummaryJob('provider-1', { mode: 'create' });
    expect(result.status).toBe('created');
    expect(result.data).toMatchObject({
      source: 'workers_ai',
      fallbackUsed: false,
      modelVersion: config.ai.cfModel,
      summary_source: 'workers_ai',
      fallback_used: 0,
    });
  });

  it('throws AI_NOT_CONFIGURED when neither provider is configured', async () => {
    configure({ aiModelUrl: '', cfAccountId: '', cfApiToken: '' });
    setupQueries();
    await expect(
      runSummaryJob('provider-1', { mode: 'create' }),
    ).rejects.toMatchObject({
      status: 503,
      errorCode: 'AI_NOT_CONFIGURED',
    });
  });
});
