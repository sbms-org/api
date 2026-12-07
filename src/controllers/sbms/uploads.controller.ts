import { Request, Response, NextFunction } from 'express';
import * as UploadsService from '../../services/sbms/uploads.service';
import { BookingViewer } from '../../services/sbms/bookings.service';
import { SbmsApiResponse } from '../../utils/SbmsApiResponse';
import { sbmsError } from '../../utils/sbms-errors';

function viewer(req: Request): BookingViewer {
  const user = req.sbmsUser!;
  return { id: user.id, roles: user.roles };
}

const UploadsController = {
  async direct(req: Request, res: Response, next: NextFunction) {
    try {
      if (!req.file) {
        throw sbmsError('file is required', 400, 'VALIDATION_FAILED');
      }
      return SbmsApiResponse.success(req, res, await UploadsService.createDirectUpload(viewer(req), {
        buffer: req.file.buffer,
        filename: req.file.originalname,
        mimeType: req.file.mimetype,
        purpose: String(req.body.purpose),
      }), 201);
    } catch (err) { return next(err); }
  },

  async create(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(req, res, await UploadsService.createUpload(viewer(req), {
        filename: req.body.filename,
        mimeType: req.body.mime_type,
        sizeBytes: req.body.size_bytes,
        purpose: req.body.purpose,
      }), 201);
    } catch (err) { return next(err); }
  },

  async putPart(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(req, res, await UploadsService.putPart(
        String(req.params.uploadId),
        Number(req.params.partNumber),
        viewer(req),
      ));
    } catch (err) { return next(err); }
  },

  async complete(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(req, res, await UploadsService.completeUpload(
        String(req.params.uploadId),
        viewer(req),
        req.get('idempotency-key') ?? undefined,
      ));
    } catch (err) { return next(err); }
  },

  async get(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(req, res, await UploadsService.getUpload(
        String(req.params.uploadId), viewer(req),
      ));
    } catch (err) { return next(err); }
  },

  async abort(req: Request, res: Response, next: NextFunction) {
    try {
      await UploadsService.abortUpload(String(req.params.uploadId), viewer(req));
      return SbmsApiResponse.success(req, res, null, 204);
    } catch (err) { return next(err); }
  },

  async getFile(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(req, res, await UploadsService.getFile(
        String(req.params.fileId), viewer(req),
      ));
    } catch (err) { return next(err); }
  },

  async signFile(req: Request, res: Response, next: NextFunction) {
    try {
      return SbmsApiResponse.success(req, res, await UploadsService.signFile(
        String(req.params.fileId), viewer(req),
      ));
    } catch (err) { return next(err); }
  },
};

export default UploadsController;
