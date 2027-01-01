/**
 * src/services/sbms/reviewSummarizerRouter.service.ts
 *
 * Priority routing between the self-hosted `ai_model/` summarizer and the
 * preserved Cloudflare Workers AI summarizer.
 *
 * Order:
 *  1. ai_model (when AI_MODEL_ENABLED and AI_MODEL_URL are configured, its
 *     cached health probe is healthy, and the circuit breaker is closed)
 *  2. Cloudflare Workers AI fallback (existing implementation, unchanged)
 *  3. Structured 503 error with per-provider attempt details
 */

import { config } from '../../configurations/env.config';
import logger from '../../configurations/logger';
import { isSbmsError, sbmsError } from '../../utils/sbms-errors';
import {
  checkAiModelHealth,
  isAiModelConfigured,
  isAiModelInCooldown,
  recordAiModelFailure,
  recordAiModelSuccess,
  summarizeReviewsWithAiModel,
} from './aiModelSummarizer.service';
import {
  ReviewInput,
  isReviewSummarizerConfigured,
  summarizeReviewsWithCloudflare,
} from './reviewSummarizer.service';

export type SummarySource = 'ai_model' | 'workers_ai';

export interface RoutedSummaryResult {
  summary: string;
  source: SummarySource;
  fallbackUsed: boolean;
  modelVersion: string;
  providerId: string;
}

export interface SummarizerAttemptFailure {
  provider: 'ai_model' | 'workers_ai';
  code: string;
  message: string;
}

export function isAnyReviewSummarizerConfigured(): boolean {
  return isAiModelConfigured() || isReviewSummarizerConfigured();
}

function describeFailure(
  provider: SummarizerAttemptFailure['provider'],
  error: unknown,
): SummarizerAttemptFailure {
  if (isSbmsError(error)) {
    return { provider, code: error.errorCode, message: error.message };
  }
  return {
    provider,
    code: 'AI_PROVIDER_ERROR',
    message: provider === 'ai_model'
      ? 'AI model request failed'
      : 'Cloudflare Workers AI request failed',
  };
}

export async function summarizeProviderReviews(
  providerId: string,
  providerName: string,
  reviews: ReviewInput[],
): Promise<RoutedSummaryResult> {
  const aiConfigured = isAiModelConfigured();
  const cfConfigured = isReviewSummarizerConfigured();

  if (!aiConfigured && !cfConfigured) {
    throw sbmsError(
      'AI review summaries are not configured yet',
      503,
      'AI_NOT_CONFIGURED',
      {
        attempts: [],
        aiModelConfigured: false,
        workersAiConfigured: false,
      },
    );
  }

  const attempts: SummarizerAttemptFailure[] = [];

  if (aiConfigured) {
    try {
      if (isAiModelInCooldown()) {
        throw sbmsError(
          'AI model circuit breaker is cooling down',
          503,
          'AI_MODEL_COOLDOWN',
        );
      }
      const health = await checkAiModelHealth();
      if (!health.healthy) {
        throw sbmsError(
          health.reason ?? 'AI model service is unhealthy',
          503,
          health.code ?? 'AI_MODEL_UNHEALTHY',
        );
      }
      const result = await summarizeReviewsWithAiModel(providerId, providerName, reviews);
      recordAiModelSuccess();
      return {
        summary: result.summary,
        source: 'ai_model',
        fallbackUsed: false,
        modelVersion: result.modelVersion,
        providerId,
      };
    } catch (error) {
      const failure = describeFailure('ai_model', error);
      // A cooldown skip is not a new attempt; do not extend the cooldown.
      if (failure.code !== 'AI_MODEL_COOLDOWN') {
        recordAiModelFailure();
      }
      logger.warn('AI model summarization failed; trying fallback', {
        providerId,
        code: failure.code,
        message: failure.message,
      });
      attempts.push(failure);
    }
  } else {
    attempts.push({
      provider: 'ai_model',
      code: 'AI_MODEL_NOT_CONFIGURED',
      message: 'AI model service is not configured',
    });
  }

  if (cfConfigured) {
    try {
      const summary = await summarizeReviewsWithCloudflare(
        providerName,
        reviews,
        config.ai.cfModel,
      );
      return {
        summary,
        source: 'workers_ai',
        fallbackUsed: aiConfigured,
        modelVersion: config.ai.cfModel,
        providerId,
      };
    } catch (error) {
      const failure = describeFailure('workers_ai', error);
      logger.warn('Cloudflare Workers AI fallback failed', {
        providerId,
        code: failure.code,
        message: failure.message,
      });
      attempts.push(failure);
    }
  } else {
    attempts.push({
      provider: 'workers_ai',
      code: 'AI_NOT_CONFIGURED',
      message: 'Cloudflare Workers AI is not configured',
    });
  }

  throw sbmsError(
    'AI summarization is temporarily unavailable',
    503,
    'AI_UNAVAILABLE',
    {
      attempts,
      aiModelConfigured: aiConfigured,
      workersAiConfigured: cfConfigured,
    },
  );
}
