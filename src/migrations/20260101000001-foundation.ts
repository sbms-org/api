import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Migration 0001 — foundation
 *
 * Tables: roles, permissions, role_permissions, companies, users,
 *         user_roles, sessions, otp_codes, user_mfa, user_devices
 *
 * Order: roles + permissions → role_permissions → users → companies →
 *        user_roles → sessions + otp_codes + user_mfa + user_devices
 *
 * Circular note: users.preferred_role_id → roles (nullable);
 * user_roles.company_id → companies (companies created before user_roles).
 */
export class Foundation20260101000001 implements MigrationInterface {
  public name = 'Foundation20260101000001';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // -----------------------------------------------------------------------
    // 1. roles
    // -----------------------------------------------------------------------
    await queryRunner.query(`
      CREATE TABLE \`roles\` (
        \`id\`          CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`code\`        VARCHAR(50)  NOT NULL,
        \`name\`        VARCHAR(100) NOT NULL,
        \`description\` TEXT         NULL,
        \`is_system\`   TINYINT(1)   NOT NULL DEFAULT 1,
        \`created_at\`  DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        \`updated_at\`  DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
        PRIMARY KEY (\`id\`),
        UNIQUE KEY \`uq_roles_code\` (\`code\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
    `);

    // -----------------------------------------------------------------------
    // 2. permissions
    // -----------------------------------------------------------------------
    await queryRunner.query(`
      CREATE TABLE \`permissions\` (
        \`id\`          CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`code\`        VARCHAR(100) NOT NULL,
        \`name\`        VARCHAR(100) NOT NULL,
        \`description\` TEXT         NULL,
        \`created_at\`  DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        PRIMARY KEY (\`id\`),
        UNIQUE KEY \`uq_permissions_code\` (\`code\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
    `);

    // -----------------------------------------------------------------------
    // 3. role_permissions
    // -----------------------------------------------------------------------
    await queryRunner.query(`
      CREATE TABLE \`role_permissions\` (
        \`role_id\`       CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`permission_id\` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`scope\`         VARCHAR(20) NOT NULL,
        \`created_at\`    DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        PRIMARY KEY (\`role_id\`, \`permission_id\`),
        CONSTRAINT \`chk_rp_scope\` CHECK (\`scope\` IN ('own','team','assigned','for_client','any','limited')),
        CONSTRAINT \`fk_rp_role\`       FOREIGN KEY (\`role_id\`)       REFERENCES \`roles\`(\`id\`)       ON DELETE CASCADE,
        CONSTRAINT \`fk_rp_permission\` FOREIGN KEY (\`permission_id\`) REFERENCES \`permissions\`(\`id\`) ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
    `);

    // -----------------------------------------------------------------------
    // 4. companies  (before users because user_roles references companies)
    // -----------------------------------------------------------------------
    await queryRunner.query(`
      CREATE TABLE \`companies\` (
        \`id\`          CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`name\`        VARCHAR(150) NOT NULL,
        \`slug\`        VARCHAR(100) NOT NULL,
        \`logo_url\`    VARCHAR(500) NULL,
        \`description\` TEXT         NULL,
        \`website\`     VARCHAR(500) NULL,
        \`phone\`       VARCHAR(20)  NULL,
        \`address\`     VARCHAR(500) NULL,
        \`city\`        VARCHAR(100) NULL,
        \`country\`     CHAR(2)      NOT NULL DEFAULT 'ET',
        \`lat\`         DECIMAL(10,7) NULL,
        \`lng\`         DECIMAL(10,7) NULL,
        \`is_verified\` TINYINT(1)   NOT NULL DEFAULT 0,
        \`is_active\`   TINYINT(1)   NOT NULL DEFAULT 1,
        \`status\`      VARCHAR(16)  NOT NULL DEFAULT 'active',
        \`created_at\`  DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        \`updated_at\`  DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
        PRIMARY KEY (\`id\`),
        UNIQUE KEY \`uq_companies_slug\` (\`slug\`),
        CONSTRAINT \`chk_companies_status\` CHECK (\`status\` IN ('active','suspended','closed'))
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
    `);

