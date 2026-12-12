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
import { emailService } from '../email.service';
import { Sms } from '../sms.service';

// Role UUID from seeds (migration 0013)
const CLIENT_ROLE_ID = '00000001-0000-4000-a000-000000000001';
const CLIENT_ROLE_CODE = 'client';
const ROLE_IDS: Record<string, string> = {
  client: CLIENT_ROLE_ID,
  provider: '00000001-0000-4000-a000-000000000002',
};
const BCRYPT_ROUNDS = 12;

type OtpChannel = 'sms' | 'email';
type OtpPurpose =
  'register' | 'login' | 'reset_password' | 'verify_phone' | 'verify_email';

interface RegistrationInput {
  accountType: keyof typeof ROLE_IDS;
  fullName: string;
  phone?: string;
  email?: string;
  password: string;
  dateOfBirth?: string;
  locale: string;
  termsAccepted: boolean;
}

interface OtpChallenge {
  otp_challenge_id: string;
  otp_expires_at: string;
}

// -------------------------------------------------------------------------
// Helpers
// -------------------------------------------------------------------------

function makeError(
  message: string,
  status: number,
  errorCode: string,
): Error & { status: number; errorCode: string } {
  const err = new Error(message) as Error & {
    status: number;
    errorCode: string;
  };
  err.status = status;
  err.errorCode = errorCode;
  return err;
}

async function hashBcrypt(value: string): Promise<string> {
  return bcrypt.hash(value, BCRYPT_ROUNDS);
}

function generateOtp(): string {
  return String(crypto.randomInt(100000, 1000000));
}

/**
 * True when the adapter for the requested channel has enough configuration to
 * actually deliver a code. Registration uses a fixed code only while the
 * channel it selected is unconfigured; once that channel's secrets are
 * provided the normal random code path is used automatically.
 */
const OTP_PLACEHOLDER_VALUES = new Set([
  'smtp.example.com',
  'your-email@example.com',
  'change_me',
]);

function otpValueConfigured(value: string): boolean {
  return value !== '' && !OTP_PLACEHOLDER_VALUES.has(value);
}

function otpDeliveryConfigured(channel: OtpChannel): boolean {
  if (channel === 'sms') {
    const { providerHost, providerUsername, providerPassword, textFrom } = config.sms;
    return (
      otpValueConfigured(providerHost) &&
      otpValueConfigured(providerUsername) &&
      otpValueConfigured(providerPassword) &&
      otpValueConfigured(textFrom)
    );
  }
  const { host, user, pass } = config.smtp;
  return (
    otpValueConfigured(host) &&
    otpValueConfigured(user) &&
    otpValueConfigured(pass)
  );
}

function isAtLeastEighteen(dateOfBirth: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateOfBirth)) return false;
  const birthDate = new Date(`${dateOfBirth}T00:00:00.000Z`);
  if (Number.isNaN(birthDate.getTime()) || birthDate.toISOString().slice(0, 10) !== dateOfBirth) {
    return false;
  }
  const eighteenthBirthday = new Date(birthDate);
  eighteenthBirthday.setUTCFullYear(eighteenthBirthday.getUTCFullYear() + 18);
  return eighteenthBirthday.getTime() <= Date.now();
}

function generateRefreshToken(): string {
  return crypto.randomBytes(48).toString('hex');
}

async function recordAuthEvent(
  query: typeof dataSource.query,
  type: string,
  userId: string | null,
  deviceId: string,
  ipAddress?: string,
  userAgent?: string,
  identifier?: string,
): Promise<void> {
  const payload = {
    device_id: deviceId,
    ...(identifier
      ? { identifier_hash: hashRefreshToken(identifier.trim().toLowerCase()) }
      : {}),
  };
  await query(
    `INSERT INTO activity_events
      (id, type, actor_id, entity_type, entity_id, payload, ip_address, user_agent, occurred_at)
     VALUES (?, ?, ?, 'auth', ?, ?, ?, ?, NOW(3))`,
    [
      uuidv4(),
      type,
      userId,
      userId,
      JSON.stringify(payload),
      ipAddress ?? null,
      userAgent ?? null,
    ],
  );
}

function hashRefreshToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function issueJwt(
  userId: string,
  roles: string[],
  sessionId: string,
  activeRole: string,
): string {
  const nowSec = Math.floor(Date.now() / 1000);
  const payload = {
    iss: config.jwt.issuer,
    aud: config.jwt.audience,
    sub: userId,
    role: activeRole,
    roles,
    sid: sessionId,
    ver: 1,
    jti: uuidv4(),
    iat: nowSec,
    exp: nowSec + config.jwt.accessTtlSeconds,
  };
  return jwt.encode(payload, config.jwt.secret);
}

interface AuthUserRow {
  id: string;
  phone: string | null;
  email: string | null;
  full_name: string;
  status: string;
  locked_until: Date | null;
  preferred_role_id: string | null;
}

interface AuthRoleRow {
  id: string;
  code: string;
}

interface RefreshSessionRow {
  id: string;
  user_id: string;
  device_id: string;
  platform: 'web' | 'android' | 'ios' | 'admin' | 'api';
  active_role_id: string | null;
  refresh_token_hash: string;
  rotated_from: string | null;
  is_revoked: number;
  expires_at: Date;
}

async function createAuthSession(
  query: typeof dataSource.query,
  user: AuthUserRow,
  deviceId: string,
  platform: 'web' | 'android' | 'ios' | 'admin' | 'api',
  ipAddress?: string,
  userAgent?: string,
): Promise<VerifyOtpResult> {
  const roleRows: AuthRoleRow[] = await query(
    `SELECT r.id, r.code FROM user_roles ur
     JOIN roles r ON r.id = ur.role_id
     WHERE ur.user_id = ? AND ur.is_active = 1 AND (ur.expires_at IS NULL OR ur.expires_at > NOW())`,
    [user.id],
  );
  let roles = roleRows.map((role) => role.code);
  let activeRoleId: string;

  if (roles.length === 0) {
    activeRoleId = user.preferred_role_id || CLIENT_ROLE_ID;
    await query(
      `INSERT INTO user_roles (id, user_id, role_id, scope_key, is_active, granted_at)
       VALUES (?, ?, ?, '', 1, NOW(3))
       ON DUPLICATE KEY UPDATE is_active = 1`,
      [uuidv4(), user.id, activeRoleId],
    );
    const roleRowsById: Array<{ code: string }> = await query(
      'SELECT code FROM roles WHERE id = ? LIMIT 1',
      [activeRoleId],
    );
    roles = [roleRowsById[0]?.code || CLIENT_ROLE_CODE];
  } else {
    activeRoleId = roleRows[0].id;
  }

  const rawRefreshToken = generateRefreshToken();
  const refreshHash = hashRefreshToken(rawRefreshToken);
  const sessionId = uuidv4();
  const expiresAt = new Date(Date.now() + config.jwt.refreshTtlSeconds * 1000);
  await query(
    `INSERT INTO sessions
      (id, user_id, device_id, platform, refresh_token_hash, ip_address, user_agent,
       active_role_id, last_active, last_used_at, expires_at, is_revoked)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, NOW(3), NOW(3), ?, 0)`,
    [
      sessionId,
      user.id,
      deviceId,
      platform,
      refreshHash,
      ipAddress ?? null,
      userAgent ?? null,
      activeRoleId,
      expiresAt,
    ],
  );
  await recordAuthEvent(
    query,
    'auth.session_created',
    user.id,
    deviceId,
    ipAddress,
    userAgent,
  );

  return {
    access_token: issueJwt(user.id, roles, sessionId, roles[0]),
    refresh_token: rawRefreshToken,
    expires_in: config.jwt.accessTtlSeconds,
    session: { id: sessionId, device_id: deviceId },
    user: {
      id: user.id,
      phone: user.phone || undefined,
      email: user.email || undefined,
      full_name: user.full_name,
      roles,
    },
  };
}

