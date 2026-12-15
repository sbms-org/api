/**
 * src/services/sbms/users.service.ts
 *
 * User management and role admin CRUD.
 *
 * Scope model:
 *   - administrator: manage every account and all four canonical roles;
 *   - support_agent: manage client and provider accounts only, and may only
 *     assign the client/provider roles.
 *
 * Route-level access is gated by `manage_users`; these checks enforce the
 * per-row scope because a permission alone is not enough for delegated
 * administration.
 */

import bcrypt from 'bcrypt';
import { v4 as uuidv4 } from 'uuid';
import { dataSource } from '../../configurations/db.config';

export interface UserActor {
  id: string;
  roles: string[];
}

const BCRYPT_ROUNDS = 12;
const CANONICAL_ROLES = new Set([
  'client',
  'provider',
  'support_agent',
  'administrator',
]);
const SUPPORT_MANAGED_ROLES = new Set(['client', 'provider']);

function makeError(
  msg: string,
  status: number,
  errorCode: string,
): Error & { status: number; errorCode: string } {
  const e = new Error(msg) as Error & { status: number; errorCode: string };
  e.status = status;
  e.errorCode = errorCode;
  return e;
}

function isAdmin(actor: UserActor): boolean {
  return actor.roles.includes('administrator');
}

function isSupport(actor: UserActor): boolean {
  return actor.roles.includes('support_agent');
}

function assertUserManager(actor: UserActor): void {
  if (!isAdmin(actor) && !isSupport(actor)) {
    throw makeError('Forbidden', 403, 'FORBIDDEN');
  }
}

function assertAdmin(actor: UserActor): void {
  if (!isAdmin(actor)) {
    throw makeError('Only an administrator may perform this action', 403, 'FORBIDDEN');
  }
}

/**
 * Reject role assignments the actor is not allowed to make. Administrators may
 * assign any canonical role; support agents may assign client/provider only.
 */
function assertCanAssignRoles(actor: UserActor, roleCodes: string[]): void {
  if (isAdmin(actor)) {
    const unknown = roleCodes.filter((code) => !CANONICAL_ROLES.has(code));
    if (unknown.length) {
      throw makeError(
        `Unknown role: ${unknown.join(', ')}`,
        400,
        'VALIDATION_FAILED',
      );
    }
    return;
  }
  if (!isSupport(actor)) throw makeError('Forbidden', 403, 'FORBIDDEN');
  if (
    roleCodes.length === 0 ||
    !roleCodes.every((code) => SUPPORT_MANAGED_ROLES.has(code))
  ) {
    throw makeError(
      'Support may only manage client and provider roles',
      403,
      'FORBIDDEN',
    );
  }
}

async function activeRoleCodes(userId: string): Promise<string[]> {
  const rows: Array<{ code: string }> = await dataSource.query(
    `SELECT DISTINCT r.code
       FROM user_roles ur
       JOIN roles r ON r.id = ur.role_id
      WHERE ur.user_id = ? AND ur.is_active = 1
        AND (ur.expires_at IS NULL OR ur.expires_at > NOW())`,
    [userId],
  );
  return rows.map((row) => row.code);
}

/**
 * Check that the actor may act on the target account. Support agents may only
 * touch accounts whose active roles are entirely client/provider.
 */
async function assertCanManageTarget(
  actor: UserActor,
  userId: string,
): Promise<string[]> {
  if (isAdmin(actor)) return activeRoleCodes(userId);
  const roles = await activeRoleCodes(userId);
  if (!roles.length || !roles.every((code) => SUPPORT_MANAGED_ROLES.has(code))) {
    throw makeError('Forbidden', 403, 'FORBIDDEN');
  }
  return roles;
}

// -------------------------------------------------------------------------
// Cursor-based pagination helper
// -------------------------------------------------------------------------

function encodeCursor(createdAt: string, id: string): string {
  return Buffer.from(JSON.stringify({ created_at: createdAt, id })).toString('base64');
}

