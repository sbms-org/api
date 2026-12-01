/**
 * src/services/sbms/auth.service.ts
 *
 * SBMS authentication business logic.
 * All DB calls go through raw queries on `dataSource` — no TypeORM Repository
 * is used so that we stay out of TypeORM's entity state management and keep
 * the dependency surface small for unit-testing via mock.
 */

import bcrypt from 'bcrypt';
import crypto from 'crypto';
import jwt from 'jwt-simple';
import { v4 as uuidv4 } from 'uuid';
import { dataSource } from '../../configurations/db.config';
import { config } from '../../configurations/env.config';
import logger from '../../configurations/logger';

// Role UUID from seeds (migration 0013)
const CLIENT_ROLE_ID = '00000001-0000-4000-a000-000000000001';
const CLIENT_ROLE_CODE = 'client';

// -------------------------------------------------------------------------
// Helpers
// -------------------------------------------------------------------------

function makeError(message: string, status: number, errorCode: string): Error & { status: number; errorCode: string } {
  const err = new Error(message) as Error & { status: number; errorCode: string };
  err.status = status;
  err.errorCode = errorCode;
  return err;
}

async function hashBcrypt(value: string): Promise<string> {
  return bcrypt.hash(value, 10);
}

function generateOtp(): string {
  return String(Math.floor(100000 + Math.random() * 900000));
}

function generateRefreshToken(): string {
  return crypto.randomBytes(48).toString('hex');
}

function issueJwt(userId: string, roles: string[], sessionId: string): string {
  const nowSec = Math.floor(Date.now() / 1000);
  const payload = {
    sub: userId,
    roles,
    sid: sessionId,
    iat: nowSec,
    exp: nowSec + config.jwt.accessTtlSeconds,
  };
  return jwt.encode(payload, config.jwt.secret);
}

// -------------------------------------------------------------------------
// register
// -------------------------------------------------------------------------

export async function register(phone: string, fullName: string): Promise<{ message: string }> {
  const rows = await dataSource.query(
    'SELECT id, is_verified_phone FROM users WHERE phone = ? LIMIT 1',
    [phone],
  );

  let userId: string;

  if (rows && rows.length > 0) {
    const existing = rows[0];
    if (existing.is_verified_phone) {
      throw makeError('Phone already registered', 409, 'PHONE_ALREADY_REGISTERED');
    }
    userId = existing.id;
  } else {
    userId = uuidv4();
    await dataSource.query(
      `INSERT INTO users (id, phone, full_name, is_active, is_verified_phone, status, password_hash)
       VALUES (?, ?, ?, 1, 0, 'pending', '')`,
      [userId, phone, fullName],
    );
  }

  await _insertOtp(phone, 'register', 'phone_verification', userId);
  return { message: 'OTP sent' };
}

// -------------------------------------------------------------------------
// sendOtp
// -------------------------------------------------------------------------

export async function sendOtp(phone: string, type: string = 'login'): Promise<{ message: string }> {
  const purpose = type === 'phone_verification' ? 'register' : 'login';

  const rows = await dataSource.query(
    'SELECT id, locked_until FROM users WHERE phone = ? LIMIT 1',
    [phone],
  );
  if (!rows || rows.length === 0) throw makeError('User not found', 404, 'USER_NOT_FOUND');

  const user = rows[0];
  if (user.locked_until && new Date(user.locked_until) > new Date()) {
    throw makeError('Account locked', 403, 'ACCOUNT_LOCKED');
  }

  // Rate limit: if unexpired OTP for same identifier+type created < 60s ago → 429
  const recent = await dataSource.query(
    `SELECT id FROM otp_codes
     WHERE identifier = ? AND type = ? AND expires_at > NOW() AND TIMESTAMPDIFF(SECOND, created_at, NOW()) < 60
     LIMIT 1`,
    [phone, type],
  );
  if (recent && recent.length > 0) {
    throw makeError('OTP rate limited — wait 60 seconds', 429, 'OTP_RATE_LIMITED');
  }

  await _insertOtp(phone, purpose, type, user.id);
  return { message: 'OTP sent' };
}

