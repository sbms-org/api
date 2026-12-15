import { Router } from 'express';
import { sbmsAuth } from '../../middlewares/sbms-auth';
import { requirePermission } from '../../middlewares/sbms-rbac';
import { sbmsErrorHandler } from '../../middlewares/sbms-error-handler';
import ReviewSummariesController from '../../controllers/sbms/review-summaries.controller';

const router: Router = Router();

// Any authenticated viewer who can open a provider profile may read the
// cached summary or ask for one to be generated. Batch regeneration is
// administrator-only because it can consume a large share of the daily quota.
const reader = [sbmsAuth, requirePermission('search_providers_browse_feed')];
const operator = [sbmsAuth, requirePermission('configure_platform')];

router.get('/reviews/summaries', ...operator, ReviewSummariesController.list);

router.post('/reviews/summaries/batch', ...operator, ReviewSummariesController.createBatch);
router.put('/reviews/summaries/batch', ...operator, ReviewSummariesController.updateBatch);

router.get('/reviews/summaries/:providerId', ...reader, ReviewSummariesController.readOne);
router.post('/reviews/summaries/:providerId', ...reader, ReviewSummariesController.createOne);
router.put('/reviews/summaries/:providerId', ...reader, ReviewSummariesController.updateOne);

router.use(sbmsErrorHandler);

export const SbmsReviewSummariesRouter: Router = router;
