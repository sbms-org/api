/**
 * src/services/sbms/aiModelSummarizer.service.ts
 *
 * Client for the self-hosted `ai_model/` review summarizer.
 *
 * Calls are bounded by AI_MODEL_TIMEOUT_MS, health is probed via a cached
 * GET /health (TTL AI_MODEL_HEALTH_TTL_MS), and repeated failures open a
 * cooldown circuit (AI_MODEL_FAILURE_THRESHOLD / AI_MODEL_COOLDOWN_MS).
 * Every failure is surfaced as an SbmsError so the router can fall back to
 * Cloudflare Workers AI without mixing provider-specific logic here.
 */

import { config } from '../../configurations/env.config';
import logger from '../../configurations/logger';
import { sbmsError } from '../../utils/sbms-errors';
import { ReviewInput } from './reviewSummarizer.service';

export const AI_MODEL_SOURCE = 'ai_model' as const;

export interface AiModelSummaryResponse {
  summary: string;
  modelVersion: string;
  source: typeof AI_MODEL_SOURCE;
  providerId: string;
  reviewCount: number;
  bullets: number;
  grounded: boolean;
  latencyMs?: number;
}

interface HealthCacheEntry {
  url: string;
  healthy: boolean;
  checkedAt: number;
  code?: string;
  reason?: string;
}

export interface AiModelHealthResult {
  healthy: boolean;
  cached: boolean;
  code?: string;
  reason?: string;
}

let healthCache: HealthCacheEntry | null = null;
let consecutiveFailures = 0;
let cooldownUntil = 0;

function configuredUrl(): string {
  return String(config.ai.aiModelUrl || '').trim().replace(/\/+$/, '');
}

function healthTtlMs(): number {
  return Math.max(0, Number(config.ai.aiModelHealthTtlMs) || 0);
}

function inferenceTimeoutMs(): number {
  return Math.max(50, Number(config.ai.aiModelTimeoutMs) || 12000);
}

function failureThreshold(): number {
  return Math.max(1, Number(config.ai.aiModelFailureThreshold) || 3);
}

function cooldownMs(): number {
  return Math.max(1000, Number(config.ai.aiModelCooldownMs) || 60000);
}

export function isAiModelConfigured(): boolean {
  return Boolean(config.ai.aiModelEnabled && configuredUrl());
}

/** @internal test helper */
export function resetAiModelState(): void {
  healthCache = null;
  consecutiveFailures = 0;
  cooldownUntil = 0;
}

/** @internal operational/test snapshot */
export function getAiModelCircuitState(): {
  consecutiveFailures: number;
  cooldownUntil: number;
  healthCached: boolean;
} {
  return {
    consecutiveFailures,
    cooldownUntil,
    healthCached: Boolean(healthCache),
  };
}

export function isAiModelInCooldown(now: number = Date.now()): boolean {
  return now < cooldownUntil;
}

export function recordAiModelFailure(now: number = Date.now()): void {
  consecutiveFailures += 1;
  if (consecutiveFailures >= failureThreshold()) {
    cooldownUntil = now + cooldownMs();
    // Force a fresh health probe once the cooldown expires instead of trusting
    // an unhealthy health result cached before the cooldown.
    healthCache = null;
  }
}

export function recordAiModelSuccess(): void {
  consecutiveFailures = 0;
  cooldownUntil = 0;
}

/**
 * Cached GET /health probe. Does not itself record circuit-breaker failures;
 * the router records one failure per failed attempt (health or inference).
 */
export async function checkAiModelHealth(
  options: { force?: boolean; now?: number } = {},
): Promise<AiModelHealthResult> {
  const url = configuredUrl();
  if (!url) {
    return {
      healthy: false,
      cached: false,
      code: 'AI_MODEL_NOT_CONFIGURED',
      reason: 'AI model service is not configured',
    };
  }

  const now = options.now ?? Date.now();
  if (
    !options.force
    && healthCache
    && healthCache.url === url
    && now - healthCache.checkedAt < healthTtlMs()
  ) {
    return {
      healthy: healthCache.healthy,
      cached: true,
      code: healthCache.code,
      reason: healthCache.reason,
    };
  }

  const timeout = Math.max(50, Math.min(inferenceTimeoutMs(), 3000));
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);

  try {
    const response = await fetch(`${url}/health`, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });

    let payload: { ready?: unknown; status?: unknown } | null = null;
    try {
      payload = (await response.json()) as { ready?: unknown; status?: unknown };
    } catch {
      payload = null;
    }

    const healthy = response.ok && payload?.ready === true;
    const result: HealthCacheEntry = healthy
      ? { url, healthy: true, checkedAt: Date.now() }
      : {
          url,
          healthy: false,
          checkedAt: Date.now(),
          code: response.ok ? 'AI_MODEL_NOT_READY' : 'AI_MODEL_UNHEALTHY',
          reason: response.ok
            ? 'AI model service reported it is not ready'
            : `AI model health check returned ${response.status}`,
        };
    healthCache = result;
    if (!healthy) {
      logger.warn('AI model health check failed', {
        status: response.status,
        code: result.code,
      });
    }
    return {
      healthy: result.healthy,
      cached: false,
      code: result.code,
      reason: result.reason,
    };
  } catch (error) {
    const aborted =
      (error as { name?: string }).name === 'AbortError' || controller.signal.aborted;
    const result: HealthCacheEntry = {
      url,
      healthy: false,
      checkedAt: Date.now(),
      code: aborted ? 'AI_MODEL_HEALTH_TIMEOUT' : 'AI_MODEL_UNREACHABLE',
      reason: aborted
        ? 'AI model health check timed out'
        : 'AI model service is unreachable',
    };
    healthCache = result;
    logger.warn('AI model health check failed', {
      code: result.code,
      error: error instanceof Error ? error.message : String(error),
    });
    return {
      healthy: false,
      cached: false,
      code: result.code,
      reason: result.reason,
    };
  } finally {
    clearTimeout(timer);
  }
}

