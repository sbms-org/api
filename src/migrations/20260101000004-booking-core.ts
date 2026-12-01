import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Migration 0004 — booking_core
 *
 * Tables: scheduling_locks, bookings (without circular FKs), booking_offers,
 *         booking_status_history, third_location_proposals, recurring_bookings,
 *         waiting_list_entries, availability_slots, check_ins, location_shares
 *
 * Circular FK resolutions:
 *   - bookings.offer_id → booking_offers: FK added in migration 0008
 *   - bookings.source_post_id → work_posts: FK added in migration 0005
 *   - bookings.broker_request_id → broker_requests: FK added in migration 0008
 *
 * Depends on: 0001 (users, companies), 0002 (provider_profiles, services, meeting_places)
 */
export class BookingCore20260101000004 implements MigrationInterface {
  public name = 'BookingCore20260101000004';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // -----------------------------------------------------------------------
    // 1. scheduling_locks  — per-person mutex
    // -----------------------------------------------------------------------
    await queryRunner.query(`
      CREATE TABLE \`scheduling_locks\` (
        \`resource_id\`    CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`resource_type\`  VARCHAR(10)  NOT NULL DEFAULT 'provider',
        \`updated_at\`     DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
        PRIMARY KEY (\`resource_id\`),
        CONSTRAINT \`chk_sl_type\` CHECK (\`resource_type\` IN ('provider','staff')),
        CONSTRAINT \`fk_sl_user\`  FOREIGN KEY (\`resource_id\`) REFERENCES \`users\`(\`id\`) ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
    `);

