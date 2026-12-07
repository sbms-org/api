import { Router, Request, Response, NextFunction } from 'express';
import { body } from 'express-validator';
import multer from 'multer';
import { sbmsAuth } from '../../middlewares/sbms-auth';
import { sbmsValidate } from '../../middlewares/sbms-validate';
import { sbmsErrorHandler } from '../../middlewares/sbms-error-handler';
import { sbmsError } from '../../utils/sbms-errors';
import UploadsController from '../../controllers/sbms/uploads.controller';

const router: Router = Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 50 * 1024 * 1024, files: 1 },
});

function singleFile(req: Request, res: Response, next: NextFunction): void {
  upload.single('file')(req, res, (err: unknown) => {
    if (!err) return next();
    if ((err as { code?: string }).code === 'LIMIT_FILE_SIZE') {
      return next(sbmsError('File must be 50 MB or smaller', 400, 'VALIDATION_FAILED'));
    }
    return next(sbmsError('Invalid multipart upload', 400, 'VALIDATION_FAILED'));
  });
}

router.post(
  '/uploads/direct',
  sbmsAuth,
  singleFile,
  sbmsValidate([
    body('purpose').isIn(['work_post', 'verification', 'service', 'message', 'evidence']),
  ]),
  UploadsController.direct,
);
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
