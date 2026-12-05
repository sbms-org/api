/**
 * src/services/sbms/users.service.ts
 *
 * User management, role admin CRUD.
 */

import { v4 as uuidv4 } from 'uuid';
import { dataSource } from '../../configurations/db.config';

function makeError(msg: string, status: number, errorCode: string): Error & { status: number; errorCode: string } {
  const e = new Error(msg) as Error & { status: number; errorCode: string };
  e.status = status; e.errorCode = errorCode; return e;
}

// -------------------------------------------------------------------------
// Cursor-based pagination helper
// -------------------------------------------------------------------------

function encodeCursor(createdAt: string, id: string): string {
  return Buffer.from(JSON.stringify({ created_at: createdAt, id })).toString('base64');
}

function decodeCursor(cursor: string): { created_at: string; id: string } | null {
  try {
    return JSON.parse(Buffer.from(cursor, 'base64').toString('utf8')) as { created_at: string; id: string };
  } catch {
    return null;
  }
}

// -------------------------------------------------------------------------
// listUsers
// -------------------------------------------------------------------------

export async function listUsers(opts: {
  limit?: number;
  cursor?: string;
  role?: string;
  isActive?: string;
  search?: string;
}): Promise<{ data: unknown[]; meta: { limit: number; next_cursor: string | null; total_count: number } }> {
  const limit = Math.min(Number(opts.limit ?? 20), 100);
  const conditions: string[] = [];
  const params: unknown[] = [];

  if (opts.role) { conditions.push('EXISTS (SELECT 1 FROM user_roles ur JOIN roles r ON r.id=ur.role_id WHERE ur.user_id=u.id AND r.code=? AND ur.is_active=1)'); params.push(opts.role); }
  if (opts.isActive !== undefined) { conditions.push('u.is_active = ?'); params.push(opts.isActive === 'true' ? 1 : 0); }
  if (opts.search) { conditions.push('(u.full_name LIKE ? OR u.phone LIKE ? OR u.email LIKE ?)'); const s = `%${opts.search}%`; params.push(s, s, s); }

  if (opts.cursor) {
    const dec = decodeCursor(opts.cursor);
    if (dec) { conditions.push('(u.created_at, u.id) > (?, ?)'); params.push(dec.created_at, dec.id); }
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

  const countRows = await dataSource.query(`SELECT COUNT(*) AS total FROM users u ${where}`, params);
  const totalCount = Number(countRows[0].total);

  return { data, meta: { limit, next_cursor: nextCursor, total_count: totalCount } };
}

// -------------------------------------------------------------------------
// getUser
// -------------------------------------------------------------------------

export async function getUser(id: string): Promise<unknown> {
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
// updateUser
// -------------------------------------------------------------------------

export async function updateUser(id: string, updates: { isActive?: boolean; fullName?: string; email?: string }): Promise<unknown> {
  const fields: string[] = [];
  const values: unknown[] = [];
  if (updates.isActive !== undefined) { fields.push('is_active = ?'); values.push(updates.isActive ? 1 : 0); }
  if (updates.fullName !== undefined) { fields.push('full_name = ?'); values.push(updates.fullName); }
  if (updates.email !== undefined) { fields.push('email = ?'); values.push(updates.email); }
  if (!fields.length) throw makeError('No fields', 400, 'NO_FIELDS');
  values.push(id);
  await dataSource.query(`UPDATE users SET ${fields.join(', ')}, updated_at = NOW(3) WHERE id = ?`, values);
  return getUser(id);
}

// -------------------------------------------------------------------------
// suspendUser
// -------------------------------------------------------------------------

export async function suspendUser(id: string): Promise<void> {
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

export async function unsuspendUser(id: string): Promise<void> {
  await dataSource.query(
    `UPDATE users SET is_active = 1, status = 'active', locked_until = NULL WHERE id = ?`,
    [id],
  );
}

// -------------------------------------------------------------------------
// grantRole
// -------------------------------------------------------------------------

export async function grantRole(userId: string, roleId: string, grantedBy: string, companyId?: string): Promise<unknown> {
  const roleRows = await dataSource.query('SELECT id, code FROM roles WHERE id = ? LIMIT 1', [roleId]);
  if (!roleRows?.length) throw makeError('Role not found', 404, 'ROLE_NOT_FOUND');

  const urId = uuidv4();
  await dataSource.query(
    `INSERT INTO user_roles (id, user_id, role_id, company_id, scope_key, granted_by, granted_at, is_active)
     VALUES (?, ?, ?, ?, ?, ?, NOW(3), 1)
     ON DUPLICATE KEY UPDATE is_active = 1, granted_by = VALUES(granted_by), granted_at = NOW(3)`,
    [urId, userId, roleId, companyId ?? null, companyId ?? '', grantedBy],
  );

  return { user_id: userId, role_id: roleId, role_code: roleRows[0].code };
}

// -------------------------------------------------------------------------
// revokeRole
// -------------------------------------------------------------------------

export async function revokeRole(userId: string, roleId: string, revokedBy: string): Promise<void> {
  // Prevent removing last administrator
  const adminCheck = await dataSource.query(
    `SELECT r.code FROM user_roles ur JOIN roles r ON r.id=ur.role_id
     WHERE ur.user_id = ? AND r.code = 'administrator' AND ur.is_active = 1`,
    [userId],
  );
  if (adminCheck?.length > 0) {
    const adminCount = await dataSource.query(
      `SELECT COUNT(*) AS cnt FROM user_roles ur JOIN roles r ON r.id=ur.role_id
       WHERE r.code = 'administrator' AND ur.is_active = 1`,
    );
    if (Number(adminCount[0].cnt) <= 1) {
      throw makeError('Cannot remove last administrator', 409, 'STATE_CONFLICT');
    }
    if (revokedBy === userId) {
      const myAdminRoles = await dataSource.query(
        `SELECT COUNT(*) AS cnt FROM user_roles ur JOIN roles r ON r.id=ur.role_id
         WHERE ur.user_id = ? AND r.code = 'administrator' AND ur.is_active = 1`,
        [userId],
      );
      if (Number(myAdminRoles[0].cnt) <= 1) {
        throw makeError('Administrator cannot remove their own last role', 409, 'STATE_CONFLICT');
      }
    }
  }

  await dataSource.query(
    'UPDATE user_roles SET is_active = 0 WHERE user_id = ? AND role_id = ?',
    [userId, roleId],
  );
}

// -------------------------------------------------------------------------
// replaceRoles — PUT /admin/users/:userId/roles
// -------------------------------------------------------------------------

export async function replaceRoles(
  userId: string,
  roleIds: string[],
  grantedBy: string,
): Promise<unknown> {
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

  const current = await dataSource.query(
    `SELECT r.code FROM user_roles ur JOIN roles r ON r.id = ur.role_id
     WHERE ur.user_id = ? AND ur.is_active = 1`,
    [userId],
  );
  const losesAdmin =
    current.some((row: { code: string }) => row.code === 'administrator') &&
    !roles.some((row: { code: string }) => row.code === 'administrator');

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
        [uuidv4(), userId, role.id, grantedBy],
      );
    }
  });

  return { user_id: userId, roles: roles.map((role: { code: string }) => role.code) };
}

// -------------------------------------------------------------------------
// listRoles / listPermissions / getRolePermissions
// -------------------------------------------------------------------------

export async function listRoles(): Promise<unknown[]> {
  return dataSource.query('SELECT id, code, name, description, is_system, created_at FROM roles ORDER BY code');
}

export async function listPermissions(): Promise<unknown[]> {
  return dataSource.query('SELECT id, code, name, description, created_at FROM permissions ORDER BY code');
}

export async function listRolePermissions(roleId: string): Promise<unknown[]> {
  return dataSource.query(
    `SELECT p.id, p.code, p.name, rp.scope FROM role_permissions rp
     JOIN permissions p ON p.id = rp.permission_id WHERE rp.role_id = ? ORDER BY p.code`,
    [roleId],
  );
}
