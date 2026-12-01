/**
 * src/middlewares/sbms-rbac.ts
 *
 * Permission-based guard for SBMS routes.
 * requirePermission(permCode) checks req.sbmsUser.roles against the
 * role_permissions JOIN permissions table (cached 60 s, module-level Map).
 */

import { Request, Response, NextFunction } from 'express';
import { dataSource } from '../configurations/db.config';
import { ApiResponse } from '../utils/ApiResponse';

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

/**
 * requirePermission(permCode)
 * Returns Express middleware that grants access if the authenticated user
 * holds at least one role that has the given permission.
 */
export function requirePermission(permCode: string) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const sbmsUser = req.sbmsUser;
    if (!sbmsUser) {
      ApiResponse.error(res, 'Unauthorized', 401, 'UNAUTHORIZED');
      return;
    }

    for (const roleCode of sbmsUser.roles) {
      try {
        const perms = await getRolePermissions(roleCode);
        if (perms.has(permCode)) {
          return next();
        }
      } catch {
        // If DB is down, deny
      }
    }

    ApiResponse.error(res, 'Forbidden', 403, 'FORBIDDEN');
  };
}
