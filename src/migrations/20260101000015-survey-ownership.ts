import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Migration 0015 — survey ownership
 *
 * Implementation correction found while building surveys (FR 62):
 * `SCHEMA.md` §13.10 gives a survey a creator, a title and a
 * draft/active/closed lifecycle, but 0011 created a trigger-only shape.
 *
 * This migration is additive: it adds `created_by`, `title` and `updated_at`
 * and widens the status check so both trigger surveys
 * (pending/completed/skipped) and custom surveys (draft/active/closed) are
 * representable. Existing columns keep their meaning.
 *
 * Depends on: 0011 (surveys), 0001 (users)
 */
export class SurveyOwnership20260101000015 implements MigrationInterface {
  public name = 'SurveyOwnership20260101000015';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // TiDB does not resolve a column added earlier in the same ALTER when a
    // later clause references it via AFTER, so add the columns separately.
    await queryRunner.query(
      `ALTER TABLE \`surveys\`
         ADD COLUMN \`created_by\` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL AFTER \`id\``,
    );
    await queryRunner.query(
      'ALTER TABLE `surveys` ADD COLUMN `title` VARCHAR(150) NULL AFTER `created_by`',
    );
    await queryRunner.query(
      `ALTER TABLE \`surveys\`
         ADD COLUMN \`updated_at\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
           ON UPDATE CURRENT_TIMESTAMP(3) AFTER \`created_at\``,
    );
    await queryRunner.query(
      'ALTER TABLE `surveys` ADD KEY `idx_surveys_creator` (`created_by`, `created_at`)',
    );
    await queryRunner.query(`
      ALTER TABLE \`surveys\`
        ADD CONSTRAINT \`fk_survey_creator\`
          FOREIGN KEY (\`created_by\`) REFERENCES \`users\`(\`id\`) ON DELETE SET NULL
    `);
    await queryRunner.query('ALTER TABLE `surveys` DROP CHECK `chk_survey_status`');
    await queryRunner.query(`
      ALTER TABLE \`surveys\`
        ADD CONSTRAINT \`chk_survey_status\`
        CHECK (\`status\` IN ('pending','completed','skipped','draft','active','closed'))
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `UPDATE \`surveys\` SET \`status\` =
         CASE \`status\`
           WHEN 'draft'  THEN 'pending'
           WHEN 'active' THEN 'pending'
           WHEN 'closed' THEN 'completed'
           ELSE \`status\`
         END`,
    );
    await queryRunner.query('ALTER TABLE `surveys` DROP CHECK `chk_survey_status`');
    await queryRunner.query(`
      ALTER TABLE \`surveys\`
        ADD CONSTRAINT \`chk_survey_status\`
        CHECK (\`status\` IN ('pending','completed','skipped'))
    `);
    await queryRunner.query('ALTER TABLE `surveys` DROP FOREIGN KEY `fk_survey_creator`');
    await queryRunner.query('ALTER TABLE `surveys` DROP KEY `idx_surveys_creator`');
    await queryRunner.query(
      'ALTER TABLE `surveys` DROP COLUMN `updated_at`, DROP COLUMN `title`, DROP COLUMN `created_by`',
    );
  }
}
