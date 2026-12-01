import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Migration 0010 — communication
 *
 * Tables: conversations, conversation_participants, messages,
 *         contact_share_consents, notification_preferences,
 *         notifications, notification_templates
 *
 * Depends on: 0001 (users), 0004 (bookings)
 */
export class Communication20260101000010 implements MigrationInterface {
  public name = 'Communication20260101000010';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // -----------------------------------------------------------------------
    // 1. conversations
    // -----------------------------------------------------------------------
    await queryRunner.query(`
      CREATE TABLE \`conversations\` (
        \`id\`          CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`booking_id\`  CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
        \`type\`        VARCHAR(12)  NOT NULL DEFAULT 'booking',
        \`created_at\`  DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        PRIMARY KEY (\`id\`),
        UNIQUE KEY \`uq_conv_booking\` (\`booking_id\`),
        CONSTRAINT \`chk_conv_type\` CHECK (\`type\` IN ('booking','support','broadcast')),
        CONSTRAINT \`fk_conv_booking\` FOREIGN KEY (\`booking_id\`) REFERENCES \`bookings\`(\`id\`) ON DELETE SET NULL
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
    `);

    // -----------------------------------------------------------------------
    // 2. conversation_participants  (composite PK)
    // -----------------------------------------------------------------------
    await queryRunner.query(`
      CREATE TABLE \`conversation_participants\` (
        \`conversation_id\` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`user_id\`         CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`joined_at\`       DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        \`last_read_at\`    DATETIME(3)  NULL,
        PRIMARY KEY (\`conversation_id\`, \`user_id\`),
        KEY \`idx_cp_user\` (\`user_id\`),
        CONSTRAINT \`fk_cp_conv\` FOREIGN KEY (\`conversation_id\`) REFERENCES \`conversations\`(\`id\`) ON DELETE CASCADE,
        CONSTRAINT \`fk_cp_user\` FOREIGN KEY (\`user_id\`)         REFERENCES \`users\`(\`id\`)         ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
    `);

    // -----------------------------------------------------------------------
    // 3. messages
    // -----------------------------------------------------------------------
    await queryRunner.query(`
      CREATE TABLE \`messages\` (
        \`id\`              CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`conversation_id\` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`sender_id\`       CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`content\`         TEXT         NULL,
        \`media_url\`       VARCHAR(500) NULL,
        \`media_type\`      VARCHAR(20)  NULL,
        \`is_deleted\`      TINYINT(1)   NOT NULL DEFAULT 0,
        \`created_at\`      DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        PRIMARY KEY (\`id\`),
        KEY \`idx_msg_conv\` (\`conversation_id\`, \`created_at\`),
        CONSTRAINT \`fk_msg_conv\`   FOREIGN KEY (\`conversation_id\`) REFERENCES \`conversations\`(\`id\`) ON DELETE CASCADE,
        CONSTRAINT \`fk_msg_sender\` FOREIGN KEY (\`sender_id\`)       REFERENCES \`users\`(\`id\`)         ON DELETE RESTRICT
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
    `);

    // -----------------------------------------------------------------------
    // 4. contact_share_consents
    // -----------------------------------------------------------------------
    await queryRunner.query(`
      CREATE TABLE \`contact_share_consents\` (
        \`id\`           CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`booking_id\`   CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`sharer_id\`    CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`recipient_id\` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`status\`       VARCHAR(10)  NOT NULL DEFAULT 'pending',
        \`decided_at\`   DATETIME(3)  NULL,
        \`created_at\`   DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        PRIMARY KEY (\`id\`),
        UNIQUE KEY \`uq_csc\` (\`booking_id\`, \`sharer_id\`, \`recipient_id\`),
        CONSTRAINT \`chk_csc_status\` CHECK (\`status\` IN ('pending','granted','denied','revoked')),
        CONSTRAINT \`fk_csc_booking\`    FOREIGN KEY (\`booking_id\`)   REFERENCES \`bookings\`(\`id\`) ON DELETE CASCADE,
        CONSTRAINT \`fk_csc_sharer\`     FOREIGN KEY (\`sharer_id\`)    REFERENCES \`users\`(\`id\`)   ON DELETE CASCADE,
        CONSTRAINT \`fk_csc_recipient\`  FOREIGN KEY (\`recipient_id\`) REFERENCES \`users\`(\`id\`)   ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
    `);

