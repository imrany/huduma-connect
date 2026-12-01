import 'dotenv/config';

export type DbDriver = 'sqlite' | 'postgres';

let cachedDriver: DbDriver | null = null;

export function resolveDbDriver(): DbDriver {
  if (cachedDriver) return cachedDriver;

  const raw = (process.env.DB_DRIVER || process.env.DB_CLIENT || 'auto').trim().toLowerCase();
  if (raw === 'postgres' || raw === 'postgresql' || raw === 'pg') {
    cachedDriver = 'postgres';
    return cachedDriver;
  }
  if (raw === 'sqlite' || raw === 'sqlite3' || raw === 'better-sqlite3') {
    cachedDriver = 'sqlite';
    return cachedDriver;
  }

  const dbUrl = process.env.DATABASE_URL?.trim() || '';
  const hasPgUrl = /^postgres(ql)?:\/\//i.test(dbUrl);
  const hasPgEnv = Boolean(
    process.env.PGHOST?.trim() ||
      process.env.SQL_HOST?.trim() ||
      process.env.PGDATABASE?.trim() ||
      process.env.SQL_DB_NAME?.trim(),
  );

  cachedDriver = hasPgUrl || hasPgEnv ? 'postgres' : 'sqlite';
  return cachedDriver;
}
