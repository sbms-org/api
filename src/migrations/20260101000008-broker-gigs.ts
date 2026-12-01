import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Migration 0008 — broker_gigs
 *
 * Tables: broker_links, broker_requests, job_posts, applications, agreements
 *
 * Also adds deferred FKs on bookings:
 *   - bookings.offer_id → booking_offers(id)
 *   - bookings.broker_request_id → broker_requests(id)
 *
 * Depends on: 0001 (users, companies), 0002 (categories, provider_profiles),
 *             0004 (bookings, booking_offers)
 */
export class BrokerGigs20260101000008 implements MigrationInterface {
  public name = 'BrokerGigs20260101000008';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // -----------------------------------------------------------------------
    // 1. broker_links
    // -----------------------------------------------------------------------
    await queryRunner.query(`
      CREATE TABLE \`broker_links\` (
        \`id\`              CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`broker_id\`       CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`provider_id\`     CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`commission_bps\`  INT          NOT NULL DEFAULT 0,
        \`status\`          VARCHAR(12)  NOT NULL DEFAULT 'pending',
        \`linked_at\`       DATETIME(3)  NULL,
        \`terminated_at\`   DATETIME(3)  NULL,
        \`created_at\`      DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        PRIMARY KEY (\`id\`),
        UNIQUE KEY \`uq_broker_link\` (\`broker_id\`, \`provider_id\`),
        CONSTRAINT \`chk_bl_status\`      CHECK (\`status\`          IN ('pending','invited','active','paused','terminated','ended')),
        CONSTRAINT \`chk_bl_commission\`  CHECK (\`commission_bps\`  BETWEEN 0 AND 10000),
        CONSTRAINT \`fk_bl_broker\`    FOREIGN KEY (\`broker_id\`)   REFERENCES \`users\`(\`id\`)             ON DELETE RESTRICT,
        CONSTRAINT \`fk_bl_provider\`  FOREIGN KEY (\`provider_id\`) REFERENCES \`provider_profiles\`(\`id\`) ON DELETE RESTRICT
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
    `);

    // -----------------------------------------------------------------------
    // 2. broker_requests
    // -----------------------------------------------------------------------
    await queryRunner.query(`
      CREATE TABLE \`broker_requests\` (
        \`id\`                   CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`broker_id\`            CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`client_id\`            CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`service_category_id\`  CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
        \`description\`          TEXT         NULL,
        \`status\`               VARCHAR(12)  NOT NULL DEFAULT 'pending',
        \`responded_at\`         DATETIME(3)  NULL,
        \`expires_at\`           DATETIME(3)  NULL,
        \`created_at\`           DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        PRIMARY KEY (\`id\`),
        KEY \`idx_br_broker\` (\`broker_id\`, \`status\`, \`created_at\`),
        KEY \`idx_br_client\` (\`client_id\`, \`created_at\`),
        CONSTRAINT \`chk_br_status\` CHECK (\`status\` IN ('pending','requested','accepted','suggested','quoted','booked','declined','cancelled','expired')),
        CONSTRAINT \`fk_br_broker\`    FOREIGN KEY (\`broker_id\`)           REFERENCES \`users\`(\`id\`)      ON DELETE RESTRICT,
        CONSTRAINT \`fk_br_client\`    FOREIGN KEY (\`client_id\`)           REFERENCES \`users\`(\`id\`)      ON DELETE RESTRICT,
        CONSTRAINT \`fk_br_category\`  FOREIGN KEY (\`service_category_id\`) REFERENCES \`categories\`(\`id\`) ON DELETE SET NULL
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
    `);

    // -----------------------------------------------------------------------
    // 3. job_posts
    // -----------------------------------------------------------------------
    await queryRunner.query(`
      CREATE TABLE \`job_posts\` (
        \`id\`                   CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`poster_id\`            CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`category_id\`          CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`title\`                VARCHAR(255) NOT NULL,
        \`description\`          TEXT         NOT NULL,
        \`budget_minor\`         BIGINT       NULL,
        \`location_description\` VARCHAR(500) NULL,
        \`lat\`                  DECIMAL(10,7) NULL,
        \`lng\`                  DECIMAL(10,7) NULL,
        \`status\`               VARCHAR(12)  NOT NULL DEFAULT 'open',
        \`created_at\`           DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        \`updated_at\`           DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
        PRIMARY KEY (\`id\`),
        KEY \`idx_jp_status\` (\`status\`, \`created_at\`),
        CONSTRAINT \`chk_jp_status\` CHECK (\`status\` IN ('open','in_progress','completed','cancelled')),
        CONSTRAINT \`fk_jp_poster\`   FOREIGN KEY (\`poster_id\`)   REFERENCES \`users\`(\`id\`)      ON DELETE RESTRICT,
        CONSTRAINT \`fk_jp_category\` FOREIGN KEY (\`category_id\`) REFERENCES \`categories\`(\`id\`) ON DELETE RESTRICT
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
    `);