    // -----------------------------------------------------------------------
    // 2. bookings  (without offer_id FK and without source_post_id FK — added later)
    // -----------------------------------------------------------------------
    await queryRunner.query(`
      CREATE TABLE \`bookings\` (
        \`id\`                       CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`client_id\`                CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`provider_id\`              CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`provider_user_id\`         CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`scheduling_resource_id\`   CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`company_id\`               CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
        \`assigned_staff_id\`        CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
        \`broker_id\`                CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
        \`service_id\`               CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`offer_id\`                 CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
        \`source_post_id\`           CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
        \`broker_request_id\`        CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
        \`meeting_place_id\`         CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
        \`mode\`                     VARCHAR(16)  NOT NULL DEFAULT 'provider_comes',
        \`is_remote\`                TINYINT(1)   NOT NULL DEFAULT 0,
        \`status\`                   VARCHAR(16)  NOT NULL DEFAULT 'requested',
        \`active_hold\`              TINYINT(1)   NOT NULL
                                     GENERATED ALWAYS AS (
                                       CASE WHEN \`status\` IN ('requested','offered','confirmed','on_the_way','arrived','in_progress','disputed')
                                       THEN 1 ELSE 0 END
                                     ) STORED,
        \`location\`                 POINT        NULL COMMENT 'SRID 4326 — null for remote',
        \`lat\`                      DECIMAL(10,7) NULL,
        \`lng\`                      DECIMAL(10,7) NULL,
        \`landmark\`                 VARCHAR(200) NULL,
        \`address_text\`             VARCHAR(255) NULL,
        \`starts_at\`                DATETIME(3)  NOT NULL,
        \`ends_at\`                  DATETIME(3)  NOT NULL,
        \`scheduled_start\`          DATETIME(3)  NULL COMMENT 'alias for starts_at',
        \`scheduled_end\`            DATETIME(3)  NULL COMMENT 'alias for ends_at',
        \`actual_start\`             DATETIME(3)  NULL,
        \`actual_end\`               DATETIME(3)  NULL,
        \`buffer_before_min\`        SMALLINT UNSIGNED NOT NULL DEFAULT 0,
        \`buffer_after_min\`         SMALLINT UNSIGNED NOT NULL DEFAULT 0,
        \`blocked_from\`             DATETIME(3)  NOT NULL,
        \`blocked_until\`            DATETIME(3)  NOT NULL,
        \`price_minor\`              BIGINT       NOT NULL DEFAULT 0,
        \`travel_fee_minor\`         BIGINT       NOT NULL DEFAULT 0,
        \`total_minor\`              BIGINT       NOT NULL GENERATED ALWAYS AS (\`price_minor\` + \`travel_fee_minor\`) STORED,
        \`currency\`                 CHAR(3)      NOT NULL DEFAULT 'ETB',
        \`platform_fee_minor\`       BIGINT       NULL,
        \`broker_commission_minor\`  BIGINT       NULL,
        \`provider_earning_minor\`   BIGINT       NULL,
        \`cancellation_fee_minor\`   BIGINT       NOT NULL DEFAULT 0,
        \`idempotency_key\`          VARCHAR(255) NULL,
        \`note\`                     TEXT         NULL,
        \`client_note\`              VARCHAR(1000) NULL,
        \`cancel_reason\`            TEXT         NULL,
        \`no_show_reason\`           TEXT         NULL,
        \`cancelled_by\`             CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
        \`cancelled_at\`             DATETIME(3)  NULL,
        \`completed_at\`             DATETIME(3)  NULL,
        \`settled_at\`               DATETIME(3)  NULL,
        \`client_rating\`            TINYINT      NULL,
        \`provider_rating\`          TINYINT      NULL,
        \`created_at\`               DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        \`updated_at\`               DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
        PRIMARY KEY (\`id\`),
        UNIQUE KEY \`uq_booking_idempotency\` (\`client_id\`, \`idempotency_key\`),
        KEY \`idx_bookings_overlap\` (\`scheduling_resource_id\`, \`active_hold\`, \`blocked_from\`, \`blocked_until\`),
        KEY \`idx_bookings_client\` (\`client_id\`, \`starts_at\`),
        KEY \`idx_bookings_provider\` (\`provider_id\`, \`starts_at\`),
        KEY \`idx_bookings_status\` (\`status\`, \`starts_at\`),
        KEY \`idx_bookings_source_post\` (\`source_post_id\`),
        KEY \`idx_bookings_broker\` (\`broker_id\`, \`created_at\`),
        KEY \`idx_bookings_lat_lng\` (\`lat\`, \`lng\`),
        CONSTRAINT \`chk_booking_mode\` CHECK (\`mode\` IN ('provider_comes','client_goes','third_location','in_person','home_visit')),
        CONSTRAINT \`chk_booking_status\` CHECK (\`status\` IN ('requested','offered','confirmed','on_the_way','arrived','in_progress','completed','settled','declined','expired','cancelled','no_show','disputed','pending','pending_payment')),
        CONSTRAINT \`chk_booking_dates\` CHECK (\`ends_at\` > \`starts_at\`),
        CONSTRAINT \`chk_booking_blocked\` CHECK (\`blocked_until\` > \`blocked_from\`),
        CONSTRAINT \`chk_client_rating\` CHECK (\`client_rating\`   IS NULL OR (\`client_rating\`   BETWEEN 1 AND 5)),
        CONSTRAINT \`chk_provider_rating\` CHECK (\`provider_rating\` IS NULL OR (\`provider_rating\` BETWEEN 1 AND 5)),
        CONSTRAINT \`fk_b_client\`           FOREIGN KEY (\`client_id\`)              REFERENCES \`users\`(\`id\`)             ON DELETE RESTRICT,
        CONSTRAINT \`fk_b_provider_profile\` FOREIGN KEY (\`provider_id\`)            REFERENCES \`provider_profiles\`(\`id\`) ON DELETE RESTRICT,
        CONSTRAINT \`fk_b_provider_user\`    FOREIGN KEY (\`provider_user_id\`)        REFERENCES \`users\`(\`id\`)             ON DELETE RESTRICT,
        CONSTRAINT \`fk_b_sched_resource\`   FOREIGN KEY (\`scheduling_resource_id\`)  REFERENCES \`users\`(\`id\`)             ON DELETE RESTRICT,
        CONSTRAINT \`fk_b_company\`          FOREIGN KEY (\`company_id\`)             REFERENCES \`companies\`(\`id\`)         ON DELETE SET NULL,
        CONSTRAINT \`fk_b_staff\`            FOREIGN KEY (\`assigned_staff_id\`)      REFERENCES \`users\`(\`id\`)             ON DELETE SET NULL,
        CONSTRAINT \`fk_b_broker\`           FOREIGN KEY (\`broker_id\`)             REFERENCES \`users\`(\`id\`)             ON DELETE SET NULL,
        CONSTRAINT \`fk_b_service\`          FOREIGN KEY (\`service_id\`)            REFERENCES \`services\`(\`id\`)          ON DELETE RESTRICT,
        CONSTRAINT \`fk_b_meeting_place\`    FOREIGN KEY (\`meeting_place_id\`)       REFERENCES \`meeting_places\`(\`id\`)    ON DELETE SET NULL,
        CONSTRAINT \`fk_b_cancelled_by\`     FOREIGN KEY (\`cancelled_by\`)           REFERENCES \`users\`(\`id\`)             ON DELETE SET NULL
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
    `);

