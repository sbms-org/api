import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Migration 0011 — platform_ops
 *
 * Tables: activity_events, report_summaries, report_schedules, platform_settings,
 *         feature_flags, localization_strings, jobs, idempotency_keys,
 *         upload_sessions, surveys, survey_questions, survey_responses,
 *         survey_answers
 *
 * activity_events is APPEND-ONLY (triggers in 0012).
 * report_summaries has NO FKs on provider_id/category_id (sentinels).
 *
 * Depends on: all prior migrations
 */
export class PlatformOps20260101000011 implements MigrationInterface {
  public name = 'PlatformOps20260101000011';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // -----------------------------------------------------------------------
    // 1. activity_events  — APPEND-ONLY
    // -----------------------------------------------------------------------
    await queryRunner.query(`
      CREATE TABLE \`activity_events\` (
        \`id\`           CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`type\`         VARCHAR(100) NOT NULL,
        \`actor_id\`     CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
        \`actor_role\`   VARCHAR(32)  NULL,
        \`entity_type\`  VARCHAR(50)  NULL,
        \`entity_id\`    CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
        \`payload\`      JSON         NULL,
        \`ip_address\`   VARCHAR(45)  NULL,
        \`user_agent\`   TEXT         NULL,
        \`occurred_at\`  DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        PRIMARY KEY (\`id\`),
        KEY \`idx_ae_entity\` (\`entity_type\`, \`entity_id\`, \`occurred_at\`),
        KEY \`idx_ae_actor\`  (\`actor_id\`, \`occurred_at\`),
        KEY \`idx_ae_type\`   (\`type\`, \`occurred_at\`),
        CONSTRAINT \`fk_ae_actor\` FOREIGN KEY (\`actor_id\`) REFERENCES \`users\`(\`id\`) ON DELETE SET NULL
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
    `);

    // -----------------------------------------------------------------------
    // 2. report_summaries  (composite PK; no FKs on provider_id/category_id — sentinels)
    // -----------------------------------------------------------------------
    await queryRunner.query(`
      CREATE TABLE \`report_summaries\` (
        \`day\`             DATE         NOT NULL,
        \`provider_id\`     CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`category_id\`     CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`area\`            VARCHAR(100) NOT NULL DEFAULT '',
        \`bookings\`        INT          NOT NULL DEFAULT 0,
        \`completed\`       INT          NOT NULL DEFAULT 0,
        \`cancelled\`       INT          NOT NULL DEFAULT 0,
        \`no_shows\`        INT          NOT NULL DEFAULT 0,
        \`revenue_minor\`   BIGINT       NOT NULL DEFAULT 0,
        \`post_views\`      INT          NOT NULL DEFAULT 0,
        \`post_likes\`      INT          NOT NULL DEFAULT 0,
        \`post_saves\`      INT          NOT NULL DEFAULT 0,
        \`enquiries\`       INT          NOT NULL DEFAULT 0,
        \`post_bookings\`   INT          NOT NULL DEFAULT 0,
        \`updated_at\`      DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
        PRIMARY KEY (\`day\`, \`provider_id\`, \`category_id\`, \`area\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
    `);

    // -----------------------------------------------------------------------
    // 3. report_schedules
    // -----------------------------------------------------------------------
    await queryRunner.query(`
      CREATE TABLE \`report_schedules\` (
        \`id\`          CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`owner_id\`    CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`type\`        VARCHAR(50)  NOT NULL,
        \`frequency\`   VARCHAR(10)  NOT NULL DEFAULT 'monthly',
        \`next_run_at\` DATETIME(3)  NOT NULL,
        \`last_run_at\` DATETIME(3)  NULL,
        \`recipients\`  JSON         NOT NULL,
        \`is_active\`   TINYINT(1)   NOT NULL DEFAULT 1,
        \`created_at\`  DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        PRIMARY KEY (\`id\`),
        CONSTRAINT \`chk_rs_frequency\` CHECK (\`frequency\` IN ('daily','weekly','monthly')),
        CONSTRAINT \`fk_rs_owner\` FOREIGN KEY (\`owner_id\`) REFERENCES \`users\`(\`id\`) ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
    `);

    // -----------------------------------------------------------------------
    // 4. platform_settings  (PK = setting_key)
    // -----------------------------------------------------------------------
    await queryRunner.query(`
      CREATE TABLE \`platform_settings\` (
        \`setting_key\` VARCHAR(100) NOT NULL,
        \`value\`       TEXT         NOT NULL,
        \`description\` TEXT         NULL,
        \`updated_by\`  CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
        \`updated_at\`  DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
        PRIMARY KEY (\`setting_key\`),
        CONSTRAINT \`fk_ps_updated_by\` FOREIGN KEY (\`updated_by\`) REFERENCES \`users\`(\`id\`) ON DELETE SET NULL
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
    `);

