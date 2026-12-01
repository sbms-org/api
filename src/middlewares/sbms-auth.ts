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
import { ApiResponse } from '../utils/ApiResponse';
import logger from '../configurations/logger';

export interface SbmsUser {
  id: string;
  roles: string[];
  sessionId: string;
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
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    ApiResponse.error(res, 'No token provided', 401, 'UNAUTHORIZED');
    return;
  }

  const token = authHeader.slice(7);

  try {
    const payload = jwt.decode(token, config.jwt.secret) as {
      sub: string;
      roles: string[];
      sid: string;
      exp: number;
    };

    if (!payload?.sub || !payload?.sid) {
      ApiResponse.error(res, 'Invalid token', 401, 'UNAUTHORIZED');
      return;
    }

    const nowSec = Math.floor(Date.now() / 1000);
    if (payload.exp && payload.exp < nowSec) {
      ApiResponse.error(res, 'Token expired', 401, 'TOKEN_EXPIRED');
      return;
    }

    // Verify session not revoked
    const rows = await dataSource.query(
      'SELECT is_revoked FROM sessions WHERE id = ? AND expires_at > NOW() LIMIT 1',
      [payload.sid],
    );

    if (!rows || rows.length === 0 || rows[0].is_revoked) {
      ApiResponse.error(res, 'Session revoked or expired', 401, 'UNAUTHORIZED');
      return;
    }

    req.sbmsUser = {
      id: payload.sub,
      roles: Array.isArray(payload.roles) ? payload.roles : [],
      sessionId: payload.sid,
    };

    next();
  } catch (err) {
    logger.error('sbmsAuth token decode error', err);
    ApiResponse.error(res, 'Invalid token', 401, 'UNAUTHORIZED');
  }
};
