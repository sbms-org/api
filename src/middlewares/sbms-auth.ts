/**
 * src/middlewares/sbms-auth.ts
 *
 * JWT authentication middleware for SBMS routes.
 * Validates the Bearer token, checks session revocation, and attaches
 * req.sbmsUser = { id, roles, sessionId } to the request.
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

declare global {
  namespace Express {
    interface Request {
      sbmsUser?: SbmsUser;
    }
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
  let payload: {
    iss?: string;
    aud?: string;
    sub?: string;
    roles?: unknown;
    role?: string;
    sid?: string;
    exp?: number;
  };
  try {
    payload = jwt.decode(tokenMatch[1], config.jwt.secret);
  } catch (err) {
    SbmsApiResponse.error(req, res, 401, 'UNAUTHORIZED', 'Invalid token');
    return;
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
    SbmsApiResponse.error(req, res, 401, 'UNAUTHORIZED', 'Invalid token');
    return;
  }
  if (!payload.exp || payload.exp <= nowSec) {
    SbmsApiResponse.error(req, res, 401, 'TOKEN_EXPIRED', 'Token expired');
    return;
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
      SbmsApiResponse.error(req, res, 401, 'UNAUTHORIZED', 'Session revoked or expired');
      return;
    }

    const accountSuspended = ['suspended', 'banned', 'deactivated'].includes(rows[0].status);
    const isLogout = req.method === 'POST' && req.path === '/logout';
    if (accountSuspended) {
      if (!isLogout) {
        SbmsApiResponse.error(req, res, 403, 'ACCOUNT_SUSPENDED', 'Account is suspended');
        return;
      }
      req.sbmsUser = {
        id: payload.sub,
        roles: payload.roles,
        sessionId: payload.sid,
        activeRole: payload.role,
      };
      next();
      return;
    }
    if (!rows[0].is_active || rows[0].status !== 'active') {
      SbmsApiResponse.error(req, res, 403, 'ACCOUNT_INACTIVE', 'Account is not active');
      return;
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
      SbmsApiResponse.error(req, res, 401, 'TOKEN_ROLE_STALE', 'Active role has changed');
      return;
    }

    req.sbmsUser = {
      id: payload.sub,
      roles,
      sessionId: payload.sid,
      activeRole: rows[0].active_role,
    };
    next();
  } catch (error) {
    logger.error('SBMS authentication lookup failed', error);
    next(error);
  }
};
