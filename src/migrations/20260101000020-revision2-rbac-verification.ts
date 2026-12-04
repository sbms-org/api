import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Migration 0020 — revision 2 alignment
 *
 * The revised SBMS report (Requirement Analysis and Design Report-1.pdf,
 * 88 pages) supersedes the earlier 93-page document. It narrows the actor
 * model to four roles and eighteen permissions (Table 2.4, Table 3.31) and
 * puts payment settlement, invoicing, platform fees and payouts out of scope.
 *
 * This migration:
 *   1. adds the two verification columns the platform service already writes:
 *        - verifications.level_granted
 *        - users.verification_level
 *   2. retires the company_owner, company_staff and broker roles and the
 *      manage_broker_roster_quotes permission from the active RBAC seed;
 *   3. renames verify_providers_brokers -> verify_providers and
 *      configure_platform_fees -> configure_platform;
 *   4. replaces the grant set with the exact 42 grants of Table 3.31,
 *      including client check-in/check-out and provider consent decisions.
 *
 * Deprecated role rows are deleted only when no user_roles row references
 * them. On a database that already granted one of those roles, the row is
 * left in place with no grants, so it is inert (deny by default) and can be
 * reassigned by an administrator without losing the audit trail.
 */
export class Revision2RbacVerification20260101000020 implements MigrationInterface {
  public name = 'Revision2RbacVerification20260101000020';

  private static readonly R_CLIENT = '00000001-0000-4000-a000-000000000001';
  private static readonly R_PROVIDER = '00000001-0000-4000-a000-000000000002';
  private static readonly R_COMPANY_OWNER = '00000001-0000-4000-a000-000000000003';
  private static readonly R_COMPANY_STAFF = '00000001-0000-4000-a000-000000000004';
  private static readonly R_BROKER = '00000001-0000-4000-a000-000000000005';
  private static readonly R_SUPPORT = '00000001-0000-4000-a000-000000000006';
  private static readonly R_ADMIN = '00000001-0000-4000-a000-000000000007';

  private static readonly P_SEARCH = '00000002-0000-4000-a000-000000000001';
  private static readonly P_BOOK = '00000002-0000-4000-a000-000000000002';
  private static readonly P_MANAGE_PROFILE = '00000002-0000-4000-a000-000000000003';
  private static readonly P_CONFIRM = '00000002-0000-4000-a000-000000000004';
  private static readonly P_CHECK_IN = '00000002-0000-4000-a000-000000000005';
  private static readonly P_CREATE_POSTS = '00000002-0000-4000-a000-000000000006';
  private static readonly P_REQUEST_CONSENT = '00000002-0000-4000-a000-000000000007';
  private static readonly P_DECIDE_CONSENT = '00000002-0000-4000-a000-000000000008';
  private static readonly P_ENGAGE = '00000002-0000-4000-a000-000000000009';
  private static readonly P_HIDE_COMMENTS = '00000002-0000-4000-a000-000000000010';
  private static readonly P_MODERATE = '00000002-0000-4000-a000-000000000011';
  private static readonly P_BROKER = '00000002-0000-4000-a000-000000000012';
  private static readonly P_CREATE_ISSUES = '00000002-0000-4000-a000-000000000013';
  private static readonly P_HANDLE_ISSUES = '00000002-0000-4000-a000-000000000014';
  private static readonly P_OWN_REPORTS = '00000002-0000-4000-a000-000000000015';
  private static readonly P_PLATFORM_REPORTS = '00000002-0000-4000-a000-000000000016';
  private static readonly P_VERIFY = '00000002-0000-4000-a000-000000000017';
  private static readonly P_CONFIGURE = '00000002-0000-4000-a000-000000000018';
  private static readonly P_ACTIVITY = '00000002-0000-4000-a000-000000000019';

  private static readonly CAT_HOME = '00000003-0000-4000-a000-000000000001';
  private static readonly CAT_PERSONAL = '00000003-0000-4000-a000-000000000002';
  private static readonly CAT_TECHNICAL = '00000003-0000-4000-a000-000000000003';
  private static readonly CAT_PROFESSIONAL = '00000003-0000-4000-a000-000000000004';