function decodeCursor(cursor: string): { created_at: string; id: string } | null {
  try {
    return JSON.parse(Buffer.from(cursor, 'base64').toString('utf8')) as {
      created_at: string;
      id: string;
    };
  } catch {
    return null;
  }
}

// -------------------------------------------------------------------------
// listUsers
// -------------------------------------------------------------------------

export async function listUsers(
  actor: UserActor,
  opts: {
    limit?: number;
    cursor?: string;
    role?: string;
    isActive?: string;
    search?: string;
  },
): Promise<{
  data: unknown[];
  meta: { limit: number; next_cursor: string | null; total_count: number };
}> {
  assertUserManager(actor);
  const limit = Math.min(Number(opts.limit ?? 20), 100);
  const conditions: string[] = [];
  const params: unknown[] = [];

  if (!isAdmin(actor)) {
    // Support sees only accounts whose active role set is a non-empty subset
    // of {client, provider}. Accounts with no role, or with any platform role,
    // are excluded.
    conditions.push(
      `EXISTS (SELECT 1 FROM user_roles ur JOIN roles r ON r.id = ur.role_id
               WHERE ur.user_id = u.id AND ur.is_active = 1
                 AND r.code IN ('client','provider'))
       AND NOT EXISTS (SELECT 1 FROM user_roles ur JOIN roles r ON r.id = ur.role_id
               WHERE ur.user_id = u.id AND ur.is_active = 1
                 AND r.code NOT IN ('client','provider'))`,
    );
  }

  if (opts.role) {
    conditions.push(
      'EXISTS (SELECT 1 FROM user_roles ur JOIN roles r ON r.id=ur.role_id WHERE ur.user_id=u.id AND r.code=? AND ur.is_active=1)',
    );
    params.push(opts.role);
  }
  if (opts.isActive !== undefined) {
    conditions.push('u.is_active = ?');
    params.push(opts.isActive === 'true' ? 1 : 0);
  }
  if (opts.search) {
    conditions.push('(u.full_name LIKE ? OR u.phone LIKE ? OR u.email LIKE ?)');
    const s = `%${opts.search}%`;
    params.push(s, s, s);
  }

  if (opts.cursor) {
    const dec = decodeCursor(opts.cursor);
    if (dec) {
      conditions.push('(u.created_at, u.id) > (?, ?)');
      params.push(dec.created_at, dec.id);
    }
  }

  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const data: unknown[] = await dataSource.query(
    `SELECT u.id, u.phone, u.email, u.full_name, u.is_active, u.is_verified_phone,
            u.created_at, u.updated_at,
            (SELECT GROUP_CONCAT(r.code ORDER BY r.code SEPARATOR ',')
             FROM user_roles ur JOIN roles r ON r.id = ur.role_id
             WHERE ur.user_id = u.id AND ur.is_active = 1) AS role_codes
     FROM users u ${where} ORDER BY u.created_at ASC, u.id ASC LIMIT ?`,
    [...params, limit + 1],
  );

  let nextCursor: string | null = null;
  if (data.length > limit) {
    data.pop();
    const last = data[data.length - 1] as { created_at: string; id: string };
    nextCursor = encodeCursor(last.created_at, last.id);
  }

  const countRows = await dataSource.query(
    `SELECT COUNT(*) AS total FROM users u ${where}`,
    params,
  );
  const totalCount = Number(countRows[0].total);

  return {
    data,
    meta: { limit, next_cursor: nextCursor, total_count: totalCount },
  };
}

// -------------------------------------------------------------------------
// getUser
// -------------------------------------------------------------------------

export async function getUser(actor: UserActor, id: string): Promise<unknown> {
  assertUserManager(actor);
  await assertCanManageTarget(actor, id);
  const rows = await dataSource.query(
    `SELECT u.id, u.phone, u.email, u.full_name, u.is_active, u.is_verified_phone,
            u.created_at, u.updated_at,
            (SELECT GROUP_CONCAT(r.code ORDER BY r.code SEPARATOR ',')
             FROM user_roles ur JOIN roles r ON r.id = ur.role_id
             WHERE ur.user_id = u.id AND ur.is_active = 1) AS role_codes
     FROM users u WHERE u.id = ? LIMIT 1`,
    [id],
  );
  if (!rows?.length) throw makeError('User not found', 404, 'USER_NOT_FOUND');
  return rows[0];
}

