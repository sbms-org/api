import { NextFunction, Request, Response } from 'express';
import { validationResult, ValidationChain } from 'express-validator';
import { SbmsApiResponse } from '../utils/SbmsApiResponse';

export const sbmsValidate = (validations: ValidationChain[]) => {
  return async (req: Request, res: Response, next: NextFunction) => {
    for (const validation of validations) {
      await validation.run(req);
    }

    const errors = validationResult(req);
    if (errors.isEmpty()) return next();

    return SbmsApiResponse.error(
      req,
      res,
      400,
      'VALIDATION_FAILED',
      'Request validation failed',
      errors.array().map((error) => ({
        field: 'path' in error ? error.path : '',
        code: 'invalid',
        message: error.msg,
      })),
    );
  };
};
