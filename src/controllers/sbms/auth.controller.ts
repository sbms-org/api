import { Request, Response, NextFunction } from 'express';
import * as AuthService from '../../services/sbms/auth.service';
import { config } from '../../configurations/env.config';
import { SbmsApiResponse } from '../../utils/SbmsApiResponse';

const clientPlatforms = new Set(['web', 'android', 'ios', 'admin', 'api']);

function isClientPlatform(
  value: string,
): value is 'web' | 'android' | 'ios' | 'admin' | 'api' {
  return clientPlatforms.has(value);
}

function platformFromRequest(req: Request): 'web' | 'android' | 'ios' | 'admin' | 'api' {
  const platform = req.get('x-client-platform') || 'web';
  if (!isClientPlatform(platform)) {
    throw Object.assign(new Error('Invalid client platform'), {
      status: 400,
      errorCode: 'INVALID_CLIENT_PLATFORM',
    });
  }
  return platform;
}

function deviceIdFromRequest(req: Request): string {
  const deviceId = req.get('x-device-id') || req.body?.device_id;
  if (typeof deviceId !== 'string' || deviceId.length < 1 || deviceId.length > 128) {
    throw Object.assign(new Error('Invalid or missing device ID'), {
      status: 400,
      errorCode: 'INVALID_DEVICE_ID',
    });
  }
  return deviceId;
}

function authCookieOptions() {
  // Browsers only send cookies on cross-site requests when SameSite=None, and
  // SameSite=None requires Secure. Deployed web/admin clients are a different
  // origin from the API, so production must use None; local HTTP dev uses Lax.
  const isProduction = !['development', 'test'].includes(config.app.nodeEnv);
  return {
    httpOnly: true,
    secure: isProduction,
    sameSite: (isProduction ? 'none' : 'lax') as 'none' | 'lax',
    path: `${config.app.apiBase}/auth/refresh`,
    maxAge: config.jwt.refreshTtlSeconds * 1000,
  };
}

function sendTokens(
  req: Request,
  res: Response,
  result: AuthService.VerifyOtpResult,
) {
  if (['web', 'admin'].includes(platformFromRequest(req))) {
    res.cookie('sbms_refresh', result.refresh_token, authCookieOptions());
    return SbmsApiResponse.success(req, res, {
      access_token: result.access_token,
      expires_in: result.expires_in,
      session: result.session,
      user: result.user,
    });
  }
  return SbmsApiResponse.success(req, res, result);
}

function refreshTokenFromRequest(req: Request): string {
  const bodyToken = req.body?.refresh_token;
  if (typeof bodyToken === 'string' && bodyToken.length > 0) return bodyToken;
  const cookie = req.headers.cookie?.split(';')
    .map((part) => part.trim())
    .find((part) => part.startsWith('sbms_refresh='));
  return cookie?.slice('sbms_refresh='.length) || '';
}

