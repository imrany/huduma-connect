import 'dotenv/config';
import crypto from 'crypto';
import Database from 'better-sqlite3';
import {eq, lt, or, sql} from 'drizzle-orm';
import {drizzle as drizzleSqlite} from 'drizzle-orm/better-sqlite3';
import {drizzle as drizzlePg, type NodePgDatabase} from 'drizzle-orm/node-postgres';
import fs from 'fs';
import path from 'path';
import {Pool} from 'pg';
import {
  configureEncryptionMasterSecret,
  encryptText,
  isEncryptedTextEnvelope,
} from '../../server/crypto.ts';
import {
  getConfiguredSqliteDbPath,
  hasEnvPostgresConfig,
  resolveDbDriver,
  setActiveDbDriverRuntime,
  type DbDriver,
} from './driver.ts';
import {
  getMigrationStatus,
  runDatabaseMigrations,
  type MigrationRunResult,
  type MigrationStatusReport,
} from './migrator.ts';
import {
  backupPostgresToStagingSqlite,
  buildPgPoolConfig,
  ensurePostgresDatabaseAndPool,
  getEnvPostgresConfig,
  inspectLocalSqliteBackupSnapshot,
  loadSavedRuntimePostgresConfigSync,
  maskPostgresConfig,
  migrateSqliteDataToPostgres,
  parseAndValidatePostgresUrl,
  probePostgresConnection,
  sanitizePgErrorMessage,
  saveRuntimePostgresProfile,
  saveRuntimeSqliteProfile,
  summarizeActiveDatabaseTables,
  TargetPostgresNotEmptyError,
  type FullMigrationReport,
  type LocalSqliteBackupStatus,
  type MaskedPostgresTarget,
  type ParsedPostgresConfig,
  type PgSslMode,
  type PostgresProbeResult,
  type SqliteBackupMeta,
  type TableCopyStats,
} from './postgresSetup.ts';
import * as schema from './schema.ts';
import * as pgSchema from './schema.pg.ts';
import * as sqliteSchema from './schema.sqlite.ts';

export {TargetPostgresNotEmptyError, type LocalSqliteBackupStatus, type PgSslMode};

export type AppDatabase = NodePgDatabase<typeof pgSchema>;
export let activeDbDriver: DbDriver = resolveDbDriver();

let sqliteInstance: Database.Database | null = null;
let pgPoolInstance: Pool | null = null;
let activePgTargetMeta: {
  source: 'env' | 'configured';
  target: MaskedPostgresTarget;
  configuredAt: string | null;
  rawConfig: ParsedPostgresConfig;
} | null = null;

function openSqliteConnection(): Database.Database {
  const dbPath = getConfiguredSqliteDbPath();
  fs.mkdirSync(path.dirname(dbPath), {recursive: true});

  const sqlite = new Database(dbPath);
  sqlite.pragma('journal_mode = WAL');
  sqlite.pragma('foreign_keys = ON');
  sqlite.pragma('busy_timeout = 5000');
  sqlite.pragma('synchronous = NORMAL');
  sqlite.pragma('temp_store = MEMORY');
  sqlite.pragma('cache_size = -64000');
  sqlite.pragma('mmap_size = 268435456');
  sqlite.pragma('wal_autocheckpoint = 1000');
  sqlite.pragma('journal_size_limit = 67108864');
  return sqlite;
}

function closeSqliteSafe(sqlite: Database.Database | null): void {
  if (!sqlite) return;
  try {
    sqlite.pragma('optimize');
    sqlite.pragma('wal_checkpoint(TRUNCATE)');
  } catch {
    // ignore optimization errors on close
  }
  try {
    sqlite.close();
  } catch {
    // ignore close failure
  }
}

function createPostgresPoolFromStartup(): Pool {
  const envCfg = getEnvPostgresConfig();
  if (envCfg) {
    activePgTargetMeta = {
      source: 'env',
      target: maskPostgresConfig(envCfg),
      configuredAt: null,
      rawConfig: envCfg,
    };
    const pool = new Pool(buildPgPoolConfig(envCfg));
    pool.on('error', (err) => {
      console.error('Unexpected PostgreSQL pool error:', sanitizePgErrorMessage(err));
    });
    return pool;
  }

  const saved = loadSavedRuntimePostgresConfigSync();
  if (saved) {
    activePgTargetMeta = {
      source: 'configured',
      target: saved.target,
      configuredAt: saved.updatedAt || null,
      rawConfig: saved.config,
    };
    const pool = new Pool(buildPgPoolConfig(saved.config));
    pool.on('error', (err) => {
      console.error('Unexpected PostgreSQL pool error:', sanitizePgErrorMessage(err));
    });
    return pool;
  }

  throw new Error(
    'DB_DRIVER=postgres selected, but PostgreSQL connection settings are missing. Set DATABASE_URL or configure an external PostgreSQL link.',
  );
}

function createInitialDbInstance(): AppDatabase {
  if (activeDbDriver === 'postgres') {
    pgPoolInstance = createPostgresPoolFromStartup();
    return drizzlePg(pgPoolInstance, {schema: pgSchema}) as unknown as AppDatabase;
  }

  sqliteInstance = openSqliteConnection();
  return drizzleSqlite(sqliteInstance, {schema: sqliteSchema}) as unknown as AppDatabase;
}

let activeDbInstance: AppDatabase = createInitialDbInstance();

export function getActiveDbDriver(): DbDriver {
  return activeDbDriver;
}

