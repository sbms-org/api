import { Router } from 'express';
import { body } from 'express-validator';
import { sbmsAuth } from '../../middlewares/sbms-auth';
import { requirePermission } from '../../middlewares/sbms-rbac';
import { sbmsValidate } from '../../middlewares/sbms-validate';
import { sbmsErrorHandler } from '../../middlewares/sbms-error-handler';
import BrokerController from '../../controllers/sbms/broker.controller';

const router: Router = Router();
const broker = [sbmsAuth, requirePermission('manage_broker_roster_quotes')];

// Roster
router.get('/broker/roster', ...broker, BrokerController.listRoster);
router.post(
  '/broker/roster',
  ...broker,
  sbmsValidate([
    body('provider_id').isUUID(),
    body('commission_bps').optional().isInt({ min: 0, max: 10000 }),
  ]),
  BrokerController.addRoster,
);
router.patch('/broker/roster/:linkId', ...broker, BrokerController.updateRoster);
router.delete('/broker/roster/:linkId', ...broker, BrokerController.removeRoster);

// Requests
router.post(
  '/broker/requests',
  sbmsAuth,
  requirePermission('book_service'),
  sbmsValidate([
    body('broker_id').isUUID(),
    body('service_category_id').optional().isUUID(),
    body('expires_at').optional().isISO8601({ strict: true }),
  ]),
  BrokerController.createRequest,
);
router.get('/broker/requests', sbmsAuth, BrokerController.listRequests);
router.get('/broker/requests/:requestId', sbmsAuth, BrokerController.getRequest);
router.post('/broker/requests/:requestId/accept', ...broker, BrokerController.acceptRequest);
router.post('/broker/requests/:requestId/decline', ...broker, BrokerController.declineRequest);
router.get('/broker/requests/:requestId/suggestions', ...broker, BrokerController.suggestions);
router.post(
  '/broker/requests/:requestId/offers',
  ...broker,
  sbmsValidate([
    body('service_id').isUUID(),
    body('amount_minor').isInt({ min: 1 }),
    body('starts_at').optional().isISO8601({ strict: true }),
    body('ends_at').optional().isISO8601({ strict: true }),
    body('price_visible_to_client').optional().isBoolean(),
  ]),
  BrokerController.quote,
);
router.get(
  '/broker/commissions',
  sbmsAuth,
  requirePermission('view_own_reports'),
  BrokerController.commissions,
);

router.use(sbmsErrorHandler);

export const SbmsBrokerRouter: Router = router;
