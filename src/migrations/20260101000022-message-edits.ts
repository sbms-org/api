import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Migration 0022 — message edits
 *
 * Chat messages can be edited by their sender. A nullable `edited_at` marks
 * the revision so clients can show an "edited" hint without losing the
 * original `created_at` ordering used for pagination.
 */

export class MessageEdits20260101000022 implements MigrationInterface {
  public name = 'MessageEdits20260101000022';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      'ALTER TABLE `messages` ADD COLUMN `edited_at` DATETIME(3) NULL AFTER `media_type`',
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      'ALTER TABLE `messages` DROP COLUMN `edited_at`',
    );
  }
}