export const db: AppDatabase = new Proxy({} as AppDatabase, {
  get(_target, prop) {
    const instance = activeDbInstance as unknown as Record<PropertyKey, unknown>;
    const value = Reflect.get(instance, prop, instance);
    return typeof value === 'function' ? value.bind(instance) : value;
  },
  has(_target, prop) {
    return Reflect.has(activeDbInstance as unknown as object, prop);
  },
  getOwnPropertyDescriptor(_target, prop) {
    return Reflect.getOwnPropertyDescriptor(activeDbInstance as unknown as object, prop);
  },
  ownKeys() {
    return Reflect.ownKeys(activeDbInstance as unknown as object);
  },
  getPrototypeOf() {
    return Reflect.getPrototypeOf(activeDbInstance as unknown as object);
  },
});

let sqliteTxMutex: Promise<void> = Promise.resolve();

export async function runTransaction<T>(fn: (tx: AppDatabase) => Promise<T>): Promise<T> {
  if (activeDbDriver === 'postgres') {
    return await db.transaction(async (tx) => fn(tx as unknown as AppDatabase));
  }

  const sqlite = sqliteInstance!;
  let release!: () => void;
  const previous = sqliteTxMutex;
  sqliteTxMutex = new Promise<void>((resolve) => {
    release = resolve;
  });
  await previous;

  try {
    sqlite.exec('BEGIN IMMEDIATE');
    try {
      const result = await fn(db);
      sqlite.exec('COMMIT');
      return result;
    } catch (err) {
      try {
        sqlite.exec('ROLLBACK');
      } catch {
        // ignore rollback failure if already rolled back
      }
      throw err;
    }
  } finally {
    release();
  }
}

export async function runPendingMigrations(): Promise<MigrationRunResult> {
  return await runDatabaseMigrations({
    driver: activeDbDriver,
    sqlite: sqliteInstance,
    pgPool: pgPoolInstance,
  });
}

export async function getDatabaseMigrationStatus(): Promise<MigrationStatusReport> {
  return await getMigrationStatus({
    driver: activeDbDriver,
    sqlite: sqliteInstance,
    pgPool: pgPoolInstance,
  });
}

async function initAtRestEncryptionKey(): Promise<void> {
  const envKey = process.env.ENCRYPTION_KEY?.trim();
  if (envKey) {
    configureEncryptionMasterSecret(envKey);
    return;
  }

  let secret = '';
  if (activeDbDriver === 'postgres') {
    const res = await pgPoolInstance!.query<{value: string}>(
      "SELECT value FROM app_config WHERE key = 'system_encryption_key' LIMIT 1",
    );
    secret = res.rows[0]?.value?.trim() || '';
    if (!secret) {
      const candidate = crypto.randomBytes(32).toString('hex');
      await pgPoolInstance!.query(
        "INSERT INTO app_config (key, value) VALUES ('system_encryption_key', $1) ON CONFLICT (key) DO NOTHING",
        [candidate],
      );
      const recheck = await pgPoolInstance!.query<{value: string}>(
        "SELECT value FROM app_config WHERE key = 'system_encryption_key' LIMIT 1",
      );
      secret = recheck.rows[0]?.value?.trim() || candidate;
    }
  } else {
    const row = sqliteInstance!
      .prepare("SELECT value FROM app_config WHERE key = 'system_encryption_key' LIMIT 1")
      .get() as {value: string} | undefined;
    secret = row?.value?.trim() || '';
    if (!secret) {
      const candidate = crypto.randomBytes(32).toString('hex');
      sqliteInstance!
        .prepare(
          "INSERT INTO app_config (key, value) VALUES ('system_encryption_key', ?) ON CONFLICT(key) DO NOTHING",
        )
        .run(candidate);
      const recheck = sqliteInstance!
        .prepare("SELECT value FROM app_config WHERE key = 'system_encryption_key' LIMIT 1")
        .get() as {value: string} | undefined;
      secret = recheck?.value?.trim() || candidate;
    }
  }

  configureEncryptionMasterSecret(secret);
  invalidateAppConfigCache();
}

export async function initDatabase(): Promise<void> {
  if (activeDbDriver === 'postgres' && pgPoolInstance && activePgTargetMeta?.rawConfig) {
    try {
      await pgPoolInstance.query('SELECT 1');
    } catch (err) {
      const code = (err as {code?: string})?.code;
      if (code === '3D000') {
        const ensured = await ensurePostgresDatabaseAndPool(activePgTargetMeta.rawConfig, {
          autoCreateDatabase: true,
        });
        await pgPoolInstance.end().catch(() => {});
        pgPoolInstance = ensured.pool;
        activeDbInstance = drizzlePg(pgPoolInstance, {schema: pgSchema}) as unknown as AppDatabase;
        if (ensured.createdDatabase) {
          console.log(`Created missing PostgreSQL database "${activePgTargetMeta.rawConfig.database}".`);
        }
      } else {
        throw new Error(sanitizePgErrorMessage(err));
      }
    }
  }

  const migrationResult = await runPendingMigrations();
  if (migrationResult.applied.length > 0) {
    const names = migrationResult.applied.map((m) => m.filename).join(', ');
    console.log(
      `Applied ${migrationResult.applied.length} database migration(s) (${activeDbDriver}): ${names}`,
    );
  }
  await initAtRestEncryptionKey();
}

export async function testExternalPostgresConnection(options: {
  databaseUrl: string;
  sslMode?: PgSslMode;
}): Promise<PostgresProbeResult> {
  const parsed = parseAndValidatePostgresUrl(options.databaseUrl, options.sslMode);
  return await probePostgresConnection(parsed);
}