    // -----------------------------------------------------------------------
    // 5. users  (references roles via preferred_role_id; roles already exist)
    // -----------------------------------------------------------------------
    await queryRunner.query(`
      CREATE TABLE \`users\` (
        \`id\`                   CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`phone\`                VARCHAR(20)  NULL,
        \`email\`                VARCHAR(255) NULL,
        \`full_name\`            VARCHAR(255) NOT NULL DEFAULT '',
        \`fullname\`             VARCHAR(255) NULL COMMENT 'legacy PM alias for full_name',
        \`mobile\`               VARCHAR(20)  NULL COMMENT 'legacy PM alias for phone',
        \`avatar_url\`           VARCHAR(500) NULL,
        \`bio\`                  TEXT         NULL,
        \`gender\`               ENUM('male','female','other','prefer_not_to_say') NULL,
        \`date_of_birth\`        DATE         NULL,
        \`language_pref\`        CHAR(5)      NOT NULL DEFAULT 'en',
        \`locale\`               VARCHAR(5)   NOT NULL DEFAULT 'en',
        \`timezone\`             VARCHAR(64)  NOT NULL DEFAULT 'Africa/Addis_Ababa',
        \`city\`                 VARCHAR(100) NULL,
        \`country\`              CHAR(2)      NOT NULL DEFAULT 'ET',
        \`lat\`                  DECIMAL(10,7) NULL,
        \`lng\`                  DECIMAL(10,7) NULL,
        \`password_hash\`        VARCHAR(255) NOT NULL DEFAULT '',
        \`status\`               VARCHAR(16)  NOT NULL DEFAULT 'pending',
        \`is_active\`            TINYINT(1)   NOT NULL DEFAULT 1,
        \`is_verified_phone\`    TINYINT(1)   NOT NULL DEFAULT 0,
        \`phone_verified_at\`    DATETIME(3)  NULL,
        \`email_verified_at\`    DATETIME(3)  NULL,
        \`mfa_enabled\`          TINYINT(1)   NOT NULL DEFAULT 0,
        \`failed_login_count\`   SMALLINT UNSIGNED NOT NULL DEFAULT 0,
        \`failed_login_attempts\` TINYINT     NOT NULL DEFAULT 0,
        \`locked_until\`         DATETIME(3)  NULL,
        \`last_login_at\`        DATETIME(3)  NULL,
        \`terms_accepted_at\`    DATETIME(3)  NULL,
        \`preferred_role_id\`    CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
        \`otp_code\`             VARCHAR(255) NULL COMMENT 'bcrypt hash of OTP',
        \`otp_expires\`          DATETIME(3)  NULL,
        \`otp_attempts\`         TINYINT      NOT NULL DEFAULT 0,
        \`role\`                 VARCHAR(20)  NOT NULL DEFAULT 'client' COMMENT 'legacy PM field — read-only; SBMS uses user_roles',
        \`deleted_at\`           DATETIME(3)  NULL,
        \`created_at\`           DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        \`updated_at\`           DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
        PRIMARY KEY (\`id\`),
        UNIQUE KEY \`uq_users_phone\` (\`phone\`),
        UNIQUE KEY \`uq_users_email\` (\`email\`),
        UNIQUE KEY \`uq_users_mobile\` (\`mobile\`),
        KEY \`idx_users_status\` (\`status\`),
        KEY \`idx_users_preferred_role\` (\`preferred_role_id\`),
        CONSTRAINT \`chk_users_status\` CHECK (\`status\` IN ('pending','active','locked','suspended','banned','deactivated','ACTIVE','PENDING','INACTIVE')),
        CONSTRAINT \`chk_users_contact\` CHECK (\`phone\` IS NOT NULL OR \`email\` IS NOT NULL OR \`mobile\` IS NOT NULL),
        CONSTRAINT \`fk_users_preferred_role\` FOREIGN KEY (\`preferred_role_id\`) REFERENCES \`roles\`(\`id\`) ON DELETE SET NULL
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
    `);

    // Add owner_id FK on companies after users exists
    await queryRunner.query(`
      ALTER TABLE \`companies\`
        ADD COLUMN \`owner_id\` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL AFTER \`id\`
    `);
    await queryRunner.query(`
      ALTER TABLE \`companies\`
        ADD KEY \`idx_companies_owner\` (\`owner_id\`)
    `);
    await queryRunner.query(`
      ALTER TABLE \`companies\`
        ADD CONSTRAINT \`fk_companies_owner\`
        FOREIGN KEY (\`owner_id\`) REFERENCES \`users\`(\`id\`) ON DELETE RESTRICT
    `);

