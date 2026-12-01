import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Migration 0013 — seeds
 *
 * Seeds all reference data using INSERT ... ON DUPLICATE KEY UPDATE (idempotent).
 * Uses stable hardcoded UUIDs — deterministic and re-seedable.
 *
 * Seed contents:
 *   - 7 roles
 *   - 19 permissions
 *   - 69 role-permission grants (exact rows from ROLES-MATRIX.md §10.3)
 *   - 5 categories
 *   - 26 platform settings
 *   - 1 inactive global fee rule
 *   - 8 notification templates
 *
 * down() deletes the seed rows; it fails on a live database with user data
 * referencing these rows (expected behavior — use a snapshot for rollback).
 */
export class Seeds20260101000013 implements MigrationInterface {
  public name = 'Seeds20260101000013';

  // -------------------------------------------------------------------------
  // Stable IDs (deterministic — do not change after first deploy)
  // -------------------------------------------------------------------------

  // Roles
  static readonly R_CLIENT         = '00000001-0000-4000-a000-000000000001';
  static readonly R_PROVIDER        = '00000001-0000-4000-a000-000000000002';
  static readonly R_COMPANY_OWNER   = '00000001-0000-4000-a000-000000000003';
  static readonly R_COMPANY_STAFF   = '00000001-0000-4000-a000-000000000004';
  static readonly R_BROKER          = '00000001-0000-4000-a000-000000000005';
  static readonly R_SUPPORT_AGENT   = '00000001-0000-4000-a000-000000000006';
  static readonly R_ADMINISTRATOR   = '00000001-0000-4000-a000-000000000007';

  // Permissions (from ROLES-MATRIX.md §3 / SCHEMA.md §3.3)
  static readonly P_SEARCH          = '00000002-0000-4000-a000-000000000001';
  static readonly P_BOOK            = '00000002-0000-4000-a000-000000000002';
  static readonly P_MANAGE_PROFILE  = '00000002-0000-4000-a000-000000000003';
  static readonly P_CONFIRM_DECLINE = '00000002-0000-4000-a000-000000000004';
  static readonly P_CHECK_IN        = '00000002-0000-4000-a000-000000000005';
  static readonly P_CREATE_POSTS    = '00000002-0000-4000-a000-000000000006';
  static readonly P_REQUEST_CONSENT = '00000002-0000-4000-a000-000000000007';
  static readonly P_DECIDE_CONSENT  = '00000002-0000-4000-a000-000000000008';
  static readonly P_ENGAGE          = '00000002-0000-4000-a000-000000000009';
  static readonly P_HIDE_COMMENTS   = '00000002-0000-4000-a000-000000000010';
  static readonly P_MODERATE        = '00000002-0000-4000-a000-000000000011';
  static readonly P_BROKER_ROSTER   = '00000002-0000-4000-a000-000000000012';
  static readonly P_CREATE_ISSUES   = '00000002-0000-4000-a000-000000000013';
  static readonly P_HANDLE_ISSUES   = '00000002-0000-4000-a000-000000000014';
  static readonly P_OWN_REPORTS     = '00000002-0000-4000-a000-000000000015';
  static readonly P_PLATFORM_REPORTS= '00000002-0000-4000-a000-000000000016';
  static readonly P_VERIFY          = '00000002-0000-4000-a000-000000000017';
  static readonly P_CONFIGURE_FEES  = '00000002-0000-4000-a000-000000000018';
  static readonly P_ACTIVITY_LOG    = '00000002-0000-4000-a000-000000000019';

  // Categories
  static readonly CAT_HOME          = '00000003-0000-4000-a000-000000000001';
  static readonly CAT_PERSONAL      = '00000003-0000-4000-a000-000000000002';
  static readonly CAT_TECHNICAL     = '00000003-0000-4000-a000-000000000003';
  static readonly CAT_PROFESSIONAL  = '00000003-0000-4000-a000-000000000004';
  static readonly CAT_UNCATEGORIZED = '00000003-0000-4000-a000-000000000005';

  // Fee rule
  static readonly FEE_GLOBAL_DEFAULT = '00000004-0000-4000-a000-000000000001';

