import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Migration 0012 — append_only_guards
 *
 * Creates BEFORE UPDATE and BEFORE DELETE triggers on the five append-only tables:
 *   - consent_records
 *   - booking_status_history
 *   - ledger_entries
 *   - activity_events
 *   - moderation_actions
 *
 * Each trigger raises SQLSTATE '45000' (application-defined error).
 *
 * This migration creates no tables — only triggers.
 *
 * Depends on: 0005 (consent_records, moderation_actions),
 *             0004 (booking_status_history), 0009 (ledger_entries),
 *             0011 (activity_events)
 */
export class AppendOnlyGuards20260101000012 implements MigrationInterface {
  public name = 'AppendOnlyGuards20260101000012';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // --- consent_records ---
    await queryRunner.query(`
      CREATE TRIGGER \`trg_consent_records_no_update\`
      BEFORE UPDATE ON \`consent_records\`
      FOR EACH ROW
        SIGNAL SQLSTATE '45000'
          SET MESSAGE_TEXT = 'consent_records rows are append-only: use a new row with supersedes_id'
    `);
    await queryRunner.query(`
      CREATE TRIGGER \`trg_consent_records_no_delete\`
      BEFORE DELETE ON \`consent_records\`
      FOR EACH ROW
        SIGNAL SQLSTATE '45000'
          SET MESSAGE_TEXT = 'consent_records rows are append-only'
    `);

    // --- booking_status_history ---
    await queryRunner.query(`
      CREATE TRIGGER \`trg_booking_status_history_no_update\`
      BEFORE UPDATE ON \`booking_status_history\`
      FOR EACH ROW
        SIGNAL SQLSTATE '45000'
          SET MESSAGE_TEXT = 'booking_status_history rows are append-only'
    `);
    await queryRunner.query(`
      CREATE TRIGGER \`trg_booking_status_history_no_delete\`
      BEFORE DELETE ON \`booking_status_history\`
      FOR EACH ROW
        SIGNAL SQLSTATE '45000'
          SET MESSAGE_TEXT = 'booking_status_history rows are append-only'
    `);

    // --- ledger_entries ---
    await queryRunner.query(`
      CREATE TRIGGER \`trg_ledger_entries_no_update\`
      BEFORE UPDATE ON \`ledger_entries\`
      FOR EACH ROW
        SIGNAL SQLSTATE '45000'
          SET MESSAGE_TEXT = 'ledger_entries rows are append-only'
    `);
    await queryRunner.query(`
      CREATE TRIGGER \`trg_ledger_entries_no_delete\`
      BEFORE DELETE ON \`ledger_entries\`
      FOR EACH ROW
        SIGNAL SQLSTATE '45000'
          SET MESSAGE_TEXT = 'ledger_entries rows are append-only'
    `);

    // --- activity_events ---
    await queryRunner.query(`
      CREATE TRIGGER \`trg_activity_events_no_update\`
      BEFORE UPDATE ON \`activity_events\`
      FOR EACH ROW
        SIGNAL SQLSTATE '45000'
          SET MESSAGE_TEXT = 'activity_events rows are append-only'
    `);
    await queryRunner.query(`
      CREATE TRIGGER \`trg_activity_events_no_delete\`
      BEFORE DELETE ON \`activity_events\`
      FOR EACH ROW
        SIGNAL SQLSTATE '45000'
          SET MESSAGE_TEXT = 'activity_events rows are append-only'
    `);

    // --- moderation_actions ---
    await queryRunner.query(`
      CREATE TRIGGER \`trg_moderation_actions_no_update\`
      BEFORE UPDATE ON \`moderation_actions\`
      FOR EACH ROW
        SIGNAL SQLSTATE '45000'
          SET MESSAGE_TEXT = 'moderation_actions rows are append-only'
    `);
    await queryRunner.query(`
      CREATE TRIGGER \`trg_moderation_actions_no_delete\`
      BEFORE DELETE ON \`moderation_actions\`
      FOR EACH ROW
        SIGNAL SQLSTATE '45000'
          SET MESSAGE_TEXT = 'moderation_actions rows are append-only'
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TRIGGER IF EXISTS \`trg_moderation_actions_no_delete\``);
    await queryRunner.query(`DROP TRIGGER IF EXISTS \`trg_moderation_actions_no_update\``);
    await queryRunner.query(`DROP TRIGGER IF EXISTS \`trg_activity_events_no_delete\``);
    await queryRunner.query(`DROP TRIGGER IF EXISTS \`trg_activity_events_no_update\``);
    await queryRunner.query(`DROP TRIGGER IF EXISTS \`trg_ledger_entries_no_delete\``);
    await queryRunner.query(`DROP TRIGGER IF EXISTS \`trg_ledger_entries_no_update\``);
    await queryRunner.query(`DROP TRIGGER IF EXISTS \`trg_booking_status_history_no_delete\``);
    await queryRunner.query(`DROP TRIGGER IF EXISTS \`trg_booking_status_history_no_update\``);
    await queryRunner.query(`DROP TRIGGER IF EXISTS \`trg_consent_records_no_delete\``);
    await queryRunner.query(`DROP TRIGGER IF EXISTS \`trg_consent_records_no_update\``);
  }
}