async function createMfaChallenge(
  query: typeof dataSource.query,
  userId: string,
): Promise<{ mfa_required: true; mfa_challenge_id: string }> {
  const challengeId = uuidv4();
  const markerHash = hashRefreshToken(crypto.randomBytes(32).toString('hex'));
  const expiresAt = new Date(Date.now() + 5 * 60 * 1000);
  await query(
    `INSERT INTO otp_codes
      (id, destination, identifier, channel, purpose, type, code_hash, attempts, max_attempts, expires_at)
     VALUES (?, ?, ?, 'email', 'login', 'mfa', ?, 0, 5, ?)`,
    [challengeId, userId, userId, markerHash, expiresAt],
  );
  return { mfa_required: true, mfa_challenge_id: challengeId };
}

const base32Alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

function base32Encode(value: Buffer): string {
  let bits = 0;
  let accumulator = 0;
  let result = '';
  for (const byte of value) {
    accumulator = (accumulator << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      result += base32Alphabet[(accumulator >> (bits - 5)) & 31];
      bits -= 5;
    }
    accumulator &= (1 << bits) - 1;
  }
  if (bits > 0) result += base32Alphabet[(accumulator << (5 - bits)) & 31];
  return result;
}

function base32Decode(value: string): Buffer {
  let bits = 0;
  let accumulator = 0;
  const bytes: number[] = [];
  for (const character of value.toUpperCase().replace(/=+$/, '')) {
    const digit = base32Alphabet.indexOf(character);
    if (digit < 0) throw makeError('Invalid MFA secret', 500, 'MFA_SECRET_INVALID');
    accumulator = (accumulator << 5) | digit;
    bits += 5;
    if (bits >= 8) {
      bytes.push((accumulator >> (bits - 8)) & 255);
      bits -= 8;
      accumulator &= (1 << bits) - 1;
    }
  }
  return Buffer.from(bytes);
}

function mfaEncryptionKey(): Buffer {
  if (!/^[\da-f]{64}$/i.test(config.mfa.encryptionKey)) {
    throw makeError('MFA encryption is not configured', 500, 'MFA_NOT_CONFIGURED');
  }
  return Buffer.from(config.mfa.encryptionKey, 'hex');
}

function encryptMfaSecret(secret: string): Buffer {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', mfaEncryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(secret, 'utf8'), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), encrypted]);
}

function decryptMfaSecret(encryptedValue: Buffer | Uint8Array): string {
  const encrypted = Buffer.from(encryptedValue);
  if (encrypted.length < 29) {
    throw makeError('Stored MFA secret is invalid', 500, 'MFA_SECRET_INVALID');
  }
  const iv = encrypted.subarray(0, 12);
  const tag = encrypted.subarray(12, 28);
  const ciphertext = encrypted.subarray(28);
  const decipher = crypto.createDecipheriv('aes-256-gcm', mfaEncryptionKey(), iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
}

function generateTotp(secret: string, timeMs: number): string {
  const counter = BigInt(Math.floor(timeMs / 30000));
  const counterBytes = Buffer.alloc(8);
  counterBytes.writeBigUInt64BE(counter);
  const digest = crypto.createHmac('sha1', base32Decode(secret)).update(counterBytes).digest();
  const offset = digest[digest.length - 1] & 15;
  const number = digest.readUInt32BE(offset) & 0x7fffffff;
  return String(number % 1000000).padStart(6, '0');
}

function verifyTotp(secret: string, code: string): boolean {
  if (!/^\d{6}$/.test(code)) return false;
  const now = Date.now();
  for (const offset of [-30000, 0, 30000]) {
    const expected = Buffer.from(generateTotp(secret, now + offset));
    const supplied = Buffer.from(code);
    if (crypto.timingSafeEqual(expected, supplied)) return true;
  }
  return false;
}

function readRecoveryHashes(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value.filter((hash): hash is string => typeof hash === 'string');
  }
  if (typeof value === 'string') {
    const parsed: unknown = JSON.parse(value);
    if (Array.isArray(parsed)) {
      return parsed.filter((hash): hash is string => typeof hash === 'string');
    }
  }
  return [];
}

async function checkMfaCode(
  code: string,
  encryptedSecret: Buffer | Uint8Array,
  recoveryValue: unknown,
): Promise<{ valid: boolean; recoveryHashes: string[] }> {
  const recoveryHashes = readRecoveryHashes(recoveryValue);
  const secret = decryptMfaSecret(encryptedSecret);
  if (verifyTotp(secret, code)) return { valid: true, recoveryHashes };
  const suppliedHash = Buffer.from(hashRefreshToken(code.trim().toUpperCase()));

  for (let index = 0; index < recoveryHashes.length; index += 1) {
    const storedHash = Buffer.from(recoveryHashes[index]);
    if (
      suppliedHash.length === storedHash.length &&
      crypto.timingSafeEqual(suppliedHash, storedHash)
    ) {
      return {
        valid: true,
        recoveryHashes: recoveryHashes.filter((_, hashIndex) => hashIndex !== index),
      };
    }
  }
  return { valid: false, recoveryHashes };
}

// -------------------------------------------------------------------------
// register
// -------------------------------------------------------------------------

export async function register(input: RegistrationInput): Promise<{
  user_id: string;
  status: 'pending';
  otp_challenge_id: string;
  otp_expires_at: string;
}> {
  if (!input.termsAccepted) {
    throw makeError('Terms must be accepted', 400, 'TERMS_REQUIRED');
  }
  if (!ROLE_IDS[input.accountType]) {
    throw makeError('Unsupported account type', 400, 'INVALID_ACCOUNT_TYPE');
  }
  if (
    input.accountType === 'provider' &&
    (!input.dateOfBirth || !isAtLeastEighteen(input.dateOfBirth))
  ) {
    throw makeError('Providers must be at least 18', 400, 'MINIMUM_AGE_REQUIRED');
  }
  if (Buffer.byteLength(input.password, 'utf8') > 72) {
    throw makeError('Password is too long', 400, 'PASSWORD_TOO_LONG');
  }

  const phone = input.phone?.trim() || null;
  const email = input.email?.trim().toLowerCase() || null;
  const locale = input.locale || 'en';
  if (!phone && !email) {
    throw makeError('Phone or email is required', 400, 'CONTACT_REQUIRED');
  }

  const channel: OtpChannel = phone ? 'sms' : 'email';
  const destination = phone || email!;
  const existingRows = await dataSource.query(
    `SELECT id, status, is_verified_phone, phone_verified_at, email_verified_at
     FROM users
     WHERE (? IS NOT NULL AND phone = ?) OR (? IS NOT NULL AND email = ?)
     LIMIT 1`,
    [phone, phone, email, email],
  );
  const existing = existingRows?.[0];
  if (
    existing &&
    (existing.status === 'active' ||
      existing.is_verified_phone ||
      existing.phone_verified_at ||
      existing.email_verified_at)
  ) {
    throw makeError(
      'Account is already registered',
      409,
      'ACCOUNT_ALREADY_REGISTERED',
    );
  }

  const userId = existing?.id || uuidv4();
  const passwordHash = await hashBcrypt(input.password);
  const roleId = ROLE_IDS[input.accountType];
  if (existing) {
    await dataSource.query(
      `UPDATE users
       SET phone = ?, email = ?, full_name = ?, password_hash = ?, preferred_role_id = ?,
           date_of_birth = ?,
           locale = ?, language_pref = ?, terms_accepted_at = NOW(3), status = 'pending',
           updated_at = NOW(3)
       WHERE id = ?`,
      [
        phone,
        email,
        input.fullName.trim(),
        passwordHash,
        roleId,
        input.dateOfBirth || null,
        locale,
        locale,
        userId,
      ],
    );
  } else {
    await dataSource.query(
      `INSERT INTO users
        (id, phone, email, full_name, password_hash, preferred_role_id, date_of_birth, locale,
         language_pref, terms_accepted_at, is_active, is_verified_phone, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NOW(3), 1, 0, 'pending')`,
      [
        userId,
        phone,
        email,
        input.fullName.trim(),
        passwordHash,
        roleId,
        input.dateOfBirth || null,
        locale,
        locale,
      ],
    );
  }

  const challenge = await _insertOtp(destination, channel, 'register');
  return {
    user_id: userId,
    status: 'pending',
    otp_challenge_id: challenge.otp_challenge_id,
    otp_expires_at: challenge.otp_expires_at,
  };
}

