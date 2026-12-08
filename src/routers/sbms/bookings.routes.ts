import { Router } from 'express';
import { body } from 'express-validator';
import { sbmsAuth } from '../../middlewares/sbms-auth';
import { requireAnyPermission, requirePermission } from '../../middlewares/sbms-rbac';
import { sbmsValidate } from '../../middlewares/sbms-validate';
import { sbmsErrorHandler } from '../../middlewares/sbms-error-handler';
import BookingsController from '../../controllers/sbms/bookings.controller';
import EngagementController from '../../controllers/sbms/engagement.controller';

const router: Router = Router();

router.use(sbmsAuth);

router.get('/bookings', BookingsController.list);

// Static collection routes must precede `/:bookingId`.
router.get('/recurring-bookings', requirePermission('book_service'), EngagementController.listRecurring);
router.post(
  '/recurring-bookings',
  requirePermission('book_service'),
  sbmsValidate([
    body('booking_id').isUUID(),
    body('rrule').isString().trim().notEmpty(),
  ]),
  EngagementController.createRecurring,
);
router.patch(
  '/recurring-bookings/:recurringId',
  requirePermission('book_service'),
  EngagementController.updateRecurring,
);
router.delete(
  '/recurring-bookings/:recurringId',
  requirePermission('book_service'),
  EngagementController.deleteRecurring,
);

router.get('/waiting-list', requirePermission('book_service'), EngagementController.listWaitingList);
router.post(
  '/waiting-list',
  requirePermission('book_service'),
  sbmsValidate([
    body('service_id').isUUID(),
    body('desired_from').isISO8601({ strict: true }),
    body('desired_to').isISO8601({ strict: true }),
  ]),
  EngagementController.createWaitingList,
);
router.delete(
  '/waiting-list/:entryId',
  requirePermission('book_service'),
  EngagementController.deleteWaitingList,
);

router.post(
  '/bookings',
  requirePermission('book_service'),
  sbmsValidate([
    body('service_id').isString().notEmpty(),
    body('starts_at').optional().isISO8601({ strict: true }),
    body('scheduled_start').optional().isISO8601({ strict: true }),
    body('ends_at').optional().isISO8601({ strict: true }),
    body('scheduled_end').optional().isISO8601({ strict: true }),
    body('mode')
      .optional()
      .isIn(['provider_comes', 'client_goes', 'third_location', 'in_person', 'home_visit']),
    body('lat').optional().isFloat({ min: -90, max: 90 }),
    body('lng').optional().isFloat({ min: -180, max: 180 }),
    body('client_id').optional().isUUID(),
    body('broker_request_id').optional().isUUID(),
    body('meeting_place_id').optional().isUUID(),
    body('travel_fee_minor').optional().isInt({ min: 0 }),
    body().custom((_, { req }) => {
      if (req.body.starts_at || req.body.scheduled_start) return true;
      throw new Error('starts_at or scheduled_start is required');
    }),
  ]),
  BookingsController.create,
);

router.get('/bookings/:bookingId', BookingsController.get);
router.get('/bookings/:bookingId/timeline', BookingsController.timeline);
router.get('/bookings/:bookingId/available-actions', BookingsController.actions);

router.get('/bookings/:bookingId/offers', BookingsController.listOffers);
router.post(
  '/bookings/:bookingId/offers',
  requireAnyPermission([
    'book_service',
    'confirm_decline_bookings',
  ]),
  sbmsValidate([
    body('amount_minor').isInt({ min: 1 }),
    body('offer_type')
      .optional()
      .isIn(['provider_quote', 'broker_quote', 'client_counter']),
    body('expires_at').optional().isISO8601({ strict: true }),
    body('price_visible_to_client').optional().isBoolean(),
  ]),
  BookingsController.createOffer,
);
router.post(
  '/bookings/:bookingId/offers/:offerId/accept',
  requirePermission('book_service'),
  BookingsController.acceptOffer,
);
router.post(
  '/bookings/:bookingId/offers/:offerId/reject',
  requirePermission('book_service'),
  BookingsController.rejectOffer,
);
router.delete(
  '/bookings/:bookingId/offers/:offerId',
  requireAnyPermission([
    'book_service',
    'confirm_decline_bookings',
  ]),
  BookingsController.withdrawOffer,
);

router.post(
  '/bookings/:bookingId/confirm',
  requirePermission('confirm_decline_bookings'),
  BookingsController.confirm,
);
router.post(
  '/bookings/:bookingId/decline',
  requirePermission('confirm_decline_bookings'),
  BookingsController.decline,
);
router.post(
  '/bookings/:bookingId/no-show',
  requirePermission('confirm_decline_bookings'),
  BookingsController.noShow,
);
router.post(
  '/bookings/:bookingId/reschedule',
  requireAnyPermission(['book_service', 'confirm_decline_bookings']),
  sbmsValidate([
    body('starts_at').isISO8601({ strict: true }),
    body('ends_at').optional().isISO8601({ strict: true }),
  ]),
  BookingsController.reschedule,
);
router.post(
  '/bookings/:bookingId/cancel',
  requireAnyPermission(['book_service', 'confirm_decline_bookings']),
  BookingsController.cancel,
);

