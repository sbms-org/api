/**
 * src/db/bootstrap-admin.ts
 *
 * One-time bootstrap of the first administrator account.
 * Run once after migrations and seed on a fresh database.
 *
 * Usage:  pnpm db:bootstrap-admin
 *
 * Required env vars:
 *   BOOTSTRAP_ADMIN_PHONE or BOOTSTRAP_ADMIN_EMAIL  (at least one)
 *   BOOTSTRAP_ADMIN_NAME
 *   BOOTSTRAP_ADMIN_PASSWORD  (min 12 characters)
 *
 * Guards:
 *   - Refuses if any active administrator already exists.
 *   - Refuses if required env vars are absent.
 *   - Hashes the password with bcrypt (cost 12).
 *   - Never logs the password.
 *   - Writes an activity_events row of type 'role.bootstrap_admin'.
 */

import 'dotenv/config';
import bcrypt from 'bcrypt';
import crypto from 'crypto';
import { dataSource } from '../configurations/db.config';

const ADMIN_ROLE_ID   = '00000001-0000-4000-a000-000000000007'; // administrator
const BCRYPT_ROUNDS   = 12;
const MIN_PASSWORD_LEN = 12;

function uuidv4(): string {
  return crypto.randomUUID ? crypto.randomUUID() : require('uuid').v4();
}

function nowIso(): string {
  return new Date().toISOString().replace('T', ' ').replace('Z', '');
}

async function main(): Promise<void> {
  // -------------------------------------------------------------------------
  // Validate inputs
  // -------------------------------------------------------------------------
  const phone    = process.env.BOOTSTRAP_ADMIN_PHONE   ?? '';
  const email    = process.env.BOOTSTRAP_ADMIN_EMAIL   ?? '';
  const name     = process.env.BOOTSTRAP_ADMIN_NAME    ?? '';
  const password = process.env.BOOTSTRAP_ADMIN_PASSWORD ?? '';

  if (!phone && !email) {
    console.error('[bootstrap-admin] BOOTSTRAP_ADMIN_PHONE or BOOTSTRAP_ADMIN_EMAIL is required');
    process.exit(1);
  }
  if (!name) {
    console.error('[bootstrap-admin] BOOTSTRAP_ADMIN_NAME is required');
    process.exit(1);
  }
  if (password.length < MIN_PASSWORD_LEN) {
    console.error(`[bootstrap-admin] BOOTSTRAP_ADMIN_PASSWORD must be at least ${MIN_PASSWORD_LEN} characters`);
    process.exit(1);
  }

  // -------------------------------------------------------------------------
  // Connect
  // -------------------------------------------------------------------------
  console.log('[bootstrap-admin] Connecting to database…');
  await dataSource.initialize();
  const qr = dataSource.createQueryRunner();
  await qr.connect();
  await qr.startTransaction();

  try {
    // -----------------------------------------------------------------------
    // Guard: fail if an administrator already exists
    // -----------------------------------------------------------------------
    const existing = await qr.query(
      `SELECT ur.id FROM user_roles ur
       JOIN roles r ON r.id = ur.role_id
       WHERE r.code = 'administrator'
         AND ur.is_active = 1
         AND (ur.expires_at IS NULL OR ur.expires_at > UTC_TIMESTAMP(3))
       LIMIT 1`,
    );
    if (existing.length > 0) {
      console.error('[bootstrap-admin] An administrator already exists. Aborting.');
      await qr.rollbackTransaction();
      process.exit(1);
    }

    // -----------------------------------------------------------------------
    // Check the administrator role ID is seeded
    // -----------------------------------------------------------------------
    const roleCheck = await qr.query(`SELECT id FROM roles WHERE id = ?`, [ADMIN_ROLE_ID]);
    if (roleCheck.length === 0) {
      console.error('[bootstrap-admin] Administrator role not found — run `pnpm db:seed` first.');
      await qr.rollbackTransaction();
      process.exit(1);
    }

    // -----------------------------------------------------------------------
    // Create the user
    // -----------------------------------------------------------------------
    const userId     = uuidv4();
    const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);
    const now        = nowIso();

    await qr.query(
      `INSERT INTO users
         (id, full_name, phone, email, password_hash, status, is_active,
          is_verified_phone, phone_verified_at, email_verified_at,
          terms_accepted_at, role, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, 'active', 1, ?, ?, ?, ?, 'owner', ?, ?)`,
      [
        userId,
        name,
        phone || null,
        email || null,
        passwordHash,
        phone ? 1 : 0,
        phone ? now : null,
        email ? now : null,
        now,
        now,
        now,
      ],
    );

    // -----------------------------------------------------------------------
    // Grant administrator role
    // -----------------------------------------------------------------------
    const urId = uuidv4();
    await qr.query(
      `INSERT INTO user_roles
         (id, user_id, role_id, company_id, scope_key, is_active, granted_at)
       VALUES (?, ?, ?, NULL, '', 1, ?)`,
      [urId, userId, ADMIN_ROLE_ID, now],
    );

    // -----------------------------------------------------------------------
    // Write activity event
    // -----------------------------------------------------------------------
    const aeId = uuidv4();
    await qr.query(
      `INSERT INTO activity_events
         (id, type, actor_id, entity_type, entity_id, payload, occurred_at)
       VALUES (?, 'role.bootstrap_admin', ?, 'user', ?, ?, ?)`,
      [
        aeId,
        userId,
        userId,
        JSON.stringify({ role: 'administrator', method: 'bootstrap_admin' }),
        now,
      ],
    );

    await qr.commitTransaction();

    console.log(`[bootstrap-admin] ✓ Administrator created.`);
    console.log(`  User ID : ${userId}`);
    console.log(`  Name    : ${name}`);
    if (phone) console.log(`  Phone   : ${phone}`);
    if (email) console.log(`  Email   : ${email}`);
    console.log('  Please change the password and enable MFA after first login.');

  } catch (err) {
    await qr.rollbackTransaction();
    console.error('[bootstrap-admin] ✗ Failed — rolled back.', err);
    process.exitCode = 1;
  } finally {
    await qr.release();
    await dataSource.destroy();
  }
}

main().catch((err) => {
  console.error('[bootstrap-admin] Fatal error:', err);
  process.exit(1);
});
