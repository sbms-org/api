import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Migration 0023 — user management permission
 *
 * Role-scoped user administration:
 *   - administrators keep full access to every account and role;
 *   - support agents may manage clients and providers only.
 *
 * `configure_platform` remains administrator-only for platform settings and
 * fee configuration. The new `manage_users` permission gates the `/users`
 * routes, and the users service enforces the row/role scope.
 */
export class UserManagementPermission20260101000023 implements MigrationInterface {
  public name = 'UserManagementPermission20260101000023';

  private static readonly P_MANAGE_USERS = '00000002-0000-4000-a000-000000000020';
  private static readonly R_SUPPORT = '00000001-0000-4000-a000-000000000006';
  private static readonly R_ADMIN = '00000001-0000-4000-a000-000000000007';

  public async up(queryRunner: QueryRunner): Promise<void> {
    const m = UserManagementPermission20260101000023;

    await queryRunner.query(
      `INSERT INTO \`permissions\` (\`id\`, \`code\`, \`name\`, \`description\`)
       VALUES (?, 'manage_users', 'manage_users', 'Create and manage user accounts')
       ON DUPLICATE KEY UPDATE \`description\` = VALUES(\`description\`)`,
      [m.P_MANAGE_USERS],
    );

    const grants: Array<[string, string]> = [
      [m.R_SUPPORT, 'limited'],
      [m.R_ADMIN, 'any'],
    ];
    for (const [roleId, scope] of grants) {
      await queryRunner.query(
        `INSERT INTO \`role_permissions\` (\`role_id\`, \`permission_id\`, \`scope\`)
         VALUES (?, ?, ?)
         ON DUPLICATE KEY UPDATE \`scope\` = VALUES(\`scope\`)`,
        [roleId, m.P_MANAGE_USERS, scope],
      );
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    const m = UserManagementPermission20260101000023;
    await queryRunner.query(
      'DELETE FROM `role_permissions` WHERE `permission_id` = ?',
      [m.P_MANAGE_USERS],
    );
    await queryRunner.query(
      'DELETE FROM `permissions` WHERE `id` = ? OR `code` = ?',
      [m.P_MANAGE_USERS, 'manage_users'],
    );
  }
}