const partyWrite = requireAnyPermission(['book_service', 'confirm_decline_bookings']);

router.post(
  '/bookings/:bookingId/mode-proposals',
  partyWrite,
  sbmsValidate([
    body('to_mode').isIn(['provider_comes', 'client_goes', 'third_location', 'in_person', 'home_visit']),
    body('reason').isString().trim().notEmpty(),
    body('meeting_place_id').optional().isUUID(),
    body('lat').optional().isFloat({ min: -90, max: 90 }),
    body('lng').optional().isFloat({ min: -180, max: 180 }),
  ]),
  EngagementController.createModeProposal,
);
router.get('/bookings/:bookingId/mode-proposals', EngagementController.listModeProposals);
router.post(
  '/bookings/:bookingId/mode-proposals/:proposalId/accept',
  partyWrite,
  EngagementController.acceptModeProposal,
);
router.post(
  '/bookings/:bookingId/mode-proposals/:proposalId/reject',
  partyWrite,
  EngagementController.rejectModeProposal,
);

router.post(
  '/bookings/:bookingId/on-the-way',
  requirePermission('check_in_check_out'),
  EngagementController.onTheWay,
);
router.post(
  '/bookings/:bookingId/check-in-codes',
  requirePermission('check_in_check_out'),
  sbmsValidate([body('type').isIn(['arrive', 'finish'])]),
  EngagementController.createCheckInCode,
);
// The client who receives the code is not granted `check_in_check_out`, so the
// party check inside the service authorises this endpoint.
router.post(
  '/bookings/:bookingId/check-ins',
  sbmsValidate([
    body('type').isIn(['arrive', 'finish']),
    body('code').isString().trim().notEmpty(),
    body('lat').optional().isFloat({ min: -90, max: 90 }),
    body('lng').optional().isFloat({ min: -180, max: 180 }),
  ]),
  EngagementController.checkIn,
);

router.post(
  '/bookings/:bookingId/third-location-proposals',
  partyWrite,
  sbmsValidate([
    body('meeting_place_id').optional().isUUID(),
    body('lat').optional().isFloat({ min: -90, max: 90 }),
    body('lng').optional().isFloat({ min: -180, max: 180 }),
  ]),
  EngagementController.createThirdLocation,
);
router.get('/bookings/:bookingId/third-location-proposals', EngagementController.listThirdLocation);
router.get('/bookings/:bookingId/suggested-meeting-places', EngagementController.suggestedPlaces);
router.post(
  '/bookings/:bookingId/third-location-proposals/:proposalId/accept',
  partyWrite,
  EngagementController.acceptThirdLocation,
);
router.post(
  '/bookings/:bookingId/third-location-proposals/:proposalId/reject',
  partyWrite,
  EngagementController.rejectThirdLocation,
);

router.post(
  '/bookings/:bookingId/location-shares',
  requirePermission('check_in_check_out'),
  sbmsValidate([
    body('lat').isFloat({ min: -90, max: 90 }),
    body('lng').isFloat({ min: -180, max: 180 }),
    body('accuracy_m').optional().isFloat({ min: 0 }),
  ]),
  EngagementController.createLocationShare,
);
router.patch(
  '/bookings/:bookingId/location-shares/:shareId',
  requirePermission('check_in_check_out'),
  sbmsValidate([
    body('lat').isFloat({ min: -90, max: 90 }),
    body('lng').isFloat({ min: -180, max: 180 }),
  ]),
  EngagementController.updateLocationShare,
);
router.delete(
  '/bookings/:bookingId/location-shares/:shareId',
  requirePermission('check_in_check_out'),
  EngagementController.stopLocationShare,
);
router.get('/bookings/:bookingId/location', EngagementController.latestLocation);
router.get('/bookings/:bookingId/eta', EngagementController.eta);

router.post(
  '/bookings/:bookingId/issues',
  requirePermission('create_issues_reports'),
  sbmsValidate([
    body('title').isString().trim().notEmpty(),
    body('description').isString().trim().notEmpty(),
    body('priority').optional().isIn(['low', 'medium', 'high', 'critical']),
  ]),
  EngagementController.createIssue,
);

router.get('/bookings/:bookingId/reviews', EngagementController.listReviews);
router.post(
  '/bookings/:bookingId/reviews',
  sbmsValidate([
    body('rating').isInt({ min: 1, max: 5 }),
    body('comment').optional().isString(),
  ]),
  EngagementController.createReview,
);

router.use(sbmsErrorHandler);

export const SbmsBookingsRouter: Router = router;
