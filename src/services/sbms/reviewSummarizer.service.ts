/**
 * src/services/sbms/reviewSummarizer.service.ts
 *
 * Cloudflare Workers AI client for provider review summaries.
 *
 * Workers AI is called over its REST API from Express — no separate service.
 * Input is bounded so a long review history stays fast and predictable
 * against the free daily neuron allowance.
 */

import crypto from 'crypto';
import { config } from '../../configurations/env.config';
import logger from '../../configurations/logger';
import { sbmsError } from '../../utils/sbms-errors';

export interface ReviewInput {
  id: string;
  rating: number;
  comment: string | null;
}

export interface ProviderSummaryResult {
  providerId: string;
  cached: boolean;
  reviewCount: number;
  summary: string;
}

export function isReviewSummarizerConfigured(): boolean {
  return Boolean(config.ai.cfAccountId && config.ai.cfApiToken);
}

/**
 * Stable SHA-256 of the full published review set. Ordering by id makes the
 * hash idempotent; rating and comment text are included so an edited review
 * invalidates the cache even when its id did not change.
 */
export function computeReviewsHash(reviews: ReviewInput[]): string {
  const normalized = [...reviews]
    .sort((a, b) => String(a.id).localeCompare(String(b.id)))
    .map((review) => `${review.id}:${review.rating}:${(review.comment ?? '').trim()}`)
    .join('\n---\n');

  return crypto.createHash('sha256').update(normalized).digest('hex');
}

function buildPrompt(providerName: string, reviews: ReviewInput[]): string {
  const maxReviews = Math.max(1, config.ai.maxReviews);
  const maxChars = Math.max(500, config.ai.maxReviewChars);
  const lines: string[] = [];

  for (const review of reviews.slice(0, maxReviews)) {
    const comment = (review.comment ?? '').trim();
    const line = comment
      ? `- ${review.rating}/5: ${comment}`
      : `- ${review.rating}/5 (no written comment)`;
    const nextLength = lines.reduce((sum, item) => sum + item.length, 0) + line.length;
    if (lines.length > 0 && nextLength > maxChars) break;
    lines.push(line);
  }

  return [
    `Provider: ${providerName || 'Service provider'}`,
    `Published reviews: ${reviews.length}`,
    '',
    'Reviews:',
    ...lines,
  ].join('\n');
}

export async function summarizeReviewsWithCloudflare(
  providerName: string,
  reviews: ReviewInput[],
  model: string = config.ai.cfModel,
): Promise<string> {
  const { cfAccountId, cfApiToken, timeoutMs } = config.ai;
  if (!cfAccountId || !cfApiToken) {
    throw sbmsError(
      'AI review summaries are not configured yet',
      503,
      'AI_NOT_CONFIGURED',
    );
  }

  const endpoint =
    `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(cfAccountId)}` +
    `/ai/run/${model}`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), Math.max(5000, timeoutMs));

  let response: Response;
  try {
    response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${cfApiToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        max_tokens: 260,
        temperature: 0.2,
        messages: [
          {
            role: 'system',
            content:
              'You summarize customer reviews for a service provider on ServiceBook. ' +
              'Write 3 to 4 concise bullet points covering overall sentiment, recurring ' +
              'strengths, and common complaints. Rely only on the provided reviews, never ' +
              'invent facts, and do not address the provider directly. Return plain text; ' +
              'start each bullet with "• ".',
          },
          {
            role: 'user',
            content: buildPrompt(providerName, reviews),
          },
        ],
      }),
      signal: controller.signal,
    });
  } catch (error) {
    if ((error as { name?: string }).name === 'AbortError') {
      throw sbmsError('AI summarization timed out. Please try again.', 504, 'AI_TIMEOUT');
    }
    logger.warn('Cloudflare Workers AI request failed', error);
    throw sbmsError('AI summarization is temporarily unavailable', 503, 'AI_UNAVAILABLE');
  } finally {
    clearTimeout(timer);
  }

  if (!response.ok) {
    const body = await response.text().catch(() => '');
    logger.warn(`Cloudflare Workers AI returned ${response.status}`, {
      status: response.status,
      body: body.slice(0, 500),
    });

    if (response.status === 429) {
      throw sbmsError(
        'The AI daily quota has been reached. Please try again after 00:00 UTC.',
        429,
        'AI_QUOTA_EXCEEDED',
      );
    }
    if (response.status === 401 || response.status === 403) {
      throw sbmsError(
        'AI summarization is not authorised. Check the Cloudflare token.',
        503,
        'AI_AUTH_FAILED',
      );
    }
    throw sbmsError('AI summarization is temporarily unavailable', 502, 'AI_UNAVAILABLE');
  }

  const payload = (await response.json()) as {
    result?: { response?: string };
    success?: boolean;
  };
  const summary = (payload.result?.response ?? '').trim();
  if (!summary) {
    throw sbmsError('AI returned an empty summary. Please try again.', 502, 'AI_EMPTY_RESPONSE');
  }

  return summary;
}