// -------------------------------------------------------------------------
// createUser
// -------------------------------------------------------------------------

export async function createUser(
  actor: UserActor,
  input: {
    fullName: string;
    email?: string;
    phone?: string;
    password: string;
    roleCodes: string[];
  },
): Promise<unknown> {
  assertUserManager(actor);

  const fullName = input.fullName?.trim();
  const email = input.email?.trim().toLowerCase() || null;
  const phone = input.phone?.trim() || null;
  const roleCodes = [...new Set(input.roleCodes ?? [])];

  if (!fullName) {
    throw makeError('full_name is required', 400, 'VALIDATION_FAILED');
  }
  if (!email && !phone) {
    throw makeError('An email or phone number is required', 400, 'VALIDATION_FAILED');
  }
  if (!input.password || input.password.length < 8) {
    throw makeError('Password must be at least 8 characters', 400, 'VALIDATION_FAILED');
  }
  if (!roleCodes.length) {
    throw makeError('At least one role is required', 400, 'VALIDATION_FAILED');
  }
  assertCanAssignRoles(actor, roleCodes);

  const roles = await dataSource.query(
    `SELECT id, code FROM roles WHERE code IN (${roleCodes.map(() => '?').join(',')})`,
    roleCodes,
  );
  if (roles.length !== roleCodes.length) {
    throw makeError('One or more roles were not found', 404, 'ROLE_NOT_FOUND');
  }

  if (email) {
    const existing = await dataSource.query(
      'SELECT id FROM users WHERE email = ? LIMIT 1',
      [email],
    );
    if (existing.length) {
      throw makeError('Email is already registered', 409, 'EMAIL_IN_USE');
    }
  }
  if (phone) {
    const existing = await dataSource.query(
      'SELECT id FROM users WHERE phone = ? LIMIT 1',
      [phone],
    );
    if (existing.length) {
      throw makeError('Phone number is already registered', 409, 'PHONE_IN_USE');
    }
  }

  const userId = uuidv4();
  const passwordHash = await bcrypt.hash(input.password, BCRYPT_ROUNDS);
  const preferredRoleId =
    roles.find((role: { code: string }) => role.code === roleCodes[0])?.id ??
    roles[0].id;

  await dataSource.transaction(async (manager) => {
    await manager.query(
      `INSERT INTO users
         (id, phone, email, full_name, password_hash, preferred_role_id, locale,
          language_pref, terms_accepted_at, is_active, is_verified_phone, status)
       VALUES (?, ?, ?, ?, ?, ?, 'en', 'en', NOW(3), 1, 0, 'active')`,
      [userId, phone, email, fullName, passwordHash, preferredRoleId],
    );
    for (const role of roles) {
      await manager.query(
        `INSERT INTO user_roles
           (id, user_id, role_id, company_id, scope_key, granted_by, granted_at, is_active)
         VALUES (?, ?, ?, NULL, '', ?, NOW(3), 1)`,
        [uuidv4(), userId, role.id, actor.id],
      );
    }
  });

  return getUser(actor, userId);
}

// -------------------------------------------------------------------------
// updateUser
// -------------------------------------------------------------------------

export async function updateUser(
  actor: UserActor,
  id: string,
  updates: { isActive?: boolean; fullName?: string; email?: string },
): Promise<unknown> {
  assertUserManager(actor);
  await assertCanManageTarget(actor, id);

  const fields: string[] = [];
  const values: unknown[] = [];
  if (updates.isActive !== undefined) {
    fields.push('is_active = ?');
    values.push(updates.isActive ? 1 : 0);
  }
  if (updates.fullName !== undefined) {
    fields.push('full_name = ?');
    values.push(updates.fullName);
  }
  if (updates.email !== undefined) {
    const email = updates.email.trim().toLowerCase();
    const existing = await dataSource.query(
      'SELECT id FROM users WHERE email = ? AND id <> ? LIMIT 1',
      [email, id],
    );
    if (existing.length) {
      throw makeError('Email is already registered', 409, 'EMAIL_IN_USE');
    }
    fields.push('email = ?');
    values.push(email);
  }
  if (!fields.length) throw makeError('No fields', 400, 'NO_FIELDS');
  values.push(id);
  await dataSource.query(
    `UPDATE users SET ${fields.join(', ')}, updated_at = NOW(3) WHERE id = ?`,
    values,
  );
  return getUser(actor, id);
}

