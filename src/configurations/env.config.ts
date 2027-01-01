/**
 * src/configurations/env.config.ts
 *
 * Canonical configuration module. All environment variables are read once here.
 * Canonical names: DB_*, JWT_*, PORT, NODE_ENV, API_BASE, etc.
 * MYSQL_* legacy aliases are accepted with a deprecation warning (one release).
 */

import dotenv from 'dotenv';
dotenv.config({ quiet: true });

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function str(name: string, fallback?: string): string {
  const val = process.env[name];
  if (val !== undefined && val !== '') return val;
  if (fallback !== undefined) return fallback;
  return '';
}

function num(name: string, fallback: number): number {
  const val = process.env[name];
  if (val !== undefined && val !== '') {
    const n = Number(val);
    if (!Number.isFinite(n)) throw new Error(`Config: ${name} must be a number, got "${val}"`);
    return n;
  }
  return fallback;
}

function bool(name: string, fallback: boolean): boolean {
  const val = process.env[name];
  if (val === 'true') return true;
  if (val === 'false') return false;
  if (val !== undefined && val !== '') {
    throw new Error(`Config: ${name} must be "true" or "false", got "${val}"`);
  }
  return fallback;
}

/** Read canonical DB_* vars; fall back to MYSQL_* with a one-time warning. */
function dbVar(canonical: string, legacy: string, fallback?: string): string {
  const val = process.env[canonical];
  if (val !== undefined && val !== '') return val;
  const legacyVal = process.env[legacy];
  if (legacyVal !== undefined && legacyVal !== '') {
    console.warn(
      `[config] DEPRECATION: ${legacy} is deprecated. Use ${canonical} instead. ` +
        'Support for the MYSQL_* names will be removed when the legacy PM deployment is retired.'
    );
    return legacyVal;
  }
  if (fallback !== undefined) return fallback;
  return '';
}

// ---------------------------------------------------------------------------
// Environment
// ---------------------------------------------------------------------------

const nodeEnv = str('NODE_ENV', 'development');
const isTest = nodeEnv === 'test';

// ---------------------------------------------------------------------------
// Validation — required keys that must be present in non-test environments
// ---------------------------------------------------------------------------

type ValidationResult = { ok: boolean; errors: string[] };

function validate(): ValidationResult {
  if (isTest) return { ok: true, errors: [] };

  const errors: string[] = [];

  const dbHost = dbVar('DB_HOST', 'MYSQL_HOST');
  const dbUser = dbVar('DB_USER', 'MYSQL_USER');
  const dbPass = dbVar('DB_PASSWORD', 'MYSQL_PASS');
  const dbName = dbVar('DB_NAME', 'MYSQL_DB') || str('DB_NAME') || str('MYSQL_NAME');
  const jwtSecret = str('JWT_SECRET');

  if (!dbHost) errors.push('DB_HOST is required');
  if (!dbUser) errors.push('DB_USER is required');
  if (!dbPass) errors.push('DB_PASSWORD is required');
  if (!dbName) errors.push('DB_NAME is required');

  if (!jwtSecret) {
    errors.push('JWT_SECRET is required');
  } else if (jwtSecret.length < 32) {
    errors.push('JWT_SECRET must be at least 32 characters');
  } else if (
    jwtSecret === 'your_jwt_secret_key_here' ||
    jwtSecret.startsWith('p[V(<8^sp')
  ) {
    errors.push('JWT_SECRET is a known placeholder value — provide a real secret');
  }

  if (nodeEnv === 'production') {
    const dbNameVal = dbName.toLowerCase();
    if (dbNameVal === 'pms' || dbNameVal === 'property') {
      errors.push(`DB_NAME "${dbName}" is a legacy database name — use "sbms" in production`);
    }
  }

  return { ok: errors.length === 0, errors };
}

// ---------------------------------------------------------------------------
// Build the config object
// ---------------------------------------------------------------------------