    // -----------------------------------------------------------------------
    // 6. user_roles
    // -----------------------------------------------------------------------
    await queryRunner.query(`
      CREATE TABLE \`user_roles\` (
        \`id\`          CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`user_id\`     CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`role_id\`     CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`company_id\`  CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
        \`scope_key\`   VARCHAR(37) NOT NULL DEFAULT '',
        \`granted_by\`  CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
        \`granted_at\`  DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        \`expires_at\`  DATETIME(3) NULL,
        \`is_active\`   TINYINT(1)  NOT NULL DEFAULT 1,
        PRIMARY KEY (\`id\`),
        UNIQUE KEY \`uq_user_roles\` (\`user_id\`, \`role_id\`, \`scope_key\`),
        KEY \`idx_user_roles_company\` (\`company_id\`, \`role_id\`),
        CONSTRAINT \`chk_ur_scope_key\` CHECK (\`scope_key\` = COALESCE(\`company_id\`, '')),
        CONSTRAINT \`fk_ur_user\`      FOREIGN KEY (\`user_id\`)    REFERENCES \`users\`(\`id\`)     ON DELETE CASCADE,
        CONSTRAINT \`fk_ur_role\`      FOREIGN KEY (\`role_id\`)    REFERENCES \`roles\`(\`id\`)     ON DELETE RESTRICT,
        CONSTRAINT \`fk_ur_company\`   FOREIGN KEY (\`company_id\`) REFERENCES \`companies\`(\`id\`) ON DELETE CASCADE,
        CONSTRAINT \`fk_ur_granted_by\` FOREIGN KEY (\`granted_by\`) REFERENCES \`users\`(\`id\`)   ON DELETE SET NULL
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
    `);

    // -----------------------------------------------------------------------
    // 7. sessions
    // -----------------------------------------------------------------------
    await queryRunner.query(`
      CREATE TABLE \`sessions\` (
        \`id\`                 CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`user_id\`            CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`device_id\`          VARCHAR(128) NOT NULL DEFAULT '',
        \`platform\`           VARCHAR(16)  NOT NULL DEFAULT 'web',
        \`refresh_token_hash\` CHAR(64)     NOT NULL,
        \`rotated_from\`       CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
        \`user_agent\`         VARCHAR(255) NULL,
        \`ip\`                 VARBINARY(16) NULL,
        \`ip_address\`         VARCHAR(45)  NULL COMMENT 'human-readable alias',
        \`active_role_id\`     CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
        \`last_active\`        DATETIME(3)  NULL,
        \`expires_at\`         DATETIME(3)  NOT NULL,
        \`is_revoked\`         TINYINT(1)   NOT NULL DEFAULT 0,
        \`revoked_at\`         DATETIME(3)  NULL,
        \`last_used_at\`       DATETIME(3)  NULL,
        \`created_at\`         DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        PRIMARY KEY (\`id\`),
        UNIQUE KEY \`uq_sessions_token\` (\`refresh_token_hash\`),
        KEY \`idx_sessions_user\` (\`user_id\`, \`revoked_at\`),
        KEY \`idx_sessions_expiry\` (\`expires_at\`),
        CONSTRAINT \`chk_sessions_platform\` CHECK (\`platform\` IN ('web','android','ios','admin','api')),
        CONSTRAINT \`fk_sessions_user\`         FOREIGN KEY (\`user_id\`)       REFERENCES \`users\`(\`id\`) ON DELETE CASCADE,
        CONSTRAINT \`fk_sessions_rotated_from\` FOREIGN KEY (\`rotated_from\`)  REFERENCES \`sessions\`(\`id\`) ON DELETE SET NULL,
        CONSTRAINT \`fk_sessions_active_role\`  FOREIGN KEY (\`active_role_id\`) REFERENCES \`roles\`(\`id\`) ON DELETE SET NULL
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
    `);

    // -----------------------------------------------------------------------
    // 8. otp_codes
    // -----------------------------------------------------------------------
    await queryRunner.query(`
      CREATE TABLE \`otp_codes\` (
        \`id\`          CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`destination\` VARCHAR(150) NOT NULL,
        \`identifier\`  VARCHAR(255) NOT NULL COMMENT 'alias for destination',
        \`channel\`     VARCHAR(10)  NOT NULL DEFAULT 'sms',
        \`purpose\`     VARCHAR(24)  NOT NULL,
        \`type\`        VARCHAR(30)  NOT NULL COMMENT 'alias for purpose',
        \`code_hash\`   CHAR(64)     NOT NULL,
        \`attempts\`    TINYINT UNSIGNED NOT NULL DEFAULT 0,
        \`max_attempts\` TINYINT UNSIGNED NOT NULL DEFAULT 5,
        \`expires_at\`  DATETIME(3)  NOT NULL,
        \`consumed_at\` DATETIME(3)  NULL,
        \`created_at\`  DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        PRIMARY KEY (\`id\`),
        KEY \`idx_otp_lookup\` (\`destination\`, \`purpose\`, \`created_at\`),
        KEY \`idx_otp_identifier\` (\`identifier\`, \`type\`),
        KEY \`idx_otp_expiry\` (\`expires_at\`),
        CONSTRAINT \`chk_otp_channel\`  CHECK (\`channel\`  IN ('sms','email')),
        CONSTRAINT \`chk_otp_purpose\`  CHECK (\`purpose\`  IN ('register','login','reset_password','verify_phone','verify_email')),
        CONSTRAINT \`chk_otp_type\`     CHECK (\`type\`     IN ('phone_verification','login','password_reset','email_verification','mfa','register','verify_phone','verify_email','reset_password'))
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
    `);