  // Notification templates
  static readonly TMPL_BOOKING_CONFIRMED  = '00000005-0000-4000-a000-000000000001';
  static readonly TMPL_BOOKING_CANCELLED  = '00000005-0000-4000-a000-000000000002';
  static readonly TMPL_BOOKING_REMINDER   = '00000005-0000-4000-a000-000000000003';
  static readonly TMPL_PAYMENT_RECEIVED   = '00000005-0000-4000-a000-000000000004';
  static readonly TMPL_OTP_VERIFY         = '00000005-0000-4000-a000-000000000005';
  static readonly TMPL_BOOKING_REQUESTED  = '00000005-0000-4000-a000-000000000006';
  static readonly TMPL_CONSENT_REQUESTED  = '00000005-0000-4000-a000-000000000007';
  static readonly TMPL_ISSUE_CREATED      = '00000005-0000-4000-a000-000000000008';

  public async up(queryRunner: QueryRunner): Promise<void> {
    const r = Seeds20260101000013;

    // -----------------------------------------------------------------------
    // Roles (7)
    // -----------------------------------------------------------------------
    const roles: Array<[string, string, string]> = [
      [r.R_CLIENT,       'client',         'Client'],
      [r.R_PROVIDER,     'provider',       'Provider'],
      [r.R_COMPANY_OWNER,'company_owner',  'Company Owner'],
      [r.R_COMPANY_STAFF,'company_staff',  'Company Staff'],
      [r.R_BROKER,       'broker',         'Broker'],
      [r.R_SUPPORT_AGENT,'support_agent',  'Support Agent'],
      [r.R_ADMINISTRATOR,'administrator',  'Administrator'],
    ];

    for (const [id, code, name] of roles) {
      await queryRunner.query(
        `INSERT INTO \`roles\` (\`id\`, \`code\`, \`name\`, \`is_system\`)
         VALUES (?, ?, ?, 1)
         ON DUPLICATE KEY UPDATE \`name\` = VALUES(\`name\`)`,
        [id, code, name],
      );
    }

    // -----------------------------------------------------------------------
    // Permissions (19) — from ROLES-MATRIX.md §3 / SCHEMA.md §3.3
    // -----------------------------------------------------------------------
    const perms: Array<[string, string, string]> = [
      [r.P_SEARCH,          'search_providers_browse_feed',  'Search providers and browse the work feed'],
      [r.P_BOOK,            'book_service',                  'Book a service'],
      [r.P_MANAGE_PROFILE,  'manage_profile_services',       'Manage own profile and services'],
      [r.P_CONFIRM_DECLINE, 'confirm_decline_bookings',      'Confirm or decline bookings'],
      [r.P_CHECK_IN,        'check_in_check_out',            'Check in and check out'],
      [r.P_CREATE_POSTS,    'create_work_posts',             'Create work posts'],
      [r.P_REQUEST_CONSENT, 'request_consent',               'Request consent'],
      [r.P_DECIDE_CONSENT,  'decide_withdraw_consent',       'Decide on or withdraw consent'],
      [r.P_ENGAGE,          'engage_posts',                  'Like, save, comment, follow'],
      [r.P_HIDE_COMMENTS,   'hide_comments',                 'Hide comments on own posts'],
      [r.P_MODERATE,        'moderate_posts_comments',       'Moderate posts and comments'],
      [r.P_BROKER_ROSTER,   'manage_broker_roster_quotes',   'Manage broker roster and quotes'],
      [r.P_CREATE_ISSUES,   'create_issues_reports',         'Create issues and reports'],
      [r.P_HANDLE_ISSUES,   'handle_issues_reports',         'Handle issues and incident reports'],
      [r.P_OWN_REPORTS,     'view_own_reports',              'View own reports'],
      [r.P_PLATFORM_REPORTS,'view_platform_reports',         'View platform-wide reports'],
      [r.P_VERIFY,          'verify_providers_brokers',      'Verify providers and brokers'],
      [r.P_CONFIGURE_FEES,  'configure_platform_fees',       'Configure platform and fees'],
      [r.P_ACTIVITY_LOG,    'view_activity_log',             'View activity log'],
    ];

    for (const [id, code, description] of perms) {
      await queryRunner.query(
        `INSERT INTO \`permissions\` (\`id\`, \`code\`, \`name\`, \`description\`)
         VALUES (?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE \`description\` = VALUES(\`description\`)`,
        [id, code, code, description],
      );
    }

    // -----------------------------------------------------------------------
    // Role-permission grants (69 rows) — ROLES-MATRIX.md §10.3
    // -----------------------------------------------------------------------
    const grants: Array<[string, string, string]> = [
      // client (7)
      [r.R_CLIENT, r.P_SEARCH,          'any'],
      [r.R_CLIENT, r.P_BOOK,            'own'],
      [r.R_CLIENT, r.P_MANAGE_PROFILE,  'own'],
      [r.R_CLIENT, r.P_DECIDE_CONSENT,  'own'],
      [r.R_CLIENT, r.P_ENGAGE,          'any'],
      [r.R_CLIENT, r.P_CREATE_ISSUES,   'own'],
      [r.R_CLIENT, r.P_OWN_REPORTS,     'own'],
      // provider (11)
      [r.R_PROVIDER, r.P_SEARCH,          'any'],
      [r.R_PROVIDER, r.P_BOOK,            'own'],
      [r.R_PROVIDER, r.P_MANAGE_PROFILE,  'own'],
      [r.R_PROVIDER, r.P_CONFIRM_DECLINE, 'own'],
      [r.R_PROVIDER, r.P_CHECK_IN,        'own'],
      [r.R_PROVIDER, r.P_CREATE_POSTS,    'own'],
      [r.R_PROVIDER, r.P_REQUEST_CONSENT, 'own'],
      [r.R_PROVIDER, r.P_ENGAGE,          'any'],
      [r.R_PROVIDER, r.P_HIDE_COMMENTS,   'own'],
      [r.R_PROVIDER, r.P_CREATE_ISSUES,   'own'],
      [r.R_PROVIDER, r.P_OWN_REPORTS,     'own'],
      // company_owner (11)
      [r.R_COMPANY_OWNER, r.P_SEARCH,          'any'],
      [r.R_COMPANY_OWNER, r.P_BOOK,            'team'],
      [r.R_COMPANY_OWNER, r.P_MANAGE_PROFILE,  'team'],
      [r.R_COMPANY_OWNER, r.P_CONFIRM_DECLINE, 'team'],
      [r.R_COMPANY_OWNER, r.P_CHECK_IN,        'team'],
      [r.R_COMPANY_OWNER, r.P_CREATE_POSTS,    'team'],
      [r.R_COMPANY_OWNER, r.P_REQUEST_CONSENT, 'team'],
      [r.R_COMPANY_OWNER, r.P_ENGAGE,          'any'],
      [r.R_COMPANY_OWNER, r.P_HIDE_COMMENTS,   'team'],
      [r.R_COMPANY_OWNER, r.P_CREATE_ISSUES,   'own'],
      [r.R_COMPANY_OWNER, r.P_OWN_REPORTS,     'team'],
      // company_staff (10)
      [r.R_COMPANY_STAFF, r.P_SEARCH,          'any'],
      [r.R_COMPANY_STAFF, r.P_MANAGE_PROFILE,  'team'],
      [r.R_COMPANY_STAFF, r.P_CONFIRM_DECLINE, 'assigned'],
      [r.R_COMPANY_STAFF, r.P_CHECK_IN,        'assigned'],
      [r.R_COMPANY_STAFF, r.P_CREATE_POSTS,    'team'],
      [r.R_COMPANY_STAFF, r.P_REQUEST_CONSENT, 'team'],
      [r.R_COMPANY_STAFF, r.P_ENGAGE,          'any'],
      [r.R_COMPANY_STAFF, r.P_HIDE_COMMENTS,   'team'],
      [r.R_COMPANY_STAFF, r.P_CREATE_ISSUES,   'own'],
      [r.R_COMPANY_STAFF, r.P_OWN_REPORTS,     'team'],
      // broker (6)
      [r.R_BROKER, r.P_SEARCH,         'any'],
      [r.R_BROKER, r.P_BOOK,           'for_client'],
      [r.R_BROKER, r.P_MANAGE_PROFILE, 'own'],
      [r.R_BROKER, r.P_ENGAGE,         'any'],
      [r.R_BROKER, r.P_BROKER_ROSTER,  'own'],
      [r.R_BROKER, r.P_CREATE_ISSUES,  'own'],
      [r.R_BROKER, r.P_OWN_REPORTS,    'own'],
      // support_agent (10) — NOTE: 7 unique permissions but broker has 7 too; count carefully
      [r.R_SUPPORT_AGENT, r.P_SEARCH,           'any'],
      [r.R_SUPPORT_AGENT, r.P_ENGAGE,           'any'],
      [r.R_SUPPORT_AGENT, r.P_HIDE_COMMENTS,    'any'],
      [r.R_SUPPORT_AGENT, r.P_MODERATE,         'any'],
      [r.R_SUPPORT_AGENT, r.P_CREATE_ISSUES,    'any'],
      [r.R_SUPPORT_AGENT, r.P_HANDLE_ISSUES,    'any'],
      [r.R_SUPPORT_AGENT, r.P_OWN_REPORTS,      'own'],
      [r.R_SUPPORT_AGENT, r.P_PLATFORM_REPORTS, 'limited'],
      [r.R_SUPPORT_AGENT, r.P_VERIFY,           'limited'],
      [r.R_SUPPORT_AGENT, r.P_ACTIVITY_LOG,     'limited'],
      // administrator (11)
      [r.R_ADMINISTRATOR, r.P_SEARCH,           'any'],
      [r.R_ADMINISTRATOR, r.P_MANAGE_PROFILE,   'any'],
      [r.R_ADMINISTRATOR, r.P_ENGAGE,           'any'],
      [r.R_ADMINISTRATOR, r.P_HIDE_COMMENTS,    'any'],
      [r.R_ADMINISTRATOR, r.P_MODERATE,         'any'],
      [r.R_ADMINISTRATOR, r.P_BROKER_ROSTER,    'any'],
      [r.R_ADMINISTRATOR, r.P_CREATE_ISSUES,    'any'],
      [r.R_ADMINISTRATOR, r.P_HANDLE_ISSUES,    'any'],
      [r.R_ADMINISTRATOR, r.P_OWN_REPORTS,      'any'],
      [r.R_ADMINISTRATOR, r.P_PLATFORM_REPORTS, 'any'],
      [r.R_ADMINISTRATOR, r.P_VERIFY,           'any'],
      [r.R_ADMINISTRATOR, r.P_CONFIGURE_FEES,   'any'],
      [r.R_ADMINISTRATOR, r.P_ACTIVITY_LOG,     'any'],
    ];

    // Total: 7 + 11 + 11 + 10 + 7 + 10 + 13 = 69 rows
    for (const [roleId, permId, scope] of grants) {
      await queryRunner.query(
        `INSERT INTO \`role_permissions\` (\`role_id\`, \`permission_id\`, \`scope\`)
         VALUES (?, ?, ?)
         ON DUPLICATE KEY UPDATE \`scope\` = VALUES(\`scope\`)`,
        [roleId, permId, scope],
      );
    }

    // -----------------------------------------------------------------------
    // Categories (5)
    // -----------------------------------------------------------------------
    const cats: Array<[string, string, string]> = [
      [r.CAT_HOME,         'home-services',         'Home Services'],
      [r.CAT_PERSONAL,     'personal-care',          'Personal Care'],
      [r.CAT_TECHNICAL,    'technical-services',     'Technical Services'],
      [r.CAT_PROFESSIONAL, 'professional-services',  'Professional Services'],
      [r.CAT_UNCATEGORIZED,'uncategorized',          'Uncategorized'],
    ];

    for (const [id, slug, name_en] of cats) {
      const isActive = slug === 'uncategorized' ? 0 : 1;
      await queryRunner.query(
        `INSERT INTO \`categories\` (\`id\`, \`slug\`, \`name_en\`, \`is_active\`, \`active\`)
         VALUES (?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE \`name_en\` = VALUES(\`name_en\`)`,
        [id, slug, name_en, isActive, isActive],
      );
    }

    // -----------------------------------------------------------------------
    // Platform settings (26 rows from MIGRATION-PLAN.md §6.5)
    // -----------------------------------------------------------------------
    const settings: Array<[string, string]> = [
      ['cancellation_window_hours',           '24'],
      ['cancellation_fee_bps',                '0'],
      ['no_show_grace_minutes',               '15'],
      ['booking_response_window_hours',       '24'],
      ['issue_sla_hours',                     '24'],
      ['issue_sla_reminder_pct',              '80'],
      ['cash_recording_window_hours',         '12'],
      ['consent_request_expiry_days',         '14'],
      ['review_window_days',                  '14'],
      ['checkout_expiry_hours',               '2'],
      ['otp_ttl_minutes',                     '10'],
      ['otp_max_sends_per_10_minutes',        '3'],
      ['otp_max_verify_attempts',             '5'],
      ['login_max_failures',                  '5'],
      ['login_lockout_minutes',               '15'],
      ['max_upload_items',                    '10'],
      ['max_upload_videos',                   '3'],
      ['max_video_seconds',                   '60'],
      ['default_currency',                    '"ETB"'],
      ['default_timezone',                    '"Africa/Addis_Ababa"'],
      ['activity_hot_retention_days',         '730'],
      ['notification_retention_days',         '180'],
      ['session_retention_days',              '30'],
      ['message_retention_days',              '730'],
      ['location_share_retention_days',       '90'],
      ['verification_document_retention_days','365'],
    ];

    for (const [key, value] of settings) {
      await queryRunner.query(
        `INSERT INTO \`platform_settings\` (\`setting_key\`, \`value\`)
         VALUES (?, ?)
         ON DUPLICATE KEY UPDATE \`value\` = VALUES(\`value\`)`,
        [key, value],
      );
    }

    // -----------------------------------------------------------------------
    // Global fee rule (1 row, inactive)
    // -----------------------------------------------------------------------
    await queryRunner.query(
      `INSERT INTO \`fee_rules\` (\`id\`, \`name\`, \`scope_type\`, \`scope_id\`, \`platform_fee_bps\`, \`provider_rate_bps\`, \`broker_rate_bps\`, \`cancellation_window_hours\`, \`no_show_grace_min\`, \`cash_record_window_hours\`, \`is_active\`)
       VALUES (?, 'default', 'global', NULL, 0, 10000, 0, 24, 15, 12, 0)
       ON DUPLICATE KEY UPDATE \`name\` = VALUES(\`name\`)`,
      [r.FEE_GLOBAL_DEFAULT],
    );

    // -----------------------------------------------------------------------
    // Notification templates (8 minimal templates)
    // -----------------------------------------------------------------------
    const templates: Array<[string, string, string, string, string]> = [
      [r.TMPL_BOOKING_CONFIRMED,  'booking.confirmed',   'booking', 'Booking Confirmed',    'Your booking has been confirmed.'],
      [r.TMPL_BOOKING_CANCELLED,  'booking.cancelled',   'booking', 'Booking Cancelled',    'Your booking has been cancelled.'],
      [r.TMPL_BOOKING_REMINDER,   'booking.reminder',    'booking', 'Booking Reminder',     'Your booking is coming up soon.'],
      [r.TMPL_PAYMENT_RECEIVED,   'payment.received',    'payment', 'Payment Received',     'Payment of {{amount}} has been received.'],
      [r.TMPL_OTP_VERIFY,         'otp.verify',          'auth',    'Verify Your Account',  'Your OTP code is {{code}}. Valid for {{ttl}} minutes.'],
      [r.TMPL_BOOKING_REQUESTED,  'booking.requested',   'booking', 'New Booking Request',  'You have a new booking request.'],
      [r.TMPL_CONSENT_REQUESTED,  'consent.requested',   'consent', 'Consent Requested',    'A provider has requested your consent for a work post.'],
      [r.TMPL_ISSUE_CREATED,      'issue.created',       'issue',   'Issue Opened',         'Your issue has been opened and will be reviewed shortly.'],
    ];

    for (const [id, code, type, title_en, body_en] of templates) {
      await queryRunner.query(
        `INSERT INTO \`notification_templates\` (\`id\`, \`code\`, \`type\`, \`title_en\`, \`body_en\`, \`is_active\`)
         VALUES (?, ?, ?, ?, ?, 1)
         ON DUPLICATE KEY UPDATE \`title_en\` = VALUES(\`title_en\`), \`body_en\` = VALUES(\`body_en\`)`,
        [id, code, type, title_en, body_en],
      );
    }
  }

