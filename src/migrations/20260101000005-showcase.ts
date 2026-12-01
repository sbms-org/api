import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Migration 0005 — showcase
 *
 * Tables: work_posts, work_post_media, consent_records, post_engagements,
 *         moderation_actions
 *
 * Also adds the deferred FK: bookings.source_post_id → work_posts(id)
 *
 * consent_records and moderation_actions are APPEND-ONLY (triggers in 0012).
 *
 * Depends on: 0001 (users, companies), 0002 (services, categories, provider_profiles),
 *             0004 (bookings)
 */
export class Showcase20260101000005 implements MigrationInterface {
  public name = 'Showcase20260101000005';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // -----------------------------------------------------------------------
    // 1. work_posts
    // -----------------------------------------------------------------------
    await queryRunner.query(`
      CREATE TABLE \`work_posts\` (
        \`id\`                CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`provider_user_id\`  CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`company_id\`        CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
        \`service_id\`        CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
        \`category_id\`       CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
        \`source_booking_id\` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
        \`title_en\`          VARCHAR(255) NULL,
        \`title_am\`          VARCHAR(255) NULL,
        \`caption\`           TEXT         NULL,
        \`description_en\`    TEXT         NULL,
        \`description_am\`    TEXT         NULL,
        \`media_version\`     INT          NOT NULL DEFAULT 1,
        \`status\`            VARCHAR(20)  NOT NULL DEFAULT 'draft',
        \`is_remote\`         TINYINT(1)   NOT NULL DEFAULT 0,
        \`like_count\`        INT          NOT NULL DEFAULT 0,
        \`save_count\`        INT          NOT NULL DEFAULT 0,
        \`view_count\`        INT          NOT NULL DEFAULT 0,
        \`created_at\`        DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        \`updated_at\`        DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
        PRIMARY KEY (\`id\`),
        KEY \`idx_posts_provider\` (\`provider_user_id\`, \`status\`),
        KEY \`idx_posts_category\` (\`category_id\`),
        FULLTEXT KEY \`ft_posts\` (\`caption\`),
        CONSTRAINT \`chk_post_status\` CHECK (\`status\` IN ('draft','consent_pending','consent_requested','published','archived','flagged','hidden','consent_declined','consent_revoked','removed','checking','consent_granted')),
        CONSTRAINT \`fk_wp_provider\`  FOREIGN KEY (\`provider_user_id\`) REFERENCES \`users\`(\`id\`)             ON DELETE RESTRICT,
        CONSTRAINT \`fk_wp_company\`   FOREIGN KEY (\`company_id\`)       REFERENCES \`companies\`(\`id\`)         ON DELETE SET NULL,
        CONSTRAINT \`fk_wp_service\`   FOREIGN KEY (\`service_id\`)       REFERENCES \`services\`(\`id\`)          ON DELETE SET NULL,
        CONSTRAINT \`fk_wp_category\`  FOREIGN KEY (\`category_id\`)      REFERENCES \`categories\`(\`id\`)        ON DELETE SET NULL,
        CONSTRAINT \`fk_wp_booking\`   FOREIGN KEY (\`source_booking_id\`) REFERENCES \`bookings\`(\`id\`)         ON DELETE SET NULL
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
    `);

    // Add the deferred FK: bookings.source_post_id → work_posts
    await queryRunner.query(`
      ALTER TABLE \`bookings\`
        ADD CONSTRAINT \`fk_bookings_source_post\`
          FOREIGN KEY (\`source_post_id\`) REFERENCES \`work_posts\`(\`id\`) ON DELETE SET NULL
    `);

    // -----------------------------------------------------------------------
    // 2. work_post_media
    // -----------------------------------------------------------------------
    await queryRunner.query(`
      CREATE TABLE \`work_post_media\` (
        \`id\`              CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`post_id\`         CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`url\`             VARCHAR(500) NOT NULL,
        \`media_type\`      ENUM('image','video') NOT NULL DEFAULT 'image',
        \`duration_seconds\` INT          NULL,
        \`is_before\`       TINYINT(1)   NULL,
        \`sort_order\`      INT          NOT NULL DEFAULT 0,
        \`created_at\`      DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        PRIMARY KEY (\`id\`),
        KEY \`idx_wpm_post\` (\`post_id\`, \`sort_order\`),
        CONSTRAINT \`fk_wpm_post\` FOREIGN KEY (\`post_id\`) REFERENCES \`work_posts\`(\`id\`) ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
    `);