const MAX_SUMMARY_CHARS = 4000;

function parseAiModelPayload(raw: unknown): {
  summary: string;
  modelVersion: string;
  reviewCount: number;
  bullets: number;
  grounded: boolean;
  latencyMs?: number;
} {
  if (!raw || typeof raw !== 'object') {
    throw sbmsError('AI model returned a malformed payload', 502, 'AI_MODEL_MALFORMED_PAYLOAD');
  }
  const payload = raw as Record<string, unknown>;
  const summary = typeof payload.summary === 'string' ? payload.summary.trim() : '';
  const modelVersion =
    typeof payload.modelVersion === 'string' ? payload.modelVersion.trim() : '';

  if (!summary || summary.length > MAX_SUMMARY_CHARS || !modelVersion) {
    throw sbmsError('AI model returned a malformed payload', 502, 'AI_MODEL_MALFORMED_PAYLOAD');
  }
  if (payload.grounded === false) {
    throw sbmsError('AI model summary failed grounding validation', 502, 'AI_MODEL_UNGROUNDED');
  }
  if (payload.grounded !== undefined && typeof payload.grounded !== 'boolean') {
    throw sbmsError('AI model returned a malformed payload', 502, 'AI_MODEL_MALFORMED_PAYLOAD');
  }

  return {
    summary,
    modelVersion,
    reviewCount:
      typeof payload.reviewCount === 'number' && Number.isFinite(payload.reviewCount)
        ? payload.reviewCount
        : 0,
    bullets:
      typeof payload.bullets === 'number' && Number.isFinite(payload.bullets)
        ? payload.bullets
        : summary.split('\n').filter((line) => line.trim()).length,
    grounded: payload.grounded !== false,
    latencyMs:
      typeof payload.latencyMs === 'number' && Number.isFinite(payload.latencyMs)
        ? payload.latencyMs
        : undefined,
  };
}

/**
 * POST /summarize with strict timeout and payload validation. Throws an
 * SbmsError on every failure so the router can record the attempt and fall
 * back to Cloudflare Workers AI.
 */
export async function summarizeReviewsWithAiModel(
  providerId: string,
  providerName: string,
  reviews: ReviewInput[],
): Promise<AiModelSummaryResponse> {
  const url = configuredUrl();
  if (!url) {
    throw sbmsError('AI model service is not configured', 503, 'AI_MODEL_NOT_CONFIGURED');
  }

  const maxReviews = Math.max(1, Number(config.ai.maxReviews) || 40);
  const maxChars = Math.max(500, Number(config.ai.maxReviewChars) || 3000);
  const payload = {
    providerId,
    providerName,
    reviews: reviews.slice(0, maxReviews).map((review) => ({
      id: String(review.id),
      rating: review.rating,
      comment: (review.comment ?? '').trim(),
    })),
    maxReviews,
    maxChars,
    maxBullets: 4,
  };

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Accept: 'application/json',
  };
  const apiKey = String(config.ai.aiModelApiKey || '').trim();
  if (apiKey) headers.Authorization = `Bearer ${apiKey}`;

  const timeout = inferenceTimeoutMs();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);

  let response: Response;
  try {
    response = await fetch(`${url}/summarize`, {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
  } catch (error) {
    const aborted =
      (error as { name?: string }).name === 'AbortError' || controller.signal.aborted;
    if (aborted) {
      throw sbmsError('AI model summarization timed out', 504, 'AI_MODEL_TIMEOUT');
    }
    logger.warn('AI model request failed', {
      error: error instanceof Error ? error.message : String(error),
    });
    throw sbmsError('AI model service is unreachable', 503, 'AI_MODEL_UNREACHABLE');
  } finally {
    clearTimeout(timer);
  }

  if (!response.ok) {
    const body = await response.text().catch(() => '');
    logger.warn(`AI model returned ${response.status}`, {
      status: response.status,
      body: body.slice(0, 300),
    });
    if (response.status === 401 || response.status === 403) {
      throw sbmsError('AI model authorization failed', 503, 'AI_MODEL_AUTH_FAILED');
    }
    if (response.status === 404 || response.status === 405) {
      throw sbmsError('AI model endpoint is not available', 502, 'AI_MODEL_ENDPOINT_INVALID');
    }
    if (response.status === 400 || response.status === 413 || response.status === 422) {
      throw sbmsError('AI model rejected the review payload', 422, 'AI_MODEL_VALIDATION_FAILED');
    }
    if (response.status === 429) {
      throw sbmsError('AI model rate limit reached', 429, 'AI_MODEL_RATE_LIMITED');
    }
    throw sbmsError('AI model summarization is temporarily unavailable', 502, 'AI_MODEL_UNAVAILABLE');
  }

  let raw: unknown;
  try {
    raw = await response.json();
  } catch {
    throw sbmsError('AI model returned malformed JSON', 502, 'AI_MODEL_MALFORMED_PAYLOAD');
  }
  const parsed = parseAiModelPayload(raw);

  return {
    summary: parsed.summary,
    modelVersion: parsed.modelVersion,
    source: AI_MODEL_SOURCE,
    providerId,
    reviewCount: parsed.reviewCount,
    bullets: parsed.bullets,
    grounded: parsed.grounded,
    latencyMs: parsed.latencyMs,
  };
}