// -------------------------------------------------------------------------
// suspendUser / unsuspendUser
// -------------------------------------------------------------------------

export async function suspendUser(actor: UserActor, id: string): Promise<void> {
  assertUserManager(actor);
  await assertCanManageTarget(actor, id);
  if (id === actor.id) {
    throw makeError('You cannot suspend your own account', 409, 'STATE_CONFLICT');
  }
  const far = new Date('2099-12-31T23:59:59.000Z');
  await dataSource.query(
    `UPDATE users SET is_active = 0, status = 'suspended', locked_until = ? WHERE id = ?`,
    [far, id],
  );
  await dataSource.query(
    'UPDATE sessions SET is_revoked = 1, revoked_at = NOW(3) WHERE user_id = ? AND is_revoked = 0',
    [id],
  );
}

export async function unsuspendUser(actor: UserActor, id: string): Promise<void> {
  assertUserManager(actor);
  await assertCanManageTarget(actor, id);
  await dataSource.query(
    `UPDATE users SET is_active = 1, status = 'active', locked_until = NULL WHERE id = ?`,
    [id],
  );
}

// -------------------------------------------------------------------------
// grantRole
// -------------------------------------------------------------------------

export async function grantRole(
  actor: UserActor,
  userId: string,
  roleId: string,
  companyId?: string,
): Promise<unknown> {
  assertUserManager(actor);
  await assertCanManageTarget(actor, userId);

  const roleRows = await dataSource.query(
    'SELECT id, code FROM roles WHERE id = ? LIMIT 1',
    [roleId],
  );
  if (!roleRows?.length) throw makeError('Role not found', 404, 'ROLE_NOT_FOUND');
  assertCanAssignRoles(actor, [roleRows[0].code]);

  const urId = uuidv4();
  await dataSource.query(
    `INSERT INTO user_roles (id, user_id, role_id, company_id, scope_key, granted_by, granted_at, is_active)
     VALUES (?, ?, ?, ?, ?, ?, NOW(3), 1)
     ON DUPLICATE KEY UPDATE is_active = 1, granted_by = VALUES(granted_by), granted_at = NOW(3)`,
    [urId, userId, roleId, companyId ?? null, companyId ?? '', actor.id],
  );

  return { user_id: userId, role_id: roleId, role_code: roleRows[0].code };
}

// -------------------------------------------------------------------------
// revokeRole
// -------------------------------------------------------------------------

export async function revokeRole(
  actor: UserActor,
  userId: string,
  roleId: string,
): Promise<void> {
  assertUserManager(actor);
  await assertCanManageTarget(actor, userId);

  const roleRows = await dataSource.query(
    'SELECT id, code FROM roles WHERE id = ? LIMIT 1',
    [roleId],
  );
  if (!roleRows?.length) throw makeError('Role not found', 404, 'ROLE_NOT_FOUND');
  if (!isAdmin(actor) && !SUPPORT_MANAGED_ROLES.has(roleRows[0].code)) {
    throw makeError(
      'Support may only manage client and provider roles',
      403,
      'FORBIDDEN',
    );
  }

  // Prevent removing the last administrator.
  if (roleRows[0].code === 'administrator') {
    const adminCheck = await dataSource.query(
      `SELECT COUNT(DISTINCT ur.user_id) AS cnt
         FROM user_roles ur JOIN roles r ON r.id=ur.role_id
        WHERE r.code = 'administrator' AND ur.is_active = 1`,
    );
    if (Number(adminCheck[0].cnt) <= 1) {
      throw makeError('Cannot remove last administrator', 409, 'STATE_CONFLICT');
    }
    if (userId === actor.id) {
      throw makeError(
        'Administrator cannot remove their own last role',
        409,
        'STATE_CONFLICT',
      );
    }
  }

  await dataSource.query(
    'UPDATE user_roles SET is_active = 0 WHERE user_id = ? AND role_id = ?',
    [userId, roleId],
  );
}