    // -----------------------------------------------------------------------
    // 5. feature_flags
    // -----------------------------------------------------------------------
    await queryRunner.query(`
      CREATE TABLE \`feature_flags\` (
        \`id\`           CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`code\`         VARCHAR(100) NOT NULL,
        \`is_enabled\`   TINYINT(1)   NOT NULL DEFAULT 0,
        \`description\`  TEXT         NULL,
        \`updated_by\`   CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
        \`updated_at\`   DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
        PRIMARY KEY (\`id\`),
        UNIQUE KEY \`uq_ff_code\` (\`code\`),
        CONSTRAINT \`fk_ff_updated_by\` FOREIGN KEY (\`updated_by\`) REFERENCES \`users\`(\`id\`) ON DELETE SET NULL
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
    `);

    // -----------------------------------------------------------------------
    // 6. localization_strings  (composite PK)
    // -----------------------------------------------------------------------
    await queryRunner.query(`
      CREATE TABLE \`localization_strings\` (
        \`locale\`      CHAR(5)      NOT NULL,
        \`string_key\`  VARCHAR(255) NOT NULL,
        \`value\`       TEXT         NOT NULL,
        \`updated_at\`  DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
        PRIMARY KEY (\`locale\`, \`string_key\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
    `);

    // -----------------------------------------------------------------------
    // 7. jobs
    // -----------------------------------------------------------------------
    await queryRunner.query(`
      CREATE TABLE \`jobs\` (
        \`id\`           CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`type\`         VARCHAR(100) NOT NULL,
        \`payload\`      JSON         NULL,
        \`status\`       VARCHAR(12)  NOT NULL DEFAULT 'pending',
        \`priority\`     INT          NOT NULL DEFAULT 0,
        \`attempts\`     TINYINT      NOT NULL DEFAULT 0,
        \`max_attempts\` TINYINT      NOT NULL DEFAULT 3,
        \`run_after\`    DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        \`locked_until\` DATETIME(3)  NULL,
        \`dedupe_key\`   VARCHAR(255) NULL,
        \`last_error\`   TEXT         NULL,
        \`created_at\`   DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        \`updated_at\`   DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
        PRIMARY KEY (\`id\`),
        UNIQUE KEY \`uq_jobs_dedupe\` (\`dedupe_key\`),
        KEY \`idx_jobs_claim\` (\`status\`, \`run_after\`, \`priority\`),
        KEY \`idx_jobs_reap\`  (\`status\`, \`locked_until\`),
        CONSTRAINT \`chk_job_status\` CHECK (\`status\` IN ('pending','queued','running','processing','succeeded','completed','failed','dead','cancelled'))
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
    `);

    // -----------------------------------------------------------------------
    // 8. idempotency_keys
    // -----------------------------------------------------------------------
    await queryRunner.query(`
      CREATE TABLE \`idempotency_keys\` (
        \`id\`              CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`key_hash\`        VARCHAR(255) NOT NULL,
        \`actor_id\`        CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
        \`scope\`           VARCHAR(100) NOT NULL DEFAULT '',
        \`idem_key\`        VARCHAR(255) NOT NULL DEFAULT '',
        \`response_status\` INT          NOT NULL DEFAULT 200,
        \`response_body\`   MEDIUMTEXT   NULL,
        \`created_at\`      DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        \`expires_at\`      DATETIME(3)  NOT NULL,
        PRIMARY KEY (\`id\`),
        UNIQUE KEY \`uq_idem_key_hash\` (\`key_hash\`),
        KEY \`idx_idem_expires\` (\`expires_at\`),
        CONSTRAINT \`fk_idem_actor\` FOREIGN KEY (\`actor_id\`) REFERENCES \`users\`(\`id\`) ON DELETE SET NULL
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
    `);

    // -----------------------------------------------------------------------
    // 9. upload_sessions
    // -----------------------------------------------------------------------
    await queryRunner.query(`
      CREATE TABLE \`upload_sessions\` (
        \`id\`           CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`user_id\`      CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`filename\`     VARCHAR(500) NOT NULL,
        \`mime_type\`    VARCHAR(100) NOT NULL,
        \`size_bytes\`   BIGINT       NOT NULL,
        \`status\`       VARCHAR(12)  NOT NULL DEFAULT 'pending',
        \`storage_key\`  VARCHAR(500) NULL,
        \`public_url\`   VARCHAR(500) NULL,
        \`created_at\`   DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        \`expires_at\`   DATETIME(3)  NOT NULL,
        PRIMARY KEY (\`id\`),
        CONSTRAINT \`chk_us_status\` CHECK (\`status\` IN ('pending','processing','ready','failed')),
        CONSTRAINT \`fk_us_user\` FOREIGN KEY (\`user_id\`) REFERENCES \`users\`(\`id\`) ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
    `);

