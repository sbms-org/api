import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Migration 0024 — provider review summaries
 *
 * Caches an AI-generated summary of a provider's published client reviews so
 * repeated profile views do not spend Cloudflare Workers AI neurons. The
 * summary is keyed by provider profile id and invalidated by comparing the
 * SHA-256 hash of the current review set with `reviews_hash`.
 */
export class ProviderReviewSummaries20260101000024 implements MigrationInterface {
  public name = 'ProviderReviewSummaries20260101000024';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE \`provider_review_summaries\` (
        \`provider_id\`   CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`reviews_hash\`  CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`review_count\`  INT UNSIGNED NOT NULL DEFAULT 0,
        \`summary_text\`  TEXT NOT NULL,
        \`model_used\`    VARCHAR(128) NOT NULL,
        \`created_at\`    DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        \`updated_at\`    DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
        PRIMARY KEY (\`provider_id\`),
        KEY \`idx_prs_updated\` (\`updated_at\`),
        CONSTRAINT \`fk_prs_provider\`
          FOREIGN KEY (\`provider_id\`) REFERENCES \`provider_profiles\`(\`id\`) ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE IF EXISTS `provider_review_summaries`');
  }
}