// -------------------------------------------------------------------------
// sendOtp
// -------------------------------------------------------------------------

export async function sendOtp(
  destination: string,
  channel: OtpChannel,
  purpose: OtpPurpose,
): Promise<{ message: string }> {
  if (
    !['sms', 'email'].includes(channel) ||
    purpose !== 'login'
  ) {
    throw makeError(
      'Unsupported OTP channel or purpose',
      400,
      'INVALID_OTP_REQUEST',
    );
  }
  const normalizedDestination =
    channel === 'email' ? destination.trim().toLowerCase() : destination.trim();
  const userRows = await dataSource.query(
    `SELECT id, status, locked_until FROM users
     WHERE ${channel === 'sms' ? 'phone' : 'email'} = ? LIMIT 1`,
    [normalizedDestination],
  );
  const user = userRows?.[0];
  if (user && user.locked_until && new Date(user.locked_until) > new Date()) {
    throw makeError('Account is locked', 403, 'ACCOUNT_LOCKED');
  }

  if (user && user.status === 'active') {
    await _insertOtp(normalizedDestination, channel, purpose);
  }

  return { message: 'If the account is eligible, a code will be sent.' };
}

export interface MfaLoginRequired {
  mfa_required: true;
  mfa_challenge_id: string;
}

export async function login(
  identifier: string,
  password: string,
  deviceId: string,
  platform: 'web' | 'android' | 'ios' | 'admin' | 'api',
  ipAddress?: string,
  userAgent?: string,
): Promise<VerifyOtpResult | MfaLoginRequired> {
  const normalized = identifier.includes('@')
    ? identifier.trim().toLowerCase()
    : identifier.trim();
  const column = identifier.includes('@') ? 'email' : 'phone';
  const rows = await dataSource.query(
    `SELECT id, phone, email, full_name, password_hash, status, is_active, mfa_enabled,
            failed_login_attempts, locked_until, preferred_role_id
     FROM users WHERE ${column} = ? LIMIT 1`,
    [normalized],
  );
  const user = rows?.[0];
  if (!user) {
    await recordAuthEvent(
      dataSource.query.bind(dataSource),
      'auth.login_failed',
      null,
      deviceId,
      ipAddress,
      userAgent,
      normalized,
    );
    throw makeError('Invalid credentials', 401, 'INVALID_CREDENTIALS');
  }
  if (user.locked_until && new Date(user.locked_until) > new Date()) {
    throw makeError('Account is locked', 403, 'ACCOUNT_LOCKED');
  }
  if (!user.is_active || user.status !== 'active') {
    const suspended = ['suspended', 'banned', 'deactivated'].includes(user.status);
    throw makeError(
      suspended ? 'Account is suspended' : 'Account is not active',
      403,
      suspended ? 'ACCOUNT_SUSPENDED' : 'ACCOUNT_INACTIVE',
    );
  }
  const failureRows = await dataSource.query(
    `SELECT COUNT(*) AS failures FROM activity_events
     WHERE actor_id = ? AND type = 'auth.login_failed'
       AND occurred_at >= DATE_SUB(NOW(3), INTERVAL 15 MINUTE)`,
    [user.id],
  );
  const recentFailures = Number(failureRows?.[0]?.failures || 0);

  const valid = typeof user.password_hash === 'string' &&
    user.password_hash.length > 0 &&
    await bcrypt.compare(password, user.password_hash);
  if (!valid) {
    await dataSource.query(
      `UPDATE users
       SET failed_login_attempts = LEAST(failed_login_attempts + 1, 127),
           locked_until = IF(? = 1,
             DATE_ADD(NOW(3), INTERVAL 15 MINUTE), locked_until)
       WHERE id = ?`,
      [recentFailures + 1 >= 5 ? 1 : 0, user.id],
    );
    await recordAuthEvent(
      dataSource.query.bind(dataSource),
      'auth.login_failed',
      user.id,
      deviceId,
      ipAddress,
      userAgent,
      normalized,
    );
    if (recentFailures + 1 >= 5) {
      throw makeError('Account is locked', 403, 'ACCOUNT_LOCKED');
    }
    throw makeError('Invalid credentials', 401, 'INVALID_CREDENTIALS');
  }

  return dataSource.transaction(async (manager) => {
    const query = manager.query.bind(manager);
    const freshRows = await query(
      `SELECT id, phone, email, full_name, password_hash, status, is_active, mfa_enabled,
              failed_login_attempts, locked_until, preferred_role_id
       FROM users WHERE id = ? FOR UPDATE`,
      [user.id],
    );
    const freshUser = freshRows?.[0];
    if (!freshUser || !freshUser.is_active || freshUser.status !== 'active') {
      throw makeError('Account is not active', 403, 'ACCOUNT_INACTIVE');
    }
    if (freshUser.locked_until && new Date(freshUser.locked_until) > new Date()) {
      throw makeError('Account is locked', 403, 'ACCOUNT_LOCKED');
    }
    if (freshUser.mfa_enabled) {
      await query(
        'UPDATE users SET failed_login_attempts = 0, locked_until = NULL WHERE id = ?',
        [freshUser.id],
      );
      return createMfaChallenge(query, freshUser.id);
    }

    await query(
      'UPDATE users SET failed_login_attempts = 0, locked_until = NULL, last_login_at = NOW(3) WHERE id = ?',
      [freshUser.id],
    );
    return createAuthSession(
      query,
      freshUser as AuthUserRow,
      deviceId,
      platform,
      ipAddress,
      userAgent,
    );
  });
}

export async function forgotPassword(
  destination: string,
): Promise<{ message: string; otp_challenge_id?: string; otp_expires_at?: string }> {
  const normalized = destination.includes('@')
    ? destination.trim().toLowerCase()
    : destination.trim();
  const channel: OtpChannel = destination.includes('@') ? 'email' : 'sms';
  const column = channel === 'email' ? 'email' : 'phone';
  const users = await dataSource.query(
    `SELECT id FROM users WHERE ${column} = ? AND status = 'active' LIMIT 1`,
    [normalized],
  );
  if (!users?.length) {
    return { message: 'If the account exists, a reset code will be sent.' };
  }
  // The reset endpoint needs the challenge id. It is a random UUID and not
  // sufficient on its own to reset a password (the 6-digit code is also
  // required), so returning it to the requester does not weaken the flow.
  const challenge = await _insertOtp(normalized, channel, 'reset_password');
  return {
    message: 'If the account exists, a reset code will be sent.',
    otp_challenge_id: challenge.otp_challenge_id,
    otp_expires_at: challenge.otp_expires_at,
  };
}

