import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Migration 0002 — organizations_catalog
 *
 * Tables: company_members, categories, provider_profiles, provider_skills,
 *         service_areas, provider_working_hours, schedule_exceptions, services,
 *         service_media, service_travel_bands, service_packages, service_addons,
 *         verifications, provider_badges
 *
 * Depends on: 0001 (roles, permissions, users, companies)
 */
export class OrganizationsCatalog20260101000002 implements MigrationInterface {
  public name = 'OrganizationsCatalog20260101000002';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // -----------------------------------------------------------------------
    // 1. company_members
    // -----------------------------------------------------------------------
    await queryRunner.query(`
      CREATE TABLE \`company_members\` (
        \`id\`          CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`company_id\`  CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`user_id\`     CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`member_role\` VARCHAR(10)  NOT NULL DEFAULT 'staff',
        \`role\`        ENUM('owner','manager','staff') NOT NULL DEFAULT 'staff',
        \`status\`      VARCHAR(10)  NOT NULL DEFAULT 'active',
        \`is_active\`   TINYINT(1)   NOT NULL DEFAULT 1,
        \`invited_by\`  CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
        \`joined_at\`   DATETIME(3)  NULL,
        \`created_at\`  DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        \`updated_at\`  DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
        PRIMARY KEY (\`id\`),
        UNIQUE KEY \`uq_members\` (\`company_id\`, \`user_id\`),
        KEY \`idx_members_user\` (\`user_id\`, \`status\`),
        CONSTRAINT \`chk_member_role\`   CHECK (\`member_role\` IN ('owner','manager','staff')),
        CONSTRAINT \`chk_member_status\` CHECK (\`status\` IN ('invited','active','removed')),
        CONSTRAINT \`fk_cm_company\`    FOREIGN KEY (\`company_id\`) REFERENCES \`companies\`(\`id\`) ON DELETE CASCADE,
        CONSTRAINT \`fk_cm_user\`       FOREIGN KEY (\`user_id\`)    REFERENCES \`users\`(\`id\`)    ON DELETE CASCADE,
        CONSTRAINT \`fk_cm_invited_by\` FOREIGN KEY (\`invited_by\`) REFERENCES \`users\`(\`id\`)    ON DELETE SET NULL
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
    `);

    // -----------------------------------------------------------------------
    // 2. categories  (self-referential)
    // -----------------------------------------------------------------------
    await queryRunner.query(`
      CREATE TABLE \`categories\` (
        \`id\`         CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`parent_id\`  CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
        \`slug\`       VARCHAR(100) NOT NULL,
        \`name_en\`    VARCHAR(255) NOT NULL,
        \`name_am\`    VARCHAR(255) NULL,
        \`icon_url\`   VARCHAR(500) NULL,
        \`is_active\`  TINYINT(1)   NOT NULL DEFAULT 1,
        \`active\`     TINYINT(1)   NOT NULL DEFAULT 1,
        \`sort_order\` INT          NOT NULL DEFAULT 0,
        \`created_at\` DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        \`updated_at\` DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
        PRIMARY KEY (\`id\`),
        UNIQUE KEY \`uq_categories_slug\` (\`slug\`),
        KEY \`idx_categories_parent\` (\`parent_id\`, \`sort_order\`),
        KEY \`idx_categories_active\` (\`is_active\`),
        CONSTRAINT \`fk_categories_parent\` FOREIGN KEY (\`parent_id\`) REFERENCES \`categories\`(\`id\`) ON DELETE RESTRICT
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
    `);

