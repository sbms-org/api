import { Router } from 'express';
import { body } from 'express-validator';
import { sbmsAuth } from '../../middlewares/sbms-auth';
import { requirePermission } from '../../middlewares/sbms-rbac';
import { sbmsValidate } from '../../middlewares/sbms-validate';
import { sbmsErrorHandler } from '../../middlewares/sbms-error-handler';
import TrustController from '../../controllers/sbms/trust.controller';

const router: Router = Router();
const handler = [sbmsAuth, requirePermission('handle_issues_reports')];

router.get('/trusted-contacts', sbmsAuth, TrustController.listContacts);
router.post(
  '/trusted-contacts',
  sbmsAuth,
  sbmsValidate([
    body('name').isString().trim().isLength({ min: 1, max: 255 }),
    body('phone').isString().trim().isLength({ min: 5, max: 20 }),
  ]),
  TrustController.addContact,
);
router.patch('/trusted-contacts/:contactId', sbmsAuth, TrustController.updateContact);
router.delete('/trusted-contacts/:contactId', sbmsAuth, TrustController.removeContact);

router.post(
  '/sos',
  sbmsAuth,
  sbmsValidate([
    body('booking_id').optional().isUUID(),
    body('lat').optional().isFloat({ min: -90, max: 90 }),
    body('lng').optional().isFloat({ min: -180, max: 180 }),
  ]),
  TrustController.triggerSos,
);
router.get('/sos/:sosId', sbmsAuth, TrustController.getSos);
router.patch('/sos/:sosId', ...handler, TrustController.resolveSos);

router.get('/user-blocks', sbmsAuth, TrustController.listBlocks);
router.post(
  '/user-blocks',
  sbmsAuth,
  sbmsValidate([body('blocked_id').isUUID()]),
  TrustController.block,
);
router.delete('/user-blocks/:blockedUserId', sbmsAuth, TrustController.unblock);

router.post(
  '/reports',
  sbmsAuth,
  requirePermission('create_issues_reports'),
  sbmsValidate([
    body('target_type').isString().notEmpty(),
    body('target_id').isUUID(),
    body('reason').isString().trim().notEmpty(),
  ]),
  TrustController.createReport,
);
router.get(
  '/reports/me',
  sbmsAuth,
  requirePermission('create_issues_reports'),
  TrustController.myReports,
);
router.get('/admin/reports', ...handler, TrustController.adminReports);
router.patch('/admin/reports/:reportId', ...handler, TrustController.adminUpdateReport);

router.get('/admin/risk-flags', ...handler, TrustController.riskFlags);
router.post(
  '/admin/risk-flags/:flagId/review',
  ...handler,
  sbmsValidate([body('action').isIn(['dismiss', 'resolve', 'action'])]),
  TrustController.reviewFlag,
);
router.post(
  '/admin/users/:userId/suspend',
  ...handler,
  sbmsValidate([body('reason').isString().trim().notEmpty()]),
  TrustController.suspend,
);
router.post('/admin/users/:userId/unsuspend', ...handler, TrustController.unsuspend);
router.get('/admin/blacklist', ...handler, TrustController.blacklist);
router.post(
  '/admin/blacklist',
  ...handler,
  sbmsValidate([
    body('identifier').isString().notEmpty(),
    body('type').isString().notEmpty(),
  ]),
  TrustController.addBlacklist,
);
router.delete('/admin/blacklist/:entryId', ...handler, TrustController.removeBlacklist);

router.use(sbmsErrorHandler);

export const SbmsTrustRouter: Router = router;