    // -----------------------------------------------------------------------
    // 3. booking_offers  — created after bookings so FK can reference bookings
    // -----------------------------------------------------------------------
    await queryRunner.query(`
      CREATE TABLE \`booking_offers\` (
        \`id\`                   CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`booking_id\`           CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`created_by\`           CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`provider_user_id\`     CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL COMMENT 'alias for created_by',
        \`client_id\`            CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
        \`service_id\`           CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
        \`offer_type\`           VARCHAR(12)  NOT NULL DEFAULT 'provider_quote',
        \`amount_minor\`         BIGINT       NOT NULL DEFAULT 0,
        \`price_minor\`          BIGINT       NULL COMMENT 'alias',
        \`currency\`             CHAR(3)      NOT NULL DEFAULT 'ETB',
        \`terms\`                VARCHAR(1000) NULL,
        \`message\`              TEXT          NULL,
        \`price_visible_to_client\` TINYINT(1) NOT NULL DEFAULT 1,
        \`duration_minutes\`     INT           NULL,
        \`status\`               VARCHAR(12)   NOT NULL DEFAULT 'pending',
        \`expires_at\`           DATETIME(3)   NULL,
        \`responded_at\`         DATETIME(3)   NULL,
        \`created_at\`           DATETIME(3)   NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        \`updated_at\`           DATETIME(3)   NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
        PRIMARY KEY (\`id\`),
        KEY \`idx_offers_booking\` (\`booking_id\`, \`status\`),
        KEY \`idx_offers_creator\` (\`created_by\`, \`created_at\`),
        CONSTRAINT \`chk_offer_type\`   CHECK (\`offer_type\` IN ('provider_quote','broker_quote')),
        CONSTRAINT \`chk_offer_status\` CHECK (\`status\` IN ('pending','accepted','rejected','declined','expired','withdrawn')),
        CONSTRAINT \`fk_bo_booking\`  FOREIGN KEY (\`booking_id\`) REFERENCES \`bookings\`(\`id\`) ON DELETE CASCADE,
        CONSTRAINT \`fk_bo_creator\`  FOREIGN KEY (\`created_by\`) REFERENCES \`users\`(\`id\`)   ON DELETE RESTRICT
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
    `);

    // -----------------------------------------------------------------------
    // 4. booking_status_history  — APPEND-ONLY
    // -----------------------------------------------------------------------
    await queryRunner.query(`
      CREATE TABLE \`booking_status_history\` (
        \`id\`          CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`booking_id\`  CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`from_status\` VARCHAR(30) NULL,
        \`to_status\`   VARCHAR(30) NOT NULL,
        \`actor_id\`    CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
        \`reason\`      VARCHAR(500) NULL,
        \`metadata\`    JSON         NULL,
        \`occurred_at\` DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        PRIMARY KEY (\`id\`),
        KEY \`idx_bsh_booking\` (\`booking_id\`, \`occurred_at\`),
        CONSTRAINT \`fk_bsh_booking\` FOREIGN KEY (\`booking_id\`) REFERENCES \`bookings\`(\`id\`) ON DELETE CASCADE,
        CONSTRAINT \`fk_bsh_actor\`   FOREIGN KEY (\`actor_id\`)   REFERENCES \`users\`(\`id\`)   ON DELETE SET NULL
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
    `);