    // -----------------------------------------------------------------------
    // 3. provider_profiles
    // -----------------------------------------------------------------------
    await queryRunner.query(`
      CREATE TABLE \`provider_profiles\` (
        \`id\`                       CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`user_id\`                  CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`company_id\`               CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
        \`display_name\`             VARCHAR(120) NOT NULL DEFAULT '',
        \`bio\`                      TEXT         NULL,
        \`bio_en\`                   TEXT         NULL,
        \`bio_am\`                   TEXT         NULL,
        \`years_experience\`         TINYINT      NOT NULL DEFAULT 0,
        \`verification_level\`       TINYINT      NOT NULL DEFAULT 0,
        \`avg_rating\`               DECIMAL(3,2) NOT NULL DEFAULT 0.00,
        \`rating_avg\`               DECIMAL(3,2) NOT NULL DEFAULT 0.00,
        \`rating_count\`             INT          NOT NULL DEFAULT 0,
        \`total_reviews\`            INT          NOT NULL DEFAULT 0,
        \`total_bookings\`           INT          NOT NULL DEFAULT 0,
        \`completion_rate\`          DECIMAL(4,3) NOT NULL DEFAULT 0,
        \`response_score\`           DECIMAL(4,3) NOT NULL DEFAULT 0,
        \`service_radius_m\`         INT UNSIGNED NOT NULL DEFAULT 5000,
        \`is_available\`             TINYINT(1)   NOT NULL DEFAULT 1,
        \`is_public\`                TINYINT(1)   NOT NULL DEFAULT 0,
        \`accepting_bookings\`       TINYINT(1)   NOT NULL DEFAULT 1,
        \`home_lat\`                 DECIMAL(10,7) NULL,
        \`home_lng\`                 DECIMAL(10,7) NULL,
        \`home_location\`            POINT NULL COMMENT 'SRID 4326',
        \`response_rate\`            DECIMAL(5,2) NOT NULL DEFAULT 0,
        \`response_time_minutes\`    INT          NOT NULL DEFAULT 0,
        \`created_at\`               DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        \`updated_at\`               DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
        PRIMARY KEY (\`id\`),
        UNIQUE KEY \`uq_provider_user\` (\`user_id\`),
        KEY \`idx_provider_geo\` (\`home_lat\`, \`home_lng\`),
        KEY \`idx_provider_rank\` (\`is_public\`, \`accepting_bookings\`, \`rating_avg\`),
        KEY \`idx_provider_company\` (\`company_id\`),
        CONSTRAINT \`fk_pp_user\`    FOREIGN KEY (\`user_id\`)    REFERENCES \`users\`(\`id\`)     ON DELETE CASCADE,
        CONSTRAINT \`fk_pp_company\` FOREIGN KEY (\`company_id\`) REFERENCES \`companies\`(\`id\`) ON DELETE SET NULL
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
    `);

    // -----------------------------------------------------------------------
    // 4. provider_skills  (composite PK)
    // -----------------------------------------------------------------------
    await queryRunner.query(`
      CREATE TABLE \`provider_skills\` (
        \`provider_id\`  CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`category_id\`  CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`skill\`        VARCHAR(64)  NULL,
        \`years\`        SMALLINT     NULL,
        \`created_at\`   DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        PRIMARY KEY (\`provider_id\`, \`category_id\`),
        KEY \`idx_skills_category\` (\`category_id\`, \`provider_id\`),
        CONSTRAINT \`fk_skills_provider\`  FOREIGN KEY (\`provider_id\`) REFERENCES \`provider_profiles\`(\`id\`) ON DELETE CASCADE,
        CONSTRAINT \`fk_skills_category\`  FOREIGN KEY (\`category_id\`) REFERENCES \`categories\`(\`id\`)        ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
    `);

    // -----------------------------------------------------------------------
    // 5. service_areas
    // -----------------------------------------------------------------------
    await queryRunner.query(`
      CREATE TABLE \`service_areas\` (
        \`id\`           CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`provider_id\`  CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`kind\`         VARCHAR(10)   NOT NULL DEFAULT 'radius',
        \`center_lat\`   DECIMAL(10,7) NULL,
        \`center_lng\`   DECIMAL(10,7) NULL,
        \`center_point\` POINT         NULL COMMENT 'SRID 4326 — null for polygon areas',
        \`radius_m\`     INT UNSIGNED  NULL,
        \`radius_km\`    DECIMAL(6,2)  NULL,
        \`boundary\`     POLYGON       NULL COMMENT 'SRID 4326 — null for radius areas',
        \`bbox_min_lat\` DECIMAL(10,7) NULL,
        \`bbox_max_lat\` DECIMAL(10,7) NULL,
        \`bbox_min_lng\` DECIMAL(10,7) NULL,
        \`bbox_max_lng\` DECIMAL(10,7) NULL,
        \`is_default\`   TINYINT(1)    NOT NULL DEFAULT 0,
        \`is_active\`    TINYINT(1)    NOT NULL DEFAULT 1,
        \`created_at\`   DATETIME(3)   NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        PRIMARY KEY (\`id\`),
        KEY \`idx_area_provider\` (\`provider_id\`, \`is_default\`),
        KEY \`idx_area_bbox\` (\`bbox_min_lat\`, \`bbox_max_lat\`, \`bbox_min_lng\`, \`bbox_max_lng\`),
        CONSTRAINT \`chk_area_kind\` CHECK (\`kind\` IN ('radius','polygon')),
        CONSTRAINT \`fk_sa_provider\` FOREIGN KEY (\`provider_id\`) REFERENCES \`provider_profiles\`(\`id\`) ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
    `);