    // -----------------------------------------------------------------------
    // 3. consent_records  — APPEND-ONLY
    // -----------------------------------------------------------------------
    await queryRunner.query(`
      CREATE TABLE \`consent_records\` (
        \`id\`             CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`post_id\`        CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`client_id\`      CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`booking_id\`     CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
        \`decision\`       VARCHAR(12)  NOT NULL DEFAULT 'pending',
        \`supersedes_id\`  CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
        \`method\`         VARCHAR(10)  NOT NULL DEFAULT 'in_app',
        \`decided_at\`     DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        \`expires_at\`     DATETIME(3)  NULL,
        PRIMARY KEY (\`id\`),
        UNIQUE KEY \`uq_consent_supersedes\` (\`supersedes_id\`),
        KEY \`idx_cr_post\` (\`post_id\`, \`client_id\`),
        CONSTRAINT \`chk_cr_decision\` CHECK (\`decision\` IN ('pending','granted','limited','declined','revoked','expired')),
        CONSTRAINT \`chk_cr_method\`   CHECK (\`method\`   IN ('in_app','qr')),
        CONSTRAINT \`fk_cr_post\`        FOREIGN KEY (\`post_id\`)       REFERENCES \`work_posts\`(\`id\`)      ON DELETE CASCADE,
        CONSTRAINT \`fk_cr_client\`      FOREIGN KEY (\`client_id\`)     REFERENCES \`users\`(\`id\`)           ON DELETE RESTRICT,
        CONSTRAINT \`fk_cr_booking\`     FOREIGN KEY (\`booking_id\`)    REFERENCES \`bookings\`(\`id\`)        ON DELETE SET NULL,
        CONSTRAINT \`fk_cr_supersedes\`  FOREIGN KEY (\`supersedes_id\`) REFERENCES \`consent_records\`(\`id\`) ON DELETE SET NULL
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
    `);

    // -----------------------------------------------------------------------
    // 4. post_engagements
    // -----------------------------------------------------------------------
    await queryRunner.query(`
      CREATE TABLE \`post_engagements\` (
        \`id\`         CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`post_id\`    CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`user_id\`    CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`type\`       ENUM('like','save','view','share','comment','hide') NOT NULL DEFAULT 'like',
        \`content\`    TEXT         NULL,
        \`is_hidden\`  TINYINT(1)   NOT NULL DEFAULT 0,
        \`created_at\` DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        PRIMARY KEY (\`id\`),
        KEY \`idx_pe_post\` (\`post_id\`, \`type\`, \`user_id\`),
        KEY \`idx_pe_user\` (\`user_id\`, \`type\`),
        CONSTRAINT \`fk_pe_post\` FOREIGN KEY (\`post_id\`) REFERENCES \`work_posts\`(\`id\`) ON DELETE CASCADE,
        CONSTRAINT \`fk_pe_user\` FOREIGN KEY (\`user_id\`) REFERENCES \`users\`(\`id\`)      ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
    `);

    // -----------------------------------------------------------------------
    // 5. moderation_actions  — APPEND-ONLY
    // -----------------------------------------------------------------------
    await queryRunner.query(`
      CREATE TABLE \`moderation_actions\` (
        \`id\`           CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`target_type\`  VARCHAR(50)  NOT NULL,
        \`target_id\`    CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`actor_id\`     CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`action\`       VARCHAR(50)  NOT NULL,
        \`reason\`       TEXT         NULL,
        \`occurred_at\`  DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        PRIMARY KEY (\`id\`),
        KEY \`idx_mod_target\` (\`target_type\`, \`target_id\`),
        KEY \`idx_mod_actor\` (\`actor_id\`, \`occurred_at\`),
        CONSTRAINT \`fk_ma_actor\` FOREIGN KEY (\`actor_id\`) REFERENCES \`users\`(\`id\`) ON DELETE RESTRICT
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    // Drop deferred FK first
    await queryRunner.query(`ALTER TABLE \`bookings\` DROP FOREIGN KEY \`fk_bookings_source_post\``);
    await queryRunner.query(`DROP TABLE IF EXISTS \`moderation_actions\``);
    await queryRunner.query(`DROP TABLE IF EXISTS \`post_engagements\``);
    await queryRunner.query(`DROP TABLE IF EXISTS \`consent_records\``);
    await queryRunner.query(`DROP TABLE IF EXISTS \`work_post_media\``);
    await queryRunner.query(`DROP TABLE IF EXISTS \`work_posts\``);
  }
}
