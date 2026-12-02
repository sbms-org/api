import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Migration 0018 — payout statuses
 *
 * API-CONTRACT §10.8 exposes cancel and reject outcomes, but 0009's
 * `chk_payout_status` only allowed pending/approved/processing/completed/failed.
 * This widens the check to carry the real lifecycle.
 *
 * Depends on: 0009 (payouts)
 */
export class PayoutStatuses20260101000018 implements MigrationInterface {
  public name = 'PayoutStatuses20260101000018';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('ALTER TABLE `payouts` DROP CHECK `chk_payout_status`');
    await queryRunner.query(`
      ALTER TABLE \`payouts\`
        ADD CONSTRAINT \`chk_payout_status\`
        CHECK (\`status\` IN ('pending','approved','processing','completed','failed','cancelled','rejected'))
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `UPDATE \`payouts\` SET \`status\` = 'failed'
       WHERE \`status\` IN ('cancelled','rejected')`,
    );
    await queryRunner.query('ALTER TABLE `payouts` DROP CHECK `chk_payout_status`');
    await queryRunner.query(`
      ALTER TABLE \`payouts\`
        ADD CONSTRAINT \`chk_payout_status\`
        CHECK (\`status\` IN ('pending','approved','processing','completed','failed'))
    `);
  }
}