export async function resetPassword(
  destination: string,
  challengeId: string,
  code: string,
  newPassword: string,
): Promise<{ message: string }> {
  if (Buffer.byteLength(newPassword, 'utf8') < 12 ||
      Buffer.byteLength(newPassword, 'utf8') > 72) {
    throw makeError('Password must be 12 to 72 bytes', 400, 'INVALID_PASSWORD');
  }
  const normalized = destination.includes('@')
    ? destination.trim().toLowerCase()
    : destination.trim();
  const channel: OtpChannel = destination.includes('@') ? 'email' : 'sms';
  const challengeRows = await dataSource.query(
    `SELECT id, destination, channel, purpose, code_hash, attempts, max_attempts,
            expires_at, consumed_at
     FROM otp_codes WHERE id = ? LIMIT 1`,
    [challengeId],
  );
  const challenge = challengeRows?.[0];
  if (!challenge || challenge.purpose !== 'reset_password' ||
      challenge.channel !== channel || challenge.destination !== normalized ||
      challenge.consumed_at || new Date(challenge.expires_at) <= new Date()) {
    throw makeError('Invalid or expired reset code', 400, 'OTP_INVALID');
  }
  if (challenge.attempts >= challenge.max_attempts) {
    throw makeError('Too many verification attempts', 429, 'OTP_MAX_ATTEMPTS');
  }
  if (!await bcrypt.compare(code, challenge.code_hash)) {
    await dataSource.query(
      `UPDATE otp_codes
       SET attempts = attempts + 1
       WHERE id = ? AND consumed_at IS NULL AND attempts < max_attempts`,
      [challenge.id],
    );
    if (challenge.attempts + 1 >= challenge.max_attempts) {
      throw makeError('Too many verification attempts', 429, 'OTP_MAX_ATTEMPTS');
    }
    throw makeError('Invalid or expired reset code', 400, 'OTP_INVALID');
  }

  const passwordHash = await hashBcrypt(newPassword);
  return dataSource.transaction(async (manager) => {
    const query = manager.query.bind(manager);
    const lockedRows = await query(
      `SELECT id, destination, channel, purpose, attempts, max_attempts, expires_at, consumed_at
       FROM otp_codes WHERE id = ? FOR UPDATE`,
      [challengeId],
    );
    const lockedChallenge = lockedRows?.[0];
    if (!lockedChallenge || lockedChallenge.purpose !== 'reset_password' ||
        lockedChallenge.destination !== normalized ||
        lockedChallenge.channel !== channel || lockedChallenge.consumed_at ||
        new Date(lockedChallenge.expires_at) <= new Date() ||
        lockedChallenge.attempts >= lockedChallenge.max_attempts) {
      throw makeError('Invalid or expired reset code', 400, 'OTP_INVALID');
    }
    const consumed = await query(
      `UPDATE otp_codes SET consumed_at = NOW(3)
       WHERE id = ? AND consumed_at IS NULL AND expires_at > NOW(3)
         AND attempts < max_attempts`,
      [challengeId],
    );
    if (!consumed?.affectedRows) {
      throw makeError('Invalid or expired reset code', 400, 'OTP_INVALID');
    }
    const column = channel === 'email' ? 'email' : 'phone';
    const userRows = await query(
      `SELECT id FROM users WHERE ${column} = ? AND status = 'active' LIMIT 1`,
      [normalized],
    );
    if (!userRows?.length) {
      throw makeError('Invalid or expired reset code', 400, 'OTP_INVALID');
    }
    const userId = userRows[0].id;
    await query(
      `UPDATE users
       SET password_hash = ?, failed_login_attempts = 0, locked_until = NULL, updated_at = NOW(3)
       WHERE id = ?`,
      [passwordHash, userId],
    );
    await query(
      `UPDATE sessions SET is_revoked = 1, revoked_at = NOW(3)
       WHERE user_id = ? AND is_revoked = 0`,
      [userId],
    );
    return { message: 'Password reset successfully.' };
  });
}

export async function requestEmailChange(
  userId: string,
  email: string,
): Promise<OtpChallenge> {
  const normalizedEmail = email.trim().toLowerCase();
  const users = await dataSource.query(
    `SELECT id, email FROM users WHERE id = ? LIMIT 1`,
    [userId],
  );
  if (!users?.length) throw makeError('User not found', 404, 'USER_NOT_FOUND');
  if (users[0].email === normalizedEmail) {
    throw makeError('Email address is unchanged', 400, 'EMAIL_UNCHANGED');
  }
  const conflict = await dataSource.query(
    'SELECT id FROM users WHERE email = ? AND id <> ? LIMIT 1',
    [normalizedEmail, userId],
  );
  if (conflict?.length) {
    throw makeError('Email address is already in use', 409, 'EMAIL_ALREADY_REGISTERED');
  }
  return _insertOtp(normalizedEmail, 'email', 'verify_email', userId);
}

export async function verifyEmailChange(
  userId: string,
  challengeId: string,
  code: string,
): Promise<void> {
  const rows = await dataSource.query(
    `SELECT id, destination, identifier, channel, purpose, code_hash, attempts,
            max_attempts, expires_at, consumed_at
     FROM otp_codes WHERE id = ? LIMIT 1`,
    [challengeId],
  );
  const challenge = rows?.[0];
  if (!challenge || challenge.identifier !== userId ||
      challenge.channel !== 'email' || challenge.purpose !== 'verify_email' ||
      challenge.consumed_at || new Date(challenge.expires_at) <= new Date()) {
    throw makeError('Invalid or expired code', 400, 'OTP_INVALID');
  }
  if (challenge.attempts >= challenge.max_attempts) {
    throw makeError('Too many verification attempts', 429, 'OTP_MAX_ATTEMPTS');
  }
  if (!await bcrypt.compare(code, challenge.code_hash)) {
    await dataSource.query(
      `UPDATE otp_codes
       SET attempts = attempts + 1
       WHERE id = ? AND consumed_at IS NULL AND attempts < max_attempts`,
      [challenge.id],
    );
    if (challenge.attempts + 1 >= challenge.max_attempts) {
      throw makeError('Too many verification attempts', 429, 'OTP_MAX_ATTEMPTS');
    }
    throw makeError('Invalid or expired code', 400, 'OTP_INVALID');
  }

  await dataSource.transaction(async (manager) => {
    const query = manager.query.bind(manager);
    const lockedRows = await query(
      `SELECT identifier, destination, channel, purpose, attempts, max_attempts,
              expires_at, consumed_at
       FROM otp_codes WHERE id = ? FOR UPDATE`,
      [challengeId],
    );
    const locked = lockedRows?.[0];
    if (!locked || locked.identifier !== userId ||
        locked.channel !== 'email' || locked.purpose !== 'verify_email' ||
        locked.consumed_at || new Date(locked.expires_at) <= new Date() ||
        locked.attempts >= locked.max_attempts) {
      throw makeError('Invalid or expired code', 400, 'OTP_INVALID');
    }

    const conflict = await query(
      'SELECT id FROM users WHERE email = ? AND id <> ? LIMIT 1',
      [locked.destination, userId],
    );
    if (conflict?.length) {
      throw makeError('Email address is already in use', 409, 'EMAIL_ALREADY_REGISTERED');
    }
    const consumed = await query(
      `UPDATE otp_codes SET consumed_at = NOW(3)
       WHERE id = ? AND consumed_at IS NULL AND expires_at > NOW(3)
         AND attempts < max_attempts`,
      [challengeId],
    );
    if (!consumed?.affectedRows) {
      throw makeError('Invalid or expired code', 400, 'OTP_INVALID');
    }
    const update = await query(
      `UPDATE users SET email = ?, email_verified_at = NOW(3), updated_at = NOW(3)
       WHERE id = ?`,
      [locked.destination, userId],
    );
    if (!update?.affectedRows) {
      throw makeError('User not found', 404, 'USER_NOT_FOUND');
    }
  });
}

