/**
 * src/services/sbms/companies.service.ts
 *
 * Company profile, membership and signed invite tokens (FR 6).
 *
 * Invites are stateless JWTs signed with the deployment secret: the token
 * carries the company, member role, inviter and expiry, so no extra table is
 * required and the 84-table schema is unchanged.
 */

import jwt from 'jwt-simple';
import { v4 as uuidv4 } from 'uuid';
import { dataSource } from '../../configurations/db.config';
import { config } from '../../configurations/env.config';
import { sbmsError } from '../../utils/sbms-errors';
import { BookingViewer } from './bookings.service';

interface QueryManager {
  query(sql: string, params?: unknown[]): Promise<any>;
}

interface InvitePayload {
  typ: 'company_invite';
  company_id: string;
  member_role: 'owner' | 'manager' | 'staff';
  invited_by: string;
  exp: number;
}

const MEMBER_ROLES = new Set(['owner', 'manager', 'staff']);

function isPlatform(viewer: BookingViewer): boolean {
  return viewer.roles.some((role) => role === 'support_agent' || role === 'administrator');
}

async function membership(
  manager: QueryManager,
  companyId: string,
  userId: string,
): Promise<Record<string, any> | null> {
  const rows = await manager.query(
    `SELECT id, company_id, user_id, member_role, status
     FROM company_members
     WHERE company_id = ? AND user_id = ? AND status = 'active' LIMIT 1`,
    [companyId, userId],
  );
  return rows[0] ?? null;
}

async function assertCompanyAccess(
  manager: QueryManager,
  companyId: string,
  viewer: BookingViewer,
  ownerOnly = false,
): Promise<Record<string, any> | null> {
  if (isPlatform(viewer)) return null;
  const member = await membership(manager, companyId, viewer.id);
  if (!member) {
    throw sbmsError('Company not found', 404, 'COMPANY_NOT_FOUND');
  }
  if (ownerOnly && member.member_role !== 'owner') {
    throw sbmsError('Only the company owner may perform this action', 403, 'FORBIDDEN');
  }
  if (!ownerOnly && !['owner', 'manager'].includes(member.member_role)) {
    throw sbmsError('Only an owner or manager may perform this action', 403, 'FORBIDDEN');
  }
  return member;
}

export async function getCompany(
  companyId: string,
  viewer: BookingViewer,
): Promise<unknown> {
  await assertCompanyAccess(dataSource, companyId, viewer);
  const rows = await dataSource.query(
    `SELECT id, owner_id, name, slug, logo_url, description, website, phone,
            address, city, country, lat, lng, is_verified, is_active, status,
            created_at, updated_at
     FROM companies WHERE id = ? LIMIT 1`,
    [companyId],
  );
  if (!rows.length) throw sbmsError('Company not found', 404, 'COMPANY_NOT_FOUND');
  return rows[0];
}

export async function updateCompany(
  companyId: string,
  viewer: BookingViewer,
  data: Partial<{
    name: string;
    logoUrl: string;
    description: string;
    website: string;
    phone: string;
    address: string;
    city: string;
    country: string;
    lat: number;
    lng: number;
  }>,
): Promise<unknown> {
  await assertCompanyAccess(dataSource, companyId, viewer);

  const fields: string[] = [];
  const values: unknown[] = [];
  if (data.name !== undefined) { fields.push('name = ?'); values.push(data.name); }
  if (data.logoUrl !== undefined) { fields.push('logo_url = ?'); values.push(data.logoUrl); }
  if (data.description !== undefined) { fields.push('description = ?'); values.push(data.description); }
  if (data.website !== undefined) { fields.push('website = ?'); values.push(data.website); }
  if (data.phone !== undefined) { fields.push('phone = ?'); values.push(data.phone); }
  if (data.address !== undefined) { fields.push('address = ?'); values.push(data.address); }
  if (data.city !== undefined) { fields.push('city = ?'); values.push(data.city); }
  if (data.country !== undefined) { fields.push('country = ?'); values.push(data.country); }
  if (data.lat !== undefined) { fields.push('lat = ?'); values.push(data.lat); }
  if (data.lng !== undefined) { fields.push('lng = ?'); values.push(data.lng); }
  if (!fields.length) throw sbmsError('No fields to update', 400, 'NO_FIELDS');

  values.push(companyId);
  await dataSource.query(
    `UPDATE companies SET ${fields.join(', ')}, updated_at = NOW(3) WHERE id = ?`,
    values,
  );
  return getCompany(companyId, viewer);
}

