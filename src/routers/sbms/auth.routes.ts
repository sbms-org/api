import { ErrorRequestHandler, Router } from 'express';
import { body, header } from 'express-validator';
import { sbmsValidate } from '../../middlewares/sbms-validate';
import { sbmsAuth } from '../../middlewares/sbms-auth';
import AuthController from '../../controllers/sbms/auth.controller';
import logger from '../../configurations/logger';
import { SbmsApiResponse } from '../../utils/SbmsApiResponse';

const router: Router = Router();

// POST /register
router.post(
  '/register',
  sbmsValidate([
    body('account_type').isIn(['client', 'provider', 'broker']),
    body('full_name').isString().trim().isLength({ min: 1, max: 255 }),
    body('phone')
      .optional({ checkFalsy: true })
      .isString()
      .isLength({ max: 20 }),
    body('email')
      .optional({ checkFalsy: true })
      .isEmail()
      .isLength({ max: 255 }),
    body('password').isString().isLength({ min: 12, max: 72 }),
    body('date_of_birth')
      .optional({ checkFalsy: true })
      .isISO8601({ strict: true }),
    body('locale').optional().isIn(['en', 'am']),
    body('terms_accepted')
      .isBoolean()
      .custom((value) => value === true),
    body().custom((_, { req }) => {
      if (!req.body.phone && !req.body.email)
        throw new Error('Phone or email is required');
      return true;
    }),
  ]),
  AuthController.register,
);

// POST /otp/send
router.post(
  '/otp/send',
  sbmsValidate([
    body('destination').isString().trim().notEmpty().isLength({ max: 255 }),
    body('channel').isIn(['sms', 'email']),
    body('purpose').equals('login'),
  ]),
  AuthController.sendOtp,
);

// POST /otp/verify
router.post(
  '/otp/verify',
  sbmsValidate([
    body('challenge_id').isUUID(),
    body('code')
      .isString()
      .matches(/^\d{6}$/)
      .withMessage('Code must be 6 digits'),
    body('device_id').optional().isString().isLength({ min: 1, max: 128 }),
    header('x-device-id').optional().isString().isLength({ min: 1, max: 128 }),
    body().custom((_, { req }) => {
      if (req.get('x-device-id') || req.body.device_id) return true;
      throw new Error('Device ID is required');
    }),
  ]),
  AuthController.verifyOtp,
);

router.post(
  '/login',
  sbmsValidate([
    body('identifier').isString().trim().notEmpty().isLength({ max: 255 }),
    body('password').isString().notEmpty().isLength({ max: 72 }),
    body('device_id').optional().isString().isLength({ min: 1, max: 128 }),
    header('x-device-id').optional().isString().isLength({ min: 1, max: 128 }),
    body().custom((_, { req }) => {
      if (req.get('x-device-id') || req.body.device_id) return true;
      throw new Error('Device ID is required');
    }),
    header('x-client-platform').optional().isIn(['web', 'android', 'ios', 'admin', 'api']),
  ]),
  AuthController.login,
);

// POST /refresh
router.post(
  '/refresh',
  sbmsValidate([
    body('refresh_token')
      .optional({ checkFalsy: true })
      .isString()
      .notEmpty()
      .isLength({ max: 128 }),
    body().custom((_, { req }) => {
      if (req.body.refresh_token || req.get('cookie')?.includes('sbms_refresh=')) {
        return true;
      }
      throw new Error('Refresh token is required');
    }),
    header('x-device-id').isString().isLength({ min: 1, max: 128 }),
    header('x-client-platform').optional().isIn(['web', 'android', 'ios', 'admin', 'api']),
  ]),
  AuthController.refreshToken,
);

router.post(
  '/password/forgot',
  sbmsValidate([body('destination').isString().trim().notEmpty().isLength({ max: 255 })]),
  AuthController.forgotPassword,
);

