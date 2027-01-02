import 'dotenv/config';
import {
  closeDatabase,
  getActiveDbDriver,
  getDatabaseMigrationStatus,
  runPendingMigrations,
} from './index.ts';

const isStatusOnly = process.argv.includes('--status');

async function main(): Promise<void> {
  try {
    if (isStatusOnly) {
      const report = await getDatabaseMigrationStatus();
      console.log(
        `Database migrations (${report.driver}) — ${report.appliedCount} applied, ${report.pendingCount} pending`,
      );
      console.log(`Directory: ${report.migrationsDir}`);
      for (const entry of report.entries) {
        const timing = entry.executionMs !== null ? ` (${entry.executionMs}ms)` : '';
        console.log(`  [${entry.status}] ${entry.filename}${timing}`);
      }
      const hasMismatch = report.entries.some((e) => e.status === 'checksum_mismatch');
      if (hasMismatch) {
        process.exitCode = 1;
      }
      return;
    }

    const result = await runPendingMigrations();
    console.log(
      `Database migrations (${getActiveDbDriver()}) complete: ${result.applied.length} applied, ${result.skipped.length} up to date.`,
    );
    for (const item of result.applied) {
      console.log(`  + applied ${item.filename} (${item.executionMs}ms)`);
    }
  } finally {
    await closeDatabase();
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