export async function listMembers(
  companyId: string,
  viewer: BookingViewer,
): Promise<unknown[]> {
  await assertCompanyAccess(dataSource, companyId, viewer);
  return dataSource.query(
    `SELECT cm.id, cm.user_id, u.full_name, u.avatar_url, cm.member_role,
            cm.status, cm.joined_at, cm.created_at
     FROM company_members cm
     JOIN users u ON u.id = cm.user_id
     WHERE cm.company_id = ? AND cm.status <> 'removed'
     ORDER BY cm.member_role = 'owner' DESC, cm.created_at ASC`,
    [companyId],
  );
}

export async function createInvite(
  companyId: string,
  viewer: BookingViewer,
  data: { memberRole: string; expiresInHours?: number },
): Promise<{ invite_token: string; expires_at: string }> {
  if (!MEMBER_ROLES.has(data.memberRole)) {
    throw sbmsError('Invalid member role', 400, 'VALIDATION_FAILED');
  }
  await assertCompanyAccess(dataSource, companyId, viewer);

  const company = await dataSource.query(
    'SELECT id, is_active, status FROM companies WHERE id = ? LIMIT 1',
    [companyId],
  );
  if (!company.length || !company[0].is_active || company[0].status !== 'active') {
    throw sbmsError('Company is not active', 409, 'STATE_CONFLICT');
  }

  const hours = Math.min(Math.max(data.expiresInHours ?? 168, 1), 720);
  const exp = Math.floor(Date.now() / 1000) + hours * 3600;
  const payload: InvitePayload = {
    typ: 'company_invite',
    company_id: companyId,
    member_role: data.memberRole as InvitePayload['member_role'],
    invited_by: viewer.id,
    exp,
  };
  const inviteToken = jwt.encode(payload, config.jwt.secret);
  return {
    invite_token: inviteToken,
    expires_at: new Date(exp * 1000).toISOString(),
  };
}

export async function acceptInvite(
  token: string,
  viewer: BookingViewer,
): Promise<unknown> {
  let payload: InvitePayload;
  try {
    payload = jwt.decode(token, config.jwt.secret) as InvitePayload;
  } catch {
    throw sbmsError('Invite token is invalid or expired', 400, 'INVITE_INVALID');
  }
  if (
    payload.typ !== 'company_invite' ||
    !payload.company_id ||
    !payload.member_role ||
    !MEMBER_ROLES.has(payload.member_role) ||
    !payload.exp ||
    payload.exp <= Math.floor(Date.now() / 1000)
  ) {
    throw sbmsError('Invite token is invalid or expired', 400, 'INVITE_INVALID');
  }

  return dataSource.transaction(async (manager) => {
    const company = await manager.query(
      'SELECT id, is_active, status FROM companies WHERE id = ? LIMIT 1',
      [payload.company_id],
    );
    if (!company.length || !company[0].is_active || company[0].status !== 'active') {
      throw sbmsError('Company is not active', 409, 'STATE_CONFLICT');
    }

    await manager.query(
      `INSERT INTO company_members
         (id, company_id, user_id, member_role, role, status, is_active, invited_by, joined_at)
       VALUES (?, ?, ?, ?, ?, 'active', 1, ?, NOW(3))
       ON DUPLICATE KEY UPDATE
         member_role = VALUES(member_role),
         role = VALUES(role),
         status = 'active',
         is_active = 1,
         invited_by = VALUES(invited_by),
         joined_at = NOW(3)`,
      [
        uuidv4(),
        payload.company_id,
        viewer.id,
        payload.member_role,
        payload.member_role,
        payload.invited_by,
      ],
    );

    const roleCode = payload.member_role === 'owner' ? 'company_owner' : 'company_staff';
    const role = await manager.query('SELECT id FROM roles WHERE code = ? LIMIT 1', [roleCode]);
    if (!role.length) throw sbmsError('Company role is not seeded', 500, 'INTERNAL_ERROR');

    await manager.query(
      `INSERT INTO user_roles
         (id, user_id, role_id, company_id, scope_key, granted_by, granted_at, is_active)
       VALUES (?, ?, ?, ?, ?, ?, NOW(3), 1)
       ON DUPLICATE KEY UPDATE is_active = 1, granted_by = VALUES(granted_by), granted_at = NOW(3)`,
      [uuidv4(), viewer.id, role[0].id, payload.company_id, payload.company_id, payload.invited_by],
    );

    return { company_id: payload.company_id, member_role: payload.member_role };
  });
}