    // -----------------------------------------------------------------------
    // 6. provider_working_hours
    // -----------------------------------------------------------------------
    await queryRunner.query(`
      CREATE TABLE \`provider_working_hours\` (
        \`id\`          CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`provider_id\` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`weekday\`     TINYINT UNSIGNED NOT NULL,
        \`day_of_week\` TINYINT          NULL COMMENT 'alias for weekday',
        \`start_min\`   SMALLINT UNSIGNED NOT NULL DEFAULT 540,
        \`opens_at\`    TIME              NULL COMMENT 'alias',
        \`end_min\`     SMALLINT UNSIGNED NOT NULL DEFAULT 1020,
        \`closes_at\`   TIME              NULL COMMENT 'alias',
        \`slot_min\`    SMALLINT UNSIGNED NOT NULL DEFAULT 30,
        \`is_active\`   TINYINT(1)        NOT NULL DEFAULT 1,
        \`created_at\`  DATETIME(3)       NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        \`updated_at\`  DATETIME(3)       NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
        PRIMARY KEY (\`id\`),
        UNIQUE KEY \`uq_working_hours\` (\`provider_id\`, \`weekday\`),
        CONSTRAINT \`chk_weekday\` CHECK (\`weekday\` BETWEEN 0 AND 6),
        CONSTRAINT \`fk_wh_provider\` FOREIGN KEY (\`provider_id\`) REFERENCES \`provider_profiles\`(\`id\`) ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
    `);

    // -----------------------------------------------------------------------
    // 7. schedule_exceptions
    // -----------------------------------------------------------------------
    await queryRunner.query(`
      CREATE TABLE \`schedule_exceptions\` (
        \`id\`             CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`provider_id\`    CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`starts_at\`      DATETIME(3)  NOT NULL,
        \`ends_at\`        DATETIME(3)  NOT NULL,
        \`exception_date\` DATE         NULL,
        \`kind\`           VARCHAR(12)  NOT NULL DEFAULT 'day_off',
        \`is_unavailable\` TINYINT(1)   NOT NULL DEFAULT 1,
        \`opens_at\`       TIME         NULL,
        \`closes_at\`      TIME         NULL,
        \`note\`           VARCHAR(255) NULL,
        \`reason\`         VARCHAR(255) NULL,
        \`created_at\`     DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        PRIMARY KEY (\`id\`),
        KEY \`idx_exceptions_provider\` (\`provider_id\`, \`starts_at\`, \`ends_at\`),
        CONSTRAINT \`chk_exception_kind\` CHECK (\`kind\` IN ('day_off','holiday','extra_open','break')),
        CONSTRAINT \`chk_exception_dates\` CHECK (\`ends_at\` > \`starts_at\`),
        CONSTRAINT \`fk_se_provider\` FOREIGN KEY (\`provider_id\`) REFERENCES \`provider_profiles\`(\`id\`) ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
    `);

    // -----------------------------------------------------------------------
    // 8. services
    // -----------------------------------------------------------------------
    await queryRunner.query(`
      CREATE TABLE \`services\` (
        \`id\`              CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`provider_id\`     CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`category_id\`     CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`title\`           VARCHAR(150) NOT NULL DEFAULT '',
        \`name_en\`         VARCHAR(255) NULL,
        \`name_am\`         VARCHAR(255) NULL,
        \`description\`     TEXT         NULL,
        \`description_en\`  TEXT         NULL,
        \`description_am\`  TEXT         NULL,
        \`pricing_model\`   VARCHAR(12)  NOT NULL DEFAULT 'fixed',
        \`price_unit\`      ENUM('fixed','hourly','daily','per_km') NOT NULL DEFAULT 'fixed',
        \`base_price_minor\` BIGINT      NOT NULL DEFAULT 0,
        \`currency\`        CHAR(3)      NOT NULL DEFAULT 'ETB',
        \`duration_min\`    INT UNSIGNED NULL,
        \`duration_minutes\` INT         NULL COMMENT 'alias',
        \`modes_allowed\`   SET('provider_comes','client_goes','third_location') NOT NULL DEFAULT 'provider_comes,client_goes',
        \`is_remote\`       TINYINT(1)   NOT NULL DEFAULT 0,
        \`free_radius_m\`   INT UNSIGNED NOT NULL DEFAULT 0,
        \`fee_per_km_minor\` INT UNSIGNED NOT NULL DEFAULT 0,
        \`is_active\`       TINYINT(1)   NOT NULL DEFAULT 1,
        \`active\`          TINYINT(1)   NOT NULL DEFAULT 1,
        \`sort_order\`      INT          NOT NULL DEFAULT 0,
        \`deleted_at\`      DATETIME(3)  NULL,
        \`created_at\`      DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        \`updated_at\`      DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
        PRIMARY KEY (\`id\`),
        KEY \`idx_services_provider\` (\`provider_id\`, \`is_active\`),
        KEY \`idx_services_category\` (\`category_id\`, \`is_active\`),
        KEY \`idx_services_price\` (\`base_price_minor\`),
        FULLTEXT KEY \`ft_services\` (\`title\`, \`description\`),
        CONSTRAINT \`chk_pricing_model\` CHECK (\`pricing_model\` IN ('fixed','hourly','per_item','quote')),
        CONSTRAINT \`fk_svc_provider\`  FOREIGN KEY (\`provider_id\`)  REFERENCES \`provider_profiles\`(\`id\`) ON DELETE CASCADE,
        CONSTRAINT \`fk_svc_category\`  FOREIGN KEY (\`category_id\`)  REFERENCES \`categories\`(\`id\`)        ON DELETE RESTRICT
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
    `);