// -------------------------------------------------------------------------
// verifyOtp
// -------------------------------------------------------------------------

export interface VerifyOtpResult {
  access_token: string;
  refresh_token: string;
  expires_in: number;
  user: {
    id: string;
    phone: string;
    full_name: string;
    roles: string[];
  };
}

export async function verifyOtp(
  phone: string,
  otpCode: string,
  type: string = 'login',
  ipAddress?: string,
  userAgent?: string,
): Promise<VerifyOtpResult> {
  const userRows = await dataSource.query(
    'SELECT id, phone, full_name, locked_until, failed_login_attempts FROM users WHERE phone = ? LIMIT 1',
    [phone],
  );
  if (!userRows || userRows.length === 0) {
    throw makeError('Invalid credentials', 401, 'INVALID_CREDENTIALS');
  }

  const user = userRows[0];
  if (user.locked_until && new Date(user.locked_until) > new Date()) {
    throw makeError('Account locked', 403, 'ACCOUNT_LOCKED');
  }

  const otpRows = await dataSource.query(
    'SELECT id, code_hash, attempts, expires_at FROM otp_codes WHERE identifier = ? AND type = ? ORDER BY created_at DESC LIMIT 1',
    [phone, type],
  );

  if (!otpRows || otpRows.length === 0 || new Date(otpRows[0].expires_at) < new Date()) {
    if (otpRows?.length > 0) {
      await dataSource.query('DELETE FROM otp_codes WHERE id = ?', [otpRows[0].id]);
    }
    throw makeError('OTP expired', 400, 'OTP_EXPIRED');
  }

  const otpRow = otpRows[0];

  if (otpRow.attempts >= 5) {
    await dataSource.query('DELETE FROM otp_codes WHERE id = ?', [otpRow.id]);
    const lockUntil = new Date(Date.now() + 15 * 60 * 1000);
    await dataSource.query(
      'UPDATE users SET failed_login_attempts = failed_login_attempts + 1, locked_until = ? WHERE id = ?',
      [lockUntil, user.id],
    );
    throw makeError('OTP max attempts exceeded', 400, 'OTP_MAX_ATTEMPTS');
  }

  const valid = await bcrypt.compare(otpCode, otpRow.code_hash);
  if (!valid) {
    await dataSource.query(
      'UPDATE otp_codes SET attempts = attempts + 1 WHERE id = ?',
      [otpRow.id],
    );
    await dataSource.query(
      'UPDATE users SET failed_login_attempts = failed_login_attempts + 1 WHERE id = ?',
      [user.id],
    );
    throw makeError('Invalid OTP', 400, 'INVALID_OTP');
  }

  // Success — clean up
  await dataSource.query('DELETE FROM otp_codes WHERE id = ?', [otpRow.id]);
  await dataSource.query(
    'UPDATE users SET is_verified_phone = 1, failed_login_attempts = 0, locked_until = NULL, status = \'active\' WHERE id = ?',
    [user.id],
  );

  // Load roles
  const roleRows = await dataSource.query(
    `SELECT r.code FROM user_roles ur
     JOIN roles r ON r.id = ur.role_id
     WHERE ur.user_id = ? AND ur.is_active = 1 AND (ur.expires_at IS NULL OR ur.expires_at > NOW())`,
    [user.id],
  );
  let roles: string[] = roleRows.map((r: { code: string }) => r.code);

  // Auto-assign client role if none
  if (roles.length === 0) {
    const urId = uuidv4();
    await dataSource.query(
      `INSERT INTO user_roles (id, user_id, role_id, scope_key, is_active, granted_at)
       VALUES (?, ?, ?, '', 1, NOW(3))`,
      [urId, user.id, CLIENT_ROLE_ID],
    );
    roles = [CLIENT_ROLE_CODE];
  }

  // Create session
  const rawRefreshToken = generateRefreshToken();
  const refreshHash = await hashBcrypt(rawRefreshToken);
  const sessionId = uuidv4();
  const expiresAt = new Date(Date.now() + config.jwt.refreshTtlSeconds * 1000);

  await dataSource.query(
    `INSERT INTO sessions (id, user_id, refresh_token_hash, ip_address, user_agent, last_active, expires_at, is_revoked)
     VALUES (?, ?, ?, ?, ?, NOW(3), ?, 0)`,
    [sessionId, user.id, refreshHash, ipAddress ?? null, userAgent ?? null, expiresAt],
  );

  const accessToken = issueJwt(user.id, roles, sessionId);

  return {
    access_token: accessToken,
    refresh_token: rawRefreshToken,
    expires_in: config.jwt.accessTtlSeconds,
    user: {
      id: user.id,
      phone: user.phone,
      full_name: user.full_name,
      roles,
    },
  };
}