const AuthController = {
  async register(req: Request, res: Response, next: NextFunction) {
    try {
      const {
        account_type: accountType,
        full_name: fullName,
        phone,
        email,
        password,
        date_of_birth: dateOfBirth,
        locale,
        terms_accepted: termsAccepted,
      } = req.body;
      const result = await AuthService.register({
        accountType,
        fullName,
        phone,
        email,
        password,
        dateOfBirth,
        locale,
        termsAccepted,
      });
      return SbmsApiResponse.success(req, res, result, 201);
    } catch (err) {
      return next(err);
    }
  },

  async sendOtp(req: Request, res: Response, next: NextFunction) {
    try {
      const { destination, channel, purpose } = req.body;
      const result = await AuthService.sendOtp(destination, channel, purpose);
      return SbmsApiResponse.success(req, res, result);
    } catch (err) {
      return next(err);
    }
  },

  async verifyOtp(req: Request, res: Response, next: NextFunction) {
    try {
      const { challenge_id: challengeId, code } = req.body;
      const ipAddress = req.ip ?? req.socket.remoteAddress;
      const userAgent = req.headers['user-agent'] ?? '';
      const result = await AuthService.verifyOtp(
        challengeId,
        code,
        deviceIdFromRequest(req),
        platformFromRequest(req),
        ipAddress,
        userAgent ?? '',
      );
      return sendTokens(req, res, result);
    } catch (err) {
      return next(err);
    }
  },

  async login(req: Request, res: Response, next: NextFunction) {
    try {
      const { identifier, password } = req.body;
      const result = await AuthService.login(
        identifier,
        password,
        deviceIdFromRequest(req),
        platformFromRequest(req),
        req.ip ?? req.socket.remoteAddress,
        req.get('user-agent') ?? '',
      );
      if ('mfa_required' in result) {
        return SbmsApiResponse.error(
          req,
          res,
          401,
          'MFA_REQUIRED',
          'Multi-factor authentication is required',
          { mfa_challenge_id: result.mfa_challenge_id },
        );
      }
      return sendTokens(req, res, result);
    } catch (err) {
      return next(err);
    }
  },

  async refreshToken(req: Request, res: Response, next: NextFunction) {
    try {
      const refreshToken = refreshTokenFromRequest(req);
      const deviceId = req.get('x-device-id') || '';
      const result = await AuthService.refreshToken(
        refreshToken,
        deviceId,
        platformFromRequest(req),
        req.ip ?? req.socket.remoteAddress,
        req.get('user-agent') ?? '',
      );
      return sendTokens(req, res, result);
    } catch (err) {
      return next(err);
    }
  },

  async completeMfaChallenge(req: Request, res: Response, next: NextFunction) {
    try {
      const { mfa_challenge_id: challengeId, code } = req.body;
      const result = await AuthService.completeMfaChallenge(
        challengeId,
        code,
        deviceIdFromRequest(req),
        platformFromRequest(req),
        req.ip ?? req.socket.remoteAddress,
        req.get('user-agent') ?? '',
      );
      return sendTokens(req, res, result);
    } catch (err) {
      return next(err);
    }
  },

  async forgotPassword(req: Request, res: Response, next: NextFunction) {
    try {
      const result = await AuthService.forgotPassword(req.body.destination);
      return SbmsApiResponse.success(req, res, result);
    } catch (err) {
      return next(err);
    }
  },

  async resetPassword(req: Request, res: Response, next: NextFunction) {
    try {
      const { destination, otp_challenge_id: challengeId, code, new_password: newPassword } = req.body;
      const result = await AuthService.resetPassword(destination, challengeId, code, newPassword);
      return SbmsApiResponse.success(req, res, result);
    } catch (err) {
      return next(err);
    }
  },

  async logout(req: Request, res: Response, next: NextFunction) {
    try {
      const sessionId = req.sbmsUser!.sessionId;
      await AuthService.logout(sessionId);
      res.clearCookie('sbms_refresh', authCookieOptions());
      return res.status(204).end();
    } catch (err) {
      return next(err);
    }
  },

  async logoutAll(req: Request, res: Response, next: NextFunction) {
    try {
      await AuthService.logoutAll(req.sbmsUser!.id);
      res.clearCookie('sbms_refresh', authCookieOptions());
      return res.status(204).end();
    } catch (err) {
      return next(err);
    }
  },

  async listSessions(req: Request, res: Response, next: NextFunction) {
    try {
      const sessions = await AuthService.listSessions(
        req.sbmsUser!.id,
        req.sbmsUser!.sessionId,
      );
      return SbmsApiResponse.success(req, res, sessions);
    } catch (err) {
      return next(err);
    }
  },

  async revokeSession(req: Request, res: Response, next: NextFunction) {
    try {
      const { sessionId } = req.params;
      if (typeof sessionId !== 'string') {
        return next(Object.assign(new Error('Invalid session ID'), {
          status: 400,
          errorCode: 'INVALID_SESSION_ID',
        }));
      }
      await AuthService.revokeSession(req.sbmsUser!.id, sessionId);
      return res.status(204).end();
    } catch (err) {
      return next(err);
    }
  },

  async switchRole(req: Request, res: Response, next: NextFunction) {
    try {
      const result = await AuthService.switchRole(
        req.sbmsUser!.id,
        req.sbmsUser!.sessionId,
        req.body.role,
      );
      return SbmsApiResponse.success(req, res, result);
    } catch (err) {
      return next(err);
    }
  },

  async requestEmailChange(req: Request, res: Response, next: NextFunction) {
    try {
      const result = await AuthService.requestEmailChange(
        req.sbmsUser!.id,
        req.body.email,
      );
      return SbmsApiResponse.success(req, res, result);
    } catch (err) {
      return next(err);
    }
  },

  async verifyEmailChange(req: Request, res: Response, next: NextFunction) {
    try {
      const { challenge_id: challengeId, code } = req.body;
      await AuthService.verifyEmailChange(req.sbmsUser!.id, challengeId, code);
      return res.status(204).end();
    } catch (err) {
      return next(err);
    }
  },

  async enrollMfa(req: Request, res: Response, next: NextFunction) {
    try {
      const result = await AuthService.enrollMfa(req.sbmsUser!.id);
      return SbmsApiResponse.success(req, res, result);
    } catch (err) {
      return next(err);
    }
  },

  async verifyMfaEnrollment(req: Request, res: Response, next: NextFunction) {
    try {
      const result = await AuthService.verifyMfaEnrollment(
        req.sbmsUser!.id,
        req.body.code,
      );
      return SbmsApiResponse.success(req, res, result);
    } catch (err) {
      return next(err);
    }
  },

  async disableMfa(req: Request, res: Response, next: NextFunction) {
    try {
      const result = await AuthService.disableMfa(
        req.sbmsUser!.id,
        req.body.password,
        req.body.code,
      );
      return SbmsApiResponse.success(req, res, result);
    } catch (err) {
      return next(err);
    }
  },

  async getMe(req: Request, res: Response, next: NextFunction) {
    try {
      const userId = req.sbmsUser!.id;
      const user = await AuthService.getMe(userId, req.sbmsUser!.sessionId);
      return SbmsApiResponse.success(req, res, user);
    } catch (err) {
      return next(err);
    }
  },

  async updateMe(req: Request, res: Response, next: NextFunction) {
    try {
      const userId = req.sbmsUser!.id;
      const { full_name, bio, avatar_url, gender, dob, language_pref, locale, timezone, city } = req.body;
      const user = await AuthService.updateMe(userId, req.sbmsUser!.sessionId, {
        fullName: full_name,
        bio,
        avatarUrl: avatar_url,
        gender,
        dob,
        languagePref: language_pref,
        locale,
        timezone,
        city,
      });
      return SbmsApiResponse.success(req, res, user);
    } catch (err) {
      return next(err);
    }
  },
};

export default AuthController;