  public async up(queryRunner: QueryRunner): Promise<void> {
    const m = Revision2RbacVerification20260101000020;

    // ------------------------------------------------------------------
    // 1. Verification columns written by platform.service.ts
    // ------------------------------------------------------------------
    if (!(await queryRunner.hasColumn('verifications', 'level_granted'))) {
      await queryRunner.query(
        `ALTER TABLE \`verifications\`
           ADD COLUMN \`level_granted\` TINYINT UNSIGNED NULL AFTER \`level_requested\``,
      );
    }
    if (!(await queryRunner.hasColumn('users', 'verification_level'))) {
      await queryRunner.query(
        `ALTER TABLE \`users\`
           ADD COLUMN \`verification_level\` TINYINT NOT NULL DEFAULT 0 AFTER \`email_verified_at\``,
      );
    }

    // ------------------------------------------------------------------
    // 2. Remove grants held by retired roles
    // ------------------------------------------------------------------
    await queryRunner.query(
      `DELETE rp FROM \`role_permissions\` rp
         JOIN \`roles\` r ON r.id = rp.role_id
        WHERE r.code IN ('company_owner','company_staff','broker')`,
    );

    // ------------------------------------------------------------------
    // 3. Remove the broker permission, rename the two platform permissions
    // ------------------------------------------------------------------
    await queryRunner.query(
      `DELETE FROM \`role_permissions\` WHERE \`permission_id\` = ?`,
      [m.P_BROKER],
    );
    await queryRunner.query(
      `DELETE FROM \`permissions\` WHERE \`id\` = ? OR \`code\` = 'manage_broker_roster_quotes'`,
      [m.P_BROKER],
    );

    await queryRunner.query(
      `UPDATE \`permissions\`
          SET \`code\` = 'verify_providers', \`name\` = 'verify_providers',
              \`description\` = 'Verify providers'
        WHERE \`id\` = ?`,
      [m.P_VERIFY],
    );
    await queryRunner.query(
      `UPDATE \`permissions\`
          SET \`code\` = 'configure_platform', \`name\` = 'configure_platform',
              \`description\` = 'Configure the platform'
        WHERE \`id\` = ?`,
      [m.P_CONFIGURE],
    );

    // ------------------------------------------------------------------
    // 4. Replace canonical grants with the 42 rows of Table 3.31
    // ------------------------------------------------------------------
    await queryRunner.query(
      `DELETE FROM \`role_permissions\` WHERE \`role_id\` IN (?, ?, ?, ?)`,
      [m.R_CLIENT, m.R_PROVIDER, m.R_SUPPORT, m.R_ADMIN],
    );

    const grants: Array<[string, string, string]> = [
      // client (8)
      [m.R_CLIENT, m.P_SEARCH, 'any'],
      [m.R_CLIENT, m.P_BOOK, 'own'],
      [m.R_CLIENT, m.P_MANAGE_PROFILE, 'own'],
      [m.R_CLIENT, m.P_CHECK_IN, 'own'],
      [m.R_CLIENT, m.P_DECIDE_CONSENT, 'own'],
      [m.R_CLIENT, m.P_ENGAGE, 'any'],
      [m.R_CLIENT, m.P_CREATE_ISSUES, 'own'],
      [m.R_CLIENT, m.P_OWN_REPORTS, 'own'],
      // provider (12)
      [m.R_PROVIDER, m.P_SEARCH, 'any'],
      [m.R_PROVIDER, m.P_BOOK, 'own'],
      [m.R_PROVIDER, m.P_MANAGE_PROFILE, 'own'],
      [m.R_PROVIDER, m.P_CONFIRM, 'own'],
      [m.R_PROVIDER, m.P_CHECK_IN, 'own'],
      [m.R_PROVIDER, m.P_CREATE_POSTS, 'own'],
      [m.R_PROVIDER, m.P_REQUEST_CONSENT, 'own'],
      [m.R_PROVIDER, m.P_DECIDE_CONSENT, 'own'],
      [m.R_PROVIDER, m.P_ENGAGE, 'any'],
      [m.R_PROVIDER, m.P_HIDE_COMMENTS, 'own'],
      [m.R_PROVIDER, m.P_CREATE_ISSUES, 'own'],
      [m.R_PROVIDER, m.P_OWN_REPORTS, 'own'],
      // support agent (10)
      [m.R_SUPPORT, m.P_SEARCH, 'any'],
      [m.R_SUPPORT, m.P_ENGAGE, 'any'],
      [m.R_SUPPORT, m.P_HIDE_COMMENTS, 'any'],
      [m.R_SUPPORT, m.P_MODERATE, 'any'],
      [m.R_SUPPORT, m.P_CREATE_ISSUES, 'any'],
      [m.R_SUPPORT, m.P_HANDLE_ISSUES, 'any'],
      [m.R_SUPPORT, m.P_OWN_REPORTS, 'own'],
      [m.R_SUPPORT, m.P_PLATFORM_REPORTS, 'limited'],
      [m.R_SUPPORT, m.P_VERIFY, 'limited'],
      [m.R_SUPPORT, m.P_ACTIVITY, 'limited'],
      // administrator (12)
      [m.R_ADMIN, m.P_SEARCH, 'any'],
      [m.R_ADMIN, m.P_MANAGE_PROFILE, 'any'],
      [m.R_ADMIN, m.P_ENGAGE, 'any'],
      [m.R_ADMIN, m.P_HIDE_COMMENTS, 'any'],
      [m.R_ADMIN, m.P_MODERATE, 'any'],
      [m.R_ADMIN, m.P_CREATE_ISSUES, 'any'],
      [m.R_ADMIN, m.P_HANDLE_ISSUES, 'any'],
      [m.R_ADMIN, m.P_OWN_REPORTS, 'any'],
      [m.R_ADMIN, m.P_PLATFORM_REPORTS, 'any'],
      [m.R_ADMIN, m.P_VERIFY, 'any'],
      [m.R_ADMIN, m.P_CONFIGURE, 'any'],
      [m.R_ADMIN, m.P_ACTIVITY, 'any'],
    ];

    for (const [roleId, permId, scope] of grants) {
      await queryRunner.query(
        `INSERT INTO \`role_permissions\` (\`role_id\`, \`permission_id\`, \`scope\`)
         VALUES (?, ?, ?)
         ON DUPLICATE KEY UPDATE \`scope\` = VALUES(\`scope\`)`,
        [roleId, permId, scope],
      );
    }

    // ------------------------------------------------------------------
    // 5. Delete retired roles only when unreferenced; otherwise leave them
    //    inert (no grants) so user_roles history is not destroyed.
    // ------------------------------------------------------------------
    await queryRunner.query(
      `DELETE r FROM \`roles\` r
         LEFT JOIN \`user_roles\` ur ON ur.role_id = r.id
        WHERE r.code IN ('company_owner','company_staff','broker')
          AND ur.id IS NULL`,
    );
    await queryRunner.query(
      `UPDATE \`roles\`
          SET \`description\` = 'Deprecated by revision 2; no permissions granted'
        WHERE \`code\` IN ('company_owner','company_staff','broker')`,
    );

    // ------------------------------------------------------------------
    // 6. Category tree: the four primary categories of revision 2
    // ------------------------------------------------------------------
    const categories: Array<[string, string, string]> = [
      [m.CAT_PERSONAL, 'personal-beauty', 'Personal & Beauty'],
      [m.CAT_HOME, 'home-technical', 'Home & Technical'],
      [m.CAT_PROFESSIONAL, 'professional-educational', 'Professional & Educational'],
      [m.CAT_TECHNICAL, 'creative-custom', 'Creative & Custom'],
    ];
    for (const [id, slug, nameEn] of categories) {
      await queryRunner.query(
        `UPDATE \`categories\` SET \`slug\` = ?, \`name_en\` = ? WHERE \`id\` = ?`,
        [slug, nameEn, id],
      );
    }

    // ------------------------------------------------------------------
    // 7. Reviews: four rating dimensions (Table 3.20)
    // ------------------------------------------------------------------
    for (const column of ['quality', 'punctuality', 'communication', 'value']) {
      if (!(await queryRunner.hasColumn('reviews', column))) {
        await queryRunner.query(
          `ALTER TABLE \`reviews\` ADD COLUMN \`${column}\` TINYINT NULL AFTER \`rating\``,
        );
      }
    }
    await queryRunner.query(
      `UPDATE \`reviews\`
          SET \`quality\` = COALESCE(\`quality\`, \`rating\`),
              \`punctuality\` = COALESCE(\`punctuality\`, \`rating\`),
              \`communication\` = COALESCE(\`communication\`, \`rating\`),
              \`value\` = COALESCE(\`value\`, \`rating\`)`,
    );

    // ------------------------------------------------------------------
    // 8. Issues: revision-2 state and priority vocabulary (Table 2.22)
    // ------------------------------------------------------------------
    if (!(await queryRunner.hasColumn('issues', 'outcome'))) {
      await queryRunner.query(
        `ALTER TABLE \`issues\` ADD COLUMN \`outcome\` VARCHAR(25) NULL AFTER \`assigned_to\``,
      );
    }
    await queryRunner.query(
      `UPDATE \`issues\`
          SET \`status\` = CASE \`status\`
            WHEN 'open' THEN 'new'
            WHEN 'in_progress' THEN 'in_review'
            ELSE \`status\`
          END`,
    );
    await queryRunner.query(
      `UPDATE \`issues\`
          SET \`priority\` = CASE \`priority\`
            WHEN 'low' THEN 'normal'
            WHEN 'medium' THEN 'normal'
            WHEN 'critical' THEN 'urgent'
            ELSE \`priority\`
          END`,
    );
    await queryRunner.query('ALTER TABLE `issues` DROP CHECK `chk_issue_status`');
    await queryRunner.query(
      `ALTER TABLE \`issues\`
         ADD CONSTRAINT \`chk_issue_status\` CHECK (\`status\` IN
           ('new','in_review','waiting_for_user','escalated','resolved',
            'dismissed','closed','reopened'))`,
    );
    await queryRunner.query('ALTER TABLE `issues` DROP CHECK `chk_issue_priority`');
    await queryRunner.query(
      `ALTER TABLE \`issues\`
         ADD CONSTRAINT \`chk_issue_priority\` CHECK (\`priority\` IN ('normal','high','urgent'))`,
    );

    // ------------------------------------------------------------------
    // 9. Reports: subject columns, outcome and revision-2 statuses
    // ------------------------------------------------------------------
    if (!(await queryRunner.hasColumn('reports', 'subject_type'))) {
      await queryRunner.query(
        `ALTER TABLE \`reports\` ADD COLUMN \`subject_type\` VARCHAR(25) NULL AFTER \`reporter_id\``,
      );
    }
    if (!(await queryRunner.hasColumn('reports', 'subject_id'))) {
      await queryRunner.query(
        `ALTER TABLE \`reports\` ADD COLUMN \`subject_id\` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL AFTER \`subject_type\``,
      );
    }
    if (!(await queryRunner.hasColumn('reports', 'outcome'))) {
      await queryRunner.query(
        `ALTER TABLE \`reports\` ADD COLUMN \`outcome\` VARCHAR(25) NULL AFTER \`status\``,
      );
    }
    await queryRunner.query(
      `UPDATE \`reports\`
          SET \`subject_type\` = COALESCE(\`subject_type\`, \`target_type\`),
              \`subject_id\` = COALESCE(\`subject_id\`, \`target_id\`)`,
    );
    await queryRunner.query(
      `UPDATE \`reports\`
          SET \`status\` = CASE \`status\`
            WHEN 'pending' THEN 'new'
            WHEN 'reviewed' THEN 'in_review'
            ELSE \`status\`
          END`,
    );
    await queryRunner.query('ALTER TABLE `reports` DROP CHECK `chk_report_status`');
    await queryRunner.query(
      `ALTER TABLE \`reports\`
         ADD CONSTRAINT \`chk_report_status\` CHECK (\`status\` IN
           ('new','in_review','resolved','dismissed'))`,
    );

    // Payments, invoicing, fees and payouts are out of scope in revision 2.
    await queryRunner.query(
      `INSERT INTO \`platform_settings\` (\`setting_key\`, \`value\`)
       VALUES ('in_app_payments_enabled', 'false')
       ON DUPLICATE KEY UPDATE \`value\` = VALUES(\`value\`)`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    const m = Revision2RbacVerification20260101000020;

    // Remove revision-2 grants and the out-of-scope flag.
    await queryRunner.query(
      `DELETE FROM \`role_permissions\` WHERE \`role_id\` IN (?, ?, ?, ?)`,
      [m.R_CLIENT, m.R_PROVIDER, m.R_SUPPORT, m.R_ADMIN],
    );
    await queryRunner.query(
      `DELETE FROM \`platform_settings\` WHERE \`setting_key\` = 'in_app_payments_enabled'`,
    );

    // Restore the two original permission codes.
    await queryRunner.query(
      `UPDATE \`permissions\`
          SET \`code\` = 'verify_providers_brokers', \`name\` = 'verify_providers_brokers',
              \`description\` = 'Verify providers and brokers'
        WHERE \`id\` = ?`,
      [m.P_VERIFY],
    );
    await queryRunner.query(
      `UPDATE \`permissions\`
          SET \`code\` = 'configure_platform_fees', \`name\` = 'configure_platform_fees',
              \`description\` = 'Configure platform and fees'
        WHERE \`id\` = ?`,
      [m.P_CONFIGURE],
    );

    // Restore the broker permission.
    await queryRunner.query(
      `INSERT INTO \`permissions\` (\`id\`, \`code\`, \`name\`, \`description\`)
       VALUES (?, 'manage_broker_roster_quotes', 'manage_broker_roster_quotes',
               'Manage broker roster and quotes')
       ON DUPLICATE KEY UPDATE \`description\` = VALUES(\`description\`)`,
      [m.P_BROKER],
    );

    // Restore retired role rows.
    const roles: Array<[string, string, string]> = [
      [m.R_COMPANY_OWNER, 'company_owner', 'Company Owner'],
      [m.R_COMPANY_STAFF, 'company_staff', 'Company Staff'],
      [m.R_BROKER, 'broker', 'Broker'],
    ];
    for (const [id, code, name] of roles) {
      await queryRunner.query(
        `INSERT INTO \`roles\` (\`id\`, \`code\`, \`name\`, \`is_system\`)
         VALUES (?, ?, ?, 1)
         ON DUPLICATE KEY UPDATE \`name\` = VALUES(\`name\`), \`description\` = NULL`,
        [id, code, name],
      );
    }

    // Restore the original 69-grant matrix from migration 0013.
    const grants: Array<[string, string, string]> = [
      [m.R_CLIENT, m.P_SEARCH, 'any'], [m.R_CLIENT, m.P_BOOK, 'own'],
      [m.R_CLIENT, m.P_MANAGE_PROFILE, 'own'], [m.R_CLIENT, m.P_DECIDE_CONSENT, 'own'],
      [m.R_CLIENT, m.P_ENGAGE, 'any'], [m.R_CLIENT, m.P_CREATE_ISSUES, 'own'],
      [m.R_CLIENT, m.P_OWN_REPORTS, 'own'],
      [m.R_PROVIDER, m.P_SEARCH, 'any'], [m.R_PROVIDER, m.P_BOOK, 'own'],
      [m.R_PROVIDER, m.P_MANAGE_PROFILE, 'own'], [m.R_PROVIDER, m.P_CONFIRM, 'own'],
      [m.R_PROVIDER, m.P_CHECK_IN, 'own'], [m.R_PROVIDER, m.P_CREATE_POSTS, 'own'],
      [m.R_PROVIDER, m.P_REQUEST_CONSENT, 'own'], [m.R_PROVIDER, m.P_ENGAGE, 'any'],
      [m.R_PROVIDER, m.P_HIDE_COMMENTS, 'own'], [m.R_PROVIDER, m.P_CREATE_ISSUES, 'own'],
      [m.R_PROVIDER, m.P_OWN_REPORTS, 'own'],
      [m.R_COMPANY_OWNER, m.P_SEARCH, 'any'], [m.R_COMPANY_OWNER, m.P_BOOK, 'team'],
      [m.R_COMPANY_OWNER, m.P_MANAGE_PROFILE, 'team'], [m.R_COMPANY_OWNER, m.P_CONFIRM, 'team'],
      [m.R_COMPANY_OWNER, m.P_CHECK_IN, 'team'], [m.R_COMPANY_OWNER, m.P_CREATE_POSTS, 'team'],
      [m.R_COMPANY_OWNER, m.P_REQUEST_CONSENT, 'team'], [m.R_COMPANY_OWNER, m.P_ENGAGE, 'any'],
      [m.R_COMPANY_OWNER, m.P_HIDE_COMMENTS, 'team'], [m.R_COMPANY_OWNER, m.P_CREATE_ISSUES, 'own'],
      [m.R_COMPANY_OWNER, m.P_OWN_REPORTS, 'team'],
      [m.R_COMPANY_STAFF, m.P_SEARCH, 'any'], [m.R_COMPANY_STAFF, m.P_MANAGE_PROFILE, 'team'],
      [m.R_COMPANY_STAFF, m.P_CONFIRM, 'assigned'], [m.R_COMPANY_STAFF, m.P_CHECK_IN, 'assigned'],
      [m.R_COMPANY_STAFF, m.P_CREATE_POSTS, 'team'], [m.R_COMPANY_STAFF, m.P_REQUEST_CONSENT, 'team'],
      [m.R_COMPANY_STAFF, m.P_ENGAGE, 'any'], [m.R_COMPANY_STAFF, m.P_HIDE_COMMENTS, 'team'],
      [m.R_COMPANY_STAFF, m.P_CREATE_ISSUES, 'own'], [m.R_COMPANY_STAFF, m.P_OWN_REPORTS, 'team'],
      [m.R_BROKER, m.P_SEARCH, 'any'], [m.R_BROKER, m.P_BOOK, 'for_client'],
      [m.R_BROKER, m.P_MANAGE_PROFILE, 'own'], [m.R_BROKER, m.P_ENGAGE, 'any'],
      [m.R_BROKER, m.P_BROKER, 'own'], [m.R_BROKER, m.P_CREATE_ISSUES, 'own'],
      [m.R_BROKER, m.P_OWN_REPORTS, 'own'],
      [m.R_SUPPORT, m.P_SEARCH, 'any'], [m.R_SUPPORT, m.P_ENGAGE, 'any'],
      [m.R_SUPPORT, m.P_HIDE_COMMENTS, 'any'], [m.R_SUPPORT, m.P_MODERATE, 'any'],
      [m.R_SUPPORT, m.P_CREATE_ISSUES, 'any'], [m.R_SUPPORT, m.P_HANDLE_ISSUES, 'any'],
      [m.R_SUPPORT, m.P_OWN_REPORTS, 'own'], [m.R_SUPPORT, m.P_PLATFORM_REPORTS, 'limited'],
      [m.R_SUPPORT, m.P_VERIFY, 'limited'], [m.R_SUPPORT, m.P_ACTIVITY, 'limited'],
      [m.R_ADMIN, m.P_SEARCH, 'any'], [m.R_ADMIN, m.P_MANAGE_PROFILE, 'any'],
      [m.R_ADMIN, m.P_ENGAGE, 'any'], [m.R_ADMIN, m.P_HIDE_COMMENTS, 'any'],
      [m.R_ADMIN, m.P_MODERATE, 'any'], [m.R_ADMIN, m.P_BROKER, 'any'],
      [m.R_ADMIN, m.P_CREATE_ISSUES, 'any'], [m.R_ADMIN, m.P_HANDLE_ISSUES, 'any'],
      [m.R_ADMIN, m.P_OWN_REPORTS, 'any'], [m.R_ADMIN, m.P_PLATFORM_REPORTS, 'any'],
      [m.R_ADMIN, m.P_VERIFY, 'any'], [m.R_ADMIN, m.P_CONFIGURE, 'any'],
      [m.R_ADMIN, m.P_ACTIVITY, 'any'],
    ];
    for (const [roleId, permId, scope] of grants) {
      await queryRunner.query(
        `INSERT INTO \`role_permissions\` (\`role_id\`, \`permission_id\`, \`scope\`)
         VALUES (?, ?, ?)
         ON DUPLICATE KEY UPDATE \`scope\` = VALUES(\`scope\`)`,
        [roleId, permId, scope],
      );
    }

    // Revert categories.
    const oldCategories: Array<[string, string, string]> = [
      [m.CAT_HOME, 'home-services', 'Home Services'],
      [m.CAT_PERSONAL, 'personal-care', 'Personal Care'],
      [m.CAT_TECHNICAL, 'technical-services', 'Technical Services'],
      [m.CAT_PROFESSIONAL, 'professional-services', 'Professional Services'],
    ];
    for (const [id, slug, nameEn] of oldCategories) {
      await queryRunner.query(
        `UPDATE \`categories\` SET \`slug\` = ?, \`name_en\` = ? WHERE \`id\` = ?`,
        [slug, nameEn, id],
      );
    }

    // Revert issues.
    await queryRunner.query(
      `UPDATE \`issues\`
          SET \`status\` = CASE \`status\`
            WHEN 'new' THEN 'open'
            WHEN 'in_review' THEN 'in_progress'
            WHEN 'waiting_for_user' THEN 'in_progress'
            WHEN 'escalated' THEN 'in_progress'
            WHEN 'reopened' THEN 'in_progress'
            WHEN 'dismissed' THEN 'closed'
            ELSE \`status\`
          END`,
    );
    await queryRunner.query(
      `UPDATE \`issues\`
          SET \`priority\` = CASE \`priority\`
            WHEN 'normal' THEN 'medium'
            WHEN 'urgent' THEN 'critical'
            ELSE \`priority\`
          END`,
    );
    await queryRunner.query('ALTER TABLE `issues` DROP CHECK `chk_issue_status`');
    await queryRunner.query(
      `ALTER TABLE \`issues\`
         ADD CONSTRAINT \`chk_issue_status\` CHECK (\`status\` IN
           ('open','in_progress','resolved','closed'))`,
    );
    await queryRunner.query('ALTER TABLE `issues` DROP CHECK `chk_issue_priority`');
    await queryRunner.query(
      `ALTER TABLE \`issues\`
         ADD CONSTRAINT \`chk_issue_priority\` CHECK (\`priority\` IN
           ('low','medium','high','critical'))`,
    );
    if (await queryRunner.hasColumn('issues', 'outcome')) {
      await queryRunner.query(`ALTER TABLE \`issues\` DROP COLUMN \`outcome\``);
    }

    // Revert reports.
    await queryRunner.query(
      `UPDATE \`reports\`
          SET \`status\` = CASE \`status\`
            WHEN 'new' THEN 'pending'
            WHEN 'in_review' THEN 'reviewed'
            ELSE \`status\`
          END`,
    );
    await queryRunner.query('ALTER TABLE `reports` DROP CHECK `chk_report_status`');
    await queryRunner.query(
      `ALTER TABLE \`reports\`
         ADD CONSTRAINT \`chk_report_status\` CHECK (\`status\` IN
           ('pending','reviewed','resolved','dismissed'))`,
    );
    for (const column of ['outcome', 'subject_id', 'subject_type']) {
      if (await queryRunner.hasColumn('reports', column)) {
        await queryRunner.query(`ALTER TABLE \`reports\` DROP COLUMN \`${column}\``);
      }
    }

    // Revert review dimensions.
    for (const column of ['quality', 'punctuality', 'communication', 'value']) {
      if (await queryRunner.hasColumn('reviews', column)) {
        await queryRunner.query(`ALTER TABLE \`reviews\` DROP COLUMN \`${column}\``);
      }
    }

    if (await queryRunner.hasColumn('users', 'verification_level')) {
      await queryRunner.query(`ALTER TABLE \`users\` DROP COLUMN \`verification_level\``);
    }
    if (await queryRunner.hasColumn('verifications', 'level_granted')) {
      await queryRunner.query(`ALTER TABLE \`verifications\` DROP COLUMN \`level_granted\``);
    }
  }
}
