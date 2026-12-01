import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Migration 0006 — trust_safety
 *
 * Tables: trusted_contacts, sos_events, user_blocks, reports,
 *         risk_flags, user_suspensions, blacklist_entries
 *
 * Depends on: 0001 (users), 0004 (bookings)
 */
export class TrustSafety20260101000006 implements MigrationInterface {
  public name = 'TrustSafety20260101000006';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // -----------------------------------------------------------------------
    // 1. trusted_contacts
    // -----------------------------------------------------------------------
    await queryRunner.query(`
      CREATE TABLE \`trusted_contacts\` (
        \`id\`           CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`user_id\`      CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`name\`         VARCHAR(255) NOT NULL,
        \`phone\`        VARCHAR(20)  NOT NULL,
        \`relationship\` VARCHAR(100) NULL,
        \`is_active\`    TINYINT(1)   NOT NULL DEFAULT 1,
        \`created_at\`   DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        PRIMARY KEY (\`id\`),
        KEY \`idx_tc_user\` (\`user_id\`),
        CONSTRAINT \`fk_tc_user\` FOREIGN KEY (\`user_id\`) REFERENCES \`users\`(\`id\`) ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
    `);

    // -----------------------------------------------------------------------
    // 2. sos_events
    // -----------------------------------------------------------------------
    await queryRunner.query(`
      CREATE TABLE \`sos_events\` (
        \`id\`           CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`user_id\`      CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`booking_id\`   CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
        \`lat\`          DECIMAL(10,7) NULL,
        \`lng\`          DECIMAL(10,7) NULL,
        \`triggered_at\` DATETIME(3)   NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        \`resolved_at\`  DATETIME(3)   NULL,
        \`resolved_by\`  CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
        PRIMARY KEY (\`id\`),
        KEY \`idx_sos_user\` (\`user_id\`, \`triggered_at\`),
        CONSTRAINT \`fk_sos_user\`         FOREIGN KEY (\`user_id\`)     REFERENCES \`users\`(\`id\`)    ON DELETE RESTRICT,
        CONSTRAINT \`fk_sos_booking\`      FOREIGN KEY (\`booking_id\`)  REFERENCES \`bookings\`(\`id\`) ON DELETE SET NULL,
        CONSTRAINT \`fk_sos_resolved_by\`  FOREIGN KEY (\`resolved_by\`) REFERENCES \`users\`(\`id\`)   ON DELETE SET NULL
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
    `);

    // -----------------------------------------------------------------------
    // 3. user_blocks  (composite PK)
    // -----------------------------------------------------------------------
    await queryRunner.query(`
      CREATE TABLE \`user_blocks\` (
        \`user_id\`         CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`blocked_user_id\` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`reason\`          TEXT         NULL,
        \`created_at\`      DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        PRIMARY KEY (\`user_id\`, \`blocked_user_id\`),
        KEY \`idx_blocks_blocked\` (\`blocked_user_id\`),
        CONSTRAINT \`fk_ub_user\`    FOREIGN KEY (\`user_id\`)         REFERENCES \`users\`(\`id\`) ON DELETE CASCADE,
        CONSTRAINT \`fk_ub_blocked\` FOREIGN KEY (\`blocked_user_id\`) REFERENCES \`users\`(\`id\`) ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
    `);

    // -----------------------------------------------------------------------
    // 4. reports
    // -----------------------------------------------------------------------
    await queryRunner.query(`
      CREATE TABLE \`reports\` (
        \`id\`           CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`reporter_id\`  CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`target_type\`  VARCHAR(50)  NOT NULL,
        \`target_id\`    CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`reason\`       VARCHAR(255) NOT NULL,
        \`details\`      TEXT         NULL,
        \`status\`       VARCHAR(12)  NOT NULL DEFAULT 'pending',
        \`reviewer_id\`  CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
        \`created_at\`   DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        \`updated_at\`   DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
        PRIMARY KEY (\`id\`),
        KEY \`idx_reports_status\` (\`status\`, \`created_at\`),
        CONSTRAINT \`chk_report_status\` CHECK (\`status\` IN ('pending','reviewed','resolved','dismissed')),
        CONSTRAINT \`fk_rep_reporter\` FOREIGN KEY (\`reporter_id\`) REFERENCES \`users\`(\`id\`) ON DELETE RESTRICT,
        CONSTRAINT \`fk_rep_reviewer\` FOREIGN KEY (\`reviewer_id\`) REFERENCES \`users\`(\`id\`) ON DELETE SET NULL
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
    `);