// -------------------------------------------------------------------------
// replaceRoles — PUT /users/:userId/roles
// -------------------------------------------------------------------------

export async function replaceRoles(
  actor: UserActor,
  userId: string,
  roleIds: string[],
): Promise<unknown> {
  assertUserManager(actor);
  await assertCanManageTarget(actor, userId);

  if (!Array.isArray(roleIds) || roleIds.length === 0) {
    throw makeError('At least one role is required', 400, 'VALIDATION_FAILED');
  }
  const uniqueRoleIds = [...new Set(roleIds)];
  const roles = await dataSource.query(
    `SELECT id, code FROM roles WHERE id IN (${uniqueRoleIds.map(() => '?').join(',')})`,
    uniqueRoleIds,
  );
  if (roles.length !== uniqueRoleIds.length) {
    throw makeError('One or more roles were not found', 404, 'ROLE_NOT_FOUND');
  }
  assertCanAssignRoles(
    actor,
    roles.map((role: { code: string }) => role.code),
  );

  const current = await activeRoleCodes(userId);
  const losesAdmin =
    current.includes('administrator') &&
    !roles.some((role: { code: string }) => role.code === 'administrator');

  if (losesAdmin) {
    const adminCount = await dataSource.query(
      `SELECT COUNT(DISTINCT ur.user_id) AS count
       FROM user_roles ur JOIN roles r ON r.id = ur.role_id
       WHERE r.code = 'administrator' AND ur.is_active = 1`,
    );
    if (Number(adminCount[0].count) <= 1) {
      throw makeError('Cannot remove the last administrator', 409, 'STATE_CONFLICT');
    }
  }

  await dataSource.transaction(async (manager) => {
    await manager.query(
      'UPDATE user_roles SET is_active = 0 WHERE user_id = ? AND is_active = 1',
      [userId],
    );
    for (const role of roles) {
      await manager.query(
        `INSERT INTO user_roles
           (id, user_id, role_id, company_id, scope_key, granted_by, granted_at, is_active)
         VALUES (?, ?, ?, NULL, '', ?, NOW(3), 1)
         ON DUPLICATE KEY UPDATE is_active = 1, granted_by = VALUES(granted_by), granted_at = NOW(3)`,
        [uuidv4(), userId, role.id, actor.id],
      );
    }
  });

  return {
    user_id: userId,
    roles: roles.map((role: { code: string }) => role.code),
  };
}

// -------------------------------------------------------------------------
// listRoles / listPermissions / getRolePermissions
// -------------------------------------------------------------------------

export async function listRoles(actor: UserActor): Promise<unknown[]> {
  assertUserManager(actor);
  const rows: Array<{ id: string; code: string; name: string }> =
    await dataSource.query(
      'SELECT id, code, name, description, is_system, created_at FROM roles ORDER BY code',
    );
  if (isAdmin(actor)) return rows;
  return rows.filter((role) => SUPPORT_MANAGED_ROLES.has(role.code));
}

export async function listPermissions(actor: UserActor): Promise<unknown[]> {
  assertAdmin(actor);
  return dataSource.query(
    'SELECT id, code, name, description, created_at FROM permissions ORDER BY code',
  );
}

export async function listRolePermissions(
  actor: UserActor,
  roleId: string,
): Promise<unknown[]> {
  assertAdmin(actor);
  return dataSource.query(
    `SELECT p.id, p.code, p.name, rp.scope FROM role_permissions rp
     JOIN permissions p ON p.id = rp.permission_id WHERE rp.role_id = ? ORDER BY p.code`,
    [roleId],
  );
}
