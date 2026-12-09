import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import bcrypt from 'bcrypt';
import { config } from '../src/configurations/env.config';
import { dataSource } from '../src/configurations/db.config';
import { emailService } from '../src/services/email.service';
import * as AuthService from '../src/services/sbms/auth.service';

type QueryHandler = (sql: string, parameters?: unknown[]) => Promise<unknown>;
type TransactionHandler = (manager: {
  query: QueryHandler;
}) => Promise<unknown>;
const originalJwtSecret = config.jwt.secret;

function installQueryHandler(handler: QueryHandler): void {
  Object.defineProperty(dataSource, 'query', {
    configurable: true,
    value: handler,
  });
  Object.defineProperty(dataSource, 'transaction', {
    configurable: true,
    value: async (callback: TransactionHandler) => callback({ query: handler }),
  });
}

function installDirectQueryHandler(handler: QueryHandler): void {
  Object.defineProperty(dataSource, 'query', {
    configurable: true,
    value: handler,
  });
}

afterEach(() => {
  Reflect.deleteProperty(dataSource, 'query');
  Reflect.deleteProperty(dataSource, 'transaction');
  Reflect.deleteProperty(emailService, 'sendEmail');
  config.jwt.secret = originalJwtSecret;
});

test('registration creates a hashed OTP challenge and verification opens a session', async () => {
  const statements: string[] = [];
  let userId = '';
  let challengeId = '';
  let otpHash = '';
  let passwordHash = '';
  let deliveredMessage = '';

  installQueryHandler(async (sql, parameters = []) => {
    statements.push(sql);

    if (sql.includes('SELECT id, status, is_verified_phone')) return [];
    if (sql.includes('INSERT INTO users')) {
      userId = String(parameters[0]);
      passwordHash = String(parameters[4]);
      return [];
    }
    if (sql.includes('SELECT COUNT(*) AS send_count'))
      return [{ send_count: 0 }];
    if (sql.includes('INSERT INTO otp_codes')) {
      challengeId = String(parameters[0]);
      otpHash = String(parameters[6]);
      return [];
    }
    if (sql.includes('FROM otp_codes WHERE id')) {
      return [
        {
          id: challengeId,
          destination: 'selam@example.com',
          channel: 'email',
          purpose: 'register',
          code_hash: otpHash,
          attempts: 0,
          max_attempts: 5,
          expires_at: new Date(Date.now() + 60_000),
          consumed_at: null,
        },
      ];
    }
    if (sql.includes('SELECT id, phone, email, full_name, status')) {
      return [
        {
          id: userId,
          phone: null,
          email: 'selam@example.com',
          full_name: 'Selam Tesfaye',
          status: 'pending',
          locked_until: null,
          preferred_role_id: '00000001-0000-4000-a000-000000000002',
        },
      ];
    }
    if (sql.includes('UPDATE otp_codes SET consumed_at'))
      return { affectedRows: 1 };
    if (sql.includes('SELECT r.id, r.code FROM user_roles')) return [];
    if (sql.includes('SELECT code FROM roles')) return [{ code: 'provider' }];
    return [];
  });
  Object.defineProperty(emailService, 'sendEmail', {
    configurable: true,
    value: async (_to: string, _subject: string, html: string) => {
      deliveredMessage = html;
      return true;
    },
  });

  const registration = await AuthService.register({
    accountType: 'provider',
    fullName: 'Selam Tesfaye',
    email: 'Selam@Example.com',
    password: 'a-long-test-password',
    dateOfBirth: '1990-01-01',
    locale: 'am',
    termsAccepted: true,
  });

  assert.equal(registration.user_id, userId);
  assert.equal(registration.status, 'pending');
  assert.equal(registration.otp_challenge_id, challengeId);
  assert.match(passwordHash, /^\$2[aby]\$12\$/);
  assert.equal(
    await bcrypt.compare('a-long-test-password', passwordHash),
    true,
  );
  assert.match(otpHash, /^\$2[aby]\$12\$/);
  assert.match(deliveredMessage, /verification code is \d{6}/);

  const code = deliveredMessage.match(/verification code is (\d{6})/)?.[1];
  assert.ok(code);
  config.jwt.secret = 'test-only-secret-that-is-never-used-outside-this-test';
  const tokens = await AuthService.verifyOtp(
    challengeId,
    code,
    'device-test',
    'android',
  );

  assert.equal(tokens.user.id, userId);
  assert.equal(tokens.user.roles[0], 'provider');
  assert.equal(tokens.session.device_id, 'device-test');
  assert.ok(tokens.access_token);
  assert.ok(tokens.refresh_token);
  assert.ok(statements.some((sql) => sql.includes('consumed_at = NOW(3)')));
  assert.ok(statements.some((sql) => sql.includes('INSERT INTO sessions')));
});

test('OTP send limit counts all requests in the preceding ten minutes', async () => {
  installDirectQueryHandler(async (sql) => {
    if (sql.includes('FROM users'))
      return [{ id: 'user-id', status: 'active', locked_until: null }];
    if (sql.includes('SELECT COUNT(*) AS send_count'))
      return [{ send_count: 3 }];
    return [];
  });

  await assert.rejects(
    AuthService.sendOtp('selam@example.com', 'email', 'login'),
    (error: unknown) => {
      assert.equal((error as { status?: number }).status, 429);
      assert.equal(
        (error as { errorCode?: string }).errorCode,
        'OTP_RATE_LIMITED',
      );
      return true;
    },
  );
});

test('invalid OTP attempts are counted against the challenge and do not consume it', async () => {
  const otpHash = await bcrypt.hash('123456', 4);
  let attemptsUpdated = false;
  installDirectQueryHandler(async (sql) => {
    if (sql.includes('FROM otp_codes WHERE id')) {
      return [
        {
          id: 'challenge-id',
          destination: '+251911234567',
          channel: 'sms',
          purpose: 'register',
          code_hash: otpHash,
          attempts: 0,
          max_attempts: 5,
          expires_at: new Date(Date.now() + 60_000),
          consumed_at: null,
        },
      ];
    }
    if (sql.includes('SET attempts = attempts + 1')) {
      attemptsUpdated = true;
      return { affectedRows: 1 };
    }
    return [];
  });

  await assert.rejects(
    AuthService.verifyOtp('challenge-id', '654321', 'device-test', 'web'),
    (error: unknown) => {
      assert.equal((error as { errorCode?: string }).errorCode, 'OTP_INVALID');
      return true;
    },
  );

  assert.equal(attemptsUpdated, true);
});