  // Namespace identifier for deterministic IDs (kept for documentation).
  // @ts-expect-error intentionally unused — documents the seed namespace
  private static readonly _namespace = 'sbms-seeds-v1';

  public async down(queryRunner: QueryRunner): Promise<void> {
    const r = Seeds20260101000013;

    // Delete in reverse dependency order. This WILL fail if user data references
    // seeded rows — that is expected on a live database. Use a snapshot for production.

    // Templates
    const tmplIds = [
      r.TMPL_BOOKING_CONFIRMED, r.TMPL_BOOKING_CANCELLED, r.TMPL_BOOKING_REMINDER,
      r.TMPL_PAYMENT_RECEIVED, r.TMPL_OTP_VERIFY, r.TMPL_BOOKING_REQUESTED,
      r.TMPL_CONSENT_REQUESTED, r.TMPL_ISSUE_CREATED,
    ];
    await queryRunner.query(
      `DELETE FROM \`notification_templates\` WHERE \`id\` IN (${tmplIds.map(() => '?').join(',')})`,
      tmplIds,
    );

    // Fee rule
    await queryRunner.query(`DELETE FROM \`fee_rules\` WHERE \`id\` = ?`, [r.FEE_GLOBAL_DEFAULT]);

    // Platform settings — delete the seeded keys
    const settingKeys = [
      'cancellation_window_hours','cancellation_fee_bps','no_show_grace_minutes',
      'booking_response_window_hours','issue_sla_hours','issue_sla_reminder_pct',
      'cash_recording_window_hours','consent_request_expiry_days','review_window_days',
      'checkout_expiry_hours','otp_ttl_minutes','otp_max_sends_per_10_minutes',
      'otp_max_verify_attempts','login_max_failures','login_lockout_minutes',
      'max_upload_items','max_upload_videos','max_video_seconds',
      'default_currency','default_timezone','activity_hot_retention_days',
      'notification_retention_days','session_retention_days','message_retention_days',
      'location_share_retention_days','verification_document_retention_days',
    ];
    await queryRunner.query(
      `DELETE FROM \`platform_settings\` WHERE \`setting_key\` IN (${settingKeys.map(() => '?').join(',')})`,
      settingKeys,
    );

    // Categories
    const catIds = [r.CAT_HOME, r.CAT_PERSONAL, r.CAT_TECHNICAL, r.CAT_PROFESSIONAL, r.CAT_UNCATEGORIZED];
    await queryRunner.query(
      `DELETE FROM \`categories\` WHERE \`id\` IN (${catIds.map(() => '?').join(',')})`,
      catIds,
    );

    // Grants
    const grantPairs = [
      [r.R_CLIENT, r.P_SEARCH], [r.R_CLIENT, r.P_BOOK], [r.R_CLIENT, r.P_MANAGE_PROFILE],
      [r.R_CLIENT, r.P_DECIDE_CONSENT], [r.R_CLIENT, r.P_ENGAGE], [r.R_CLIENT, r.P_CREATE_ISSUES],
      [r.R_CLIENT, r.P_OWN_REPORTS],
      [r.R_PROVIDER, r.P_SEARCH], [r.R_PROVIDER, r.P_BOOK], [r.R_PROVIDER, r.P_MANAGE_PROFILE],
      [r.R_PROVIDER, r.P_CONFIRM_DECLINE], [r.R_PROVIDER, r.P_CHECK_IN], [r.R_PROVIDER, r.P_CREATE_POSTS],
      [r.R_PROVIDER, r.P_REQUEST_CONSENT], [r.R_PROVIDER, r.P_ENGAGE], [r.R_PROVIDER, r.P_HIDE_COMMENTS],
      [r.R_PROVIDER, r.P_CREATE_ISSUES], [r.R_PROVIDER, r.P_OWN_REPORTS],
    ];
    for (const [rid, pid] of grantPairs) {
      await queryRunner.query(
        `DELETE FROM \`role_permissions\` WHERE \`role_id\` = ? AND \`permission_id\` = ?`,
        [rid, pid],
      );
    }
    // Bulk delete remaining grants for speed
    const allRoleIds = [r.R_COMPANY_OWNER, r.R_COMPANY_STAFF, r.R_BROKER, r.R_SUPPORT_AGENT, r.R_ADMINISTRATOR];
    await queryRunner.query(
      `DELETE FROM \`role_permissions\` WHERE \`role_id\` IN (${allRoleIds.map(() => '?').join(',')})`,
      allRoleIds,
    );

    // Permissions
    const permIds = [
      r.P_SEARCH, r.P_BOOK, r.P_MANAGE_PROFILE, r.P_CONFIRM_DECLINE, r.P_CHECK_IN,
      r.P_CREATE_POSTS, r.P_REQUEST_CONSENT, r.P_DECIDE_CONSENT, r.P_ENGAGE,
      r.P_HIDE_COMMENTS, r.P_MODERATE, r.P_BROKER_ROSTER, r.P_CREATE_ISSUES,
      r.P_HANDLE_ISSUES, r.P_OWN_REPORTS, r.P_PLATFORM_REPORTS, r.P_VERIFY,
      r.P_CONFIGURE_FEES, r.P_ACTIVITY_LOG,
    ];
    await queryRunner.query(
      `DELETE FROM \`permissions\` WHERE \`id\` IN (${permIds.map(() => '?').join(',')})`,
      permIds,
    );

    // Roles
    const roleIds = [
      r.R_CLIENT, r.R_PROVIDER, r.R_COMPANY_OWNER, r.R_COMPANY_STAFF,
      r.R_BROKER, r.R_SUPPORT_AGENT, r.R_ADMINISTRATOR,
    ];
    await queryRunner.query(
      `DELETE FROM \`roles\` WHERE \`id\` IN (${roleIds.map(() => '?').join(',')})`,
      roleIds,
    );
  }
}
