import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Migration 0017 — conversation mute
 *
 * API-CONTRACT §10.9 exposes per-participant mute, but
 * `conversation_participants` (0010) has no mute column. This adds it.
 *
 * Depends on: 0010 (conversation_participants)
 */
export class ConversationMute20260101000017 implements MigrationInterface {
  public name = 'ConversationMute20260101000017';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE \`conversation_participants\`
        ADD COLUMN \`muted_until\` DATETIME(3) NULL AFTER \`last_read_at\`
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      'ALTER TABLE `conversation_participants` DROP COLUMN `muted_until`',
    );
  }
}