    // -----------------------------------------------------------------------
    // 9. service_media
    // -----------------------------------------------------------------------
    await queryRunner.query(`
      CREATE TABLE \`service_media\` (
        \`id\`           CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`service_id\`   CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`url\`          VARCHAR(500) NOT NULL,
        \`storage_key\`  VARCHAR(255) NULL,
        \`thumbnail_key\` VARCHAR(255) NULL,
        \`media_type\`   ENUM('image','video') NOT NULL DEFAULT 'image',
        \`position\`     TINYINT      NULL,
        \`sort_order\`   INT          NOT NULL DEFAULT 0,
        \`created_at\`   DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        PRIMARY KEY (\`id\`),
        CONSTRAINT \`fk_sm_service\` FOREIGN KEY (\`service_id\`) REFERENCES \`services\`(\`id\`) ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
    `);

    // -----------------------------------------------------------------------
    // 10. service_travel_bands
    // -----------------------------------------------------------------------
    await queryRunner.query(`
      CREATE TABLE \`service_travel_bands\` (
        \`id\`         CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`service_id\` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`min_km\`     DECIMAL(6,2) NOT NULL,
        \`max_km\`     DECIMAL(6,2) NOT NULL,
        \`fee_minor\`  BIGINT       NOT NULL,
        \`fee_minor_amount\` BIGINT NULL COMMENT 'alias',
        \`created_at\` DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        PRIMARY KEY (\`id\`),
        UNIQUE KEY \`uq_band_service_min\` (\`service_id\`, \`min_km\`),
        CONSTRAINT \`chk_band_km\` CHECK (\`max_km\` > \`min_km\`),
        CONSTRAINT \`fk_tb_service\` FOREIGN KEY (\`service_id\`) REFERENCES \`services\`(\`id\`) ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
    `);

    // -----------------------------------------------------------------------
    // 11. service_packages
    // -----------------------------------------------------------------------
    await queryRunner.query(`
      CREATE TABLE \`service_packages\` (
        \`id\`              CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`service_id\`      CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`title\`           VARCHAR(255) NOT NULL DEFAULT '',
        \`name_en\`         VARCHAR(255) NULL,
        \`name_am\`         VARCHAR(255) NULL,
        \`description\`     TEXT         NULL,
        \`description_en\`  TEXT         NULL,
        \`price_minor\`     BIGINT       NOT NULL DEFAULT 0,
        \`duration_min\`    INT          NULL,
        \`duration_minutes\` INT         NULL,
        \`sessions\`        SMALLINT     NOT NULL DEFAULT 1,
        \`is_active\`       TINYINT(1)   NOT NULL DEFAULT 1,
        \`sort_order\`      INT          NOT NULL DEFAULT 0,
        \`created_at\`      DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        \`updated_at\`      DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
        PRIMARY KEY (\`id\`),
        CONSTRAINT \`fk_pkg_service\` FOREIGN KEY (\`service_id\`) REFERENCES \`services\`(\`id\`) ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
    `);