    // -----------------------------------------------------------------------
    // 10. surveys
    // -----------------------------------------------------------------------
    await queryRunner.query(`
      CREATE TABLE \`surveys\` (
        \`id\`          CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`booking_id\`  CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
        \`type\`        VARCHAR(50)  NOT NULL,
        \`status\`      VARCHAR(12)  NOT NULL DEFAULT 'pending',
        \`created_at\`  DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        PRIMARY KEY (\`id\`),
        CONSTRAINT \`chk_survey_status\` CHECK (\`status\` IN ('pending','completed','skipped')),
        CONSTRAINT \`fk_sur_booking\` FOREIGN KEY (\`booking_id\`) REFERENCES \`bookings\`(\`id\`) ON DELETE SET NULL
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
    `);

    // -----------------------------------------------------------------------
    // 11. survey_questions
    // -----------------------------------------------------------------------
    await queryRunner.query(`
      CREATE TABLE \`survey_questions\` (
        \`id\`           CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`survey_type\`  VARCHAR(50)  NOT NULL,
        \`question_en\`  TEXT         NOT NULL,
        \`question_am\`  TEXT         NULL,
        \`input_type\`   VARCHAR(10)  NOT NULL DEFAULT 'rating',
        \`options_json\` JSON         NULL,
        \`sort_order\`   INT          NOT NULL DEFAULT 0,
        \`is_active\`    TINYINT(1)   NOT NULL DEFAULT 1,
        \`created_at\`   DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        PRIMARY KEY (\`id\`),
        CONSTRAINT \`chk_sq_input_type\` CHECK (\`input_type\` IN ('rating','text','select'))
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
    `);

    // -----------------------------------------------------------------------
    // 12. survey_responses
    // -----------------------------------------------------------------------
    await queryRunner.query(`
      CREATE TABLE \`survey_responses\` (
        \`id\`             CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`survey_id\`      CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`respondent_id\`  CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`completed_at\`   DATETIME(3)  NULL,
        \`created_at\`     DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        PRIMARY KEY (\`id\`),
        CONSTRAINT \`fk_sr_survey\`      FOREIGN KEY (\`survey_id\`)     REFERENCES \`surveys\`(\`id\`)      ON DELETE CASCADE,
        CONSTRAINT \`fk_sr_respondent\`  FOREIGN KEY (\`respondent_id\`) REFERENCES \`users\`(\`id\`)        ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
    `);

    // -----------------------------------------------------------------------
    // 13. survey_answers
    // -----------------------------------------------------------------------
    await queryRunner.query(`
      CREATE TABLE \`survey_answers\` (
        \`id\`             CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`response_id\`    CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`question_id\`    CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`answer_text\`    TEXT         NULL,
        \`answer_rating\`  TINYINT      NULL,
        \`created_at\`     DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        PRIMARY KEY (\`id\`),
        CONSTRAINT \`fk_sa_response\`  FOREIGN KEY (\`response_id\`) REFERENCES \`survey_responses\`(\`id\`) ON DELETE CASCADE,
        CONSTRAINT \`fk_sa_question\`  FOREIGN KEY (\`question_id\`) REFERENCES \`survey_questions\`(\`id\`) ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS \`survey_answers\``);
    await queryRunner.query(`DROP TABLE IF EXISTS \`survey_responses\``);
    await queryRunner.query(`DROP TABLE IF EXISTS \`survey_questions\``);
    await queryRunner.query(`DROP TABLE IF EXISTS \`surveys\``);
    await queryRunner.query(`DROP TABLE IF EXISTS \`upload_sessions\``);
    await queryRunner.query(`DROP TABLE IF EXISTS \`idempotency_keys\``);
    await queryRunner.query(`DROP TABLE IF EXISTS \`jobs\``);
    await queryRunner.query(`DROP TABLE IF EXISTS \`localization_strings\``);
    await queryRunner.query(`DROP TABLE IF EXISTS \`feature_flags\``);
    await queryRunner.query(`DROP TABLE IF EXISTS \`platform_settings\``);
    await queryRunner.query(`DROP TABLE IF EXISTS \`report_schedules\``);
    await queryRunner.query(`DROP TABLE IF EXISTS \`report_summaries\``);
    await queryRunner.query(`DROP TABLE IF EXISTS \`activity_events\``);
  }
}