    // -----------------------------------------------------------------------
    // 5. notification_preferences  (one row per user, PK = user_id)
    // -----------------------------------------------------------------------
    await queryRunner.query(`
      CREATE TABLE \`notification_preferences\` (
        \`user_id\`         CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`push_enabled\`    TINYINT(1)   NOT NULL DEFAULT 1,
        \`sms_enabled\`     TINYINT(1)   NOT NULL DEFAULT 1,
        \`email_enabled\`   TINYINT(1)   NOT NULL DEFAULT 1,
        \`booking_updates\` TINYINT(1)   NOT NULL DEFAULT 1,
        \`marketing\`       TINYINT(1)   NOT NULL DEFAULT 0,
        \`quiet_hours\`     JSON         NULL,
        \`updated_at\`      DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
        PRIMARY KEY (\`user_id\`),
        CONSTRAINT \`fk_np_user\` FOREIGN KEY (\`user_id\`) REFERENCES \`users\`(\`id\`) ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
    `);

    // -----------------------------------------------------------------------
    // 6. notifications
    // -----------------------------------------------------------------------
    await queryRunner.query(`
      CREATE TABLE \`notifications\` (
        \`id\`          CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`user_id\`     CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`type\`        VARCHAR(50)  NOT NULL,
        \`title_en\`    VARCHAR(255) NOT NULL DEFAULT '',
        \`title_am\`    VARCHAR(255) NULL,
        \`body_en\`     TEXT         NOT NULL,
        \`body_am\`     TEXT         NULL,
        \`data\`        JSON         NULL,
        \`is_read\`     TINYINT(1)   NOT NULL DEFAULT 0,
        \`channel\`     VARCHAR(20)  NOT NULL DEFAULT 'in_app',
        \`sent_at\`     DATETIME(3)  NULL,
        \`read_at\`     DATETIME(3)  NULL,
        \`created_at\`  DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        PRIMARY KEY (\`id\`),
        KEY \`idx_notif_user\` (\`user_id\`, \`is_read\`, \`created_at\`),
        CONSTRAINT \`fk_notif_user\` FOREIGN KEY (\`user_id\`) REFERENCES \`users\`(\`id\`) ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
    `);

    // -----------------------------------------------------------------------
    // 7. notification_templates
    // -----------------------------------------------------------------------
    await queryRunner.query(`
      CREATE TABLE \`notification_templates\` (
        \`id\`          CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`code\`        VARCHAR(100) NOT NULL,
        \`type\`        VARCHAR(50)  NOT NULL,
        \`channel\`     VARCHAR(20)  NOT NULL DEFAULT 'in_app',
        \`locale\`      CHAR(5)      NOT NULL DEFAULT 'en',
        \`title_en\`    VARCHAR(255) NOT NULL DEFAULT '',
        \`title_am\`    VARCHAR(255) NULL,
        \`body_en\`     TEXT         NOT NULL,
        \`body_am\`     TEXT         NULL,
        \`channels\`    JSON         NULL,
        \`is_active\`   TINYINT(1)   NOT NULL DEFAULT 1,
        \`created_at\`  DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        \`updated_at\`  DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
        PRIMARY KEY (\`id\`),
        UNIQUE KEY \`uq_notif_template\` (\`code\`, \`channel\`, \`locale\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS \`notification_templates\``);
    await queryRunner.query(`DROP TABLE IF EXISTS \`notifications\``);
    await queryRunner.query(`DROP TABLE IF EXISTS \`notification_preferences\``);
    await queryRunner.query(`DROP TABLE IF EXISTS \`contact_share_consents\``);
    await queryRunner.query(`DROP TABLE IF EXISTS \`messages\``);
    await queryRunner.query(`DROP TABLE IF EXISTS \`conversation_participants\``);
    await queryRunner.query(`DROP TABLE IF EXISTS \`conversations\``);
  }
}