export async function enrollMfa(
  userId: string,
): Promise<{ secret: string; otpauth_uri: string; recovery_codes: string[] }> {
  const users = await dataSource.query(
    'SELECT email, mfa_enabled FROM users WHERE id = ? AND status = \'active\' LIMIT 1',
    [userId],
  );
  if (!users?.length) throw makeError('User not found', 404, 'USER_NOT_FOUND');
  if (users[0].mfa_enabled) {
    throw makeError('MFA is already enabled', 409, 'MFA_ALREADY_ENABLED');
  }
  const roleRows: Array<{ code: string }> = await dataSource.query(
    `SELECT r.code FROM user_roles ur
     JOIN roles r ON r.id = ur.role_id
     WHERE ur.user_id = ? AND ur.is_active = 1
       AND (ur.expires_at IS NULL OR ur.expires_at > NOW())`,
    [userId],
  );
  if (!roleRows.some((role) => ['provider', 'administrator'].includes(role.code))) {
    throw makeError('MFA enrollment is not available for this account', 403, 'FORBIDDEN');
  }

  const secret = base32Encode(crypto.randomBytes(20));
  const recoveryCodes = Array.from(
    { length: 10 },
    () => crypto.randomBytes(12).toString('hex').toUpperCase(),
  );
  const recoveryHashes = recoveryCodes.map(hashRefreshToken);
  await dataSource.query(
    `INSERT INTO user_mfa
      (id, user_id, method, secret_encrypted, recovery_codes_hash, enabled_at)
     VALUES (?, ?, 'totp', ?, ?, NULL)
     ON DUPLICATE KEY UPDATE
       method = 'totp', secret_encrypted = VALUES(secret_encrypted),
       recovery_codes_hash = VALUES(recovery_codes_hash), enabled_at = NULL,
       updated_at = NOW(3)`,
    [uuidv4(), userId, encryptMfaSecret(secret), JSON.stringify(recoveryHashes)],
  );

  const accountLabel = users[0].email || userId;
  const label = encodeURIComponent(`ServiceBook:${accountLabel}`);
  const issuer = encodeURIComponent('ServiceBook');
  return {
    secret,
    otpauth_uri: `otpauth://totp/${label}?secret=${secret}&issuer=${issuer}&algorithm=SHA1&digits=6&period=30`,
    recovery_codes: recoveryCodes,
  };
}

export async function verifyMfaEnrollment(
  userId: string,
  code: string,
): Promise<{ enabled: true }> {
  return dataSource.transaction(async (manager) => {
    const query = manager.query.bind(manager);
    const rows = await query(
      `SELECT secret_encrypted, enabled_at, updated_at
       FROM user_mfa WHERE user_id = ? FOR UPDATE`,
      [userId],
    );
    const mfa = rows?.[0];
    if (!mfa || mfa.enabled_at || new Date(mfa.updated_at) < new Date(Date.now() - 15 * 60 * 1000)) {
      throw makeError('MFA enrollment has expired', 400, 'MFA_ENROLLMENT_EXPIRED');
    }
    if (!verifyTotp(decryptMfaSecret(mfa.secret_encrypted), code)) {
      throw makeError('Invalid authenticator code', 400, 'MFA_CODE_INVALID');
    }
    await query(
      'UPDATE user_mfa SET enabled_at = NOW(3), last_used_at = NOW(3) WHERE user_id = ?',
      [userId],
    );
    await query('UPDATE users SET mfa_enabled = 1 WHERE id = ?', [userId]);
    return { enabled: true as const };
  });
}

export async function completeMfaChallenge(
  challengeId: string,
  code: string,
  deviceId: string,
  platform: 'web' | 'android' | 'ios' | 'admin' | 'api',
  ipAddress?: string,
  userAgent?: string,
): Promise<VerifyOtpResult> {
  const challenges = await dataSource.query(
    `SELECT id, destination, type, purpose, attempts, max_attempts, expires_at, consumed_at
     FROM otp_codes WHERE id = ? LIMIT 1`,
    [challengeId],
  );
  const challenge = challenges?.[0];
  if (!challenge || challenge.type !== 'mfa' || challenge.purpose !== 'login' ||
      challenge.consumed_at || new Date(challenge.expires_at) <= new Date()) {
    throw makeError('Invalid or expired MFA challenge', 400, 'MFA_CHALLENGE_INVALID');
  }
  if (challenge.attempts >= challenge.max_attempts) {
    throw makeError('Too many verification attempts', 429, 'OTP_MAX_ATTEMPTS');
  }

  const mfaRows = await dataSource.query(
    `SELECT secret_encrypted, recovery_codes_hash, enabled_at
     FROM user_mfa WHERE user_id = ? LIMIT 1`,
    [challenge.destination],
  );
  const mfa = mfaRows?.[0];
  if (!mfa?.enabled_at) {
    throw makeError('MFA is not enabled for this account', 400, 'MFA_NOT_ENABLED');
  }
  const check = await checkMfaCode(code, mfa.secret_encrypted, mfa.recovery_codes_hash);
  if (!check.valid) {
    await dataSource.query(
      `UPDATE otp_codes SET attempts = attempts + 1
       WHERE id = ? AND consumed_at IS NULL AND attempts < max_attempts`,
      [challengeId],
    );
    if (challenge.attempts + 1 >= challenge.max_attempts) {
      throw makeError('Too many verification attempts', 429, 'OTP_MAX_ATTEMPTS');
    }
    throw makeError('Invalid authenticator code', 400, 'MFA_CODE_INVALID');
  }

  const result = await dataSource.transaction(async (manager) => {
    const query = manager.query.bind(manager);
    const lockedChallenges = await query(
      `SELECT id, destination, type, purpose, attempts, max_attempts, expires_at, consumed_at
       FROM otp_codes WHERE id = ? FOR UPDATE`,
      [challengeId],
    );
    const lockedChallenge = lockedChallenges?.[0];
    if (!lockedChallenge || lockedChallenge.type !== 'mfa' ||
        lockedChallenge.purpose !== 'login' || lockedChallenge.consumed_at ||
        new Date(lockedChallenge.expires_at) <= new Date() ||
        lockedChallenge.attempts >= lockedChallenge.max_attempts) {
      return { error: 'MFA_CHALLENGE_INVALID' as const };
    }
    const lockedMfaRows = await query(
      `SELECT secret_encrypted, recovery_codes_hash, enabled_at
       FROM user_mfa WHERE user_id = ? FOR UPDATE`,
      [lockedChallenge.destination],
    );
    const lockedMfa = lockedMfaRows?.[0];
    if (!lockedMfa?.enabled_at) {
      return { error: 'MFA_NOT_ENABLED' as const };
    }
    const verified = await checkMfaCode(
      code,
      lockedMfa.secret_encrypted,
      lockedMfa.recovery_codes_hash,
    );
    if (!verified.valid) {
      await query(
        'UPDATE otp_codes SET attempts = attempts + 1 WHERE id = ? AND attempts < max_attempts',
        [challengeId],
      );
      return { error: 'MFA_CODE_INVALID' as const };
    }
    if (verified.recoveryHashes.length !== readRecoveryHashes(lockedMfa.recovery_codes_hash).length) {
      await query(
        'UPDATE user_mfa SET recovery_codes_hash = ?, last_used_at = NOW(3) WHERE user_id = ?',
        [JSON.stringify(verified.recoveryHashes), lockedChallenge.destination],
      );
    } else {
      await query('UPDATE user_mfa SET last_used_at = NOW(3) WHERE user_id = ?', [
        lockedChallenge.destination,
      ]);
    }
    const consumed = await query(
      `UPDATE otp_codes SET consumed_at = NOW(3)
       WHERE id = ? AND consumed_at IS NULL AND expires_at > NOW(3)
         AND attempts < max_attempts`,
      [challengeId],
    );
    if (!consumed?.affectedRows) return { error: 'MFA_CHALLENGE_INVALID' as const };

    const users = await query(
      `SELECT id, phone, email, full_name, status, is_active, locked_until, preferred_role_id
       FROM users WHERE id = ? LIMIT 1`,
      [lockedChallenge.destination],
    );
    const user = users?.[0];
    if (!user || !user.is_active || user.status !== 'active') {
      return { error: 'ACCOUNT_INACTIVE' as const };
    }
    const tokens = await createAuthSession(
      query,
      user,
      deviceId,
      platform,
      ipAddress,
      userAgent,
    );
    return { tokens };
  });

  if ('error' in result && result.error) {
    const status = result.error === 'MFA_CODE_INVALID'
      ? 400
      : result.error === 'MFA_NOT_ENABLED'
        ? 400
        : result.error === 'ACCOUNT_INACTIVE'
          ? 403
          : 401;
    throw makeError(
      result.error === 'MFA_CODE_INVALID'
        ? 'Invalid authenticator code'
        : result.error === 'MFA_NOT_ENABLED'
          ? 'MFA is not enabled for this account'
          : result.error === 'ACCOUNT_INACTIVE'
            ? 'Account is not active'
            : 'MFA challenge is invalid',
      status,
      result.error,
    );
  }
  return result.tokens;
}

