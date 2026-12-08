import { Router } from 'express';
import ConfigController from '../../controllers/sbms/config.controller';
import { sbmsErrorHandler } from '../../middlewares/sbms-error-handler';

const router: Router = Router();

// Public, unauthenticated client configuration. The map key is intended for
// client-side use and must be restricted by referrer in the MapTiler console.
router.get('/config/maps', ConfigController.maps);

router.use(sbmsErrorHandler);

export const SbmsConfigRouter: Router = router;