export async function configurePostgresForInitialSetup(options: {
  databaseUrl: string;
  sslMode?: PgSslMode;
  autoCreateDatabase?: boolean;
}): Promise<{
  createdDatabase: boolean;
  hasExistingAdmin: boolean;
  hasExistingData: boolean;
  existingUsersCount: number;
  serverVersion: string | null;
  target: MaskedPostgresTarget;
  migrationRunResult: MigrationRunResult;
}> {
  const parsed = parseAndValidatePostgresUrl(options.databaseUrl, options.sslMode);
  const ensured = await ensurePostgresDatabaseAndPool(parsed, {
    autoCreateDatabase: options.autoCreateDatabase !== false,
  });

  try {
    const migrationRunResult = await runDatabaseMigrations({
      driver: 'postgres',
      pgPool: ensured.pool,
    });

    const target = saveRuntimePostgresProfile(parsed, sqliteInstance);

    const prevPg = pgPoolInstance;
    const prevSqlite = sqliteInstance;

    setActiveDbDriverRuntime('postgres');
    activeDbDriver = 'postgres';
    pgPoolInstance = ensured.pool;
    sqliteInstance = null;
    activePgTargetMeta = {
      source: 'configured',
      target,
      configuredAt: new Date().toISOString(),
      rawConfig: parsed,
    };
    activeDbInstance = drizzlePg(ensured.pool, {schema: pgSchema}) as unknown as AppDatabase;

    if (prevPg && prevPg !== ensured.pool) {
      await prevPg.end().catch(() => {});
    }
    if (prevSqlite) {
      closeSqliteSafe(prevSqlite);
    }

    await initAtRestEncryptionKey();
    invalidateAppConfigCache();

    return {
      createdDatabase: ensured.createdDatabase,
      hasExistingAdmin: ensured.hasExistingAdmin,
      hasExistingData: ensured.hasExistingData,
      existingUsersCount: ensured.existingUsersCount,
      serverVersion: ensured.serverVersion,
      target,
      migrationRunResult,
    };
  } catch (err) {
    await ensured.pool.end().catch(() => {});
    throw err;
  }
}

export async function switchInitialSetupBackToSqlite(): Promise<void> {
  const newSqlite = openSqliteConnection();
  try {
    await runDatabaseMigrations({
      driver: 'sqlite',
      sqlite: newSqlite,
    });
    saveRuntimeSqliteProfile();

    const prevPg = pgPoolInstance;
    const prevSqlite = sqliteInstance;

    setActiveDbDriverRuntime('sqlite');
    activeDbDriver = 'sqlite';
    sqliteInstance = newSqlite;
    pgPoolInstance = null;
    activePgTargetMeta = null;
    activeDbInstance = drizzleSqlite(newSqlite, {schema: sqliteSchema}) as unknown as AppDatabase;

    if (prevPg) {
      await prevPg.end().catch(() => {});
    }
    if (prevSqlite && prevSqlite !== newSqlite) {
      closeSqliteSafe(prevSqlite);
    }

    await initAtRestEncryptionKey();
    invalidateAppConfigCache();
  } catch (err) {
    closeSqliteSafe(newSqlite);
    throw err;
  }
}

export async function backupActivePostgresToLocalSqlite(): Promise<{
  tablesBackedUp: TableCopyStats[];
  totalRowsCopied: number;
  durationMs: number;
  sqliteBackup: LocalSqliteBackupStatus;
}> {
  if (activeDbDriver !== 'postgres' || !pgPoolInstance) {
    throw new Error('Built-in SQLite backup is only used while connected to PostgreSQL.');
  }
  const startedAt = Date.now();
  const sqlitePath = getConfiguredSqliteDbPath();
  const stagingPath = `${sqlitePath}.${crypto.randomUUID()}.backup.tmp`;

  const {tablesBackedUp, totalRowsCopied} = await backupPostgresToStagingSqlite(
    pgPoolInstance,
    stagingPath,
  );

  if (sqliteInstance) {
    closeSqliteSafe(sqliteInstance);
    sqliteInstance = null;
  }

  for (const suffix of ['-wal', '-shm']) {
    const p = `${sqlitePath}${suffix}`;
    if (fs.existsSync(p)) {
      fs.unlinkSync(p);
    }
  }
  fs.renameSync(stagingPath, sqlitePath);
  try {
    fs.chmodSync(sqlitePath, 0o600);
  } catch {
    // ignore chmod error
  }

  const backupMeta: SqliteBackupMeta = {
    lastBackupAt: new Date().toISOString(),
    totalTables: tablesBackedUp.length,
    totalRows: totalRowsCopied,
    sourceHost: activePgTargetMeta?.target.host ?? null,
    sourceDatabase: activePgTargetMeta?.target.database ?? null,
  };

  if (activePgTargetMeta?.rawConfig && activePgTargetMeta.source === 'configured') {
    const verifyHandle = new Database(sqlitePath, {readonly: true});
    try {
      saveRuntimePostgresProfile(activePgTargetMeta.rawConfig, verifyHandle, backupMeta);
    } finally {
      verifyHandle.close();
    }
  } else {
    // Even if Postgres was pinned via env, keep sqliteBackup metadata recorded if file exists
    const verifyHandle = new Database(sqlitePath, {readonly: true});
    try {
      const dummyOrMetaTarget = activePgTargetMeta?.rawConfig;
      if (dummyOrMetaTarget) {
        saveRuntimePostgresProfile(dummyOrMetaTarget, verifyHandle, backupMeta);
      }
    } catch {
      // ignore metadata write errors when env-only Postgres has no writable profile
    } finally {
      verifyHandle.close();
    }
  }

  const sqliteBackup = await inspectLocalSqliteBackupSnapshot();
  return {
    tablesBackedUp,
    totalRowsCopied,
    durationMs: Math.max(1, Date.now() - startedAt),
    sqliteBackup,
  };
}

