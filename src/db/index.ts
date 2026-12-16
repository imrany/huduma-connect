import 'dotenv/config';
import crypto from 'crypto';
import Database from 'better-sqlite3';
import {eq, lt, or, sql} from 'drizzle-orm';
import {drizzle as drizzleSqlite} from 'drizzle-orm/better-sqlite3';
import {drizzle as drizzlePg, type NodePgDatabase} from 'drizzle-orm/node-postgres';
import fs from 'fs';
import path from 'path';
import {Pool, type PoolConfig} from 'pg';
import {
  configureEncryptionMasterSecret,
  encryptText,
  isEncryptedTextEnvelope,
} from '../../server/crypto.ts';
import {resolveDbDriver, type DbDriver} from './driver.ts';
import {
  getMigrationStatus,
  runDatabaseMigrations,
  type MigrationRunResult,
  type MigrationStatusReport,
} from './migrator.ts';
import * as schema from './schema.ts';
import * as pgSchema from './schema.pg.ts';
import * as sqliteSchema from './schema.sqlite.ts';

export type AppDatabase = NodePgDatabase<typeof pgSchema>;
export const activeDbDriver: DbDriver = resolveDbDriver();

let sqliteInstance: Database.Database | null = null;
let pgPoolInstance: Pool | null = null;

function createPostgresPool(): Pool {
  const databaseUrl = process.env.DATABASE_URL?.trim();
  const host = (process.env.PGHOST || process.env.SQL_HOST || '').trim();
  const user = (process.env.PGUSER || process.env.SQL_USER || '').trim();
  const password = process.env.PGPASSWORD ?? process.env.SQL_PASSWORD;
  const database = (process.env.PGDATABASE || process.env.SQL_DB_NAME || '').trim();
  const port = Number(process.env.PGPORT || 5432) || 5432;

  const max = Math.min(100, Math.max(2, Number(process.env.PG_POOL_MAX) || 25));
  const min = Math.max(0, Math.min(max, Number(process.env.PG_POOL_MIN) || 2));
  const idleTimeoutMillis = Math.max(1000, Number(process.env.PG_IDLE_TIMEOUT_MS) || 30000);
  const connectionTimeoutMillis = Math.max(
    1000,
    Number(process.env.PG_CONNECTION_TIMEOUT_MS) || 10000,
  );
  const statementTimeout = Math.max(1000, Number(process.env.PG_STATEMENT_TIMEOUT_MS) || 15000);

  const rawSsl = (process.env.PGSSL || '').trim().toLowerCase();
  const ssl =
    rawSsl === 'true' || rawSsl === 'require' || rawSsl === '1'
      ? {rejectUnauthorized: process.env.PGSSL_REJECT_UNAUTHORIZED !== 'false'}
      : rawSsl === 'no-verify'
        ? {rejectUnauthorized: false}
        : undefined;

  let config: PoolConfig;
  if (host && database && user) {
    config = {
      host,
      port,
      user,
      password,
      database,
      max,
      min,
      idleTimeoutMillis,
      connectionTimeoutMillis,
      statement_timeout: statementTimeout,
      keepAlive: true,
      allowExitOnIdle: false,
      ...(ssl ? {ssl} : {}),
    };
  } else if (databaseUrl && /^postgres(ql)?:\/\//i.test(databaseUrl)) {
    config = {
      connectionString: databaseUrl,
      max,
      min,
      idleTimeoutMillis,
      connectionTimeoutMillis,
      statement_timeout: statementTimeout,
      keepAlive: true,
      allowExitOnIdle: false,
      ...(ssl ? {ssl} : {}),
    };
  } else {
    throw new Error(
      'DB_DRIVER=postgres selected, but PostgreSQL connection settings are missing. Set DATABASE_URL or PGHOST, PGUSER, PGPASSWORD, and PGDATABASE (or SQL_HOST, SQL_USER, SQL_PASSWORD, SQL_DB_NAME).',
    );
  }

  const pool = new Pool(config);
  pool.on('error', (err) => {
    console.error('Unexpected PostgreSQL pool error:', err);
  });
  return pool;
}

function createDbInstance(): AppDatabase {
  if (activeDbDriver === 'postgres') {
    pgPoolInstance = createPostgresPool();
    return drizzlePg(pgPoolInstance, {schema: pgSchema}) as unknown as AppDatabase;
  }

  const rawDataDir = process.env.DATA_DIR?.trim();
  const baseDataDir = rawDataDir ? path.resolve(process.cwd(), rawDataDir) : process.cwd();
  const rawDbPath = process.env.DB_PATH?.trim();
  const dbPath = rawDbPath
    ? path.resolve(process.cwd(), rawDbPath)
    : path.resolve(baseDataDir, 'huduma.db');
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
  sqliteInstance = sqlite;

  return drizzleSqlite(sqlite, {schema: sqliteSchema}) as unknown as AppDatabase;
}

export const db: AppDatabase = createDbInstance();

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
  const migrationResult = await runPendingMigrations();
  if (migrationResult.applied.length > 0) {
    const names = migrationResult.applied.map((m) => m.filename).join(', ');
    console.log(
      `Applied ${migrationResult.applied.length} database migration(s) (${activeDbDriver}): ${names}`,
    );
  }
  await initAtRestEncryptionKey();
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
  const rawDataDir = process.env.DATA_DIR?.trim();
  const baseDataDir = rawDataDir ? path.resolve(process.cwd(), rawDataDir) : process.cwd();
  const rawDbPath = process.env.DB_PATH?.trim();
  return rawDbPath ? path.resolve(process.cwd(), rawDbPath) : path.resolve(baseDataDir, 'huduma.db');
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
    try {
      sqliteInstance.pragma('optimize');
      sqliteInstance.pragma('wal_checkpoint(TRUNCATE)');
    } catch {
      // ignore optimization errors on close
    }
    sqliteInstance.close();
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

let cachedConfigMap: Record<string, string> | null = null;

export function invalidateAppConfigCache(): void {
  cachedConfigMap = null;
}

export async function getAppConfigMap(): Promise<Record<string, string>> {
  if (cachedConfigMap) return {...cachedConfigMap};
  const rows = await db.select().from(schema.appConfig);
  const map: Record<string, string> = {};
  for (const r of rows) {
    if (r.key === 'system_encryption_key') continue;
    map[r.key] = r.value;
  }
  cachedConfigMap = map;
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
