import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Migration 0019 — booking engagement
 *
 * Adds the storage the API contract needs for the check-in, live-location and
 * meeting-mode flows that 0004 could not express:
 *   - `bookings.version` for optimistic concurrency on reschedule/cancel.
 *   - `check_ins.code` widened from 10 to 128 characters so it can hold a
 *     SHA-256 hex digest rather than a plaintext one-time code.
 *   - `check_in_codes` stores the hashed one-time arrive/finish codes, their
 *     expiry and single use.
 *   - `booking_mode_proposals` records a proposed change of meeting mode and
 *     the two-party acceptance required by FR 26.
 *
 * Depends on: 0004 (bookings, check_ins, meeting_places)
 */
export class BookingEngagement20260101000019 implements MigrationInterface {
  public name = 'BookingEngagement20260101000019';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      'ALTER TABLE `bookings` ADD COLUMN `version` INT UNSIGNED NOT NULL DEFAULT 0 AFTER `updated_at`',
    );

    await queryRunner.query(
      'ALTER TABLE `check_ins` MODIFY COLUMN `code` VARCHAR(128) NULL',
    );

    await queryRunner.query(`
      CREATE TABLE \`check_in_codes\` (
        \`id\`          CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`booking_id\`  CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`type\`        VARCHAR(16)  NOT NULL,
        \`code_hash\`   CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`expires_at\`  DATETIME(3)  NOT NULL,
        \`used_at\`     DATETIME(3)  NULL,
        \`created_by\`  CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`created_at\`  DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        PRIMARY KEY (\`id\`),
        KEY \`idx_cic_booking\` (\`booking_id\`, \`type\`, \`used_at\`),
        CONSTRAINT \`chk_cic_type\` CHECK (\`type\` IN ('arrive','finish')),
        CONSTRAINT \`fk_cic_booking\` FOREIGN KEY (\`booking_id\`) REFERENCES \`bookings\`(\`id\`) ON DELETE CASCADE,
        CONSTRAINT \`fk_cic_creator\` FOREIGN KEY (\`created_by\`) REFERENCES \`users\`(\`id\`) ON DELETE RESTRICT
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
    `);

    await queryRunner.query(`
      CREATE TABLE \`booking_mode_proposals\` (
        \`id\`                        CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`booking_id\`                CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`proposed_by\`               CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`from_mode\`                 VARCHAR(16)  NOT NULL,
        \`to_mode\`                   VARCHAR(16)  NOT NULL,
        \`reason\`                    VARCHAR(500) NOT NULL,
        \`meeting_place_id\`          CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
        \`lat\`                       DECIMAL(10,7) NULL,
        \`lng\`                       DECIMAL(10,7) NULL,
        \`address_text\`              VARCHAR(255) NULL,
        \`status\`                    VARCHAR(12)  NOT NULL DEFAULT 'pending',
        \`proposer_accepted_at\`      DATETIME(3)  NULL,
        \`counterparty_accepted_at\`  DATETIME(3)  NULL,
        \`responded_at\`              DATETIME(3)  NULL,
        \`created_at\`                DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        PRIMARY KEY (\`id\`),
        KEY \`idx_bmp_booking\` (\`booking_id\`, \`status\`),
        CONSTRAINT \`chk_bmp_status\` CHECK (\`status\` IN ('pending','accepted','rejected','expired','withdrawn')),
        CONSTRAINT \`chk_bmp_mode\` CHECK (\`to_mode\` IN ('provider_comes','client_goes','third_location','in_person','home_visit')),
        CONSTRAINT \`fk_bmp_booking\` FOREIGN KEY (\`booking_id\`) REFERENCES \`bookings\`(\`id\`) ON DELETE CASCADE,
        CONSTRAINT \`fk_bmp_proposer\` FOREIGN KEY (\`proposed_by\`) REFERENCES \`users\`(\`id\`) ON DELETE RESTRICT,
        CONSTRAINT \`fk_bmp_place\` FOREIGN KEY (\`meeting_place_id\`) REFERENCES \`meeting_places\`(\`id\`) ON DELETE SET NULL
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE IF EXISTS `booking_mode_proposals`');
    await queryRunner.query('DROP TABLE IF EXISTS `check_in_codes`');
    await queryRunner.query(
      'UPDATE `check_ins` SET `code` = LEFT(`code`, 10) WHERE `code` IS NOT NULL',
    );
    await queryRunner.query(
      'ALTER TABLE `check_ins` MODIFY COLUMN `code` VARCHAR(10) NULL',
    );
    await queryRunner.query('ALTER TABLE `bookings` DROP COLUMN `version`');
  }
}
