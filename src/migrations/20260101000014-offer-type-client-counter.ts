import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Migration 0014 — offer_type_client_counter
 *
 * Implementation correction found while building the booking engine:
 * API-CONTRACT §10.4 allows a client counter-offer, but the original
 * `chk_offer_type` constraint (0004) only permitted provider and broker
 * quotes. This migration widens the constraint.
 *
 * Depends on: 0004 (booking_offers)
 */
export class OfferTypeClientCounter20260101000014 implements MigrationInterface {
  public name = 'OfferTypeClientCounter20260101000014';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      'ALTER TABLE `booking_offers` DROP CHECK `chk_offer_type`',
    );
    await queryRunner.query(`
      ALTER TABLE \`booking_offers\`
        ADD CONSTRAINT \`chk_offer_type\`
        CHECK (\`offer_type\` IN ('provider_quote','broker_quote','client_counter'))
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `UPDATE \`booking_offers\` SET \`offer_type\` = 'provider_quote'
       WHERE \`offer_type\` = 'client_counter'`,
    );
    await queryRunner.query(
      'ALTER TABLE `booking_offers` DROP CHECK `chk_offer_type`',
    );
    await queryRunner.query(`
      ALTER TABLE \`booking_offers\`
        ADD CONSTRAINT \`chk_offer_type\`
        CHECK (\`offer_type\` IN ('provider_quote','broker_quote'))
    `);
  }
}
