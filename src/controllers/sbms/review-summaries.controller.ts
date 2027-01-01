import { Request, Response, NextFunction } from 'express';
import {
  getProviderReviewSummary,
  listProviderReviewSummaries,
  runBatchSummaryJobs,
  runSummaryJob,
} from '../../services/sbms/reviewSummaries.service';
import { SbmsApiResponse } from '../../utils/SbmsApiResponse';

const ReviewSummariesController = {
  async list(req: Request, res: Response, next: NextFunction) {
    try {
      const result = await listProviderReviewSummaries(
        Number(req.query.page) || 1,
        Number(req.query.limit) || 20,
      );
      return SbmsApiResponse.success(req, res, result.items, 200, {
        page: result.page,
        limit: result.limit,
        total: result.total,
      });
    } catch (err) { return next(err); }
  },

  async readOne(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(
        req,
        res,
        await getProviderReviewSummary(String(req.params.providerId)),
      );
    } catch (err) { return next(err); }
  },

  async createOne(req: Request, res: Response, next: NextFunction) {
    try {
      const result = await runSummaryJob(String(req.params.providerId), {
        mode: 'create',
      });
      if (result.status === 'no_reviews') {
        return SbmsApiResponse.error(
          req,
          res,
          422,
          'NO_REVIEWS',
          'Provider has no published reviews to summarize',
        );
      }
      if (result.status === 'skipped') {
        return SbmsApiResponse.error(
          req,
          res,
          409,
          'SUMMARY_EXISTS',
          'A summary already exists for this provider',
          { summary: result.data },
        );
      }
      return SbmsApiResponse.success(req, res, result.data, 201);
    } catch (err) { return next(err); }
  },

  async updateOne(req: Request, res: Response, next: NextFunction) {
    try {
      const result = await runSummaryJob(String(req.params.providerId), {
        mode: 'update',
        force: req.body?.force === true,
      });
      if (result.status === 'no_reviews') {
        return SbmsApiResponse.error(
          req,
          res,
          422,
          'NO_REVIEWS',
          'Provider has no published reviews to summarize',
        );
      }
      return SbmsApiResponse.success(req, res, {
        status: result.status,
        summary: result.data,
        source: result.data?.source,
        fallbackUsed: result.data?.fallbackUsed,
        modelVersion: result.data?.modelVersion,
      });
    } catch (err) { return next(err); }
  },

  async createBatch(req: Request, res: Response, next: NextFunction) {
    try {
      const target = parseBatchTarget(req);
      if (!target) {
        return SbmsApiResponse.error(
          req,
          res,
          400,
          'VALIDATION_FAILED',
          'Provide a non-empty providerIds array or all: true',
        );
      }
      const report = await runBatchSummaryJobs(target, { mode: 'create' });
      return SbmsApiResponse.success(req, res, report, report.failed.length ? 207 : 200);
    } catch (err) { return next(err); }
  },

  async updateBatch(req: Request, res: Response, next: NextFunction) {
    try {
      const target = parseBatchTarget(req);
      if (!target) {
        return SbmsApiResponse.error(
          req,
          res,
          400,
          'VALIDATION_FAILED',
          'Provide a non-empty providerIds array or all: true',
        );
      }
      const report = await runBatchSummaryJobs(target, {
        mode: 'update',
        force: req.body?.force === true,
      });
      return SbmsApiResponse.success(req, res, report, report.failed.length ? 207 : 200);
    } catch (err) { return next(err); }
  },
};

function parseBatchTarget(req: Request): string[] | 'ALL' | null {
  if (req.body?.all === true) return 'ALL';
  const ids = req.body?.providerIds;
  if (!Array.isArray(ids) || ids.length === 0) return null;
  const normalized = ids.map(String).map((id: string) => id.trim()).filter(Boolean);
  return normalized.length ? normalized : null;
}

export default ReviewSummariesController;
