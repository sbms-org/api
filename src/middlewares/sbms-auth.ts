/**
 * src/middlewares/sbms-auth.ts
 *
 * JWT authentication middleware for SBMS routes.
 * Validates the Bearer token, checks session revocation, and attaches
 * req.sbmsUser = { id, roles, sessionId } to the request.
 *
 * `resolveSbmsUser()` is also used by the Socket.IO handshake so HTTP and
 * realtime connections share exactly the same session and role checks.
 */

import { Request, Response, NextFunction } from 'express';
import jwt from 'jwt-simple';
import { dataSource } from '../configurations/db.config';
import { config } from '../configurations/env.config';
import { SbmsApiResponse } from '../utils/SbmsApiResponse';
import logger from '../configurations/logger';

export interface SbmsUser {
  id: string;
  roles: string[];
  sessionId: string;
  activeRole: string;
}

export interface SbmsAuthFailure {
  status: number;
  code: string;
  message: string;
}

export type SbmsAuthResult =
  | { user: SbmsUser }
  | { error: SbmsAuthFailure };

declare global {
  namespace Express {
    interface Request {
      sbmsUser?: SbmsUser;
    }
  }
}

interface TokenPayload {
  iss?: string;
  aud?: string;
  sub?: string;
  roles?: unknown;
  role?: string;
  sid?: string;
  exp?: number;
}

function failure(
  status: number,
  code: string,
  message: string,
): SbmsAuthResult {
  return { error: { status, code, message } };
}

/**
 * Validate an access token and resolve the live session/role state.
 *
 * `allowSuspended` keeps the logout endpoint usable for suspended accounts,
 * matching the behaviour the Express middleware had before this was shared.
 */
export async function resolveSbmsUser(
  token: string,
  options: { allowSuspended?: boolean } = {},
): Promise<SbmsAuthResult> {
  let payload: TokenPayload;
  try {
    payload = jwt.decode(token, config.jwt.secret);
  } catch {
    return failure(401, 'UNAUTHORIZED', 'Invalid token');
  }

  const nowSec = Math.floor(Date.now() / 1000);
  if (
    !payload.sub ||
    !payload.sid ||
    !payload.role ||
    !Array.isArray(payload.roles) ||
    !payload.roles.every((role) => typeof role === 'string') ||
    payload.iss !== config.jwt.issuer ||
    payload.aud !== config.jwt.audience
  ) {
    return failure(401, 'UNAUTHORIZED', 'Invalid token');
  }
  if (!payload.exp || payload.exp <= nowSec) {
    return failure(401, 'TOKEN_EXPIRED', 'Token expired');
  }

  try {
    const rows = await dataSource.query(
      `SELECT s.is_revoked, s.expires_at, s.active_role_id,
              active_role.code AS active_role, u.status, u.is_active
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       LEFT JOIN roles active_role ON active_role.id = s.active_role_id
       WHERE s.id = ? AND s.user_id = ? AND s.expires_at > NOW(3)
       LIMIT 1`,
      [payload.sid, payload.sub],
    );
    if (!rows?.length || rows[0].is_revoked) {
      return failure(401, 'UNAUTHORIZED', 'Session revoked or expired');
    }

    const accountSuspended = ['suspended', 'banned', 'deactivated'].includes(
      rows[0].status,
    );
    if (accountSuspended) {
      if (!options.allowSuspended) {
        return failure(403, 'ACCOUNT_SUSPENDED', 'Account is suspended');
      }
      return {
        user: {
          id: payload.sub,
          roles: payload.roles,
          sessionId: payload.sid,
          activeRole: payload.role,
        },
      };
    }
    if (!rows[0].is_active || rows[0].status !== 'active') {
      return failure(403, 'ACCOUNT_INACTIVE', 'Account is not active');
    }

    const roleRows: Array<{ code: string }> = await dataSource.query(
      `SELECT DISTINCT r.code
       FROM user_roles ur
       JOIN roles r ON r.id = ur.role_id
       WHERE ur.user_id = ? AND ur.is_active = 1
         AND (ur.expires_at IS NULL OR ur.expires_at > NOW())`,
      [payload.sub],
    );
    const roles = roleRows.map((role) => role.code);
    if (
      typeof rows[0].active_role !== 'string' ||
      rows[0].active_role !== payload.role ||
      !roles.includes(rows[0].active_role)
    ) {
      return failure(401, 'TOKEN_ROLE_STALE', 'Active role has changed');
    }

    return {
      user: {
        id: payload.sub,
        roles,
        sessionId: payload.sid,
        activeRole: rows[0].active_role,
      },
    };
  } catch (error) {
    logger.error('SBMS authentication lookup failed', error);
    return failure(503, 'AUTH_UNAVAILABLE', 'Authentication is unavailable');
  }
}

export const sbmsAuth = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  const authHeader = req.headers.authorization;
  const tokenMatch = typeof authHeader === 'string'
    ? authHeader.match(/^Bearer\s+(\S+)$/i)
    : null;
  if (!tokenMatch) {
    SbmsApiResponse.error(req, res, 401, 'UNAUTHORIZED', 'No token provided');
    return;
  }

  const isLogout = req.method === 'POST' && req.path === '/logout';
  const result = await resolveSbmsUser(tokenMatch[1], {
    allowSuspended: isLogout,
  });
  if ('error' in result) {
    SbmsApiResponse.error(
      req,
      res,
      result.error.status,
      result.error.code,
      result.error.message,
    );
    return;
  }

  req.sbmsUser = result.user;
  next();
};