export async function restoreLocalSqliteBackupToActivePostgres(): Promise<{
  tablesMigrated: TableCopyStats[];
  totalRowsCopied: number;
  migrationRunResult: MigrationRunResult;
  durationMs: number;
}> {
  if (activeDbDriver !== 'postgres' || !pgPoolInstance) {
    throw new Error('Restore from built-in SQLite requires an active PostgreSQL connection.');
  }
  const sqlitePath = getConfiguredSqliteDbPath();
  if (!fs.existsSync(sqlitePath)) {
    throw new Error('No built-in SQLite backup file exists yet. Run a PostgreSQL backup first.');
  }

  const startedAt = Date.now();
  const backupSqlite = new Database(sqlitePath, {readonly: true});
  try {
    const summary = await summarizeActiveDatabaseTables({driver: 'sqlite', sqlite: backupSqlite});
    if (summary.totalTables === 0 || summary.totalRows === 0) {
      throw new Error('The built-in SQLite backup file is empty. Run a PostgreSQL backup first.');
    }

    const result = await migrateSqliteDataToPostgres(backupSqlite, pgPoolInstance, {
      overwriteExisting: true,
    });

    await initAtRestEncryptionKey();
    invalidateAppConfigCache();

    return {
      tablesMigrated: result.tablesMigrated,
      totalRowsCopied: result.totalRowsCopied,
      migrationRunResult: result.migrationRunResult,
      durationMs: Math.max(1, Date.now() - startedAt),
    };
  } finally {
    try {
      backupSqlite.close();
    } catch {
      // ignore close failure
    }
  }
}

export async function switchDatabaseToLocalSqlite(options?: {
  syncFromPostgresFirst?: boolean;
}): Promise<{syncedBeforeSwitch: boolean; syncedRows: number}> {
  let syncedBeforeSwitch = false;
  let syncedRows = 0;

  if (options?.syncFromPostgresFirst && activeDbDriver === 'postgres' && pgPoolInstance) {
    const syncRes = await backupActivePostgresToLocalSqlite();
    syncedBeforeSwitch = true;
    syncedRows = syncRes.totalRowsCopied;
  }

  await switchInitialSetupBackToSqlite();
  return {syncedBeforeSwitch, syncedRows};
}

export async function migrateDatabaseToExternalPostgres(options: {
  databaseUrl: string;
  sslMode?: PgSslMode;
  autoCreateDatabase?: boolean;
  overwriteExisting?: boolean;
}): Promise<FullMigrationReport> {
  const startedAt = Date.now();
  const parsed = parseAndValidatePostgresUrl(options.databaseUrl, options.sslMode);

  let sourceSqlite = sqliteInstance;
  let openedTempSqlite = false;
  if (!sourceSqlite && activeDbDriver === 'sqlite') {
    sourceSqlite = openSqliteConnection();
    openedTempSqlite = true;
  }

  const ensured = await ensurePostgresDatabaseAndPool(parsed, {
    autoCreateDatabase: options.autoCreateDatabase !== false,
  });

  try {
    let tablesMigrated: TableCopyStats[] = [];
    let totalRowsCopied = 0;
    let migrationRunResult: MigrationRunResult;

    const wasSqliteSource = activeDbDriver === 'sqlite';

    if (wasSqliteSource && sourceSqlite) {
      const migrated = await migrateSqliteDataToPostgres(sourceSqlite, ensured.pool, {
        overwriteExisting: Boolean(options.overwriteExisting),
      });
      tablesMigrated = migrated.tablesMigrated;
      totalRowsCopied = migrated.totalRowsCopied;
      migrationRunResult = migrated.migrationRunResult;
    } else if (activeDbDriver === 'postgres' && pgPoolInstance) {
      const prevMeta = activePgTargetMeta?.rawConfig;
      const sameTarget =
        prevMeta &&
        prevMeta.host === parsed.host &&
        prevMeta.port === parsed.port &&
        prevMeta.database === parsed.database;
      migrationRunResult = await runDatabaseMigrations({
        driver: 'postgres',
        pgPool: ensured.pool,
      });
      if (!sameTarget) {
        await migratePostgresDataToPostgres(pgPoolInstance, ensured.pool, {
          overwriteExisting: Boolean(options.overwriteExisting),
        }).then((res) => {
          tablesMigrated = res.tablesMigrated;
          totalRowsCopied = res.totalRowsCopied;
        });
      }
    } else {
      throw new Error('No active source database connection available to migrate from.');
    }

    const sqliteBackupMeta: SqliteBackupMeta | undefined = wasSqliteSource
      ? {
          lastBackupAt: new Date().toISOString(),
          totalTables: tablesMigrated.length,
          totalRows: totalRowsCopied,
          sourceHost: parsed.host,
          sourceDatabase: parsed.database,
        }
      : undefined;
    const target = saveRuntimePostgresProfile(parsed, sourceSqlite, sqliteBackupMeta);

    const prevPg = pgPoolInstance;
    const prevSqlite = sqliteInstance;

    setActiveDbDriverRuntime('postgres');
    activeDbDriver = 'postgres';
    pgPoolInstance = ensured.pool;
    sqliteInstance = null;
    activePgTargetMeta = {
      source: 'configured',
      target,
      configuredAt: new Date().toISOString(),
      rawConfig: parsed,
    };
    activeDbInstance = drizzlePg(ensured.pool, {schema: pgSchema}) as unknown as AppDatabase;

    if (prevPg && prevPg !== ensured.pool) {
      await prevPg.end().catch(() => {});
    }
    if (prevSqlite) {
      closeSqliteSafe(prevSqlite);
    }
    if (openedTempSqlite && sourceSqlite && sourceSqlite !== prevSqlite) {
      closeSqliteSafe(sourceSqlite);
    }

    await initAtRestEncryptionKey();
    invalidateAppConfigCache();

    return {
      createdDatabase: ensured.createdDatabase,
      serverVersion: ensured.serverVersion,
      target,
      migrationRunResult,
      tablesMigrated,
      totalRowsCopied,
      durationMs: Math.max(1, Date.now() - startedAt),
    };
  } catch (err) {
    if (openedTempSqlite && sourceSqlite) {
      closeSqliteSafe(sourceSqlite);
    }
    await ensured.pool.end().catch(() => {});
    throw err;
  }
}

