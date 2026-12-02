import { Router } from 'express';
import { body } from 'express-validator';
import { sbmsAuth } from '../../middlewares/sbms-auth';
import { requireAnyPermission, requirePermission } from '../../middlewares/sbms-rbac';
import { sbmsValidate } from '../../middlewares/sbms-validate';
import { sbmsErrorHandler } from '../../middlewares/sbms-error-handler';
import PaymentsController from '../../controllers/sbms/payments.controller';

const router: Router = Router();

router.use(sbmsAuth);

router.get('/bookings/:bookingId/payments', PaymentsController.listForBooking);
router.post(
  '/bookings/:bookingId/payments',
  requireAnyPermission(['book_service', 'check_in_check_out']),
  sbmsValidate([
    body('amount_minor').isInt({ min: 1 }),
    body('method').isIn(['cash', 'mobile_money', 'bank_transfer', 'card']),
    body('kind').optional().isIn(['deposit', 'balance', 'full']),
    body('reference').optional().isString().isLength({ max: 255 }),
  ]),
  PaymentsController.recordForBooking,
);

router.get('/payments/me', PaymentsController.listMine);
router.get('/payments/:paymentId', PaymentsController.get);
router.post(
  '/payments/:paymentId/refunds',
  requirePermission('handle_issues_reports'),
  sbmsValidate([
    body('amount_minor').isInt({ min: 1 }),
    body('reason').optional().isString().isLength({ max: 500 }),
    body('issue_id').optional().isUUID(),
  ]),
  PaymentsController.refund,
);

router.get(
  '/me/ledger',
  requirePermission('view_own_reports'),
  PaymentsController.ledger,
);

router.use(sbmsErrorHandler);

export const SbmsPaymentsRouter: Router = router;
