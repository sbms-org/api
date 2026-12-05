import { Router } from 'express';
import { body } from 'express-validator';
import { sbmsAuth } from '../../middlewares/sbms-auth';
import { requireAnyPermission, requirePermission, requireRole } from '../../middlewares/sbms-rbac';
import { sbmsValidate } from '../../middlewares/sbms-validate';
import { sbmsErrorHandler } from '../../middlewares/sbms-error-handler';
import PlatformController from '../../controllers/sbms/platform.controller';

const router: Router = Router();
const reports = [sbmsAuth, requireAnyPermission(['view_own_reports', 'view_platform_reports'])];
const admin = [sbmsAuth, requirePermission('configure_platform')];
const verifier = [sbmsAuth, requirePermission('verify_providers')];
const adminOnly = [sbmsAuth, requireRole('administrator')];

// Reporting
router.get('/reports/insights', ...reports, PlatformController.insights);
router.post(
  '/reports/insights/export',
  ...adminOnly,
  PlatformController.createExport,
);
router.get('/reports/exports/:exportId', sbmsAuth, PlatformController.getExport);
router.get(
  '/reports/schedules',
  sbmsAuth,
  requirePermission('view_own_reports'),
  PlatformController.listSchedules,
);
router.post(
  '/reports/schedules',
  sbmsAuth,
  requirePermission('view_own_reports'),
  sbmsValidate([
    body('type').isString().notEmpty(),
    body('frequency').optional().isIn(['daily', 'weekly', 'monthly']),
    body('recipients').notEmpty(),
  ]),
  PlatformController.createSchedule,
);
router.patch(
  '/reports/schedules/:scheduleId',
  sbmsAuth,
  requirePermission('view_own_reports'),
  PlatformController.updateSchedule,
);
router.delete(
  '/reports/schedules/:scheduleId',
  sbmsAuth,
  requirePermission('view_own_reports'),
  PlatformController.deleteSchedule,
);
router.get(
  '/reports/bookings/:bookingId',
  sbmsAuth,
  requirePermission('view_own_reports'),
  PlatformController.bookingReport,
);

router.get(
  '/admin/dashboard',
  sbmsAuth,
  requirePermission('view_platform_reports'),
  PlatformController.dashboard,
);
router.get(
  '/admin/reports/platform',
  sbmsAuth,
  requirePermission('view_platform_reports'),
  PlatformController.platformReport,
);

// Verification
router.get('/admin/verifications', ...verifier, PlatformController.verifications);
router.get('/admin/verifications/:verificationId', ...verifier, PlatformController.getVerification);
router.post(
  '/admin/verifications/:verificationId/approve',
  ...adminOnly,
  sbmsValidate([body('level_granted').optional().isInt({ min: 1, max: 3 })]),
  PlatformController.approveVerification,
);
router.post(
  '/admin/verifications/:verificationId/reject',
  ...adminOnly,
  sbmsValidate([body('rejection_reason').isString().trim().notEmpty()]),
  PlatformController.rejectVerification,
);

// Categories
router.get('/admin/categories', ...admin, PlatformController.categories);
router.post('/admin/categories/:categoryId/move', ...admin, PlatformController.moveCategory);
router.delete('/admin/categories/:categoryId', ...admin, PlatformController.disableCategory);

// Meeting places
router.get('/admin/meeting-places', ...admin, PlatformController.meetingPlaces);
router.post(
  '/admin/meeting-places',
  ...admin,
  sbmsValidate([
    body('name').isString().trim().notEmpty(),
    body('category').isIn(['cafe', 'market', 'mall', 'landmark', 'public_space', 'other']),
    body('lat').isFloat({ min: -90, max: 90 }),
    body('lng').isFloat({ min: -180, max: 180 }),
  ]),
  PlatformController.createMeetingPlace,
);
router.patch('/admin/meeting-places/:placeId', ...admin, PlatformController.updateMeetingPlace);
router.delete('/admin/meeting-places/:placeId', ...admin, PlatformController.deleteMeetingPlace);

// Settings and flags
router.get('/admin/settings', ...admin, PlatformController.settings);
router.put('/admin/settings/:key', ...admin, PlatformController.putSetting);
router.get('/admin/feature-flags', ...admin, PlatformController.featureFlags);
router.put('/admin/feature-flags/:key', ...admin, PlatformController.putFeatureFlag);
router.get('/admin/localization-strings', ...admin, PlatformController.localization);
router.put(
  '/admin/localization-strings/:locale/:key',
  ...admin,
  PlatformController.putLocalization,
);

// Activity log
router.get(
  '/admin/activity-events',
  sbmsAuth,
  requireAnyPermission(['view_activity_log', 'view_platform_reports']),
  PlatformController.activity,
);

// Badges
router.get('/admin/badges', ...admin, PlatformController.badges);
router.post(
  '/admin/providers/:providerId/badges',
  ...adminOnly,
  sbmsValidate([body('badge_type').isString().notEmpty()]),
  PlatformController.grantBadge,
);
router.delete(
  '/admin/providers/:providerId/badges/:badgeId',
  ...adminOnly,
  sbmsValidate([body('reason').isString().trim().notEmpty()]),
  PlatformController.revokeBadge,
);

router.use(sbmsErrorHandler);

export const SbmsPlatformRouter: Router = router;