function buildConfig() {
  const dbHost = dbVar('DB_HOST', 'MYSQL_HOST', 'localhost');
  const dbUser = dbVar('DB_USER', 'MYSQL_USER', '');
  const dbPass = dbVar('DB_PASSWORD', 'MYSQL_PASS', '');
  const rawDbName = dbVar('DB_NAME', 'MYSQL_DB') || str('MYSQL_NAME', 'sbms');

  return {
    db: {
      host: dbHost,
      port: num('DB_PORT', 3306),
      user: dbUser,
      password: dbPass,
      name: rawDbName,
      ssl: bool('DB_SSL', false),
      caPath: str('DB_CA_PATH', ''),
      /** Inline PEM bundle for hosts that cannot mount a CA file (e.g. Render). */
      caPem: str('DB_CA_PEM', ''),
      poolSize: num('DB_POOL_SIZE', 10),
      /** synchronize is ALWAYS false — ADR-007. Schema is managed by TypeORM migrations only. */
      synchronize: false as const,
    },

    jwt: {
      secret: str('JWT_SECRET', ''),
      accessTtlSeconds: num('JWT_ACCESS_TTL', 900),         // 15 min
      refreshTtlSeconds: num('JWT_REFRESH_TTL', 2592000),   // 30 days
      issuer: str('JWT_ISSUER', 'https://api.servicebook.example'),
      audience: str('JWT_AUDIENCE', 'servicebook-clients'),
    },

    mfa: {
      encryptionKey: str('MFA_ENCRYPTION_KEY', ''),
    },

    app: {
      port: num('PORT', 4242),
      nodeEnv,
      apiBase: str('API_BASE', '/api/v1'),
      /**
       * Swagger UI at /api-docs and the machine-readable document at
       * /openapi.json. Enabled by default; set API_DOCS_ENABLED=false to hide
       * the documentation surface (for example on a locked-down deployment).
       */
      apiDocsEnabled: bool('API_DOCS_ENABLED', true),
      defaultTimezone: str('DEFAULT_TIMEZONE', 'Africa/Addis_Ababa'),
      corsOrigins: str('CORS_ORIGINS', 'http://localhost:5173,http://localhost:3000')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
    },

    sbms: {
      /**
       * Revision 2 (Requirement Analysis and Design Report-1.pdf) puts
       * payment settlement, invoicing, fees and payouts out of scope. The
       * routes remain implemented for a future release but are not mounted
       * unless this flag is explicitly enabled.
       */
      paymentsEnabled: bool('SBMS_PAYMENTS_ENABLED', false),
      /** Broker roster/request surface — retired by revision 2. */
      brokerEnabled: bool('SBMS_BROKER_ENABLED', false),
      /** Company/team surface — retired by revision 2. */
      companiesEnabled: bool('SBMS_COMPANIES_ENABLED', false),
    },

    maps: {
      /**
       * MapTiler is the tile/style provider for web (Leaflet) and mobile
       * (flutter_map). The key is served to clients through
       * `GET /api/v1/config/maps`; restrict it by HTTP referrer/domain in the
       * MapTiler dashboard because a public map key is visible to clients.
       */
      maptilerApiKey: str('MAPTILER_API_KEY', ''),
      maptilerStyleUrl: str(
        'MAPTILER_STYLE_URL',
        'https://api.maptiler.com/maps/streets-v2/style.json',
      ),
      maptilerTilesUrl: str(
        'MAPTILER_TILES_URL',
        'https://api.maptiler.com/maps/streets-v2/{z}/{x}/{y}.png',
      ),
    },

    ai: {
      /**
       * Cloudflare Workers AI (REST). The model is configurable so a deprecated
       * or plan-restricted model can be swapped with an env change only.
       * 10,000 free neurons/day reset at 00:00 UTC.
       */
      cfAccountId: str('CF_ACCOUNT_ID', ''),
      cfApiToken: str('CF_API_TOKEN', ''),
      cfModel: str('CF_AI_MODEL', '@cf/meta/llama-3.2-3b-instruct'),
      /** Hard timeout for a single inference call. */
      timeoutMs: num('CF_AI_TIMEOUT_MS', 25000),
      /** Input guardrails: newest N reviews, and a character budget. */
      maxReviews: num('CF_AI_MAX_REVIEWS', 40),
      maxReviewChars: num('CF_AI_MAX_REVIEW_CHARS', 3000),

      /**
       * Self-hosted review summarizer (`ai_model/`). Tried first when enabled
       * and configured; Cloudflare Workers AI above remains the fallback.
       * Health checks are cached for AI_MODEL_HEALTH_TTL_MS, inference is
       * bounded by AI_MODEL_TIMEOUT_MS, and repeated failures open a
       * cooldown circuit for AI_MODEL_COOLDOWN_MS.
       */
      aiModelEnabled: bool('AI_MODEL_ENABLED', true),
      aiModelUrl: str('AI_MODEL_URL', '').replace(/\/+$/, ''),
      aiModelApiKey: str('AI_MODEL_API_KEY', ''),
      aiModelTimeoutMs: num('AI_MODEL_TIMEOUT_MS', 12000),
      aiModelHealthTtlMs: num('AI_MODEL_HEALTH_TTL_MS', 30000),
      aiModelFailureThreshold: num('AI_MODEL_FAILURE_THRESHOLD', 3),
      aiModelCooldownMs: num('AI_MODEL_COOLDOWN_MS', 60000),
    },

    smtp: {
      host: str('SMTP_HOST', ''),
      port: num('SMTP_PORT', 587),
      user: str('SMTP_USER', ''),
      pass: str('SMTP_PASS', ''),
      from: str('SMTP_FROM', 'noreply@servicebook.example'),
    },

    sms: {
      apiKey: str('SMS_API_KEY', ''),
      senderId: str('SMS_SENDER_ID', ''),
      /** SMTP-to-SMS gateway used by the current OTP delivery adapter. */
      providerHost: str('SMS_PROVIDER_HOST', ''),
      providerPort: num('SMS_PROVIDER_PORT', 587),
      providerUsername: str('SMS_PROVIDER_USERNAME', ''),
      providerPassword: str('SMS_PROVIDER_PASSWORD', ''),
      textFrom: str('SMS_TEXT_FROM', ''),
    },

    otp: {
      /**
       * Fixed registration code used only while the channel selected at
       * registration has no real delivery credentials (SMTP for email, the
       * SMS gateway for phone). As soon as that channel is configured,
       * registration switches to a random code and this fallback is no longer
       * accepted.
       */
      registrationFallbackCode: str('OTP_REGISTRATION_FALLBACK_CODE', '123456'),
    },

    firebase: {
      /**
       * Firebase Admin credentials. Provide ONE of:
       *   FIREBASE_SERVICE_ACCOUNT_PATH      path to a service-account JSON file
       *   FIREBASE_SERVICE_ACCOUNT_JSON      the service-account JSON inline
       *   FIREBASE_SERVICE_ACCOUNT_JSON_BASE64  base64 of the JSON (Render-friendly)
       * or the three discrete values FIREBASE_PROJECT_ID / FIREBASE_CLIENT_EMAIL /
       * FIREBASE_PRIVATE_KEY. Push is skipped (and logged) when none are set.
       */
      serviceAccountPath: str('FIREBASE_SERVICE_ACCOUNT_PATH', ''),
      serviceAccountJson: str('FIREBASE_SERVICE_ACCOUNT_JSON', ''),
      serviceAccountJsonBase64: str('FIREBASE_SERVICE_ACCOUNT_JSON_BASE64', ''),
      projectId: str('FIREBASE_PROJECT_ID', ''),
      clientEmail: str('FIREBASE_CLIENT_EMAIL', ''),
      privateKey: str('FIREBASE_PRIVATE_KEY', ''),
    },

    cloudinary: {
      cloudName: str('CLOUDINARY_CLOUD_NAME', ''),
      apiKey: str('CLOUDINARY_API_KEY', ''),
      apiSecret: str('CLOUDINARY_API_SECRET', ''),
    },
  };
}

export const config = buildConfig();

// ---------------------------------------------------------------------------
// Fail fast in non-test environments
// ---------------------------------------------------------------------------

const { ok, errors } = validate();
if (!ok) {
  const msg = `[config] FATAL — missing or invalid required configuration:\n  ${errors.join('\n  ')}`;
  if (nodeEnv === 'production' || nodeEnv === 'staging') {
    // In production/staging a misconfigured process must not start.
    console.error(msg);
    process.exit(1);
  } else {
    // In development, warn loudly but allow the process to start (developer may be setting up).
    console.warn(msg);
  }
}

export type AppConfig = typeof config;