    // -----------------------------------------------------------------------
    // 5. third_location_proposals
    // -----------------------------------------------------------------------
    await queryRunner.query(`
      CREATE TABLE \`third_location_proposals\` (
        \`id\`              CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`booking_id\`      CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`round\`           TINYINT UNSIGNED NOT NULL DEFAULT 1,
        \`proposed_by\`     CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`meeting_place_id\` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
        \`point\`           POINT        NULL COMMENT 'SRID 4326',
        \`lat\`             DECIMAL(10,7) NULL,
        \`lng\`             DECIMAL(10,7) NULL,
        \`note\`            VARCHAR(500) NULL,
        \`address\`         VARCHAR(500) NULL,
        \`name\`            VARCHAR(255) NULL,
        \`status\`          VARCHAR(10)  NOT NULL DEFAULT 'pending',
        \`responded_by\`    CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
        \`responded_at\`    DATETIME(3)  NULL,
        \`created_at\`      DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        PRIMARY KEY (\`id\`),
        UNIQUE KEY \`uq_tlp_round\` (\`booking_id\`, \`round\`, \`proposed_by\`),
        KEY \`idx_tlp_booking\` (\`booking_id\`, \`status\`),
        CONSTRAINT \`chk_tlp_status\` CHECK (\`status\` IN ('proposed','pending','accepted','declined','rejected','superseded')),
        CONSTRAINT \`fk_tlp_booking\`       FOREIGN KEY (\`booking_id\`)      REFERENCES \`bookings\`(\`id\`)      ON DELETE CASCADE,
        CONSTRAINT \`fk_tlp_proposed_by\`   FOREIGN KEY (\`proposed_by\`)     REFERENCES \`users\`(\`id\`)         ON DELETE RESTRICT,
        CONSTRAINT \`fk_tlp_meeting_place\` FOREIGN KEY (\`meeting_place_id\`) REFERENCES \`meeting_places\`(\`id\`) ON DELETE SET NULL,
        CONSTRAINT \`fk_tlp_responded_by\`  FOREIGN KEY (\`responded_by\`)    REFERENCES \`users\`(\`id\`)         ON DELETE SET NULL
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
    `);

    // -----------------------------------------------------------------------
    // 6. recurring_bookings
    // -----------------------------------------------------------------------
    await queryRunner.query(`
      CREATE TABLE \`recurring_bookings\` (
        \`id\`                CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`parent_booking_id\` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`client_id\`         CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
        \`provider_id\`       CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
        \`service_id\`        CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
        \`rrule\`             VARCHAR(500) NOT NULL,
        \`starts_on\`         DATE         NULL,
        \`ends_on\`           DATE         NULL,
        \`next_run_at\`       DATETIME(3)  NULL,
        \`next_occurrence\`   DATETIME(3)  NULL COMMENT 'alias for next_run_at',
        \`status\`            VARCHAR(10)  NOT NULL DEFAULT 'active',
        \`is_active\`         TINYINT(1)   NOT NULL DEFAULT 1,
        \`created_at\`        DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        \`updated_at\`        DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
        PRIMARY KEY (\`id\`),
        KEY \`idx_recurring_status\` (\`status\`, \`next_run_at\`),
        CONSTRAINT \`chk_recur_status\` CHECK (\`status\` IN ('active','paused','cancelled','finished')),
        CONSTRAINT \`fk_rb_booking\` FOREIGN KEY (\`parent_booking_id\`) REFERENCES \`bookings\`(\`id\`) ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
    `);

    // -----------------------------------------------------------------------
    // 7. waiting_list_entries
    // -----------------------------------------------------------------------
    await queryRunner.query(`
      CREATE TABLE \`waiting_list_entries\` (
        \`id\`             CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`client_id\`      CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`provider_user_id\` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
        \`provider_id\`    CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
        \`service_id\`     CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`desired_from\`   DATETIME(3)  NOT NULL,
        \`desired_to\`     DATETIME(3)  NOT NULL,
        \`preferred_start\` DATETIME(3) NULL COMMENT 'alias',
        \`preferred_end\`  DATETIME(3)  NULL COMMENT 'alias',
        \`note\`           TEXT         NULL,
        \`status\`         VARCHAR(10)  NOT NULL DEFAULT 'waiting',
        \`notified_at\`    DATETIME(3)  NULL,
        \`created_at\`     DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        PRIMARY KEY (\`id\`),
        KEY \`idx_wl_service\` (\`service_id\`, \`status\`, \`desired_from\`),
        CONSTRAINT \`chk_wl_status\` CHECK (\`status\` IN ('waiting','offered','booked','notified','expired','cancelled')),
        CONSTRAINT \`fk_wl_client\`  FOREIGN KEY (\`client_id\`)  REFERENCES \`users\`(\`id\`)    ON DELETE CASCADE,
        CONSTRAINT \`fk_wl_service\` FOREIGN KEY (\`service_id\`) REFERENCES \`services\`(\`id\`) ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
    `);