    // -----------------------------------------------------------------------
    // 12. service_addons
    // -----------------------------------------------------------------------
    await queryRunner.query(`
      CREATE TABLE \`service_addons\` (
        \`id\`          CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`service_id\`  CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`title\`       VARCHAR(255) NOT NULL DEFAULT '',
        \`name_en\`     VARCHAR(255) NULL,
        \`name_am\`     VARCHAR(255) NULL,
        \`price_minor\` BIGINT       NOT NULL DEFAULT 0,
        \`duration_min\` INT         NULL,
        \`duration_minutes\` INT     NULL,
        \`is_active\`   TINYINT(1)   NOT NULL DEFAULT 1,
        \`created_at\`  DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        \`updated_at\`  DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
        PRIMARY KEY (\`id\`),
        CONSTRAINT \`fk_addon_service\` FOREIGN KEY (\`service_id\`) REFERENCES \`services\`(\`id\`) ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
    `);

    // -----------------------------------------------------------------------
    // 13. verifications
    // -----------------------------------------------------------------------
    await queryRunner.query(`
      CREATE TABLE \`verifications\` (
        \`id\`                CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`user_id\`           CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`type\`              VARCHAR(50)  NOT NULL DEFAULT 'identity',
        \`level_requested\`   TINYINT UNSIGNED NOT NULL DEFAULT 0,
        \`document_keys\`     JSON         NULL,
        \`document_url\`      VARCHAR(500) NULL,
        \`status\`            VARCHAR(12)  NOT NULL DEFAULT 'pending',
        \`reviewer_id\`       CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
        \`reviewed_by\`       CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
        \`reviewed_at\`       DATETIME(3)  NULL,
        \`notes\`             TEXT         NULL,
        \`rejection_reason\`  VARCHAR(500) NULL,
        \`submitted_at\`      DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        \`expires_at\`        DATETIME(3)  NULL,
        \`created_at\`        DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        \`updated_at\`        DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
        PRIMARY KEY (\`id\`),
        KEY \`idx_verifications_queue\` (\`status\`, \`created_at\`),
        KEY \`idx_verifications_user\` (\`user_id\`, \`type\`, \`status\`),
        CONSTRAINT \`chk_verification_status\` CHECK (\`status\` IN ('pending','approved','rejected','expired')),
        CONSTRAINT \`fk_ver_user\`     FOREIGN KEY (\`user_id\`)     REFERENCES \`users\`(\`id\`) ON DELETE CASCADE,
        CONSTRAINT \`fk_ver_reviewer\` FOREIGN KEY (\`reviewer_id\`) REFERENCES \`users\`(\`id\`) ON DELETE SET NULL
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
    `);

    // -----------------------------------------------------------------------
    // 14. provider_badges
    // -----------------------------------------------------------------------
    await queryRunner.query(`
      CREATE TABLE \`provider_badges\` (
        \`id\`           CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`provider_id\`  CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`badge_type\`   VARCHAR(50)  NOT NULL,
        \`badge_code\`   VARCHAR(40)  NULL,
        \`granted_by\`   CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
        \`granted_at\`   DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        \`awarded_at\`   DATETIME(3)  NULL,
        \`expires_at\`   DATETIME(3)  NULL,
        \`revoked_at\`   DATETIME(3)  NULL,
        PRIMARY KEY (\`id\`),
        KEY \`idx_badges_provider\` (\`provider_id\`),
        CONSTRAINT \`fk_badge_provider\`    FOREIGN KEY (\`provider_id\`) REFERENCES \`provider_profiles\`(\`id\`) ON DELETE CASCADE,
        CONSTRAINT \`fk_badge_granted_by\`  FOREIGN KEY (\`granted_by\`)  REFERENCES \`users\`(\`id\`)             ON DELETE SET NULL
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS \`provider_badges\``);
    await queryRunner.query(`DROP TABLE IF EXISTS \`verifications\``);
    await queryRunner.query(`DROP TABLE IF EXISTS \`service_addons\``);
    await queryRunner.query(`DROP TABLE IF EXISTS \`service_packages\``);
    await queryRunner.query(`DROP TABLE IF EXISTS \`service_travel_bands\``);
    await queryRunner.query(`DROP TABLE IF EXISTS \`service_media\``);
    await queryRunner.query(`DROP TABLE IF EXISTS \`services\``);
    await queryRunner.query(`DROP TABLE IF EXISTS \`schedule_exceptions\``);
    await queryRunner.query(`DROP TABLE IF EXISTS \`provider_working_hours\``);
    await queryRunner.query(`DROP TABLE IF EXISTS \`service_areas\``);
    await queryRunner.query(`DROP TABLE IF EXISTS \`provider_skills\``);
    await queryRunner.query(`DROP TABLE IF EXISTS \`provider_profiles\``);
    await queryRunner.query(`DROP TABLE IF EXISTS \`categories\``);
    await queryRunner.query(`DROP TABLE IF EXISTS \`company_members\``);
  }
}