export async function disableMfa(
  userId: string,
  password: string,
  code: string,
): Promise<{ disabled: true }> {
  const users = await dataSource.query(
    'SELECT password_hash FROM users WHERE id = ? AND status = \'active\' LIMIT 1',
    [userId],
  );
  const user = users?.[0];
  if (!user?.password_hash || !(await bcrypt.compare(password, user.password_hash))) {
    throw makeError('Invalid credentials', 401, 'INVALID_CREDENTIALS');
  }

  return dataSource.transaction(async (manager) => {
    const query = manager.query.bind(manager);
    const rows = await query(
      `SELECT secret_encrypted, recovery_codes_hash, enabled_at
       FROM user_mfa WHERE user_id = ? FOR UPDATE`,
      [userId],
    );
    const mfa = rows?.[0];
    if (!mfa?.enabled_at) throw makeError('MFA is not enabled', 400, 'MFA_NOT_ENABLED');
    const check = await checkMfaCode(code, mfa.secret_encrypted, mfa.recovery_codes_hash);
    if (!check.valid) throw makeError('Invalid authenticator code', 400, 'MFA_CODE_INVALID');
    await query('UPDATE users SET mfa_enabled = 0 WHERE id = ?', [userId]);
    await query('DELETE FROM user_mfa WHERE user_id = ?', [userId]);
    return { disabled: true as const };
  });
}

// -------------------------------------------------------------------------
// verifyOtp
// -------------------------------------------------------------------------

export interface VerifyOtpResult {
  access_token: string;
  refresh_token: string;
  expires_in: number;
  session: { id: string; device_id: string };
  user: {
    id: string;
    phone?: string;
    email?: string;
    full_name: string;
    roles: string[];
  };
}

export async function verifyOtp(
  challengeId: string,
  otpCode: string,
  deviceId: string,
  platform: 'web' | 'android' | 'ios' | 'admin' | 'api',
  ipAddress?: string,
  userAgent?: string,
): Promise<VerifyOtpResult> {
  const otpRows = await dataSource.query(
    `SELECT id, destination, channel, purpose, code_hash, attempts, max_attempts,
            expires_at, consumed_at
     FROM otp_codes WHERE id = ? LIMIT 1`,
    [challengeId],
  );
  if (
    !otpRows?.length ||
    otpRows[0].consumed_at ||
    new Date(otpRows[0].expires_at) <= new Date()
  ) {
    throw makeError('Invalid or expired code', 400, 'OTP_INVALID');
  }
  const candidate = otpRows[0];
  if (candidate.attempts >= candidate.max_attempts) {
    throw makeError('Too many verification attempts', 429, 'OTP_MAX_ATTEMPTS');
  }
  if (!(await bcrypt.compare(otpCode, candidate.code_hash))) {
    await dataSource.query(
      `UPDATE otp_codes
       SET attempts = attempts + 1
       WHERE id = ? AND consumed_at IS NULL AND attempts < max_attempts`,
      [candidate.id],
    );
    if (candidate.attempts + 1 >= candidate.max_attempts) {
      throw makeError(
        'Too many verification attempts',
        429,
        'OTP_MAX_ATTEMPTS',
      );
    }
    throw makeError('Invalid or expired code', 400, 'OTP_INVALID');
  }

  return dataSource.transaction(async (manager) => {
    const query = manager.query.bind(manager);
    const lockedRows = await query(
      `SELECT id, destination, channel, purpose, attempts, max_attempts, expires_at, consumed_at
       FROM otp_codes WHERE id = ? FOR UPDATE`,
      [challengeId],
    );
    const otp = lockedRows?.[0];
    if (
      !otp ||
      otp.consumed_at ||
      new Date(otp.expires_at) <= new Date() ||
      otp.attempts >= otp.max_attempts
    ) {
      throw makeError('Invalid or expired code', 400, 'OTP_INVALID');
    }
    if (!['register', 'login'].includes(otp.purpose)) {
      throw makeError(
        'This code cannot be used to sign in',
        400,
        'OTP_PURPOSE_INVALID',
      );
    }

    const userColumn = otp.channel === 'sms' ? 'phone' : 'email';
    const userRows = await query(
      `SELECT id, phone, email, full_name, status, locked_until, preferred_role_id
       FROM users WHERE ${userColumn} = ? LIMIT 1`,
      [otp.destination],
    );
    const user = userRows?.[0];
    if (!user) throw makeError('Invalid or expired code', 400, 'OTP_INVALID');
    if (user.locked_until && new Date(user.locked_until) > new Date()) {
      throw makeError('Account is locked', 403, 'ACCOUNT_LOCKED');
    }
    if (otp.purpose === 'login' && user.status !== 'active') {
      throw makeError('Account is not active', 403, 'ACCOUNT_INACTIVE');
    }

    const consumed = await query(
      `UPDATE otp_codes SET consumed_at = NOW(3)
       WHERE id = ? AND consumed_at IS NULL AND expires_at > NOW(3) AND attempts < max_attempts`,
      [otp.id],
    );
    if (!consumed?.affectedRows)
      throw makeError('Invalid or expired code', 400, 'OTP_INVALID');

    if (otp.purpose === 'register') {
      await query(
        `UPDATE users
         SET status = 'active',
             is_active = 1,
             is_verified_phone = IF(? = 'sms', 1, is_verified_phone),
             phone_verified_at = IF(? = 'sms', NOW(3), phone_verified_at),
             email_verified_at = IF(? = 'email', NOW(3), email_verified_at),
             failed_login_attempts = 0, locked_until = NULL, updated_at = NOW(3)
         WHERE id = ?`,
        [otp.channel, otp.channel, otp.channel, user.id],
      );
      if (user.preferred_role_id === ROLE_IDS.provider) {
        await query(
          `INSERT INTO provider_profiles
            (id, user_id, display_name, is_available, is_public, accepting_bookings)
           VALUES (?, ?, ?, 1, 0, 0)
           ON DUPLICATE KEY UPDATE user_id = VALUES(user_id)`,
          [uuidv4(), user.id, user.full_name],
        );
      }
    }

    return createAuthSession(
      query,
      user,
      deviceId,
      platform,
      ipAddress,
      userAgent,
    );
  });
}

// -------------------------------------------------------------------------
// refreshToken
// -------------------------------------------------------------------------

async function revokeSessionChain(
  query: typeof dataSource.query,
  rootSessionId: string,
): Promise<void> {
  const sessionIds = new Set([rootSessionId]);
  let frontier = [rootSessionId];

  while (frontier.length > 0) {
    const placeholders = frontier.map(() => '?').join(', ');
    const children: Array<{ id: string }> = await query(
      `SELECT id FROM sessions WHERE rotated_from IN (${placeholders})`,
      frontier,
    );
    frontier = children.map((child) => child.id).filter((id) => !sessionIds.has(id));
    frontier.forEach((id) => sessionIds.add(id));
  }

  const ids = Array.from(sessionIds);
  const placeholders = ids.map(() => '?').join(', ');
  await query(
    `UPDATE sessions SET is_revoked = 1, revoked_at = NOW(3)
     WHERE id IN (${placeholders}) AND is_revoked = 0`,
    ids,
  );
}

async function refreshHashMatches(rawToken: string, storedHash: string): Promise<boolean> {
  const normalizedHash = storedHash.trim();
  if (normalizedHash === hashRefreshToken(rawToken)) return true;
  if (/^\$2[aby]\$/.test(normalizedHash)) {
    return bcrypt.compare(rawToken, normalizedHash);
  }
  return false;
}