router.post(
  '/password/reset',
  sbmsValidate([
    body('destination').isString().trim().notEmpty().isLength({ max: 255 }),
    body('otp_challenge_id').isUUID(),
    body('code').isString().matches(/^\d{6}$/),
    body('new_password').isString().isLength({ min: 12, max: 72 }),
  ]),
  AuthController.resetPassword,
);

// POST /logout  (requires auth)
router.post('/logout', sbmsAuth, AuthController.logout);
router.post('/logout-all', sbmsAuth, AuthController.logoutAll);

router.get('/sessions', sbmsAuth, AuthController.listSessions);
router.delete('/sessions/:sessionId', sbmsAuth, AuthController.revokeSession);
router.post(
  '/role',
  sbmsAuth,
  sbmsValidate([
    body('role').isIn([
      'client',
      'provider',
      'company_owner',
      'company_staff',
      'broker',
      'support_agent',
      'administrator',
    ]),
  ]),
  AuthController.switchRole,
);

// GET /me  (requires auth)
router.get('/me', sbmsAuth, AuthController.getMe);

// PATCH /me  (requires auth)
router.patch(
  '/me',
  sbmsAuth,
  sbmsValidate([
    body('gender')
      .optional()
      .isIn(['male', 'female', 'other', 'prefer_not_to_say'])
      .withMessage('Invalid gender value'),
    body('full_name').optional().isString().trim().isLength({ min: 1, max: 255 }),
    body('bio').optional().isString().isLength({ max: 5000 }),
    body('avatar_url').optional().isURL({ require_protocol: true }).isLength({ max: 500 }),
    body('locale').optional().isIn(['en', 'am']),
    body('timezone').optional().isString().isLength({ min: 1, max: 64 }),
    body('city').optional().isString().isLength({ max: 100 }),
    body('dob').optional().isISO8601({ strict: true }),
  ]),
  AuthController.updateMe,
);

router.post(
  '/me/email/change',
  sbmsAuth,
  sbmsValidate([body('email').isEmail().isLength({ max: 255 })]),
  AuthController.requestEmailChange,
);
router.post(
  '/me/email/verify',
  sbmsAuth,
  sbmsValidate([
    body('challenge_id').isUUID(),
    body('code').isString().matches(/^\d{6}$/),
  ]),
  AuthController.verifyEmailChange,
);

router.post('/mfa/enrol', sbmsAuth, AuthController.enrollMfa);
router.post(
  '/mfa/challenge',
  sbmsValidate([
    body('mfa_challenge_id').isUUID(),
    body('code').isString().isLength({ min: 6, max: 32 }),
    body('device_id').optional().isString().isLength({ min: 1, max: 128 }),
    header('x-device-id').optional().isString().isLength({ min: 1, max: 128 }),
    body().custom((_, { req }) => {
      if (req.get('x-device-id') || req.body.device_id) return true;
      throw new Error('Device ID is required');
    }),
  ]),
  AuthController.completeMfaChallenge,
);
router.post(
  '/mfa/verify',
  sbmsAuth,
  sbmsValidate([body('code').isString().matches(/^\d{6}$/)]),
  AuthController.verifyMfaEnrollment,
);
router.post(
  '/mfa/disable',
  sbmsAuth,
  sbmsValidate([
    body('password').isString().notEmpty().isLength({ max: 72 }),
    body('code').isString().isLength({ min: 6, max: 32 }),
  ]),
  AuthController.disableMfa,
);

const sbmsAuthErrorHandler: ErrorRequestHandler = (error, req, res, next) => {
  if (res.headersSent) return next(error);
  const status = Number.isInteger(error?.status) && error.status >= 400 && error.status <= 599
    ? error.status
    : 500;
  const code = typeof error?.errorCode === 'string' ? error.errorCode : 'INTERNAL_ERROR';
  const message = status >= 500 ? 'Internal server error' : String(error.message || 'Request failed');
  if (status >= 500) logger.error('SBMS auth request failed', error);
  return SbmsApiResponse.error(req, res, status, code, message);
};

router.use(sbmsAuthErrorHandler);

export const SbmsAuthRouter: Router = router;
