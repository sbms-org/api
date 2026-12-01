import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Migration 0003 — places_discovery
 *
 * Tables: saved_places, meeting_places, provider_follows
 *
 * Geospatial note: coordinates use indexed latitude/longitude columns for
 * MySQL-compatible managed engines without spatial-type support.
 * Depends on: 0001 (users), 0002 (provider_profiles)
 */
export class PlacesDiscovery20260101000003 implements MigrationInterface {
  public name = 'PlacesDiscovery20260101000003';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // -----------------------------------------------------------------------
    // 1. saved_places
    // -----------------------------------------------------------------------
    await queryRunner.query(`
      CREATE TABLE \`saved_places\` (
        \`id\`           CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`user_id\`      CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`label\`        VARCHAR(100) NOT NULL DEFAULT '',
        \`address\`      VARCHAR(500) NULL,
        \`address_text\` VARCHAR(255) NULL,
        \`landmark\`     VARCHAR(200) NULL,
        \`lat\`          DECIMAL(10,7) NOT NULL DEFAULT 0,
        \`lng\`          DECIMAL(10,7) NOT NULL DEFAULT 0,
        \`is_default\`   TINYINT(1)   NOT NULL DEFAULT 0,
        \`created_at\`   DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        \`updated_at\`   DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
        \`deleted_at\`   DATETIME(3)  NULL,
        PRIMARY KEY (\`id\`),
        KEY \`idx_saved_user\` (\`user_id\`, \`deleted_at\`),
        KEY \`idx_saved_geo\` (\`lat\`, \`lng\`),
        CONSTRAINT \`fk_sp_user\` FOREIGN KEY (\`user_id\`) REFERENCES \`users\`(\`id\`) ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
    `);

    // -----------------------------------------------------------------------
    // 2. meeting_places
    // -----------------------------------------------------------------------
    await queryRunner.query(`
      CREATE TABLE \`meeting_places\` (
        \`id\`               CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`name\`             VARCHAR(150) NOT NULL DEFAULT '',
        \`name_en\`          VARCHAR(255) NULL,
        \`name_am\`          VARCHAR(255) NULL,
        \`type\`             VARCHAR(50)  NOT NULL DEFAULT 'other',
        \`category\`         VARCHAR(40)  NOT NULL DEFAULT 'other',
        \`lat\`              DECIMAL(10,7) NOT NULL DEFAULT 0,
        \`lng\`              DECIMAL(10,7) NOT NULL DEFAULT 0,
        \`city\`             VARCHAR(100)  NULL,
        \`address_text\`     VARCHAR(255)  NULL,
        \`safety_notes\`     TEXT          NULL,
        \`is_verified_safe\` TINYINT(1)    NOT NULL DEFAULT 0,
        \`is_active\`        TINYINT(1)    NOT NULL DEFAULT 1,
        \`active\`           TINYINT(1)    NOT NULL DEFAULT 1,
        \`created_at\`       DATETIME(3)   NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        \`updated_at\`       DATETIME(3)   NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
        PRIMARY KEY (\`id\`),
        KEY \`idx_meeting_active\` (\`is_active\`, \`category\`),
        KEY \`idx_meeting_geo\` (\`lat\`, \`lng\`),
        CONSTRAINT \`chk_meeting_category\` CHECK (\`category\` IN ('cafe','market','mall','landmark','public_space','other'))
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
    `);

    // -----------------------------------------------------------------------
    // 3. provider_follows  (composite PK)
    // -----------------------------------------------------------------------
    await queryRunner.query(`
      CREATE TABLE \`provider_follows\` (
        \`follower_id\`  CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`user_id\`      CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL COMMENT 'alias for follower_id',
        \`provider_id\`  CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`is_favorite\`  TINYINT(1)   NOT NULL DEFAULT 0,
        \`created_at\`   DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        PRIMARY KEY (\`follower_id\`, \`provider_id\`),
        KEY \`idx_follows_provider\` (\`provider_id\`, \`is_favorite\`),
        CONSTRAINT \`fk_pf_follower\`  FOREIGN KEY (\`follower_id\`) REFERENCES \`users\`(\`id\`)             ON DELETE CASCADE,
        CONSTRAINT \`fk_pf_provider\`  FOREIGN KEY (\`provider_id\`) REFERENCES \`provider_profiles\`(\`id\`) ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS \`provider_follows\``);
    await queryRunner.query(`DROP TABLE IF EXISTS \`meeting_places\``);
    await queryRunner.query(`DROP TABLE IF EXISTS \`saved_places\``);
  }
}
