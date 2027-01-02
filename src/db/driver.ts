import 'dotenv/config';
import fs from 'fs';
import path from 'path';

export type DbDriver = 'sqlite' | 'postgres';

let runtimeDriverOverride: DbDriver | null = null;

export function getResolvedDataDir(): string {
  const rawDataDir = process.env.DATA_DIR?.trim();
  return rawDataDir ? path.resolve(process.cwd(), rawDataDir) : process.cwd();
}

export function getRuntimeDbConfigFilePath(): string {
  return path.resolve(getResolvedDataDir(), 'db-runtime.json');
}

export function getConfiguredSqliteDbPath(): string {
  const baseDataDir = getResolvedDataDir();
  const rawDbPath = process.env.DB_PATH?.trim();
  return rawDbPath ? path.resolve(process.cwd(), rawDbPath) : path.resolve(baseDataDir, 'huduma.db');
}

export function hasEnvPostgresConfig(): boolean {
  const dbUrl = process.env.DATABASE_URL?.trim() || '';
  const hasPgUrl = /^postgres(ql)?:\/\//i.test(dbUrl);
  const hasPgEnv = Boolean(
    process.env.PGHOST?.trim() ||
      process.env.SQL_HOST?.trim() ||
      process.env.PGDATABASE?.trim() ||
      process.env.SQL_DB_NAME?.trim(),
  );
  return hasPgUrl || hasPgEnv;
}

function readRuntimeConfigDriverSync(): DbDriver | null {
  try {
    const configPath = getRuntimeDbConfigFilePath();
    if (!fs.existsSync(configPath)) return null;
    const raw = fs.readFileSync(configPath, 'utf8');
    const parsed = JSON.parse(raw) as {driver?: unknown; encryptedPayload?: unknown};
    if (
      parsed.driver === 'postgres' &&
      typeof parsed.encryptedPayload === 'string' &&
      parsed.encryptedPayload.trim().length > 0
    ) {
      return 'postgres';
    }
    if (parsed.driver === 'sqlite') {
      return 'sqlite';
    }
    return null;
  } catch {
    return null;
  }
}

export function setActiveDbDriverRuntime(driver: DbDriver): void {
  runtimeDriverOverride = driver;
}

export function resolveDbDriver(): DbDriver {
  if (runtimeDriverOverride) {
    return runtimeDriverOverride;
  }

  const raw = (process.env.DB_DRIVER || process.env.DB_CLIENT || 'auto').trim().toLowerCase();
  if (raw === 'postgres' || raw === 'postgresql' || raw === 'pg') {
    runtimeDriverOverride = 'postgres';
    return runtimeDriverOverride;
  }
  if (raw === 'sqlite' || raw === 'sqlite3' || raw === 'better-sqlite3') {
    runtimeDriverOverride = 'sqlite';
    return runtimeDriverOverride;
  }

  if (hasEnvPostgresConfig()) {
    runtimeDriverOverride = 'postgres';
    return runtimeDriverOverride;
  }

  const savedDriver = readRuntimeConfigDriverSync();
  if (savedDriver) {
    runtimeDriverOverride = savedDriver;
    return runtimeDriverOverride;
  }

  runtimeDriverOverride = 'sqlite';
  return runtimeDriverOverride;
}