    // -----------------------------------------------------------------------
    // 8. availability_slots
    // -----------------------------------------------------------------------
    await queryRunner.query(`
      CREATE TABLE \`availability_slots\` (
        \`id\`              CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`provider_id\`     CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`provider_user_id\` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL COMMENT 'alias',
        \`starts_at\`       DATETIME(3)  NOT NULL,
        \`ends_at\`         DATETIME(3)  NOT NULL,
        \`kind\`            VARCHAR(10)  NOT NULL DEFAULT 'open',
        \`is_blocked\`      TINYINT(1)   NOT NULL DEFAULT 0,
        \`reason\`          VARCHAR(255) NULL,
        \`booking_id\`      CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
        \`source\`          VARCHAR(16)  NOT NULL DEFAULT 'manual',
        \`created_at\`      DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        PRIMARY KEY (\`id\`),
        KEY \`idx_slots_provider\` (\`provider_id\`, \`kind\`, \`starts_at\`, \`ends_at\`),
        KEY \`idx_slots_booking\` (\`booking_id\`),
        CONSTRAINT \`chk_slot_kind\`   CHECK (\`kind\`   IN ('open','blocked','booked','travel')),
        CONSTRAINT \`chk_slot_source\` CHECK (\`source\` IN ('manual','booking','recurrence','external')),
        CONSTRAINT \`fk_as_provider\` FOREIGN KEY (\`provider_id\`) REFERENCES \`provider_profiles\`(\`id\`) ON DELETE CASCADE,
        CONSTRAINT \`fk_as_booking\`  FOREIGN KEY (\`booking_id\`)  REFERENCES \`bookings\`(\`id\`)          ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
    `);

    // -----------------------------------------------------------------------
    // 9. check_ins
    // -----------------------------------------------------------------------
    await queryRunner.query(`
      CREATE TABLE \`check_ins\` (
        \`id\`          CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`booking_id\`  CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`type\`        ENUM('check_in','check_out') NOT NULL DEFAULT 'check_in',
        \`actor_id\`    CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`code\`        VARCHAR(10) NULL,
        \`lat\`         DECIMAL(10,7) NULL,
        \`lng\`         DECIMAL(10,7) NULL,
        \`accuracy_m\`  DECIMAL(8,2) NULL,
        \`occurred_at\` DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        PRIMARY KEY (\`id\`),
        KEY \`idx_ci_booking\` (\`booking_id\`, \`occurred_at\`),
        CONSTRAINT \`fk_ci_booking\` FOREIGN KEY (\`booking_id\`) REFERENCES \`bookings\`(\`id\`) ON DELETE CASCADE,
        CONSTRAINT \`fk_ci_actor\`   FOREIGN KEY (\`actor_id\`)   REFERENCES \`users\`(\`id\`)   ON DELETE RESTRICT
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
    `);

    // -----------------------------------------------------------------------
    // 10. location_shares
    // -----------------------------------------------------------------------
    await queryRunner.query(`
      CREATE TABLE \`location_shares\` (
        \`id\`          CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`booking_id\`  CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`sharer_id\`   CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`lat\`         DECIMAL(10,7) NOT NULL,
        \`lng\`         DECIMAL(10,7) NOT NULL,
        \`accuracy_m\`  DECIMAL(8,2)  NULL,
        \`shared_at\`   DATETIME(3)   NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        PRIMARY KEY (\`id\`),
        KEY \`idx_ls_booking\` (\`booking_id\`, \`shared_at\`),
        CONSTRAINT \`fk_ls_booking\` FOREIGN KEY (\`booking_id\`) REFERENCES \`bookings\`(\`id\`) ON DELETE CASCADE,
        CONSTRAINT \`fk_ls_sharer\`  FOREIGN KEY (\`sharer_id\`)  REFERENCES \`users\`(\`id\`)   ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS \`location_shares\``);
    await queryRunner.query(`DROP TABLE IF EXISTS \`check_ins\``);
    await queryRunner.query(`DROP TABLE IF EXISTS \`availability_slots\``);
    await queryRunner.query(`DROP TABLE IF EXISTS \`waiting_list_entries\``);
    await queryRunner.query(`DROP TABLE IF EXISTS \`recurring_bookings\``);
    await queryRunner.query(`DROP TABLE IF EXISTS \`third_location_proposals\``);
    await queryRunner.query(`DROP TABLE IF EXISTS \`booking_status_history\``);
    await queryRunner.query(`DROP TABLE IF EXISTS \`booking_offers\``);
    await queryRunner.query(`DROP TABLE IF EXISTS \`bookings\``);
    await queryRunner.query(`DROP TABLE IF EXISTS \`scheduling_locks\``);
  }
}