// -------------------------------------------------------------------------
// refreshToken
// -------------------------------------------------------------------------

export async function refreshToken(
  rawRefreshToken: string,
  sessionId: string,
): Promise<VerifyOtpResult> {
  const sessRows = await dataSource.query(
    'SELECT id, user_id, refresh_token_hash, is_revoked, expires_at FROM sessions WHERE id = ? LIMIT 1',
    [sessionId],
  );

  if (!sessRows || sessRows.length === 0) {
    throw makeError('Invalid refresh token', 401, 'INVALID_REFRESH_TOKEN');
  }

  const session = sessRows[0];

  if (session.is_revoked || new Date(session.expires_at) < new Date()) {
    // Also revoke on reuse attempt
    await dataSource.query('UPDATE sessions SET is_revoked = 1, revoked_at = NOW(3) WHERE id = ?', [sessionId]);
    throw makeError('Invalid refresh token', 401, 'INVALID_REFRESH_TOKEN');
  }

  const valid = await bcrypt.compare(rawRefreshToken, session.refresh_token_hash);
  if (!valid) {
    // Refresh token reuse detection — revoke session
    await dataSource.query('UPDATE sessions SET is_revoked = 1, revoked_at = NOW(3) WHERE id = ?', [sessionId]);
    throw makeError('Invalid refresh token', 401, 'INVALID_REFRESH_TOKEN');
  }

  // Rotate
  const newRawToken = generateRefreshToken();
  const newHash = await hashBcrypt(newRawToken);
  const newExpiresAt = new Date(Date.now() + config.jwt.refreshTtlSeconds * 1000);

  await dataSource.query(
    'UPDATE sessions SET refresh_token_hash = ?, last_active = NOW(3), expires_at = ? WHERE id = ?',
    [newHash, newExpiresAt, sessionId],
  );

  const userRows = await dataSource.query(
    'SELECT id, phone, full_name FROM users WHERE id = ? LIMIT 1',
    [session.user_id],
  );
  const user = userRows[0];

  const roleRows = await dataSource.query(
    `SELECT r.code FROM user_roles ur
     JOIN roles r ON r.id = ur.role_id
     WHERE ur.user_id = ? AND ur.is_active = 1 AND (ur.expires_at IS NULL OR ur.expires_at > NOW())`,
    [user.id],
  );
  const roles: string[] = roleRows.map((r: { code: string }) => r.code);

  const accessToken = issueJwt(user.id, roles, sessionId);

  return {
    access_token: accessToken,
    refresh_token: newRawToken,
    expires_in: config.jwt.accessTtlSeconds,
    user: { id: user.id, phone: user.phone, full_name: user.full_name, roles },
  };
}

// -------------------------------------------------------------------------
// logout
// -------------------------------------------------------------------------

