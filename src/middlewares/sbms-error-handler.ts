/**
 * src/middlewares/sbms-error-handler.ts
 *
 * Router-level error handler implementing the /api/v1 error envelope.
 * Mount after all routes on every SBMS router.
 */

import { ErrorRequestHandler } from 'express';
import logger from '../configurations/logger';
import { isSbmsError } from '../utils/sbms-errors';
import { SbmsApiResponse } from '../utils/SbmsApiResponse';

export const sbmsErrorHandler: ErrorRequestHandler = (error, req, res, next) => {
  if (res.headersSent) return next(error);

  if (isSbmsError(error)) {
    return SbmsApiResponse.error(
      req,
      res,
      error.status,
      error.errorCode,
      error.message,
      error.details,
    );
  }

  const status = 500;
  logger.error('Unhandled SBMS request error', error);
  return SbmsApiResponse.error(
    req,
    res,
    status,
    'INTERNAL_ERROR',
    'Internal server error',
  );
};
