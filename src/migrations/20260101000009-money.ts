import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Migration 0009 — money
 *
 * Tables: fee_rules, payments, payment_webhook_events, invoices, payouts,
 *         ledger_entries
 *
 * ledger_entries is APPEND-ONLY (triggers in 0012).
 * All money columns are BIGINT minor units (ETB cents). No DECIMAL/DOUBLE money.
 *
 * Depends on: 0001 (users), 0004 (bookings)
 */
export class Money20260101000009 implements MigrationInterface {
  public name = 'Money20260101000009';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // -----------------------------------------------------------------------
    // 1. fee_rules
    // -----------------------------------------------------------------------
    await queryRunner.query(`
      CREATE TABLE \`fee_rules\` (
        \`id\`                       CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`name\`                     VARCHAR(100) NOT NULL DEFAULT 'default',
        \`scope_type\`               VARCHAR(10)  NOT NULL DEFAULT 'global',
        \`scope_id\`                 CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
        \`platform_fee_bps\`         INT          NOT NULL DEFAULT 0,
        \`platform_rate_bps\`        INT          NULL COMMENT 'alias',
        \`provider_rate_bps\`        INT          NOT NULL DEFAULT 10000,
        \`broker_rate_bps\`          INT          NOT NULL DEFAULT 0,
        \`cancellation_window_hours\` INT          NOT NULL DEFAULT 24,
        \`no_show_grace_min\`        INT          NOT NULL DEFAULT 15,
        \`cash_record_window_hours\` INT          NOT NULL DEFAULT 12,
        \`is_active\`                TINYINT(1)   NOT NULL DEFAULT 0,
        \`effective_from\`           DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        \`created_at\`               DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        PRIMARY KEY (\`id\`),
        CONSTRAINT \`chk_fr_scope_type\`    CHECK (\`scope_type\`        IN ('global','category','provider')),
        CONSTRAINT \`chk_fr_platform_fee\`  CHECK (\`platform_fee_bps\`  BETWEEN 0 AND 10000),
        CONSTRAINT \`chk_fr_provider_rate\` CHECK (\`provider_rate_bps\` BETWEEN 0 AND 10000),
        CONSTRAINT \`chk_fr_broker_rate\`   CHECK (\`broker_rate_bps\`   BETWEEN 0 AND 10000)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
    `);

    // -----------------------------------------------------------------------
    // 2. payments
    // -----------------------------------------------------------------------
    await queryRunner.query(`
      CREATE TABLE \`payments\` (
        \`id\`                CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`booking_id\`        CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`payer_id\`          CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`amount_minor\`      BIGINT       NOT NULL,
        \`refunded_minor\`    BIGINT       NOT NULL DEFAULT 0,
        \`currency\`          CHAR(3)      NOT NULL DEFAULT 'ETB',
        \`method\`            VARCHAR(50)  NOT NULL DEFAULT 'cash',
        \`status\`            VARCHAR(16)  NOT NULL DEFAULT 'pending',
        \`gateway_ref\`       VARCHAR(255) NULL,
        \`provider_ref\`      VARCHAR(255) NULL,
        \`idempotency_key\`   VARCHAR(255) NOT NULL,
        \`completed_at\`      DATETIME(3)  NULL,
        \`created_at\`        DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        \`updated_at\`        DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
        PRIMARY KEY (\`id\`),
        UNIQUE KEY \`uq_payment_idempotency\` (\`booking_id\`, \`idempotency_key\`),
        UNIQUE KEY \`uq_payment_gateway_ref\` (\`gateway_ref\`),
        KEY \`idx_payments_booking\` (\`booking_id\`),
        CONSTRAINT \`chk_pay_amount\`   CHECK (\`amount_minor\`   > 0),
        CONSTRAINT \`chk_pay_refunded\` CHECK (\`refunded_minor\` <= \`amount_minor\`),
        CONSTRAINT \`chk_pay_status\`   CHECK (\`status\` IN ('pending','processing','completed','failed','refunded','partial_refund')),
        CONSTRAINT \`fk_pay_booking\` FOREIGN KEY (\`booking_id\`) REFERENCES \`bookings\`(\`id\`) ON DELETE RESTRICT,
        CONSTRAINT \`fk_pay_payer\`   FOREIGN KEY (\`payer_id\`)   REFERENCES \`users\`(\`id\`)   ON DELETE RESTRICT
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
    `);

    // -----------------------------------------------------------------------
    // 3. payment_webhook_events
    // -----------------------------------------------------------------------
    await queryRunner.query(`
      CREATE TABLE \`payment_webhook_events\` (
        \`id\`           CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`provider\`     VARCHAR(50)  NOT NULL,
        \`event_type\`   VARCHAR(100) NOT NULL,
        \`payload\`      JSON         NOT NULL,
        \`processed_at\` DATETIME(3)  NULL,
        \`created_at\`   DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        PRIMARY KEY (\`id\`),
        KEY \`idx_pwh_provider\` (\`provider\`, \`event_type\`, \`created_at\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
    `);