export async function refreshToken(
  rawRefreshToken: string,
  deviceId: string,
  platform: 'web' | 'android' | 'ios' | 'admin' | 'api',
  ipAddress?: string,
  userAgent?: string,
): Promise<VerifyOtpResult> {
  const exactCandidates: RefreshSessionRow[] = await dataSource.query(
    `SELECT id, user_id, device_id, platform, active_role_id, refresh_token_hash,
            rotated_from, is_revoked, expires_at
     FROM sessions WHERE device_id = ? AND refresh_token_hash = ? LIMIT 1`,
    [deviceId, hashRefreshToken(rawRefreshToken)],
  );
  const candidates: RefreshSessionRow[] = exactCandidates.length
    ? exactCandidates
    : await dataSource.query(
    `SELECT id, user_id, device_id, platform, active_role_id, refresh_token_hash,
            rotated_from, is_revoked, expires_at
     FROM sessions WHERE device_id = ? AND refresh_token_hash LIKE '$2%'
     ORDER BY created_at DESC LIMIT 100`,
    [deviceId],
  );
  let candidate: RefreshSessionRow | undefined;
  for (const row of candidates || []) {
    if (await refreshHashMatches(rawRefreshToken, row.refresh_token_hash)) {
      candidate = row;
      break;
    }
  }
  if (!candidate) {
    throw makeError('Invalid refresh token', 401, 'INVALID_REFRESH_TOKEN');
  }

  const result = await dataSource.transaction(async (manager) => {
    const query = manager.query.bind(manager);
    const lockedRows = await query(
      `SELECT id, user_id, device_id, active_role_id, refresh_token_hash, is_revoked,
              expires_at
       FROM sessions WHERE id = ? FOR UPDATE`,
      [candidate.id],
    );
    const session = lockedRows?.[0];
    if (!session) return { error: 'INVALID_REFRESH_TOKEN' as const };

    if (session.is_revoked) {
      const childRows = await query(
        'SELECT id FROM sessions WHERE rotated_from = ? LIMIT 1',
        [session.id],
      );
      if (childRows?.length) {
        await revokeSessionChain(query, session.id);
        return { error: 'TOKEN_REVOKED' as const };
      }
      return { error: 'INVALID_REFRESH_TOKEN' as const };
    }
    if (
      session.device_id !== deviceId ||
      new Date(session.expires_at) <= new Date() ||
      !(await refreshHashMatches(rawRefreshToken, session.refresh_token_hash))
    ) {
      return { error: 'INVALID_REFRESH_TOKEN' as const };
    }

    const userRows = await query(
      `SELECT id, phone, email, full_name, status, is_active, locked_until, preferred_role_id
       FROM users WHERE id = ? LIMIT 1`,
      [session.user_id],
    );
    const user = userRows?.[0];
    if (!user || !user.is_active || user.status !== 'active') {
      return { error: 'ACCOUNT_INACTIVE' as const };
    }
    if (user.locked_until && new Date(user.locked_until) > new Date()) {
      return { error: 'ACCOUNT_LOCKED' as const };
    }

    const roleRows: AuthRoleRow[] = await query(
      `SELECT r.id, r.code FROM user_roles ur
       JOIN roles r ON r.id = ur.role_id
       WHERE ur.user_id = ? AND ur.is_active = 1 AND (ur.expires_at IS NULL OR ur.expires_at > NOW())`,
      [user.id],
    );
    const roles = roleRows.map((role) => role.code);
    if (!roles.length) return { error: 'ACCOUNT_INACTIVE' as const };
    const activeRole = roleRows.find((role) => role.id === session.active_role_id) || roleRows[0];
    const newSessionId = uuidv4();
    const newRefreshToken = generateRefreshToken();
    const newExpiry = new Date(Date.now() + config.jwt.refreshTtlSeconds * 1000);

    await query(
      `UPDATE sessions SET is_revoked = 1, revoked_at = NOW(3), last_used_at = NOW(3)
       WHERE id = ? AND is_revoked = 0`,
      [session.id],
    );
    await query(
      `INSERT INTO sessions
        (id, user_id, device_id, platform, refresh_token_hash, rotated_from,
         ip_address, user_agent, active_role_id, last_active, last_used_at, expires_at, is_revoked)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NOW(3), NOW(3), ?, 0)`,
      [
        newSessionId,
        user.id,
        deviceId,
        platform,
        hashRefreshToken(newRefreshToken),
        session.id,
        ipAddress ?? null,
        userAgent ?? null,
        activeRole.id,
        newExpiry,
      ],
    );

    return {
      tokens: {
        access_token: issueJwt(user.id, roles, newSessionId, activeRole.code),
        refresh_token: newRefreshToken,
        expires_in: config.jwt.accessTtlSeconds,
        session: { id: newSessionId, device_id: deviceId },
        user: {
          id: user.id,
          phone: user.phone || undefined,
          email: user.email || undefined,
          full_name: user.full_name,
          roles,
        },
      },
    };
  });

  if ('error' in result) {
    if (result.error === 'TOKEN_REVOKED') {
      throw makeError('Refresh token reuse detected', 401, 'TOKEN_REVOKED');
    }
    if (result.error === 'ACCOUNT_LOCKED') {
      throw makeError('Account is locked', 403, 'ACCOUNT_LOCKED');
    }
    if (result.error === 'ACCOUNT_INACTIVE') {
      throw makeError('Account is not active', 403, 'ACCOUNT_INACTIVE');
    }
    throw makeError('Invalid refresh token', 401, 'INVALID_REFRESH_TOKEN');
  }

  return result.tokens;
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

export async function logoutAll(userId: string): Promise<void> {
  await dataSource.query(
    `UPDATE sessions SET is_revoked = 1, revoked_at = NOW(3)
     WHERE user_id = ? AND is_revoked = 0`,
    [userId],
  );
}

export async function listSessions(
  userId: string,
  currentSessionId: string,
): Promise<Array<Record<string, unknown>>> {
  const rows = await dataSource.query(
    `SELECT id, device_id, platform, user_agent, last_active, last_used_at, created_at, expires_at
     FROM sessions
     WHERE user_id = ? AND is_revoked = 0 AND expires_at > NOW(3)
     ORDER BY COALESCE(last_used_at, last_active, created_at) DESC`,
    [userId],
  );
  return rows.map((session: Record<string, unknown>) => ({
    id: session.id,
    device_id: session.device_id,
    platform: session.platform,
    user_agent: session.user_agent,
    last_used_at: session.last_used_at || session.last_active,
    created_at: session.created_at,
    expires_at: session.expires_at,
    is_current: session.id === currentSessionId,
  }));
}

export async function revokeSession(
  userId: string,
  sessionId: string,
): Promise<void> {
  const result = await dataSource.query(
    `UPDATE sessions SET is_revoked = 1, revoked_at = NOW(3)
     WHERE id = ? AND user_id = ? AND is_revoked = 0`,
    [sessionId, userId],
  );
  if (!result?.affectedRows) {
    throw makeError('Session not found', 404, 'SESSION_NOT_FOUND');
  }
}

export async function switchRole(
  userId: string,
  sessionId: string,
  roleCode: string,
): Promise<{ access_token: string; expires_in: number; active_role: string }> {
  return dataSource.transaction(async (manager) => {
    const query = manager.query.bind(manager);
    const roleRows: AuthRoleRow[] = await query(
      `SELECT r.id, r.code FROM user_roles ur
       JOIN roles r ON r.id = ur.role_id
       WHERE ur.user_id = ? AND r.code = ? AND ur.is_active = 1
         AND (ur.expires_at IS NULL OR ur.expires_at > NOW())
       LIMIT 1`,
      [userId, roleCode],
    );
    if (!roleRows.length) {
      throw makeError('Role is not assigned to this account', 403, 'FORBIDDEN');
    }

    const sessionRows = await query(
      `SELECT id FROM sessions
       WHERE id = ? AND user_id = ? AND is_revoked = 0 AND expires_at > NOW(3)
       FOR UPDATE`,
      [sessionId, userId],
    );
    if (!sessionRows?.length) {
      throw makeError('Session not found', 401, 'SESSION_NOT_FOUND');
    }
    await query(
      'UPDATE sessions SET active_role_id = ?, last_active = NOW(3) WHERE id = ?',
      [roleRows[0].id, sessionId],
    );

    const userRows = await query(
      `SELECT id, phone, email, full_name, status, locked_until, preferred_role_id
       FROM users WHERE id = ? LIMIT 1`,
      [userId],
    );
    const user = userRows?.[0] as AuthUserRow | undefined;
    if (!user || user.status !== 'active') {
      throw makeError('Account is not active', 403, 'ACCOUNT_INACTIVE');
    }
    const roles: AuthRoleRow[] = await query(
      `SELECT r.id, r.code FROM user_roles ur
       JOIN roles r ON r.id = ur.role_id
       WHERE ur.user_id = ? AND ur.is_active = 1 AND (ur.expires_at IS NULL OR ur.expires_at > NOW())`,
      [userId],
    );
    return {
      access_token: issueJwt(userId, roles.map((role) => role.code), sessionId, roleCode),
      expires_in: config.jwt.accessTtlSeconds,
      active_role: roleCode,
    };
  });
}

// -------------------------------------------------------------------------
// getMe
// -------------------------------------------------------------------------

export async function getMe(userId: string, sessionId: string): Promise<object> {
  const rows = await dataSource.query(
    `SELECT id, phone, email, full_name, avatar_url, bio, gender, date_of_birth,
            language_pref, locale, timezone, city, country, is_active, is_verified_phone,
            phone_verified_at, email_verified_at, created_at, updated_at
     FROM users WHERE id = ? LIMIT 1`,
    [userId],
  );
  if (!rows || rows.length === 0)
    throw makeError('User not found', 404, 'USER_NOT_FOUND');

  const user = rows[0];

  const roleRows = await dataSource.query(
    `SELECT DISTINCT r.code, r.name, ur.role_id
     FROM user_roles ur
     JOIN roles r ON r.id = ur.role_id
     WHERE ur.user_id = ? AND ur.is_active = 1 AND (ur.expires_at IS NULL OR ur.expires_at > NOW())`,
    [userId],
  );
  const permissionRows = await dataSource.query(
    `SELECT DISTINCT p.code
     FROM user_roles ur
     JOIN role_permissions rp ON rp.role_id = ur.role_id
     JOIN permissions p ON p.id = rp.permission_id
     WHERE ur.user_id = ? AND ur.is_active = 1
       AND (ur.expires_at IS NULL OR ur.expires_at > NOW())`,
    [userId],
  );
  const sessionRows = await dataSource.query(
    'SELECT active_role_id FROM sessions WHERE id = ? AND user_id = ? LIMIT 1',
    [sessionId, userId],
  );
  const activeRoleId = sessionRows?.[0]?.active_role_id;
  const activeRole = roleRows.find((role: { role_id: string }) => role.role_id === activeRoleId);

  return {
    ...user,
    roles: roleRows.map((role: { code: string }) => role.code),
    active_role: activeRole?.code || roleRows[0]?.code || null,
    permissions: permissionRows.map((permission: { code: string }) => permission.code),
    verification: {
      phone_verified: Boolean(user.phone_verified_at || user.is_verified_phone),
      email_verified: Boolean(user.email_verified_at),
    },
  };
}

// -------------------------------------------------------------------------
// updateMe
// -------------------------------------------------------------------------

export async function updateMe(
  userId: string,
  sessionId: string,
  updates: {
    fullName?: string;
    bio?: string;
    avatarUrl?: string;
    gender?: string;
    dob?: string;
    languagePref?: string;
    locale?: string;
    timezone?: string;
    city?: string;
  },
): Promise<object> {
  const fields: string[] = [];
  const values: unknown[] = [];

  if (updates.fullName !== undefined) {
    fields.push('full_name = ?');
    values.push(updates.fullName);
  }
  if (updates.bio !== undefined) {
    fields.push('bio = ?');
    values.push(updates.bio);
  }
  if (updates.avatarUrl !== undefined) {
    fields.push('avatar_url = ?');
    values.push(updates.avatarUrl);
  }
  if (updates.gender !== undefined) {
    fields.push('gender = ?');
    values.push(updates.gender);
  }
  if (updates.dob !== undefined) {
    fields.push('date_of_birth = ?');
    values.push(updates.dob);
  }
  if (updates.languagePref !== undefined) {
    fields.push('language_pref = ?');
    values.push(updates.languagePref);
  }
  if (updates.locale !== undefined) {
    fields.push('locale = ?');
    values.push(updates.locale);
  }
  if (updates.timezone !== undefined) {
    fields.push('timezone = ?');
    values.push(updates.timezone);
  }
  if (updates.city !== undefined) {
    fields.push('city = ?');
    values.push(updates.city);
  }

  if (fields.length === 0)
    throw makeError('No fields to update', 400, 'NO_FIELDS');

  values.push(userId);
  await dataSource.query(
    `UPDATE users SET ${fields.join(', ')}, updated_at = NOW(3) WHERE id = ?`,
    values,
  );
  return getMe(userId, sessionId);
}

// -------------------------------------------------------------------------
// Private helpers
// -------------------------------------------------------------------------

async function _insertOtp(
  destination: string,
  channel: OtpChannel,
  purpose: OtpPurpose,
  identifier: string = destination,
): Promise<OtpChallenge> {
  const recentRows = await dataSource.query(
    `SELECT COUNT(*) AS send_count FROM otp_codes
     WHERE destination = ? AND channel = ? AND purpose = ?
       AND created_at >= DATE_SUB(NOW(3), INTERVAL 10 MINUTE)`,
    [destination, channel, purpose],
  );
  if (Number(recentRows?.[0]?.send_count || 0) >= 3) {
    throw makeError(
      'Too many codes requested; try again later',
      429,
      'OTP_RATE_LIMITED',
    );
  }

  const useRegistrationFallback =
    purpose === 'register' && !otpDeliveryConfigured(channel);
  const code = useRegistrationFallback
    ? config.otp.registrationFallbackCode
    : generateOtp();
  const hash = await hashBcrypt(code);
  const id = uuidv4();
  const expiresAt = new Date(Date.now() + 10 * 60 * 1000);

  await dataSource.query(
    `INSERT INTO otp_codes
      (id, destination, identifier, channel, purpose, type, code_hash, attempts, max_attempts, expires_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 0, 5, ?)`,
    [id, destination, identifier, channel, purpose, purpose, hash, expiresAt],
  );

  if (useRegistrationFallback) {
    logger.warn(
      'OTP delivery is not configured; registration uses the fixed development code',
      { channel, purpose },
    );
    return { otp_challenge_id: id, otp_expires_at: expiresAt.toISOString() };
  }

  try {
    const subject = 'Your ServiceBook verification code';
    const message = `Your verification code is ${code}. It expires in 10 minutes.`;
    if (channel === 'sms') {
      await Sms.sendOtp(destination, subject, message);
    } else {
      const sent = await emailService.sendEmail(
        destination,
        subject,
        `<p>${message}</p>`,
      );
      if (!sent) throw new Error('Email delivery is not configured');
    }
  } catch (error) {
    await dataSource.query(
      'UPDATE otp_codes SET consumed_at = NOW(3) WHERE id = ? AND consumed_at IS NULL',
      [id],
    );
    logger.error('Failed to deliver OTP', { channel, purpose });
    throw makeError(
      'Unable to deliver verification code',
      503,
      'OTP_DELIVERY_FAILED',
    );
  }

  return { otp_challenge_id: id, otp_expires_at: expiresAt.toISOString() };
}
