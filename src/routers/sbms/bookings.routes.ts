import { Router } from 'express';
import { body } from 'express-validator';
import { sbmsAuth } from '../../middlewares/sbms-auth';
import { requireAnyPermission, requirePermission } from '../../middlewares/sbms-rbac';
import { sbmsValidate } from '../../middlewares/sbms-validate';
import { sbmsErrorHandler } from '../../middlewares/sbms-error-handler';
import BookingsController from '../../controllers/sbms/bookings.controller';

const router: Router = Router();

router.use(sbmsAuth);

router.get('/', BookingsController.list);

router.post(
  '/',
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

router.get('/:bookingId', BookingsController.get);
router.get('/:bookingId/timeline', BookingsController.timeline);
router.get('/:bookingId/available-actions', BookingsController.actions);

router.get('/:bookingId/offers', BookingsController.listOffers);
router.post(
  '/:bookingId/offers',
  requireAnyPermission([
    'book_service',
    'confirm_decline_bookings',
    'manage_broker_roster_quotes',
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
  '/:bookingId/offers/:offerId/accept',
  requirePermission('book_service'),
  BookingsController.acceptOffer,
);
router.post(
  '/:bookingId/offers/:offerId/reject',
  requirePermission('book_service'),
  BookingsController.rejectOffer,
);
router.delete(
  '/:bookingId/offers/:offerId',
  requireAnyPermission([
    'book_service',
    'confirm_decline_bookings',
    'manage_broker_roster_quotes',
  ]),
  BookingsController.withdrawOffer,
);

router.post(
  '/:bookingId/confirm',
  requirePermission('confirm_decline_bookings'),
  BookingsController.confirm,
);
router.post(
  '/:bookingId/decline',
  requirePermission('confirm_decline_bookings'),
  BookingsController.decline,
);
router.post(
  '/:bookingId/no-show',
  requirePermission('confirm_decline_bookings'),
  BookingsController.noShow,
);
router.post(
  '/:bookingId/reschedule',
  requireAnyPermission(['book_service', 'confirm_decline_bookings']),
  sbmsValidate([
    body('starts_at').isISO8601({ strict: true }),
    body('ends_at').optional().isISO8601({ strict: true }),
  ]),
  BookingsController.reschedule,
);
router.post(
  '/:bookingId/cancel',
  requireAnyPermission(['book_service', 'confirm_decline_bookings']),
  BookingsController.cancel,
);

router.use(sbmsErrorHandler);

export const SbmsBookingsRouter: Router = router;