async function migratePostgresDataToPostgres(
  sourcePool: Pool,
  destPool: Pool,
  options?: {overwriteExisting?: boolean},
): Promise<{tablesMigrated: TableCopyStats[]; totalRowsCopied: number}> {
  const {MIGRATION_TABLE_ORDER, TargetPostgresNotEmptyError} = await import('./postgresSetup.ts');
  const IDENTIFIER_RE = /^[a-zA-Z_][a-zA-Z0-9_]*$/;

  const destTablesRes = await destPool.query<{table_name: string}>(
    "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE'",
  );
  const destTables = new Set(destTablesRes.rows.map((r) => r.table_name));
  let hasDestData = false;
  let existingUsersCount = 0;

  if (destTables.has('users')) {
    const uRes = await destPool.query<{cnt: string}>('SELECT COUNT(*)::text AS cnt FROM users');
    existingUsersCount = Number(uRes.rows[0]?.cnt || 0);
  }
  for (const t of MIGRATION_TABLE_ORDER) {
    if (!destTables.has(t) || !IDENTIFIER_RE.test(t)) continue;
    const eRes = await destPool.query<{has_row: boolean}>(
      `SELECT EXISTS (SELECT 1 FROM "${t}" LIMIT 1) AS has_row`,
    );
    if (eRes.rows[0]?.has_row) {
      hasDestData = true;
      break;
    }
  }
  if (hasDestData && !options?.overwriteExisting) {
    throw new TargetPostgresNotEmptyError(destTables.size, existingUsersCount);
  }

  const client = await destPool.connect();
  const tablesMigrated: TableCopyStats[] = [];
  let totalRowsCopied = 0;

  try {
    await client.query('BEGIN');
    if (hasDestData && options?.overwriteExisting) {
      const truncateTargets = [...MIGRATION_TABLE_ORDER]
        .reverse()
        .filter((t) => destTables.has(t) && IDENTIFIER_RE.test(t))
        .map((t) => `"${t}"`);
      if (truncateTargets.length > 0) {
        await client.query(`TRUNCATE TABLE ${truncateTargets.join(', ')} RESTART IDENTITY CASCADE`);
      }
    }

    const srcTablesRes = await sourcePool.query<{table_name: string}>(
      "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE'",
    );
    const srcTableSet = new Set(srcTablesRes.rows.map((r) => r.table_name));

    for (const tableName of MIGRATION_TABLE_ORDER) {
      if (!srcTableSet.has(tableName) || !destTables.has(tableName) || !IDENTIFIER_RE.test(tableName)) {
        continue;
      }
      const srcColsRes = await sourcePool.query<{column_name: string}>(
        "SELECT column_name FROM information_schema.columns WHERE table_schema = 'public' AND table_name = $1",
        [tableName],
      );
      const srcColSet = new Set(srcColsRes.rows.map((c) => c.column_name));
      const destColsRes = await client.query<{column_name: string}>(
        "SELECT column_name FROM information_schema.columns WHERE table_schema = 'public' AND table_name = $1 ORDER BY ordinal_position",
        [tableName],
      );
      const commonCols = destColsRes.rows
        .map((c) => c.column_name)
        .filter((name) => IDENTIFIER_RE.test(name) && srcColSet.has(name));

      if (commonCols.length === 0) {
        tablesMigrated.push({table: tableName, rowsCopied: 0});
        continue;
      }

      const quotedCols = commonCols.map((c) => `"${c}"`).join(', ');
      const orderClause = commonCols.includes('id') ? 'ORDER BY "id" ASC' : '';
      const srcRowsRes = await sourcePool.query<Record<string, unknown>>(
        `SELECT ${quotedCols} FROM "${tableName}" ${orderClause}`,
      );
      const rows = srcRowsRes.rows;

      if (rows.length > 0) {
        const batchSize = Math.max(1, Math.min(200, Math.floor(10000 / commonCols.length)));
        for (let offset = 0; offset < rows.length; offset += batchSize) {
          const batch = rows.slice(offset, offset + batchSize);
          const params: unknown[] = [];
          const valueTuples: string[] = [];
          for (const row of batch) {
            const placeholders: string[] = [];
            for (const col of commonCols) {
              params.push(row[col] === undefined ? null : row[col]);
              placeholders.push(`$${params.length}`);
            }
            valueTuples.push(`(${placeholders.join(', ')})`);
          }
          await client.query(
            `INSERT INTO "${tableName}" (${quotedCols}) VALUES ${valueTuples.join(', ')}`,
            params,
          );
        }
      }

      if (commonCols.includes('id')) {
        const seqRes = await client.query<{seq_name: string | null}>(
          "SELECT pg_get_serial_sequence($1, 'id') AS seq_name",
          [`public.${tableName}`],
        );
        const seqName = seqRes.rows[0]?.seq_name;
        if (seqName) {
          const maxRes = await client.query<{max_id: string | null}>(
            `SELECT MAX("id")::text AS max_id FROM "${tableName}"`,
          );
          const maxId = maxRes.rows[0]?.max_id;
          if (maxId === null || maxId === undefined) {
            await client.query('SELECT setval($1::regclass, 1, false)', [seqName]);
          } else {
            await client.query('SELECT setval($1::regclass, $2::bigint, true)', [seqName, maxId]);
          }
        }
      }

      tablesMigrated.push({table: tableName, rowsCopied: rows.length});
      totalRowsCopied += rows.length;
    }

    await client.query('COMMIT');
    return {tablesMigrated, totalRowsCopied};
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

export async function getDatabaseRuntimeStatus(): Promise<{
  driver: DbDriver;
  source: 'env' | 'configured' | 'local';
  envConfigured: boolean;
  envDriverOverride: string | null;
  target: MaskedPostgresTarget | null;
  sqliteFilename: string | null;
  configuredAt: string | null;
  sqliteBackup: LocalSqliteBackupStatus;
  migrationStatus: MigrationStatusReport;
  summary: {
    totalTables: number;
    totalRows: number;
    tables: TableCopyStats[];
  };
}> {
  const [migrationStatus, summary, sqliteBackup] = await Promise.all([
    getDatabaseMigrationStatus(),
    summarizeActiveDatabaseTables({
      driver: activeDbDriver,
      sqlite: sqliteInstance,
      pgPool: pgPoolInstance,
    }),
    inspectLocalSqliteBackupSnapshot(),
  ]);

  const envDriver = (process.env.DB_DRIVER || process.env.DB_CLIENT || '').trim() || null;
  const envConfigured = hasEnvPostgresConfig() || Boolean(envDriver && envDriver !== 'auto');

  return {
    driver: activeDbDriver,
    source: activeDbDriver === 'postgres' ? activePgTargetMeta?.source || 'configured' : 'local',
    envConfigured,
    envDriverOverride: envDriver && envDriver !== 'auto' ? envDriver : null,
    target: activeDbDriver === 'postgres' ? activePgTargetMeta?.target || null : null,
    sqliteFilename:
      activeDbDriver === 'sqlite' ? path.basename(getConfiguredSqliteDbPath()) : null,
    configuredAt: activeDbDriver === 'postgres' ? activePgTargetMeta?.configuredAt || null : null,
    sqliteBackup,
    migrationStatus,
    summary,
  };
}

function unencryptedRawSql(col: unknown) {
  return sql`${col} IS NOT NULL AND ${col} != '' AND ${col} NOT LIKE 'enc:v1:%'`;
}

/**
 * Encrypts any pre-existing plaintext rows in the database (SQLite or PostgreSQL)
 * so upgrades preserve legacy records transparently. Runs once per database.
 */
export async function migrateDatabaseTextToEncrypted(): Promise<number> {
  const cfg = await getAppConfigMap();
  if (cfg.at_rest_encryption_v1 === 'done') {
    return 0;
  }

  let migratedRows = 0;
  const BATCH_SIZE = 500;
  const UNAVAILABLE = '[Encrypted text unavailable]';

  const keepValid = <T extends string | null | undefined>(val: T): T => {
    if (val === UNAVAILABLE) return val;
    return val;
  };

  await runTransaction(async (tx) => {
    // 1. Departments
    while (true) {
      const rows = await tx
        .select()
        .from(schema.departments)
        .where(
          or(
            unencryptedRawSql(schema.departments.description),
            unencryptedRawSql(schema.departments.rules),
            unencryptedRawSql(schema.departments.companyEmail),
            unencryptedRawSql(schema.departments.companyPhone),
            unencryptedRawSql(schema.departments.registrationNumber),
            unencryptedRawSql(schema.departments.officeLocation),
            unencryptedRawSql(schema.departments.servicesOffered),
          ),
        )
        .limit(BATCH_SIZE);
      if (rows.length === 0) break;
      for (const row of rows) {
        await tx
          .update(schema.departments)
          .set({
            description: keepValid(row.description),
            rules: keepValid(row.rules),
            companyEmail: keepValid(row.companyEmail),
            companyPhone: keepValid(row.companyPhone),
            registrationNumber: keepValid(row.registrationNumber),
            officeLocation: keepValid(row.officeLocation),
            servicesOffered: keepValid(row.servicesOffered),
          })
          .where(eq(schema.departments.id, row.id));
        migratedRows += 1;
      }
    }

    // 2. Users (location)
    while (true) {
      const rows = await tx
        .select({id: schema.users.id, location: schema.users.location})
        .from(schema.users)
        .where(unencryptedRawSql(schema.users.location))
        .limit(BATCH_SIZE);
      if (rows.length === 0) break;
      for (const row of rows) {
        if (row.location === UNAVAILABLE) continue;
        await tx
          .update(schema.users)
          .set({location: row.location})
          .where(eq(schema.users.id, row.id));
        migratedRows += 1;
      }
    }

    // 3. Messages
    while (true) {
      const rows = await tx
        .select({
          id: schema.messages.id,
          content: schema.messages.content,
          attachmentName: schema.messages.attachmentName,
        })
        .from(schema.messages)
        .where(
          or(
            unencryptedRawSql(schema.messages.content),
            unencryptedRawSql(schema.messages.attachmentName),
          ),
        )
        .limit(BATCH_SIZE);
      if (rows.length === 0) break;
      for (const row of rows) {
        await tx
          .update(schema.messages)
          .set({
            content: keepValid(row.content),
            attachmentName: keepValid(row.attachmentName),
          })
          .where(eq(schema.messages.id, row.id));
        migratedRows += 1;
      }
    }

    // 4. Media assets
    while (true) {
      const rows = await tx
        .select({id: schema.mediaAssets.id, originalName: schema.mediaAssets.originalName})
        .from(schema.mediaAssets)
        .where(unencryptedRawSql(schema.mediaAssets.originalName))
        .limit(BATCH_SIZE);
      if (rows.length === 0) break;
      for (const row of rows) {
        if (row.originalName === UNAVAILABLE) continue;
        await tx
          .update(schema.mediaAssets)
          .set({originalName: row.originalName})
          .where(eq(schema.mediaAssets.id, row.id));
        migratedRows += 1;
      }
    }

    // 5. Push subscriptions
    while (true) {
      const rows = await tx
        .select({
          id: schema.pushSubscriptions.id,
          p256dh: schema.pushSubscriptions.p256dh,
          auth: schema.pushSubscriptions.auth,
        })
        .from(schema.pushSubscriptions)
        .where(
          or(
            unencryptedRawSql(schema.pushSubscriptions.p256dh),
            unencryptedRawSql(schema.pushSubscriptions.auth),
          ),
        )
        .limit(BATCH_SIZE);
      if (rows.length === 0) break;
      for (const row of rows) {
        await tx
          .update(schema.pushSubscriptions)
          .set({
            p256dh: keepValid(row.p256dh),
            auth: keepValid(row.auth),
          })
          .where(eq(schema.pushSubscriptions.id, row.id));
        migratedRows += 1;
      }
    }

    // 6. Email logs
    while (true) {
      const rows = await tx
        .select({
          id: schema.emailLogs.id,
          subject: schema.emailLogs.subject,
          bodyPreview: schema.emailLogs.bodyPreview,
        })
        .from(schema.emailLogs)
        .where(
          or(
            unencryptedRawSql(schema.emailLogs.subject),
            unencryptedRawSql(schema.emailLogs.bodyPreview),
          ),
        )
        .limit(BATCH_SIZE);
      if (rows.length === 0) break;
      for (const row of rows) {
        await tx
          .update(schema.emailLogs)
          .set({
            subject: keepValid(row.subject),
            bodyPreview: keepValid(row.bodyPreview),
          })
          .where(eq(schema.emailLogs.id, row.id));
        migratedRows += 1;
      }
    }

    // 7. Phone change requests
    while (true) {
      const rows = await tx
        .select({
          id: schema.phoneChangeRequests.id,
          reason: schema.phoneChangeRequests.reason,
          reviewNote: schema.phoneChangeRequests.reviewNote,
        })
        .from(schema.phoneChangeRequests)
        .where(
          or(
            unencryptedRawSql(schema.phoneChangeRequests.reason),
            unencryptedRawSql(schema.phoneChangeRequests.reviewNote),
          ),
        )
        .limit(BATCH_SIZE);
      if (rows.length === 0) break;
      for (const row of rows) {
        await tx
          .update(schema.phoneChangeRequests)
          .set({
            reason: keepValid(row.reason),
            reviewNote: keepValid(row.reviewNote),
          })
          .where(eq(schema.phoneChangeRequests.id, row.id));
        migratedRows += 1;
      }
    }

    // 8. Centre events
    while (true) {
      const rows = await tx
        .select({
          id: schema.centreEvents.id,
          title: schema.centreEvents.title,
          summary: schema.centreEvents.summary,
          location: schema.centreEvents.location,
          requirements: schema.centreEvents.requirements,
        })
        .from(schema.centreEvents)
        .where(
          or(
            unencryptedRawSql(schema.centreEvents.title),
            unencryptedRawSql(schema.centreEvents.summary),
            unencryptedRawSql(schema.centreEvents.location),
            unencryptedRawSql(schema.centreEvents.requirements),
          ),
        )
        .limit(BATCH_SIZE);
      if (rows.length === 0) break;
      for (const row of rows) {
        await tx
          .update(schema.centreEvents)
          .set({
            title: keepValid(row.title),
            summary: keepValid(row.summary),
            location: keepValid(row.location),
            requirements: keepValid(row.requirements),
          })
          .where(eq(schema.centreEvents.id, row.id));
        migratedRows += 1;
      }
    }

    // 9. Inquiry tickets
    while (true) {
      const rows = await tx
        .select({
          id: schema.inquiryTickets.id,
          escalationNote: schema.inquiryTickets.escalationNote,
          internalNotes: schema.inquiryTickets.internalNotes,
        })
        .from(schema.inquiryTickets)
        .where(
          or(
            unencryptedRawSql(schema.inquiryTickets.escalationNote),
            unencryptedRawSql(schema.inquiryTickets.internalNotes),
          ),
        )
        .limit(BATCH_SIZE);
      if (rows.length === 0) break;
      for (const row of rows) {
        await tx
          .update(schema.inquiryTickets)
          .set({
            escalationNote: keepValid(row.escalationNote),
            internalNotes: keepValid(row.internalNotes),
          })
          .where(eq(schema.inquiryTickets.id, row.id));
        migratedRows += 1;
      }
    }

    // 10. Department tasks
    while (true) {
      const rows = await tx
        .select({
          id: schema.departmentTasks.id,
          title: schema.departmentTasks.title,
          description: schema.departmentTasks.description,
        })
        .from(schema.departmentTasks)
        .where(
          or(
            unencryptedRawSql(schema.departmentTasks.title),
            unencryptedRawSql(schema.departmentTasks.description),
          ),
        )
        .limit(BATCH_SIZE);
      if (rows.length === 0) break;
      for (const row of rows) {
        await tx
          .update(schema.departmentTasks)
          .set({
            title: keepValid(row.title),
            description: keepValid(row.description),
          })
          .where(eq(schema.departmentTasks.id, row.id));
        migratedRows += 1;
      }
    }

    // 11. Face verifications
    while (true) {
      const rows = await tx
        .select({
          id: schema.faceVerifications.id,
          summary: schema.faceVerifications.summary,
          reviewNote: schema.faceVerifications.reviewNote,
        })
        .from(schema.faceVerifications)
        .where(
          or(
            unencryptedRawSql(schema.faceVerifications.summary),
            unencryptedRawSql(schema.faceVerifications.reviewNote),
          ),
        )
        .limit(BATCH_SIZE);
      if (rows.length === 0) break;
      for (const row of rows) {
        await tx
          .update(schema.faceVerifications)
          .set({
            summary: keepValid(row.summary),
            reviewNote: keepValid(row.reviewNote),
          })
          .where(eq(schema.faceVerifications.id, row.id));
        migratedRows += 1;
      }
    }

    // 11b. National ID verifications
    while (true) {
      const rows = await tx
        .select({
          id: schema.nationalIdVerifications.id,
          summary: schema.nationalIdVerifications.summary,
          reviewNote: schema.nationalIdVerifications.reviewNote,
        })
        .from(schema.nationalIdVerifications)
        .where(
          or(
            unencryptedRawSql(schema.nationalIdVerifications.summary),
            unencryptedRawSql(schema.nationalIdVerifications.reviewNote),
          ),
        )
        .limit(BATCH_SIZE);
      if (rows.length === 0) break;
      for (const row of rows) {
        await tx
          .update(schema.nationalIdVerifications)
          .set({
            summary: keepValid(row.summary),
            reviewNote: keepValid(row.reviewNote),
          })
          .where(eq(schema.nationalIdVerifications.id, row.id));
        migratedRows += 1;
      }
    }

    // 12. Sensitive app_config secrets
    for (const secretKey of ['smtp_pass', 'vapid_private_key'] as const) {
      const val = cfg[secretKey];
      if (val && !isEncryptedTextEnvelope(val)) {
        await tx
          .insert(schema.appConfig)
          .values({key: secretKey, value: encryptText(val)})
          .onConflictDoUpdate({
            target: schema.appConfig.key,
            set: {value: encryptText(val)},
          });
        migratedRows += 1;
      }
    }

    await tx
      .insert(schema.appConfig)
      .values({key: 'at_rest_encryption_v1', value: 'done'})
      .onConflictDoUpdate({
        target: schema.appConfig.key,
        set: {value: 'done'},
      });
  });

  invalidateAppConfigCache();
  return migratedRows;
}

export function getResolvedSqliteDbPath(): string | null {
  if (activeDbDriver !== 'sqlite') return null;
  return getConfiguredSqliteDbPath();
}

export async function createOnlineDatabaseBackup(backupFilePath: string): Promise<{
  driver: DbDriver;
  backupPath: string | null;
  sizeBytes: number | null;
}> {
  if (activeDbDriver === 'postgres') {
    await pingDatabase();
    return {
      driver: 'postgres',
      backupPath: null,
      sizeBytes: null,
    };
  }
  if (!sqliteInstance) {
    throw new Error('SQLite database connection is not open.');
  }
  const resolvedDest = path.resolve(backupFilePath);
  fs.mkdirSync(path.dirname(resolvedDest), {recursive: true});
  await sqliteInstance.backup(resolvedDest);
  const stat = fs.statSync(resolvedDest);
  return {
    driver: 'sqlite',
    backupPath: resolvedDest,
    sizeBytes: stat.size,
  };
}

export async function pingDatabase(): Promise<void> {
  if (activeDbDriver === 'postgres') {
    await pgPoolInstance!.query('SELECT 1');
  } else {
    sqliteInstance!.prepare('SELECT 1').get();
  }
}

export async function closeDatabase(): Promise<void> {
  if (pgPoolInstance) {
    await pgPoolInstance.end();
    pgPoolInstance = null;
  }
  if (sqliteInstance) {
    closeSqliteSafe(sqliteInstance);
    sqliteInstance = null;
  }
}

export async function getDepartmentBySlug(slug: string) {
  const [row] = await db
    .select()
    .from(schema.departments)
    .where(eq(schema.departments.slug, slug))
    .limit(1);
  return row;
}

const APP_CONFIG_CACHE_TTL_MS = 5_000;
let cachedConfigMap: Record<string, string> | null = null;
let cachedConfigMapAt = 0;

export function invalidateAppConfigCache(): void {
  cachedConfigMap = null;
  cachedConfigMapAt = 0;
}

export async function getAppConfigMap(): Promise<Record<string, string>> {
  if (cachedConfigMap && Date.now() - cachedConfigMapAt < APP_CONFIG_CACHE_TTL_MS) {
    return {...cachedConfigMap};
  }
  const rows = await db.select().from(schema.appConfig);
  const map: Record<string, string> = {};
  for (const r of rows) {
    if (r.key === 'system_encryption_key') continue;
    map[r.key] = r.value;
  }
  cachedConfigMap = map;
  cachedConfigMapAt = Date.now();
  return {...map};
}

export async function setAppConfigValue(key: string, value: string): Promise<void> {
  await db
    .insert(schema.appConfig)
    .values({key, value})
    .onConflictDoUpdate({
      target: schema.appConfig.key,
      set: {value},
    });
  if (cachedConfigMap && key !== 'system_encryption_key') {
    cachedConfigMap[key] = value;
  }
}

export async function cleanupExpiredAuthRecords(): Promise<void> {
  const nowSec = Math.floor(Date.now() / 1000);
  const nowIso = new Date().toISOString();
  await db.delete(schema.userSessions).where(lt(schema.userSessions.expiresAt, nowSec));
  await db
    .delete(schema.passwordResetTokens)
    .where(or(lt(schema.passwordResetTokens.expiresAt, nowIso)));
  await db
    .delete(schema.emailOtpChallenges)
    .where(lt(schema.emailOtpChallenges.expiresAt, nowIso));
}