export async function logout(sessionId: string): Promise<void> {
  await dataSource.query(
    'UPDATE sessions SET is_revoked = 1, revoked_at = NOW(3) WHERE id = ?',
    [sessionId],
  );
}

// -------------------------------------------------------------------------
// getMe
// -------------------------------------------------------------------------

export async function getMe(userId: string): Promise<object> {
  const rows = await dataSource.query(
    `SELECT id, phone, email, full_name, avatar_url, bio, gender, date_of_birth,
            language_pref, city, country, is_active, is_verified_phone, created_at, updated_at
     FROM users WHERE id = ? LIMIT 1`,
    [userId],
  );
  if (!rows || rows.length === 0) throw makeError('User not found', 404, 'USER_NOT_FOUND');

  const user = rows[0];

  const roleRows = await dataSource.query(
    `SELECT r.code, r.name, rp.scope
     FROM user_roles ur
     JOIN roles r ON r.id = ur.role_id
     LEFT JOIN role_permissions rp ON rp.role_id = ur.role_id
     WHERE ur.user_id = ? AND ur.is_active = 1 AND (ur.expires_at IS NULL OR ur.expires_at > NOW())`,
    [userId],
  );

  // Distinct roles
  const roleSet = new Set<string>();
  roleRows.forEach((r: { code: string }) => roleSet.add(r.code));

  return { ...user, roles: Array.from(roleSet) };
}

// -------------------------------------------------------------------------
// updateMe
// -------------------------------------------------------------------------

export async function updateMe(
  userId: string,
  updates: {
    fullName?: string;
    bio?: string;
    avatarUrl?: string;
    gender?: string;
    dob?: string;
    languagePref?: string;
    city?: string;
  },
): Promise<object> {
  const fields: string[] = [];
  const values: unknown[] = [];

  if (updates.fullName !== undefined) { fields.push('full_name = ?'); values.push(updates.fullName); }
  if (updates.bio !== undefined) { fields.push('bio = ?'); values.push(updates.bio); }
  if (updates.avatarUrl !== undefined) { fields.push('avatar_url = ?'); values.push(updates.avatarUrl); }
  if (updates.gender !== undefined) { fields.push('gender = ?'); values.push(updates.gender); }
  if (updates.dob !== undefined) { fields.push('date_of_birth = ?'); values.push(updates.dob); }
  if (updates.languagePref !== undefined) { fields.push('language_pref = ?'); values.push(updates.languagePref); }
  if (updates.city !== undefined) { fields.push('city = ?'); values.push(updates.city); }

  if (fields.length === 0) throw makeError('No fields to update', 400, 'NO_FIELDS');

  values.push(userId);
  await dataSource.query(`UPDATE users SET ${fields.join(', ')}, updated_at = NOW(3) WHERE id = ?`, values);
  return getMe(userId);
}

// -------------------------------------------------------------------------
// Private helpers
// -------------------------------------------------------------------------

async function _insertOtp(
  phone: string,
  purpose: string,
  type: string,
  _userId: string,
): Promise<void> {
  // Delete old OTPs for same identifier+type
  await dataSource.query('DELETE FROM otp_codes WHERE identifier = ? AND type = ?', [phone, type]);

  const code = generateOtp();
  const hash = await hashBcrypt(code);
  const id = uuidv4();
  const expiresAt = new Date(Date.now() + 10 * 60 * 1000);

  await dataSource.query(
    `INSERT INTO otp_codes (id, destination, identifier, channel, purpose, type, code_hash, attempts, max_attempts, expires_at)
     VALUES (?, ?, ?, 'sms', ?, ?, ?, 0, 5, ?)`,
    [id, phone, phone, purpose, type, hash, expiresAt],
  );

  if (config.app.nodeEnv !== 'production') {
    logger.info(`[DEV OTP] phone=${phone} type=${type} code=${code}`);
    // eslint-disable-next-line no-console
    console.log(`[DEV OTP] phone=${phone} type=${type} code=${code}`);
  }
}