    // -----------------------------------------------------------------------
    // 4. invoices
    // -----------------------------------------------------------------------
    await queryRunner.query(`
      CREATE TABLE \`invoices\` (
        \`id\`             CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`booking_id\`     CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`payment_id\`     CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
        \`invoice_number\` VARCHAR(50)  NOT NULL,
        \`issued_to\`      CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`issued_by\`      CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`subtotal_minor\` BIGINT       NOT NULL DEFAULT 0,
        \`fee_minor\`      BIGINT       NOT NULL DEFAULT 0,
        \`tax_minor\`      BIGINT       NOT NULL DEFAULT 0,
        \`total_minor\`    BIGINT       NOT NULL DEFAULT 0,
        \`currency\`       CHAR(3)      NOT NULL DEFAULT 'ETB',
        \`status\`         VARCHAR(10)  NOT NULL DEFAULT 'draft',
        \`issued_at\`      DATETIME(3)  NULL,
        \`due_at\`         DATETIME(3)  NULL,
        \`created_at\`     DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        PRIMARY KEY (\`id\`),
        UNIQUE KEY \`uq_invoice_number\` (\`invoice_number\`),
        CONSTRAINT \`chk_inv_status\` CHECK (\`status\` IN ('draft','issued','paid','cancelled')),
        CONSTRAINT \`fk_inv_booking\`   FOREIGN KEY (\`booking_id\`) REFERENCES \`bookings\`(\`id\`)  ON DELETE RESTRICT,
        CONSTRAINT \`fk_inv_payment\`   FOREIGN KEY (\`payment_id\`) REFERENCES \`payments\`(\`id\`)  ON DELETE SET NULL,
        CONSTRAINT \`fk_inv_issued_to\` FOREIGN KEY (\`issued_to\`)  REFERENCES \`users\`(\`id\`)     ON DELETE RESTRICT,
        CONSTRAINT \`fk_inv_issued_by\` FOREIGN KEY (\`issued_by\`)  REFERENCES \`users\`(\`id\`)     ON DELETE RESTRICT
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
    `);

    // -----------------------------------------------------------------------
    // 5. payouts  (must precede ledger_entries)
    // -----------------------------------------------------------------------
    await queryRunner.query(`
      CREATE TABLE \`payouts\` (
        \`id\`                CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`provider_user_id\`  CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`amount_minor\`      BIGINT       NOT NULL,
        \`currency\`          CHAR(3)      NOT NULL DEFAULT 'ETB',
        \`status\`            VARCHAR(12)  NOT NULL DEFAULT 'pending',
        \`requested_at\`      DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        \`processed_at\`      DATETIME(3)  NULL,
        \`processed_by\`      CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
        \`reference\`         VARCHAR(255) NULL,
        \`created_at\`        DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        PRIMARY KEY (\`id\`),
        KEY \`idx_payouts_provider\` (\`provider_user_id\`, \`status\`),
        CONSTRAINT \`chk_payout_status\` CHECK (\`status\` IN ('pending','approved','processing','completed','failed')),
        CONSTRAINT \`fk_po_provider\`     FOREIGN KEY (\`provider_user_id\`) REFERENCES \`users\`(\`id\`) ON DELETE RESTRICT,
        CONSTRAINT \`fk_po_processed_by\` FOREIGN KEY (\`processed_by\`)     REFERENCES \`users\`(\`id\`) ON DELETE SET NULL
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
    `);

    // -----------------------------------------------------------------------
    // 6. ledger_entries  — APPEND-ONLY
    // -----------------------------------------------------------------------
    await queryRunner.query(`
      CREATE TABLE \`ledger_entries\` (
        \`id\`                   CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`entry_key\`            VARCHAR(255) NOT NULL,
        \`type\`                 VARCHAR(50)  NOT NULL,
        \`reference_id\`         CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`reference_type\`       VARCHAR(50)  NOT NULL,
        \`party_id\`             CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`amount_minor\`         BIGINT       NOT NULL,
        \`direction\`            VARCHAR(6)   NOT NULL,
        \`balance_after_minor\`  BIGINT       NOT NULL DEFAULT 0,
        \`currency\`             CHAR(3)      NOT NULL DEFAULT 'ETB',
        \`description\`         VARCHAR(500) NULL,
        \`occurred_at\`          DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        PRIMARY KEY (\`id\`),
        UNIQUE KEY \`uq_ledger_entry_key\` (\`entry_key\`),
        KEY \`idx_le_party\` (\`party_id\`, \`occurred_at\`),
        KEY \`idx_le_reference\` (\`reference_type\`, \`reference_id\`),
        CONSTRAINT \`chk_le_direction\` CHECK (\`direction\` IN ('credit','debit')),
        CONSTRAINT \`fk_le_party\` FOREIGN KEY (\`party_id\`) REFERENCES \`users\`(\`id\`) ON DELETE RESTRICT
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS \`ledger_entries\``);
    await queryRunner.query(`DROP TABLE IF EXISTS \`payouts\``);
    await queryRunner.query(`DROP TABLE IF EXISTS \`invoices\``);
    await queryRunner.query(`DROP TABLE IF EXISTS \`payment_webhook_events\``);
    await queryRunner.query(`DROP TABLE IF EXISTS \`payments\``);
    await queryRunner.query(`DROP TABLE IF EXISTS \`fee_rules\``);
  }
}