    // -----------------------------------------------------------------------
    // 5. risk_flags
    // -----------------------------------------------------------------------
    await queryRunner.query(`
      CREATE TABLE \`risk_flags\` (
        \`id\`          CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`user_id\`     CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`flag_type\`   VARCHAR(50)  NOT NULL,
        \`severity\`    VARCHAR(10)  NOT NULL DEFAULT 'low',
        \`source\`      VARCHAR(100) NOT NULL,
        \`details\`     TEXT         NULL,
        \`flagged_at\`  DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        \`resolved_at\` DATETIME(3)  NULL,
        PRIMARY KEY (\`id\`),
        KEY \`idx_rf_user\` (\`user_id\`, \`flagged_at\`),
        CONSTRAINT \`chk_rf_severity\` CHECK (\`severity\` IN ('low','medium','high')),
        CONSTRAINT \`fk_rf_user\` FOREIGN KEY (\`user_id\`) REFERENCES \`users\`(\`id\`) ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
    `);

    // -----------------------------------------------------------------------
    // 6. user_suspensions
    // -----------------------------------------------------------------------
    await queryRunner.query(`
      CREATE TABLE \`user_suspensions\` (
        \`id\`             CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`user_id\`        CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`reason\`         TEXT         NOT NULL,
        \`suspended_by\`   CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`suspended_at\`   DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        \`lifted_at\`      DATETIME(3)  NULL,
        \`lifted_by\`      CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
        PRIMARY KEY (\`id\`),
        KEY \`idx_sus_user\` (\`user_id\`, \`suspended_at\`),
        CONSTRAINT \`fk_sus_user\`         FOREIGN KEY (\`user_id\`)      REFERENCES \`users\`(\`id\`) ON DELETE CASCADE,
        CONSTRAINT \`fk_sus_suspended_by\` FOREIGN KEY (\`suspended_by\`) REFERENCES \`users\`(\`id\`) ON DELETE RESTRICT,
        CONSTRAINT \`fk_sus_lifted_by\`    FOREIGN KEY (\`lifted_by\`)    REFERENCES \`users\`(\`id\`) ON DELETE SET NULL
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
    `);

    // -----------------------------------------------------------------------
    // 7. blacklist_entries
    // -----------------------------------------------------------------------
    await queryRunner.query(`
      CREATE TABLE \`blacklist_entries\` (
        \`id\`          CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`identifier\`  VARCHAR(255) NOT NULL,
        \`type\`        VARCHAR(50)  NOT NULL,
        \`reason\`      TEXT         NULL,
        \`added_by\`    CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`added_at\`    DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        \`expires_at\`  DATETIME(3)  NULL,
        PRIMARY KEY (\`id\`),
        KEY \`idx_bl_lookup\` (\`identifier\`, \`type\`),
        CONSTRAINT \`fk_bl_added_by\` FOREIGN KEY (\`added_by\`) REFERENCES \`users\`(\`id\`) ON DELETE RESTRICT
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS \`blacklist_entries\``);
    await queryRunner.query(`DROP TABLE IF EXISTS \`user_suspensions\``);
    await queryRunner.query(`DROP TABLE IF EXISTS \`risk_flags\``);
    await queryRunner.query(`DROP TABLE IF EXISTS \`reports\``);
    await queryRunner.query(`DROP TABLE IF EXISTS \`user_blocks\``);
    await queryRunner.query(`DROP TABLE IF EXISTS \`sos_events\``);
    await queryRunner.query(`DROP TABLE IF EXISTS \`trusted_contacts\``);
  }
}
