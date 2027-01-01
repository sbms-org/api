import { config } from '../src/configurations/env.config';
import { isSbmsError } from '../src/utils/sbms-errors';
import {
  getAiModelCircuitState,
  isAiModelConfigured,
  resetAiModelState,
} from '../src/services/sbms/aiModelSummarizer.service';
import {
  isAnyReviewSummarizerConfigured,
  summarizeProviderReviews,
} from '../src/services/sbms/reviewSummarizerRouter.service';
import { ReviewInput } from '../src/services/sbms/reviewSummarizer.service';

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

type FetchHandler = (url: string, init?: RequestInit) => Promise<Response> | Response;

function mockFetch(handler: FetchHandler) {
  const fn = jest.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string'
      ? input
      : input instanceof URL
        ? input.toString()
        : input.url;
    return handler(url, init);
  });
  global.fetch = fn as unknown as typeof fetch;
  return fn;
}

function configureAiModel(overrides: Partial<typeof config.ai> = {}): void {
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

function healthOk() {
  return jsonResponse({
    status: 'ok',
    ready: true,
    modelVersion: 'sbrev-hybrid-v1',
    backend: 'seq2seq',
  });
}

function aiModelOk(summary = '• Very professional and punctual.') {
  return jsonResponse({
    summary,
    modelVersion: 'sbrev-hybrid-v1',
    source: 'ai_model',
    reviewCount: reviews.length,
    bullets: 1,
    grounded: true,
    latencyMs: 4.2,
  });
}

function cloudflareOk(summary = '• Cloudflare fallback summary.') {
  return jsonResponse({ success: true, result: { response: summary } });
}

beforeEach(() => {
  resetAiModelState();
  configureAiModel();
});

afterEach(() => {
  resetAiModelState();
  Object.assign(config.ai, originalAi);
});

afterAll(() => {
  global.fetch = originalFetch;
});

describe('review summarizer routing', () => {
  it('uses ai_model when healthy and does not call Cloudflare', async () => {
    const fetchMock = mockFetch((url, init) => {
      if (url.endsWith('/health')) return healthOk();
      if (url.endsWith('/summarize')) {
        expect(init?.method).toBe('POST');
        expect((init?.headers as Record<string, string>).Authorization).toBe(
          'Bearer ai-secret',
        );
        const body = JSON.parse(String(init?.body));
        expect(body).toMatchObject({
          providerId: 'provider-1',
          providerName: 'Demo Provider',
          maxReviews: 40,
          maxChars: 3000,
          maxBullets: 4,
        });
        expect(body.reviews).toEqual([
          { id: 'r1', rating: 5, comment: 'Very professional and punctual.' },
          { id: 'r2', rating: 2, comment: 'The tap still drips.' },
        ]);
        return aiModelOk();
      }
      throw new Error(`Unexpected URL ${url}`);
    });

    const result = await summarizeProviderReviews('provider-1', 'Demo Provider', reviews);

    expect(result).toEqual({
      summary: '• Very professional and punctual.',
      source: 'ai_model',
      fallbackUsed: false,
      modelVersion: 'sbrev-hybrid-v1',
      providerId: 'provider-1',
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[0][0]).toBe('http://ai-model.test/health');
    expect(fetchMock.mock.calls[1][0]).toBe('http://ai-model.test/summarize');
  });

  it('caches the health check for AI_MODEL_HEALTH_TTL_MS', async () => {
    let now = 1_000_000;
    jest.spyOn(Date, 'now').mockImplementation(() => now);
    configureAiModel({ aiModelHealthTtlMs: 30000 });

    const fetchMock = mockFetch((url) => {
      if (url.endsWith('/health')) return healthOk();
      if (url.endsWith('/summarize')) return aiModelOk();
      throw new Error(`Unexpected URL ${url}`);
    });

    await summarizeProviderReviews('provider-1', 'Demo', reviews);
    await summarizeProviderReviews('provider-1', 'Demo', reviews);
    expect(fetchMock.mock.calls.filter(([url]) => String(url).endsWith('/health'))).toHaveLength(1);
    expect(fetchMock.mock.calls.filter(([url]) => String(url).endsWith('/summarize'))).toHaveLength(2);

    now += 30001;
    await summarizeProviderReviews('provider-1', 'Demo', reviews);
    expect(fetchMock.mock.calls.filter(([url]) => String(url).endsWith('/health'))).toHaveLength(2);
  });

  it('falls back to Cloudflare when ai_model health is unhealthy', async () => {
    const fetchMock = mockFetch((url, init) => {
      if (url.endsWith('/health')) {
        return jsonResponse({ status: 'error', ready: false }, 503);
      }
      if (url.includes('api.cloudflare.com')) {
        expect(url).toContain('/accounts/cf-account/ai/run/@cf/meta/llama-3.2-3b-instruct');
        expect((init?.headers as Record<string, string>).Authorization).toBe('Bearer cf-token');
        const body = JSON.parse(String(init?.body));
        expect(body.messages.some((m: { content: string }) => m.content.includes('drips'))).toBe(true);
        return cloudflareOk();
      }
      throw new Error(`Unexpected URL ${url}`);
    });

    const result = await summarizeProviderReviews('provider-1', 'Demo', reviews);

    expect(result).toEqual({
      summary: '• Cloudflare fallback summary.',
      source: 'workers_ai',
      fallbackUsed: true,
      modelVersion: '@cf/meta/llama-3.2-3b-instruct',
      providerId: 'provider-1',
    });
    expect(fetchMock.mock.calls.some(([url]) => String(url).endsWith('/summarize'))).toBe(false);
  });

  it('falls back to Cloudflare on a strict inference timeout', async () => {
    configureAiModel({ aiModelTimeoutMs: 50 });
    const fetchMock = mockFetch((url, init) => {
      if (url.endsWith('/health')) return healthOk();
      if (url.endsWith('/summarize')) {
        return new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            const error = new Error('aborted');
            error.name = 'AbortError';
            reject(error);
          });
        });
      }
      if (url.includes('api.cloudflare.com')) {
        return cloudflareOk('• Timeout fallback summary.');
      }
      throw new Error(`Unexpected URL ${url}`);
    });

    const started = Date.now();
    const result = await summarizeProviderReviews('provider-1', 'Demo', reviews);
    const elapsed = Date.now() - started;

    expect(result.source).toBe('workers_ai');
    expect(result.fallbackUsed).toBe(true);
    expect(result.summary).toBe('• Timeout fallback summary.');
    expect(elapsed).toBeLessThan(1500);
    expect(fetchMock.mock.calls.some(([url]) => String(url).includes('api.cloudflare.com'))).toBe(true);
  });

  it.each([
    ['non-2xx', () => new Response('upstream error', { status: 500 })],
    ['validation error', () => jsonResponse({ error: { code: 'VALIDATION_FAILED' } }, 422)],
    ['missing summary', () => jsonResponse({ modelVersion: 'v1' })],
    ['empty summary', () => jsonResponse({ summary: '   ', modelVersion: 'v1' })],
    ['missing modelVersion', () => jsonResponse({ summary: '• Something.' })],
    ['ungrounded summary', () => jsonResponse({ summary: '• Invented claim.', modelVersion: 'v1', grounded: false })],
    ['malformed JSON', () => new Response('not json', { status: 200 })],
  ])('falls back to Cloudflare on ai_model %s', async (_label, summarizeResponse) => {
    mockFetch((url) => {
      if (url.endsWith('/health')) return healthOk();
      if (url.endsWith('/summarize')) return summarizeResponse();
      if (url.includes('api.cloudflare.com')) return cloudflareOk('• Fallback after bad payload.');
      throw new Error(`Unexpected URL ${url}`);
    });

    const result = await summarizeProviderReviews('provider-1', 'Demo', reviews);
    expect(result.source).toBe('workers_ai');
    expect(result.fallbackUsed).toBe(true);
    expect(result.summary).toBe('• Fallback after bad payload.');
  });

  it('returns a structured error when both providers fail', async () => {
    mockFetch((url) => {
      if (url.endsWith('/health')) return healthOk();
      if (url.endsWith('/summarize')) return new Response('boom', { status: 500 });
      if (url.includes('api.cloudflare.com')) return new Response('cf down', { status: 500 });
      throw new Error(`Unexpected URL ${url}`);
    });

    let caught: unknown;
    try {
      await summarizeProviderReviews('provider-1', 'Demo', reviews);
    } catch (error) {
      caught = error;
    }

    expect(isSbmsError(caught)).toBe(true);
    if (!isSbmsError(caught)) return;
    expect(caught.status).toBe(503);
    expect(caught.errorCode).toBe('AI_UNAVAILABLE');
    expect(caught.message).toBe('AI summarization is temporarily unavailable');
    const details = caught.details as {
      attempts: Array<{ provider: string; code: string; message: string }>;
      aiModelConfigured: boolean;
      workersAiConfigured: boolean;
    };
    expect(details.aiModelConfigured).toBe(true);
    expect(details.workersAiConfigured).toBe(true);
    expect(details.attempts).toEqual([
      expect.objectContaining({ provider: 'ai_model', code: 'AI_MODEL_UNAVAILABLE' }),
      expect.objectContaining({ provider: 'workers_ai', code: 'AI_UNAVAILABLE' }),
    ]);
  });

  it('opens a cooldown circuit after repeated failures and recovers after it expires', async () => {
    let now = 2_000_000;
    jest.spyOn(Date, 'now').mockImplementation(() => now);
    configureAiModel({
      aiModelFailureThreshold: 2,
      aiModelCooldownMs: 5000,
      aiModelHealthTtlMs: 30000,
    });

    let healthy = false;
    let aiModelSummary = '• Recovered ai_model summary.';
    const fetchMock = mockFetch((url) => {
      if (url.endsWith('/health')) {
        return healthy
          ? healthOk()
          : jsonResponse({ status: 'error', ready: false }, 503);
      }
      if (url.endsWith('/summarize')) return aiModelOk(aiModelSummary);
      if (url.includes('api.cloudflare.com')) return cloudflareOk('• CF during outage.');
      throw new Error(`Unexpected URL ${url}`);
    });

    const first = await summarizeProviderReviews('provider-1', 'Demo', reviews);
    expect(first.source).toBe('workers_ai');
    expect(getAiModelCircuitState().consecutiveFailures).toBe(1);
    expect(
      fetchMock.mock.calls.filter(([url]) => String(url).endsWith('/health')),
    ).toHaveLength(1);

    const second = await summarizeProviderReviews('provider-1', 'Demo', reviews);
    expect(second.source).toBe('workers_ai');
    expect(getAiModelCircuitState().consecutiveFailures).toBe(2);
    expect(getAiModelCircuitState().cooldownUntil).toBe(now + 5000);
    // Cached unhealthy result + no new health request before the breaker opens.
    expect(
      fetchMock.mock.calls.filter(([url]) => String(url).endsWith('/health')),
    ).toHaveLength(1);

    const duringCooldown = await summarizeProviderReviews('provider-1', 'Demo', reviews);
    expect(duringCooldown.source).toBe('workers_ai');
    expect(
      fetchMock.mock.calls.filter(([url]) => String(url).endsWith('/health')),
    ).toHaveLength(1);
    expect(
      fetchMock.mock.calls.filter(([url]) => String(url).endsWith('/summarize')),
    ).toHaveLength(0);

    healthy = true;
    now += 5001;
    const recovered = await summarizeProviderReviews('provider-1', 'Demo', reviews);
    expect(recovered.source).toBe('ai_model');
    expect(recovered.fallbackUsed).toBe(false);
    expect(recovered.summary).toBe(aiModelSummary);
    expect(getAiModelCircuitState()).toEqual({
      consecutiveFailures: 0,
      cooldownUntil: 0,
      healthCached: true,
    });
    expect(
      fetchMock.mock.calls.filter(([url]) => String(url).endsWith('/summarize')),
    ).toHaveLength(1);
  });

  it('uses Cloudflare only when ai_model is unconfigured or disabled', async () => {
    configureAiModel({ aiModelUrl: '' });
    expect(isAiModelConfigured()).toBe(false);
    expect(isAnyReviewSummarizerConfigured()).toBe(true);

    mockFetch((url) => {
      if (url.includes('api.cloudflare.com')) return cloudflareOk('• CF only.');
      throw new Error(`Unexpected URL ${url}`);
    });
    const result = await summarizeProviderReviews('provider-1', 'Demo', reviews);
    expect(result.source).toBe('workers_ai');
    expect(result.fallbackUsed).toBe(false);
    expect(result.summary).toBe('• CF only.');

    configureAiModel({ aiModelEnabled: false });
    expect(isAiModelConfigured()).toBe(false);
    resetAiModelState();
  });

  it('throws structured AI_NOT_CONFIGURED when neither provider is configured', async () => {
    configureAiModel({ aiModelUrl: '', cfAccountId: '', cfApiToken: '' });
    expect(isAnyReviewSummarizerConfigured()).toBe(false);

    await expect(
      summarizeProviderReviews('provider-1', 'Demo', reviews),
    ).rejects.toMatchObject({
      status: 503,
      errorCode: 'AI_NOT_CONFIGURED',
      details: {
        attempts: [],
        aiModelConfigured: false,
        workersAiConfigured: false,
      },
    });
  });

  it('reports the Cloudflare attempt when ai_model fails and Cloudflare is not configured', async () => {
    configureAiModel({ cfAccountId: '', cfApiToken: '' });
    mockFetch((url) => {
      if (url.endsWith('/health')) return healthOk();
      if (url.endsWith('/summarize')) return new Response('boom', { status: 500 });
      throw new Error(`Unexpected URL ${url}`);
    });

    let caught: unknown;
    try {
      await summarizeProviderReviews('provider-1', 'Demo', reviews);
    } catch (error) {
      caught = error;
    }
    expect(isSbmsError(caught)).toBe(true);
    if (!isSbmsError(caught)) return;
    expect(caught.errorCode).toBe('AI_UNAVAILABLE');
    const details = caught.details as { attempts: Array<{ provider: string; code: string }> };
    expect(details.attempts).toEqual([
      expect.objectContaining({ provider: 'ai_model', code: 'AI_MODEL_UNAVAILABLE' }),
      expect.objectContaining({ provider: 'workers_ai', code: 'AI_NOT_CONFIGURED' }),
    ]);
  });
});
