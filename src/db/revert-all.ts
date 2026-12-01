import 'dotenv/config';
import { dataSource } from '../configurations/db.config';

async function main(): Promise<void> {
  await dataSource.initialize();

  try {
    const tables: Array<{ table_name: string }> = await dataSource.query(
      `SELECT table_name FROM information_schema.tables
       WHERE table_schema = DATABASE() AND table_name = 'migrations'`,
    );

    if (tables.length === 0) {
      console.log('[db:revert:all] No TypeORM migrations have been applied.');
      return;
    }

    let remaining = await migrationCount();
    while (remaining > 0) {
      await dataSource.undoLastMigration();
      const current = await migrationCount();
      if (current >= remaining) {
        throw new Error('Migration rollback did not reduce the applied migration count');
      }
      remaining = current;
    }

    console.log('[db:revert:all] All applied migrations were reverted.');
  } finally {
    await dataSource.destroy();
  }
}

async function migrationCount(): Promise<number> {
  const rows: Array<{ count: string | number }> = await dataSource.query(
    'SELECT COUNT(*) AS count FROM migrations',
  );
  return Number(rows[0]?.count ?? 0);
}

main().catch((err: unknown) => {
  console.error('[db:revert:all] Failed to revert migrations.', err);
  process.exitCode = 1;
});