export async function updateMember(
  companyId: string,
  targetUserId: string,
  viewer: BookingViewer,
  data: { memberRole?: string; status?: string },
): Promise<unknown> {
  await assertCompanyAccess(dataSource, companyId, viewer, true);
  if (data.memberRole !== undefined && !MEMBER_ROLES.has(data.memberRole)) {
    throw sbmsError('Invalid member role', 400, 'VALIDATION_FAILED');
  }
  if (data.status !== undefined && !['active', 'removed'].includes(data.status)) {
    throw sbmsError('Invalid member status', 400, 'VALIDATION_FAILED');
  }

  return dataSource.transaction(async (manager) => {
    const rows = await manager.query(
      `SELECT id, member_role FROM company_members
       WHERE company_id = ? AND user_id = ? AND status <> 'removed' LIMIT 1 FOR UPDATE`,
      [companyId, targetUserId],
    );
    if (!rows.length) throw sbmsError('Company member not found', 404, 'MEMBER_NOT_FOUND');

    if (
      rows[0].member_role === 'owner' &&
      (data.memberRole !== undefined && data.memberRole !== 'owner') ||
      (data.status === 'removed' && rows[0].member_role === 'owner')
    ) {
      const owners = await manager.query(
        `SELECT COUNT(*) AS count FROM company_members
         WHERE company_id = ? AND member_role = 'owner' AND status = 'active'`,
        [companyId],
      );
      if (Number(owners[0].count) <= 1) {
        throw sbmsError('Cannot remove the last company owner', 409, 'STATE_CONFLICT');
      }
    }

    const fields: string[] = [];
    const values: unknown[] = [];
    if (data.memberRole !== undefined) {
      fields.push('member_role = ?', 'role = ?');
      values.push(data.memberRole, data.memberRole);
    }
    if (data.status !== undefined) {
      fields.push('status = ?', 'is_active = ?');
      values.push(data.status, data.status === 'active' ? 1 : 0);
    }
    if (!fields.length) throw sbmsError('No fields to update', 400, 'NO_FIELDS');
    values.push(companyId, targetUserId);
    await manager.query(
      `UPDATE company_members SET ${fields.join(', ')}, updated_at = NOW(3)
       WHERE company_id = ? AND user_id = ?`,
      values,
    );

    if (data.status === 'removed') {
      await manager.query(
        `UPDATE user_roles ur
         JOIN roles r ON r.id = ur.role_id
         SET ur.is_active = 0
         WHERE ur.user_id = ? AND ur.company_id = ?
           AND r.code IN ('company_owner','company_staff')`,
        [targetUserId, companyId],
      );
    }

    const updated = await manager.query(
      `SELECT id, company_id, user_id, member_role, status, joined_at
       FROM company_members WHERE company_id = ? AND user_id = ? LIMIT 1`,
      [companyId, targetUserId],
    );
    return updated[0];
  });
}

export async function removeMember(
  companyId: string,
  targetUserId: string,
  viewer: BookingViewer,
): Promise<void> {
  await updateMember(companyId, targetUserId, viewer, { status: 'removed' });
}