    // -----------------------------------------------------------------------
    // 4. applications
    // -----------------------------------------------------------------------
    await queryRunner.query(`
      CREATE TABLE \`applications\` (
        \`id\`                   CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`job_post_id\`          CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`applicant_id\`         CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`cover_message\`        TEXT         NULL,
        \`proposed_price_minor\` BIGINT       NULL,
        \`status\`               VARCHAR(12)  NOT NULL DEFAULT 'pending',
        \`created_at\`           DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        PRIMARY KEY (\`id\`),
        UNIQUE KEY \`uq_application\` (\`job_post_id\`, \`applicant_id\`),
        CONSTRAINT \`chk_app_status\` CHECK (\`status\` IN ('pending','accepted','rejected','withdrawn')),
        CONSTRAINT \`fk_app_job\`       FOREIGN KEY (\`job_post_id\`)  REFERENCES \`job_posts\`(\`id\`) ON DELETE CASCADE,
        CONSTRAINT \`fk_app_applicant\` FOREIGN KEY (\`applicant_id\`) REFERENCES \`users\`(\`id\`)    ON DELETE RESTRICT
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
    `);

    // -----------------------------------------------------------------------
    // 5. agreements
    // -----------------------------------------------------------------------
    await queryRunner.query(`
      CREATE TABLE \`agreements\` (
        \`id\`                CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`job_post_id\`       CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`application_id\`    CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`agreed_price_minor\` BIGINT      NOT NULL,
        \`started_at\`        DATETIME(3)  NULL,
        \`completed_at\`      DATETIME(3)  NULL,
        \`status\`            VARCHAR(12)  NOT NULL DEFAULT 'active',
        \`created_at\`        DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        PRIMARY KEY (\`id\`),
        CONSTRAINT \`chk_agr_status\` CHECK (\`status\` IN ('active','completed','disputed','cancelled')),
        CONSTRAINT \`fk_agr_job\`     FOREIGN KEY (\`job_post_id\`)    REFERENCES \`job_posts\`(\`id\`)    ON DELETE RESTRICT,
        CONSTRAINT \`fk_agr_app\`     FOREIGN KEY (\`application_id\`) REFERENCES \`applications\`(\`id\`) ON DELETE RESTRICT
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
    `);

    // -----------------------------------------------------------------------
    // Deferred FKs on bookings
    // -----------------------------------------------------------------------
    await queryRunner.query(`
      ALTER TABLE \`bookings\`
        ADD CONSTRAINT \`fk_bookings_offer_id\`
          FOREIGN KEY (\`offer_id\`) REFERENCES \`booking_offers\`(\`id\`) ON DELETE SET NULL
    `);

    await queryRunner.query(`
      ALTER TABLE \`bookings\`
        ADD CONSTRAINT \`fk_bookings_broker_request_id\`
          FOREIGN KEY (\`broker_request_id\`) REFERENCES \`broker_requests\`(\`id\`) ON DELETE SET NULL
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    // Drop deferred FKs first
    await queryRunner.query(`ALTER TABLE \`bookings\` DROP FOREIGN KEY \`fk_bookings_broker_request_id\``);
    await queryRunner.query(`ALTER TABLE \`bookings\` DROP FOREIGN KEY \`fk_bookings_offer_id\``);
    await queryRunner.query(`DROP TABLE IF EXISTS \`agreements\``);
    await queryRunner.query(`DROP TABLE IF EXISTS \`applications\``);
    await queryRunner.query(`DROP TABLE IF EXISTS \`job_posts\``);
    await queryRunner.query(`DROP TABLE IF EXISTS \`broker_requests\``);
    await queryRunner.query(`DROP TABLE IF EXISTS \`broker_links\``);
  }
}