    // -----------------------------------------------------------------------
    // 9. user_mfa
    // -----------------------------------------------------------------------
    await queryRunner.query(`
      CREATE TABLE \`user_mfa\` (
        \`id\`                   CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`user_id\`              CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`method\`               ENUM('totp','sms') NOT NULL DEFAULT 'totp',
        \`secret_encrypted\`     VARBINARY(255) NULL,
        \`totp_secret\`          VARCHAR(255)   NULL,
        \`recovery_codes_hash\`  JSON           NULL,
        \`backup_codes_hash\`    JSON           NULL,
        \`enabled_at\`           DATETIME(3)    NULL,
        \`last_used_at\`         DATETIME(3)    NULL,
        \`created_at\`           DATETIME(3)    NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        \`updated_at\`           DATETIME(3)    NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
        PRIMARY KEY (\`id\`),
        UNIQUE KEY \`uq_mfa_user\` (\`user_id\`),
        CONSTRAINT \`fk_mfa_user\` FOREIGN KEY (\`user_id\`) REFERENCES \`users\`(\`id\`) ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
    `);

    // -----------------------------------------------------------------------
    // 10. user_devices
    // -----------------------------------------------------------------------
    await queryRunner.query(`
      CREATE TABLE \`user_devices\` (
        \`id\`                  CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`user_id\`             CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`device_fingerprint\`  VARCHAR(255) NULL,
        \`platform\`            VARCHAR(16)  NOT NULL DEFAULT 'android',
        \`push_token\`          VARCHAR(500) NULL,
        \`app_version\`         VARCHAR(32)  NULL,
        \`is_trusted\`          TINYINT(1)   NOT NULL DEFAULT 0,
        \`last_seen\`           DATETIME(3)  NULL,
        \`last_seen_at\`        DATETIME(3)  NULL,
        \`revoked_at\`          DATETIME(3)  NULL,
        \`created_at\`          DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        PRIMARY KEY (\`id\`),
        UNIQUE KEY \`uq_devices_push_token\` (\`push_token\`),
        KEY \`idx_devices_user\` (\`user_id\`, \`revoked_at\`),
        CONSTRAINT \`chk_devices_platform\` CHECK (\`platform\` IN ('android','ios','web','admin','api')),
        CONSTRAINT \`fk_devices_user\` FOREIGN KEY (\`user_id\`) REFERENCES \`users\`(\`id\`) ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    // Reverse order: devices → mfa → otp → sessions → user_roles →
    //                companies → users → role_permissions → permissions → roles
    await queryRunner.query(`DROP TABLE IF EXISTS \`user_devices\``);
    await queryRunner.query(`DROP TABLE IF EXISTS \`user_mfa\``);
    await queryRunner.query(`DROP TABLE IF EXISTS \`otp_codes\``);
    await queryRunner.query(`DROP TABLE IF EXISTS \`sessions\``);
    await queryRunner.query(`DROP TABLE IF EXISTS \`user_roles\``);
    await queryRunner.query(`ALTER TABLE \`companies\` DROP FOREIGN KEY \`fk_companies_owner\``);
    await queryRunner.query(`ALTER TABLE \`companies\` DROP INDEX \`idx_companies_owner\``);
    await queryRunner.query(`ALTER TABLE \`companies\` DROP COLUMN \`owner_id\``);
    await queryRunner.query(`DROP TABLE IF EXISTS \`companies\``);
    await queryRunner.query(`DROP TABLE IF EXISTS \`users\``);
    await queryRunner.query(`DROP TABLE IF EXISTS \`role_permissions\``);
    await queryRunner.query(`DROP TABLE IF EXISTS \`permissions\``);
    await queryRunner.query(`DROP TABLE IF EXISTS \`roles\``);
  }
}
