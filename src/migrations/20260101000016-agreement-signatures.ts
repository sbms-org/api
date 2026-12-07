import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Migration 0016 — agreement signatures
 *
 * FR 60 requires an agreement to become active when both parties sign, but
 * 0008 stored only a status. This adds per-party signature timestamps and a
 * `pending_signature` status so an agreement is not executable before both
 * parties sign.
 *
 * Depends on: 0008 (agreements)
 */
export class AgreementSignatures20260101000016 implements MigrationInterface {
  public name = 'AgreementSignatures20260101000016';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // Split for TiDB: a later AFTER cannot reference a column added in the
    // same ALTER statement.
    await queryRunner.query(
      'ALTER TABLE `agreements` ADD COLUMN `poster_signed_at` DATETIME(3) NULL AFTER `status`',
    );
    await queryRunner.query(
      'ALTER TABLE `agreements` ADD COLUMN `applicant_signed_at` DATETIME(3) NULL AFTER `poster_signed_at`',
    );
    await queryRunner.query(
      `ALTER TABLE \`agreements\`
         ADD COLUMN \`updated_at\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
           ON UPDATE CURRENT_TIMESTAMP(3) AFTER \`created_at\``,
    );
    await queryRunner.query('ALTER TABLE `agreements` DROP CHECK `chk_agr_status`');
    await queryRunner.query(`
      ALTER TABLE \`agreements\`
        ADD CONSTRAINT \`chk_agr_status\`
        CHECK (\`status\` IN ('pending_signature','active','completed','disputed','cancelled'))
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `UPDATE \`agreements\` SET \`status\` = 'active' WHERE \`status\` = 'pending_signature'`,
    );
    await queryRunner.query('ALTER TABLE `agreements` DROP CHECK `chk_agr_status`');
    await queryRunner.query(`
      ALTER TABLE \`agreements\`
        ADD CONSTRAINT \`chk_agr_status\`
        CHECK (\`status\` IN ('active','completed','disputed','cancelled'))
    `);
    await queryRunner.query(
      'ALTER TABLE `agreements` DROP COLUMN `updated_at`, DROP COLUMN `applicant_signed_at`, DROP COLUMN `poster_signed_at`',
    );
  }
}
