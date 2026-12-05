/**
 * src/middlewares/sbms-rbac.ts
 *
 * Permission-based guard for SBMS routes.
 * requirePermission(permCode) checks req.sbmsUser.roles against the
 * role_permissions JOIN permissions table (cached 60 s, module-level Map).
 */

import { Request, Response, NextFunction } from 'express';
import { dataSource } from '../configurations/db.config';
import { SbmsApiResponse } from '../utils/SbmsApiResponse';

interface PermCacheEntry {
  permissions: Set<string>;
  expiresAt: number;
}

// Module-level cache: roleCode → Set<permissionCode>, with 60 s TTL
const permCache = new Map<string, PermCacheEntry>();
const CACHE_TTL_MS = 60_000;

async function getRolePermissions(roleCode: string): Promise<Set<string>> {
  const cached = permCache.get(roleCode);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.permissions;
  }

  const rows: Array<{ code: string }> = await dataSource.query(
    `SELECT p.code
     FROM role_permissions rp
     JOIN roles r ON r.id = rp.role_id
     JOIN permissions p ON p.id = rp.permission_id
     WHERE r.code = ?`,
    [roleCode],
  );

  const perms = new Set(rows.map((r) => r.code));
  permCache.set(roleCode, { permissions: perms, expiresAt: Date.now() + CACHE_TTL_MS });
  return perms;
}

/** Invalidate cache (call after role/permission seed changes) */
export function invalidatePermCache(): void {
  permCache.clear();
}

async function holdsAnyPermission(
  roles: string[],
  permissionCodes: string[],
): Promise<boolean> {
  for (const roleCode of roles) {
    try {
      const perms = await getRolePermissions(roleCode);
      if (permissionCodes.some((code) => perms.has(code))) return true;
    } catch {
      // If the DB is unavailable, deny.
    }
  }
  return false;
}

/**
 * requirePermission(permCode)
 * Returns Express middleware that grants access if the authenticated user
 * holds at least one role that has the given permission.
 */
export function requirePermission(permCode: string) {
  return requireAnyPermission([permCode]);
}

/**
 * requireAnyPermission([permCode, ...])
 * Grants access when at least one of the supplied permissions is held. Used
 * where the contract allows different parties to reach the same operation.
 */
export function requireAnyPermission(permissionCodes: string[]) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const sbmsUser = req.sbmsUser;
    if (!sbmsUser) {
      SbmsApiResponse.error(req, res, 401, 'UNAUTHORIZED', 'Authentication required');
      return;
    }

    if (await holdsAnyPermission(sbmsUser.roles, permissionCodes)) {
      return next();
    }

    SbmsApiResponse.error(req, res, 403, 'FORBIDDEN', 'Permission denied');
  };
}

/**
 * requireRole(roleCode)
 * Restricts an operation to accounts holding a specific canonical role.
 * Used where a permission is shared but the final decision is narrower than
 * the grant scope (for example support agents may read but not grant
 * verification badges).
 */
export function requireRole(roleCode: string) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const sbmsUser = req.sbmsUser;
    if (!sbmsUser) {
      SbmsApiResponse.error(req, res, 401, 'UNAUTHORIZED', 'Authentication required');
      return;
    }
    if (sbmsUser.roles.includes(roleCode)) {
      return next();
    }
    SbmsApiResponse.error(req, res, 403, 'FORBIDDEN', 'Role not permitted');
  };
}
