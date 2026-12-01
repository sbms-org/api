/**
 * src/db/seed.ts
 *
 * Idempotent reference-data seeder.
 * Runs the same INSERT … ON DUPLICATE KEY UPDATE statements as migration 0013.
 * Safe to run multiple times; a second run changes zero rows.
 *
 * Usage:  pnpm db:seed
 */

import 'dotenv/config';
import { dataSource } from '../configurations/db.config';
import { Seeds20260101000013 } from '../migrations/20260101000013-seeds';

async function main(): Promise<void> {
  console.log('[seed] Connecting to database…');
  await dataSource.initialize();

  const queryRunner = dataSource.createQueryRunner();
  await queryRunner.connect();
  await queryRunner.startTransaction();

  try {
    console.log('[seed] Running reference data seed…');
    const migration = new Seeds20260101000013();
    await migration.up(queryRunner);
    await queryRunner.commitTransaction();
    console.log('[seed] ✓ Reference data seeded successfully.');
  } catch (err) {
    await queryRunner.rollbackTransaction();
    console.error('[seed] ✗ Seed failed — rolled back.', err);
    process.exitCode = 1;
  } finally {
    await queryRunner.release();
    await dataSource.destroy();
  }
}

main().catch((err) => {
  console.error('[seed] Fatal error:', err);
  process.exit(1);
});
