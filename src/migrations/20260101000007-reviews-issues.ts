import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Migration 0007 — reviews_issues
 *
 * Tables: reviews, issues, issue_messages, kb_articles
 *
 * Depends on: 0001 (users), 0002 (categories), 0004 (bookings)
 */
export class ReviewsIssues20260101000007 implements MigrationInterface {
  public name = 'ReviewsIssues20260101000007';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // -----------------------------------------------------------------------
    // 1. reviews
    // -----------------------------------------------------------------------
    await queryRunner.query(`
      CREATE TABLE \`reviews\` (
        \`id\`           CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`booking_id\`   CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`reviewer_id\`  CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`reviewee_id\`  CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`rating\`       TINYINT      NOT NULL,
        \`comment\`      TEXT         NULL,
        \`is_published\` TINYINT(1)   NOT NULL DEFAULT 1,
        \`created_at\`   DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        PRIMARY KEY (\`id\`),
        UNIQUE KEY \`uq_review_booking\` (\`booking_id\`, \`reviewer_id\`),
        KEY \`idx_review_reviewee\` (\`reviewee_id\`, \`is_published\`),
        CONSTRAINT \`chk_review_rating\` CHECK (\`rating\` BETWEEN 1 AND 5),
        CONSTRAINT \`fk_rev_booking\`   FOREIGN KEY (\`booking_id\`)  REFERENCES \`bookings\`(\`id\`) ON DELETE RESTRICT,
        CONSTRAINT \`fk_rev_reviewer\`  FOREIGN KEY (\`reviewer_id\`) REFERENCES \`users\`(\`id\`)   ON DELETE RESTRICT,
        CONSTRAINT \`fk_rev_reviewee\`  FOREIGN KEY (\`reviewee_id\`) REFERENCES \`users\`(\`id\`)   ON DELETE RESTRICT
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
    `);

    // -----------------------------------------------------------------------
    // 2. issues
    // -----------------------------------------------------------------------
    await queryRunner.query(`
      CREATE TABLE \`issues\` (
        \`id\`           CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`reporter_id\`  CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`booking_id\`   CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
        \`type\`         VARCHAR(50)  NOT NULL DEFAULT 'general',
        \`title\`        VARCHAR(255) NOT NULL,
        \`description\`  TEXT         NOT NULL,
        \`status\`       VARCHAR(12)  NOT NULL DEFAULT 'open',
        \`priority\`     VARCHAR(10)  NOT NULL DEFAULT 'medium',
        \`assigned_to\`  CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
        \`due_at\`       DATETIME(3)  NULL,
        \`created_at\`   DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        \`updated_at\`   DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
        PRIMARY KEY (\`id\`),
        KEY \`idx_issues_status\` (\`status\`, \`created_at\`),
        KEY \`idx_issues_assigned\` (\`assigned_to\`, \`status\`),
        KEY \`idx_issues_due\` (\`due_at\`),
        CONSTRAINT \`chk_issue_status\`   CHECK (\`status\`   IN ('open','in_progress','resolved','closed')),
        CONSTRAINT \`chk_issue_priority\` CHECK (\`priority\` IN ('low','medium','high','critical')),
        CONSTRAINT \`fk_iss_reporter\`  FOREIGN KEY (\`reporter_id\`) REFERENCES \`users\`(\`id\`)    ON DELETE RESTRICT,
        CONSTRAINT \`fk_iss_booking\`   FOREIGN KEY (\`booking_id\`)  REFERENCES \`bookings\`(\`id\`) ON DELETE SET NULL,
        CONSTRAINT \`fk_iss_assigned\`  FOREIGN KEY (\`assigned_to\`) REFERENCES \`users\`(\`id\`)   ON DELETE SET NULL
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
    `);

    // -----------------------------------------------------------------------
    // 3. issue_messages
    // -----------------------------------------------------------------------
    await queryRunner.query(`
      CREATE TABLE \`issue_messages\` (
        \`id\`          CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`issue_id\`    CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`sender_id\`   CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`content\`     TEXT         NOT NULL,
        \`is_internal\` TINYINT(1)   NOT NULL DEFAULT 0,
        \`created_at\`  DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        PRIMARY KEY (\`id\`),
        KEY \`idx_im_issue\` (\`issue_id\`, \`created_at\`),
        CONSTRAINT \`fk_im_issue\`  FOREIGN KEY (\`issue_id\`)  REFERENCES \`issues\`(\`id\`) ON DELETE CASCADE,
        CONSTRAINT \`fk_im_sender\` FOREIGN KEY (\`sender_id\`) REFERENCES \`users\`(\`id\`)  ON DELETE RESTRICT
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
    `);

    // -----------------------------------------------------------------------
    // 4. kb_articles
    // -----------------------------------------------------------------------
    await queryRunner.query(`
      CREATE TABLE \`kb_articles\` (
        \`id\`           CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`category_id\`  CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
        \`title_en\`     VARCHAR(255) NOT NULL,
        \`title_am\`     VARCHAR(255) NULL,
        \`content_en\`   TEXT         NOT NULL,
        \`content_am\`   TEXT         NULL,
        \`slug\`         VARCHAR(100) NOT NULL,
        \`is_published\` TINYINT(1)   NOT NULL DEFAULT 1,
        \`sort_order\`   INT          NOT NULL DEFAULT 0,
        \`deleted_at\`   DATETIME(3)  NULL,
        \`created_at\`   DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        \`updated_at\`   DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
        PRIMARY KEY (\`id\`),
        UNIQUE KEY \`uq_kb_slug\` (\`slug\`),
        CONSTRAINT \`fk_kb_category\` FOREIGN KEY (\`category_id\`) REFERENCES \`categories\`(\`id\`) ON DELETE SET NULL
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS \`kb_articles\``);
    await queryRunner.query(`DROP TABLE IF EXISTS \`issue_messages\``);
    await queryRunner.query(`DROP TABLE IF EXISTS \`issues\``);
    await queryRunner.query(`DROP TABLE IF EXISTS \`reviews\``);
  }
}
