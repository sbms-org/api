import { Router } from 'express';
import { body } from 'express-validator';
import { sbmsAuth } from '../../middlewares/sbms-auth';
import { sbmsValidate } from '../../middlewares/sbms-validate';
import { sbmsErrorHandler } from '../../middlewares/sbms-error-handler';
import UploadsController from '../../controllers/sbms/uploads.controller';

const router: Router = Router();

router.post(
  '/uploads',
  sbmsAuth,
  sbmsValidate([
    body('filename').isString().trim().isLength({ min: 1, max: 500 }),
    body('mime_type').isString().notEmpty(),
    body('size_bytes').isInt({ min: 1 }),
    body('purpose').isIn(['work_post', 'verification', 'service', 'message', 'evidence']),
  ]),
  UploadsController.create,
);
router.put('/uploads/:uploadId/parts/:partNumber', sbmsAuth, UploadsController.putPart);
router.post('/uploads/:uploadId/complete', sbmsAuth, UploadsController.complete);
router.get('/uploads/:uploadId', sbmsAuth, UploadsController.get);
router.delete('/uploads/:uploadId', sbmsAuth, UploadsController.abort);

router.get('/files/:fileId', sbmsAuth, UploadsController.getFile);
router.post('/files/:fileId/signed-url', sbmsAuth, UploadsController.signFile);

router.use(sbmsErrorHandler);

export const SbmsUploadsRouter: Router = router;
