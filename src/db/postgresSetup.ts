import crypto from 'crypto';
import type Database from 'better-sqlite3';
import BetterSqlite3 from 'better-sqlite3';
import fs from 'fs';
import net from 'net';
import path from 'path';
import {Pool, type PoolClient, type PoolConfig} from 'pg';
import {decryptScopedSecret, encryptScopedSecret} from '../../server/crypto.ts';
import {
  getConfiguredSqliteDbPath,
  getRuntimeDbConfigFilePath,
  type DbDriver,
} from './driver.ts';
import {runDatabaseMigrations, type MigrationRunResult} from './migrator.ts';

export type PgSslMode = 'auto' | 'require' | 'no-verify' | 'disable';

export interface ParsedPostgresConfig {
  host: string;
  port: number;
  user: string;
  password: string;
  database: string;
  sslMode: PgSslMode;
}

export interface MaskedPostgresTarget {
  host: string;
  port: number;
  database: string;
  sslMode: PgSslMode;
  hasPassword: boolean;
}

export interface SqliteBackupMeta {
  lastBackupAt: string;
  totalTables: number;
  totalRows: number;
  sourceHost: string | null;
  sourceDatabase: string | null;
}

export interface LocalSqliteBackupStatus {
  exists: boolean;
  filename: string;
  sizeBytes: number;
  totalTables: number;
  totalRows: number;
  hasAdmin: boolean;
  lastBackupAt: string | null;
  sourceHost: string | null;
  sourceDatabase: string | null;
}

export interface RuntimeDbProfileFile {
  version: 1;
  driver: DbDriver;
  target: MaskedPostgresTarget | null;
  encryptedPayload?: string;
  sqliteBackup?: SqliteBackupMeta | null;
  updatedAt: string;
}

export interface PostgresProbeResult {
  reachable: boolean;
  databaseExists: boolean;
  willAutoCreate: boolean;
  canCreateDb: boolean;
  serverVersion: string | null;
  latencyMs: number;
  target: MaskedPostgresTarget;
  existingTablesCount: number;
  hasExistingData: boolean;
  existingUsersCount: number;
  hasExistingAdmin: boolean;
}

export interface TableCopyStats {
  table: string;
  rowsCopied: number;
}

export interface FullMigrationReport {
  createdDatabase: boolean;
  serverVersion: string | null;
  target: MaskedPostgresTarget;
  migrationRunResult: MigrationRunResult;
  tablesMigrated: TableCopyStats[];
  totalRowsCopied: number;
  durationMs: number;
}

const PG_DB_NAME_RE = /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,62}$/;
const IDENTIFIER_RE = /^[a-zA-Z_][a-zA-Z0-9_]*$/;

const BLOCKED_METADATA_HOSTS = new Set([
  'metadata.google.internal',
  'metadata.goog',
  'metadata',
  '169.254.169.254',
  '100.100.100.200',
  'fd00:ec2::254',
  '0.0.0.0',
  '::',
]);

/**
 * Exact foreign-key topological order across all 38 Huduma Guide tables.
 * `app_config` is copied first so `system_encryption_key` and `system_signing_secret`
 * stay consistent with encrypted text columns and active user sessions.
 */
export const MIGRATION_TABLE_ORDER = [
  'app_config',
  'departments',
  'users',
  'email_logs',
  'recovery_codes',
  'password_reset_tokens',
  'email_otp_challenges',
  'user_departments',
  'user_sessions',
  'user_devices',
  'user_face_references',
  'push_subscriptions',
  'phone_change_requests',
  'room_members',
  'messages',
  'media_assets',
  'reactions',
  'polls',
  'poll_options',
  'poll_votes',
  'centre_events',
  'event_rsvps',
  'event_images',
  'sponsors',
  'event_sponsors',
  'sponsor_ad_campaigns',
  'ad_daily_stats',
  'inquiry_tickets',
  'department_tasks',
  'face_verifications',
  'national_id_verifications',
  'compliance_audit_logs',
  'data_export_requests',
  'department_data_access_requests',
  'direct_conversations',
  'direct_messages',
  'direct_media_assets',
  'direct_reactions',
] as const;

export function maskPostgresConfig(config: ParsedPostgresConfig): MaskedPostgresTarget {
  return {
    host: config.host,
    port: config.port,
    database: config.database,
    sslMode: config.sslMode,
    hasPassword: config.password.length > 0,
  };
}

function isBlockedMetadataHost(hostname: string): boolean {
  const clean = hostname.trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!clean) return true;
  if (BLOCKED_METADATA_HOSTS.has(clean)) return true;
  if (clean.endsWith('.metadata.google.internal') || clean.endsWith('.internal')) {
    if (clean.includes('metadata')) return true;
  }
  const ipVer = net.isIP(clean);
  if (ipVer === 4) {
    if (clean.startsWith('169.254.')) return true;
    if (clean.startsWith('0.')) return true;
  }
  if (ipVer === 6) {
    if (clean.startsWith('fe80:') || clean === '::') return true;
  }
  return false;
}

export function normalizeSslMode(raw: unknown): PgSslMode {
  if (typeof raw !== 'string') return 'auto';
  const v = raw.trim().toLowerCase();
  if (v === 'disable' || v === 'false' || v === '0') return 'disable';
  if (v === 'no-verify' || v === 'allow' || v === 'prefer') return 'no-verify';
  if (v === 'require' || v === 'verify-ca' || v === 'verify-full' || v === 'true' || v === '1') {
    return 'require';
  }
  return 'auto';
}

export function parseAndValidatePostgresUrl(
  rawUrl: string,
  requestedSslMode?: PgSslMode | string,
): ParsedPostgresConfig {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) {
    throw new Error('Provide an external PostgreSQL connection URL.');
  }
  if (trimmed.length > 2048) {
    throw new Error('PostgreSQL connection URL is too long.');
  }
  if (/[\r\n\0\s]/.test(trimmed)) {
    throw new Error('PostgreSQL connection URL cannot contain spaces or line breaks.');
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error(
      'Invalid PostgreSQL URL format. Expected postgresql://user:password@host:5432/database',
    );
  }

  const protocol = parsed.protocol.toLowerCase();
  if (protocol !== 'postgres:' && protocol !== 'postgresql:') {
    throw new Error('Database URL must start with postgres:// or postgresql://');
  }

  const host = parsed.hostname.trim().replace(/^\[|\]$/g, '');
  if (!host) {
    throw new Error('PostgreSQL URL must include a server hostname.');
  }
  if (isBlockedMetadataHost(host)) {
    throw new Error('That destination host is blocked for security reasons.');
  }

  const port = parsed.port ? Number(parsed.port) : 5432;
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('PostgreSQL port must be a whole number between 1 and 65535.');
  }

  let user = '';
  let password = '';
  try {
    user = decodeURIComponent(parsed.username || '').trim();
    password = decodeURIComponent(parsed.password || '');
  } catch {
    throw new Error('Invalid percent-encoded characters in PostgreSQL username or password.');
  }

  if (!user) {
    throw new Error('PostgreSQL URL must include a database username.');
  }

  let database = '';
  try {
    database = decodeURIComponent(parsed.pathname.replace(/^\/+/, '').split('/')[0] || '').trim();
  } catch {
    throw new Error('Invalid percent-encoded database name in PostgreSQL URL.');
  }

  if (!database) {
    throw new Error(
      'Include the target database name at the end of the URL, e.g. postgresql://user:pass@host:5432/huduma_hub',
    );
  }
  if (!PG_DB_NAME_RE.test(database)) {
    throw new Error(
      'Database name may only contain letters, numbers, hyphens, and underscores (1–63 characters, starting with a letter or digit).',
    );
  }

  const explicitSsl =
    requestedSslMode && requestedSslMode !== 'auto'
      ? normalizeSslMode(requestedSslMode)
      : undefined;
  const querySslParam = parsed.searchParams.get('sslmode') || parsed.searchParams.get('ssl');
  const sslMode: PgSslMode = explicitSsl ?? normalizeSslMode(querySslParam || 'auto');

  return {
    host,
    port,
    user,
    password,
    database,
    sslMode,
  };
}

export function buildPgSslOption(
  sslMode: PgSslMode,
  host: string,
): PoolConfig['ssl'] {
  if (sslMode === 'disable') return undefined;
  if (sslMode === 'no-verify') return {rejectUnauthorized: false};
  if (sslMode === 'require') return {rejectUnauthorized: true};
  const lower = host.toLowerCase();
  if (lower === 'localhost' || lower === '127.0.0.1' || lower === '::1') {
    return undefined;
  }
  return {rejectUnauthorized: true};
}

export function buildPgPoolConfig(
  cfg: ParsedPostgresConfig,
  overrideDatabase?: string,
  options?: {
    max?: number;
    min?: number;
    idleTimeoutMillis?: number;
    connectionTimeoutMillis?: number;
    statementTimeout?: number;
  },
): PoolConfig {
  const max = Math.min(100, Math.max(2, options?.max ?? (Number(process.env.PG_POOL_MAX) || 25)));
  const min = Math.max(0, Math.min(max, options?.min ?? (Number(process.env.PG_POOL_MIN) || 2)));
  const idleTimeoutMillis = Math.max(
    1000,
    options?.idleTimeoutMillis ?? (Number(process.env.PG_IDLE_TIMEOUT_MS) || 30000),
  );
  const connectionTimeoutMillis = Math.max(
    1000,
    options?.connectionTimeoutMillis ?? (Number(process.env.PG_CONNECTION_TIMEOUT_MS) || 12000),
  );
  const statementTimeout = Math.max(
    1000,
    options?.statementTimeout ?? (Number(process.env.PG_STATEMENT_TIMEOUT_MS) || 30000),
  );
  const ssl = buildPgSslOption(cfg.sslMode, cfg.host);

  return {
    host: cfg.host,
    port: cfg.port,
    user: cfg.user,
    password: cfg.password,
    database: overrideDatabase || cfg.database,
    max,
    min,
    idleTimeoutMillis,
    connectionTimeoutMillis,
    statement_timeout: statementTimeout,
    keepAlive: true,
    allowExitOnIdle: false,
    ...(ssl ? {ssl} : {}),
  };
}

export function sanitizePgErrorMessage(err: unknown): string {
  const pgErr = err as {code?: string; message?: string; detail?: string} | null;
  const code = typeof pgErr?.code === 'string' ? pgErr.code : '';
  const rawMessage = (pgErr?.message || (err instanceof Error ? err.message : String(err || '')))
    .replace(/postgres(?:ql)?:\/\/[^\s'"]+/gi, '[redacted-db-url]')
    .replace(/(password\s*[:=]\s*)[^\s,;]+/gi, '$1[redacted]');

  if (code === '28P01' || code === '28000') {
    return 'PostgreSQL authentication failed. Check the database username and password.';
  }
  if (code === '3D000') {
    return 'Target PostgreSQL database does not exist on the server.';
  }
  if (code === '42501') {
    return 'The PostgreSQL user does not have permission to create or modify the database (needs CREATEDB or pre-created database).';
  }
  if (code === 'ENOTFOUND' || rawMessage.includes('ENOTFOUND')) {
    return 'Could not resolve the PostgreSQL hostname. Check the server address in the URL.';
  }
  if (code === 'ECONNREFUSED' || rawMessage.includes('ECONNREFUSED')) {
    return 'Connection refused by PostgreSQL server. Verify the host, port, and firewall/public access settings.';
  }
  if (code === 'ETIMEDOUT' || rawMessage.toLowerCase().includes('timeout')) {
    return 'Connection to the PostgreSQL server timed out. Check host reachability and firewall rules.';
  }
  if (
    code === 'SELF_SIGNED_CERT_IN_CHAIN' ||
    code === 'DEPTH_ZERO_SELF_SIGNED_CERT' ||
    code === 'UNABLE_TO_VERIFY_LEAF_SIGNATURE' ||
    rawMessage.toLowerCase().includes('self-signed certificate') ||
    rawMessage.toLowerCase().includes('unable to verify')
  ) {
    return 'TLS certificate verification failed for this PostgreSQL host. Choose "Allow self-signed TLS (no-verify)" in SSL mode if your managed host uses a custom certificate.';
  }
  if (rawMessage.toLowerCase().includes('does not support ssl')) {
    return 'The PostgreSQL server does not support TLS connections. Select "Disable TLS" in SSL mode or enable SSL on the server.';
  }
  if (
    rawMessage.toLowerCase().includes('ssl') &&
    (rawMessage.toLowerCase().includes('pg_hba') || rawMessage.toLowerCase().includes('off'))
  ) {
    return 'The PostgreSQL server requires an encrypted TLS connection. Switch SSL mode to "Require TLS" or "Allow self-signed TLS (no-verify)".';
  }
  return rawMessage || 'PostgreSQL connection failed.';
}

async function inspectTargetDatabaseState(pool: Pool): Promise<{
  serverVersion: string | null;
  existingTablesCount: number;
  hasExistingData: boolean;
  existingUsersCount: number;
  hasExistingAdmin: boolean;
}> {
  const versionRes = await pool.query<{server_version: string}>('SELECT version() AS server_version');
  const serverVersion = versionRes.rows[0]?.server_version || null;

  const tablesRes = await pool.query<{table_name: string}>(
    "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE'",
  );
  const existingTables = new Set(tablesRes.rows.map((r) => r.table_name));
  const existingTablesCount = tablesRes.rows.filter((r) => r.table_name !== 'schema_migrations').length;

  let existingUsersCount = 0;
  let hasExistingAdmin = false;
  if (existingTables.has('users')) {
    const countsRes = await pool.query<{total_users: string; admin_users: string}>(
      "SELECT COUNT(*)::text AS total_users, COUNT(*) FILTER (WHERE role = 'admin')::text AS admin_users FROM users",
    );
    existingUsersCount = Number(countsRes.rows[0]?.total_users || 0);
    hasExistingAdmin = Number(countsRes.rows[0]?.admin_users || 0) > 0;
  }

  let hasExistingData = existingUsersCount > 0;
  if (!hasExistingData && existingTables.size > 0) {
    for (const candidate of MIGRATION_TABLE_ORDER) {
      if (!existingTables.has(candidate) || !IDENTIFIER_RE.test(candidate)) continue;
      const existsRes = await pool.query<{has_row: boolean}>(
        `SELECT EXISTS (SELECT 1 FROM "${candidate}" LIMIT 1) AS has_row`,
      );
      if (existsRes.rows[0]?.has_row) {
        hasExistingData = true;
        break;
      }
    }
  }

  return {
    serverVersion,
    existingTablesCount,
    hasExistingData,
    existingUsersCount,
    hasExistingAdmin,
  };
}

async function openMaintenancePool(config: ParsedPostgresConfig): Promise<{
  pool: Pool;
  serverVersion: string | null;
}> {
  const maintenanceDbs = ['postgres', 'template1'].filter((name) => name !== config.database);
  let lastErr: unknown = null;

  for (const maintDb of maintenanceDbs) {
    const maintPool = new Pool(
      buildPgPoolConfig(config, maintDb, {max: 2, min: 0, idleTimeoutMillis: 5000}),
    );
    maintPool.on('error', () => {
      // suppress background errors on short-lived maintenance pool
    });
    try {
      const vRes = await maintPool.query<{server_version: string}>(
        'SELECT version() AS server_version',
      );
      return {
        pool: maintPool,
        serverVersion: vRes.rows[0]?.server_version || null,
      };
    } catch (err) {
      lastErr = err;
      await maintPool.end().catch(() => {});
      const code = (err as {code?: string})?.code;
      if (code === '3D000') {
        continue;
      }
      throw err;
    }
  }

  throw lastErr || new Error('Could not connect to PostgreSQL maintenance database.');
}

export async function probePostgresConnection(
  config: ParsedPostgresConfig,
): Promise<PostgresProbeResult> {
  const startedAt = Date.now();
  const targetPool = new Pool(
    buildPgPoolConfig(config, config.database, {max: 2, min: 0, idleTimeoutMillis: 5000}),
  );
  targetPool.on('error', () => {
    // suppress background error on short-lived probe pool
  });

  try {
    const state = await inspectTargetDatabaseState(targetPool);
    return {
      reachable: true,
      databaseExists: true,
      willAutoCreate: false,
      canCreateDb: true,
      serverVersion: state.serverVersion,
      latencyMs: Math.max(1, Date.now() - startedAt),
      target: maskPostgresConfig(config),
      existingTablesCount: state.existingTablesCount,
      hasExistingData: state.hasExistingData,
      existingUsersCount: state.existingUsersCount,
      hasExistingAdmin: state.hasExistingAdmin,
    };
  } catch (err) {
    const code = (err as {code?: string})?.code;
    if (code !== '3D000') {
      throw new Error(sanitizePgErrorMessage(err));
    }
    const {pool: maintPool, serverVersion} = await openMaintenancePool(config).catch((mErr) => {
      throw new Error(sanitizePgErrorMessage(mErr));
    });
    try {
      const roleRes = await maintPool.query<{can_create_db: boolean}>(
        'SELECT (r.rolcreatedb OR r.rolsuper) AS can_create_db FROM pg_roles r WHERE r.rolname = current_user',
      );
      const canCreateDb = Boolean(roleRes.rows[0]?.can_create_db);
      return {
        reachable: true,
        databaseExists: false,
        willAutoCreate: true,
        canCreateDb,
        serverVersion,
        latencyMs: Math.max(1, Date.now() - startedAt),
        target: maskPostgresConfig(config),
        existingTablesCount: 0,
        hasExistingData: false,
        existingUsersCount: 0,
        hasExistingAdmin: false,
      };
    } catch (mErr) {
      throw new Error(sanitizePgErrorMessage(mErr));
    } finally {
      await maintPool.end().catch(() => {});
    }
  } finally {
    await targetPool.end().catch(() => {});
  }
}

export async function ensurePostgresDatabaseAndPool(
  config: ParsedPostgresConfig,
  options?: {autoCreateDatabase?: boolean},
): Promise<{
  pool: Pool;
  createdDatabase: boolean;
  serverVersion: string | null;
  hasExistingData: boolean;
  existingTablesCount: number;
  existingUsersCount: number;
  hasExistingAdmin: boolean;
}> {
  const autoCreate = options?.autoCreateDatabase !== false;
  if (!PG_DB_NAME_RE.test(config.database)) {
    throw new Error('Invalid PostgreSQL database name.');
  }

  let targetPool = new Pool(buildPgPoolConfig(config, config.database));
  targetPool.on('error', (err) => {
    console.error('Unexpected PostgreSQL pool error:', sanitizePgErrorMessage(err));
  });

  try {
    const state = await inspectTargetDatabaseState(targetPool);
    return {
      pool: targetPool,
      createdDatabase: false,
      ...state,
    };
  } catch (err) {
    await targetPool.end().catch(() => {});
    const code = (err as {code?: string})?.code;
    if (code !== '3D000' || !autoCreate) {
      throw new Error(sanitizePgErrorMessage(err));
    }

    const {pool: maintPool} = await openMaintenancePool(config).catch((mErr) => {
      throw new Error(sanitizePgErrorMessage(mErr));
    });

    try {
      const checkExisting = await maintPool.query<{exists: boolean}>(
        'SELECT EXISTS (SELECT 1 FROM pg_database WHERE datname = $1) AS exists',
        [config.database],
      );
      if (!checkExisting.rows[0]?.exists) {
        // PG does not support bind parameters for CREATE DATABASE; identifier is strictly allowlisted by PG_DB_NAME_RE.
        await maintPool.query(`CREATE DATABASE "${config.database}"`);
      }
    } catch (createErr) {
      const createCode = (createErr as {code?: string})?.code;
      // 42P04 = duplicate_database (race condition safe)
      if (createCode !== '42P04') {
        throw new Error(sanitizePgErrorMessage(createErr));
      }
    } finally {
      await maintPool.end().catch(() => {});
    }

    targetPool = new Pool(buildPgPoolConfig(config, config.database));
    targetPool.on('error', (poolErr) => {
      console.error('Unexpected PostgreSQL pool error:', sanitizePgErrorMessage(poolErr));
    });
    try {
      const state = await inspectTargetDatabaseState(targetPool);
      return {
        pool: targetPool,
        createdDatabase: true,
        ...state,
      };
    } catch (reconnectErr) {
      await targetPool.end().catch(() => {});
      throw new Error(sanitizePgErrorMessage(reconnectErr));
    }
  }
}

export class TargetPostgresNotEmptyError extends Error {
  readonly existingTablesCount: number;
  readonly existingUsersCount: number;

  constructor(existingTablesCount: number, existingUsersCount: number) {
    super(
      `Target PostgreSQL database already contains data (${existingUsersCount} user record${existingUsersCount === 1 ? '' : 's'}). Enable "Overwrite existing PostgreSQL data" to replace it cleanly.`,
    );
    this.name = 'TargetPostgresNotEmptyError';
    this.existingTablesCount = existingTablesCount;
    this.existingUsersCount = existingUsersCount;
  }
}

function coerceValueForPgColumn(val: unknown, pgDataType: string): unknown {
  if (val === undefined || val === null) return null;
  const dt = pgDataType.toLowerCase();
  if (dt === 'boolean') {
    if (typeof val === 'boolean') return val;
    if (typeof val === 'number') return val !== 0;
    const s = String(val).trim().toLowerCase();
    return s === '1' || s === 'true' || s === 't' || s === 'yes';
  }
  if (dt === 'integer' || dt === 'smallint') {
    if (typeof val === 'number') return Math.trunc(val);
    const n = Number(val);
    return Number.isFinite(n) ? Math.trunc(n) : null;
  }
  if (dt === 'bigint') {
    if (typeof val === 'bigint') return val.toString();
    if (typeof val === 'number') return Math.trunc(val);
    const s = String(val).trim();
    return /^-?\d+$/.test(s) ? s : null;
  }
  if (Buffer.isBuffer(val)) {
    return val.toString('utf8');
  }
  return String(val);
}

async function resetPgTableSequence(client: PoolClient, tableName: string): Promise<void> {
  if (!IDENTIFIER_RE.test(tableName)) return;
  const seqRes = await client.query<{seq_name: string | null}>(
    "SELECT pg_get_serial_sequence($1, 'id') AS seq_name",
    [`public.${tableName}`],
  );
  const seqName = seqRes.rows[0]?.seq_name;
  if (!seqName) return;

  const statsRes = await client.query<{max_id: string | null}>(
    `SELECT MAX("id")::text AS max_id FROM "${tableName}"`,
  );
  const maxIdStr = statsRes.rows[0]?.max_id;
  if (maxIdStr === null || maxIdStr === undefined) {
    await client.query('SELECT setval($1::regclass, 1, false)', [seqName]);
  } else {
    await client.query('SELECT setval($1::regclass, $2::bigint, true)', [seqName, maxIdStr]);
  }
}

export async function migrateSqliteDataToPostgres(
  sqlite: Database.Database,
  pgPool: Pool,
  options?: {overwriteExisting?: boolean},
): Promise<{
  tablesMigrated: TableCopyStats[];
  totalRowsCopied: number;
  migrationRunResult: MigrationRunResult;
}> {
  const migrationRunResult = await runDatabaseMigrations({
    driver: 'postgres',
    pgPool,
  });

  const existingState = await inspectTargetDatabaseState(pgPool);
  if (existingState.hasExistingData && !options?.overwriteExisting) {
    throw new TargetPostgresNotEmptyError(
      existingState.existingTablesCount,
      existingState.existingUsersCount,
    );
  }

  const sqliteTableRows = sqlite
    .prepare("SELECT name FROM sqlite_master WHERE type='table'")
    .all() as Array<{name: string}>;
  const sqliteTableSet = new Set(sqliteTableRows.map((r) => r.name));

  const client = await pgPool.connect();
  const tablesMigrated: TableCopyStats[] = [];
  let totalRowsCopied = 0;

  try {
    await client.query('BEGIN');

    if (existingState.hasExistingData && options?.overwriteExisting) {
      const truncateTargets = [...MIGRATION_TABLE_ORDER]
        .reverse()
        .filter((t) => IDENTIFIER_RE.test(t))
        .map((t) => `"${t}"`);
      if (truncateTargets.length > 0) {
        await client.query(`TRUNCATE TABLE ${truncateTargets.join(', ')} RESTART IDENTITY CASCADE`);
      }
    }

    for (const tableName of MIGRATION_TABLE_ORDER) {
      if (!IDENTIFIER_RE.test(tableName) || !sqliteTableSet.has(tableName)) {
        continue;
      }

      const sqliteCols = sqlite
        .prepare(`PRAGMA table_info("${tableName}")`)
        .all() as Array<{name: string}>;
      const sqliteColSet = new Set(sqliteCols.map((c) => c.name));

      const pgColRes = await client.query<{column_name: string; data_type: string}>(
        "SELECT column_name, data_type FROM information_schema.columns WHERE table_schema = 'public' AND table_name = $1 ORDER BY ordinal_position",
        [tableName],
      );

      const commonCols = pgColRes.rows.filter(
        (c) => IDENTIFIER_RE.test(c.column_name) && sqliteColSet.has(c.column_name),
      );
      if (commonCols.length === 0) {
        tablesMigrated.push({table: tableName, rowsCopied: 0});
        continue;
      }

      const colNames = commonCols.map((c) => c.column_name);
      const quotedCols = colNames.map((c) => `"${c}"`).join(', ');
      const sourceRows = sqlite
        .prepare(`SELECT ${quotedCols} FROM "${tableName}" ORDER BY rowid ASC`)
        .all() as Array<Record<string, unknown>>;

      if (sourceRows.length > 0) {
        const batchSize = Math.max(1, Math.min(200, Math.floor(10000 / commonCols.length)));
        for (let offset = 0; offset < sourceRows.length; offset += batchSize) {
          const batch = sourceRows.slice(offset, offset + batchSize);
          const params: unknown[] = [];
          const valueTuples: string[] = [];

          for (const row of batch) {
            const placeholders: string[] = [];
            for (const colMeta of commonCols) {
              params.push(coerceValueForPgColumn(row[colMeta.column_name], colMeta.data_type));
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

      if (colNames.includes('id')) {
        await resetPgTableSequence(client, tableName);
      }

      tablesMigrated.push({table: tableName, rowsCopied: sourceRows.length});
      totalRowsCopied += sourceRows.length;
    }

    await client.query('COMMIT');
    return {
      tablesMigrated,
      totalRowsCopied,
      migrationRunResult,
    };
  } catch (err) {
    try {
      await client.query('ROLLBACK');
    } catch {
      // ignore rollback failure
    }
    throw err;
  } finally {
    client.release();
  }
}

function coerceValueForSqliteColumn(val: unknown): unknown {
  if (val === undefined || val === null) return null;
  if (typeof val === 'boolean') return val ? 1 : 0;
  if (typeof val === 'bigint') return val.toString();
  if (val instanceof Date) return val.toISOString();
  if (Buffer.isBuffer(val)) return val;
  if (typeof val === 'number') return Number.isFinite(val) ? val : null;
  if (typeof val === 'object') return JSON.stringify(val);
  return String(val);
}

export async function backupPostgresToStagingSqlite(
  pgPool: Pool,
  stagingSqlitePath: string,
): Promise<{
  tablesBackedUp: TableCopyStats[];
  totalRowsCopied: number;
}> {
  fs.mkdirSync(path.dirname(stagingSqlitePath), {recursive: true});
  for (const suffix of ['', '-wal', '-shm']) {
    const p = `${stagingSqlitePath}${suffix}`;
    if (fs.existsSync(p)) {
      fs.unlinkSync(p);
    }
  }

  const stagingDb = new BetterSqlite3(stagingSqlitePath);
  const pgClient = await pgPool.connect();
  const tablesBackedUp: TableCopyStats[] = [];
  let totalRowsCopied = 0;
  let pgTxOpen = false;

  try {
    stagingDb.pragma('journal_mode = WAL');
    stagingDb.pragma('foreign_keys = ON');
    stagingDb.pragma('busy_timeout = 5000');

    await runDatabaseMigrations({
      driver: 'sqlite',
      sqlite: stagingDb,
    });

    await pgClient.query('BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY');
    pgTxOpen = true;

    const pgTablesRes = await pgClient.query<{table_name: string}>(
      "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE'",
    );
    const pgTableSet = new Set(pgTablesRes.rows.map((r) => r.table_name));

    const sqliteTableRows = stagingDb
      .prepare("SELECT name FROM sqlite_master WHERE type='table'")
      .all() as Array<{name: string}>;
    const sqliteTableSet = new Set(sqliteTableRows.map((r) => r.name));

    stagingDb.exec('BEGIN IMMEDIATE');
    try {
      for (const tableName of MIGRATION_TABLE_ORDER) {
        if (
          !IDENTIFIER_RE.test(tableName) ||
          !pgTableSet.has(tableName) ||
          !sqliteTableSet.has(tableName)
        ) {
          continue;
        }

        const sqliteCols = stagingDb
          .prepare(`PRAGMA table_info("${tableName}")`)
          .all() as Array<{name: string}>;
        const sqliteColSet = new Set(sqliteCols.map((c) => c.name));

        const pgColRes = await pgClient.query<{column_name: string}>(
          "SELECT column_name FROM information_schema.columns WHERE table_schema = 'public' AND table_name = $1 ORDER BY ordinal_position",
          [tableName],
        );

        const commonCols = pgColRes.rows
          .map((c) => c.column_name)
          .filter((name) => IDENTIFIER_RE.test(name) && sqliteColSet.has(name));

        if (commonCols.length === 0) {
          tablesBackedUp.push({table: tableName, rowsCopied: 0});
          continue;
        }

        const quotedCols = commonCols.map((c) => `"${c}"`).join(', ');
        const orderClause = commonCols.includes('id') ? 'ORDER BY "id" ASC' : '';
        const srcRowsRes = await pgClient.query<Record<string, unknown>>(
          `SELECT ${quotedCols} FROM "${tableName}" ${orderClause}`,
        );
        const rows = srcRowsRes.rows;

        if (rows.length > 0) {
          // Keep well under SQLite's default 999 bind parameter limit for universal compatibility.
          const batchSize = Math.max(1, Math.min(100, Math.floor(800 / commonCols.length)));
          const rowTuple = `(${commonCols.map(() => '?').join(', ')})`;

          for (let offset = 0; offset < rows.length; offset += batchSize) {
            const batch = rows.slice(offset, offset + batchSize);
            const params: unknown[] = [];
            const tuples: string[] = [];
            for (const row of batch) {
              for (const col of commonCols) {
                params.push(coerceValueForSqliteColumn(row[col]));
              }
              tuples.push(rowTuple);
            }
            stagingDb
              .prepare(`INSERT INTO "${tableName}" (${quotedCols}) VALUES ${tuples.join(', ')}`)
              .run(...params);
          }
        }

        tablesBackedUp.push({table: tableName, rowsCopied: rows.length});
        totalRowsCopied += rows.length;
      }
      stagingDb.exec('COMMIT');
    } catch (err) {
      try {
        stagingDb.exec('ROLLBACK');
      } catch {
        // ignore rollback error
      }
      throw err;
    }

    await pgClient.query('COMMIT');
    pgTxOpen = false;

    try {
      stagingDb.pragma('optimize');
      stagingDb.pragma('wal_checkpoint(TRUNCATE)');
    } catch {
      // ignore optimize failure
    }
    stagingDb.close();

    for (const suffix of ['-wal', '-shm']) {
      const p = `${stagingSqlitePath}${suffix}`;
      if (fs.existsSync(p)) {
        fs.unlinkSync(p);
      }
    }

    return {tablesBackedUp, totalRowsCopied};
  } catch (err) {
    if (pgTxOpen) {
      await pgClient.query('ROLLBACK').catch(() => {});
    }
    try {
      stagingDb.close();
    } catch {
      // ignore close failure
    }
    for (const suffix of ['', '-wal', '-shm']) {
      const p = `${stagingSqlitePath}${suffix}`;
      if (fs.existsSync(p)) {
        try {
          fs.unlinkSync(p);
        } catch {
          // ignore cleanup failure
        }
      }
    }
    throw err;
  } finally {
    pgClient.release();
  }
}

export async function summarizeActiveDatabaseTables(options: {
  driver: DbDriver;
  sqlite?: Database.Database | null;
  pgPool?: Pool | null;
}): Promise<{
  totalTables: number;
  totalRows: number;
  tables: TableCopyStats[];
}> {
  const tables: TableCopyStats[] = [];
  let totalRows = 0;

  if (options.driver === 'sqlite' && options.sqlite) {
    const sqliteTableRows = options.sqlite
      .prepare("SELECT name FROM sqlite_master WHERE type='table'")
      .all() as Array<{name: string}>;
    const existingSet = new Set(sqliteTableRows.map((r) => r.name));

    for (const tableName of MIGRATION_TABLE_ORDER) {
      if (!existingSet.has(tableName) || !IDENTIFIER_RE.test(tableName)) continue;
      const row = options.sqlite
        .prepare(`SELECT COUNT(*) AS cnt FROM "${tableName}"`)
        .get() as {cnt: number} | undefined;
      const count = Number(row?.cnt || 0);
      tables.push({table: tableName, rowsCopied: count});
      totalRows += count;
    }
  } else if (options.driver === 'postgres' && options.pgPool) {
    const pgTablesRes = await options.pgPool.query<{table_name: string}>(
      "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE'",
    );
    const existingSet = new Set(pgTablesRes.rows.map((r) => r.table_name));
    for (const tableName of MIGRATION_TABLE_ORDER) {
      if (!existingSet.has(tableName) || !IDENTIFIER_RE.test(tableName)) continue;
      const rowRes = await options.pgPool.query<{cnt: string}>(
        `SELECT COUNT(*)::text AS cnt FROM "${tableName}"`,
      );
      const count = Number(rowRes.rows[0]?.cnt || 0);
      tables.push({table: tableName, rowsCopied: count});
      totalRows += count;
    }
  }

  return {
    totalTables: tables.length,
    totalRows,
    tables,
  };
}

function getOrCreateLocalBootstrapWrapKeySync(sqlite?: Database.Database | null): string {
  const envKey = process.env.ENCRYPTION_KEY?.trim();
  if (envKey) return envKey;

  if (sqlite) {
    try {
      const existing = sqlite
        .prepare("SELECT value FROM app_config WHERE key = 'system_encryption_key' LIMIT 1")
        .get() as {value: string} | undefined;
      if (existing?.value?.trim()) return existing.value.trim();

      const candidate = crypto.randomBytes(32).toString('hex');
      sqlite
        .prepare(
          "INSERT INTO app_config (key, value) VALUES ('system_encryption_key', ?) ON CONFLICT(key) DO NOTHING",
        )
        .run(candidate);
      const recheck = sqlite
        .prepare("SELECT value FROM app_config WHERE key = 'system_encryption_key' LIMIT 1")
        .get() as {value: string} | undefined;
      if (recheck?.value?.trim()) return recheck.value.trim();
    } catch {
      // fall through to opening sqlite path directly
    }
  }

  const dbPath = getConfiguredSqliteDbPath();
  fs.mkdirSync(path.dirname(dbPath), {recursive: true});
  const localDb = new BetterSqlite3(dbPath);
  try {
    localDb.exec(
      'CREATE TABLE IF NOT EXISTS app_config (key TEXT PRIMARY KEY, value TEXT NOT NULL)',
    );
    const existing = localDb
      .prepare("SELECT value FROM app_config WHERE key = 'system_encryption_key' LIMIT 1")
      .get() as {value: string} | undefined;
    if (existing?.value?.trim()) return existing.value.trim();

    const candidate = crypto.randomBytes(32).toString('hex');
    localDb
      .prepare(
        "INSERT INTO app_config (key, value) VALUES ('system_encryption_key', ?) ON CONFLICT(key) DO NOTHING",
      )
      .run(candidate);
    const recheck = localDb
      .prepare("SELECT value FROM app_config WHERE key = 'system_encryption_key' LIMIT 1")
      .get() as {value: string} | undefined;
    return recheck?.value?.trim() || candidate;
  } finally {
    localDb.close();
  }
}

function readLocalBootstrapWrapKeySync(): string | null {
  const envKey = process.env.ENCRYPTION_KEY?.trim();
  if (envKey) return envKey;

  const dbPath = getConfiguredSqliteDbPath();
  if (!fs.existsSync(dbPath)) return null;
  const localDb = new BetterSqlite3(dbPath, {readonly: true});
  try {
    const existing = localDb
      .prepare("SELECT value FROM app_config WHERE key = 'system_encryption_key' LIMIT 1")
      .get() as {value: string} | undefined;
    return existing?.value?.trim() || null;
  } catch {
    return null;
  } finally {
    localDb.close();
  }
}

function writeRuntimeProfileAtomic(profile: RuntimeDbProfileFile): void {
  const filePath = getRuntimeDbConfigFilePath();
  fs.mkdirSync(path.dirname(filePath), {recursive: true});
  const tmpPath = `${filePath}.${crypto.randomUUID()}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(profile, null, 2), {encoding: 'utf8', mode: 0o600});
  fs.renameSync(tmpPath, filePath);
  try {
    fs.chmodSync(filePath, 0o600);
  } catch {
    // ignore chmod failure on platforms without POSIX modes
  }
}

function readExistingRuntimeProfileSync(): RuntimeDbProfileFile | null {
  try {
    const filePath = getRuntimeDbConfigFilePath();
    if (!fs.existsSync(filePath)) return null;
    const raw = fs.readFileSync(filePath, 'utf8');
    return JSON.parse(raw) as RuntimeDbProfileFile;
  } catch {
    return null;
  }
}

export async function inspectLocalSqliteBackupSnapshot(): Promise<LocalSqliteBackupStatus> {
  const dbPath = getConfiguredSqliteDbPath();
  const filename = path.basename(dbPath);
  const meta = readExistingRuntimeProfileSync()?.sqliteBackup ?? null;

  if (!fs.existsSync(dbPath)) {
    return {
      exists: false,
      filename,
      sizeBytes: 0,
      totalTables: 0,
      totalRows: 0,
      hasAdmin: false,
      lastBackupAt: meta?.lastBackupAt ?? null,
      sourceHost: meta?.sourceHost ?? null,
      sourceDatabase: meta?.sourceDatabase ?? null,
    };
  }

  let sizeBytes = 0;
  try {
    sizeBytes = fs.statSync(dbPath).size;
  } catch {
    sizeBytes = 0;
  }

  let localDb: Database.Database | null = null;
  try {
    localDb = new BetterSqlite3(dbPath, {readonly: true});
    const summary = await summarizeActiveDatabaseTables({driver: 'sqlite', sqlite: localDb});
    let hasAdmin = false;
    if (summary.totalTables > 0) {
      try {
        const row = localDb
          .prepare("SELECT 1 AS found FROM users WHERE role = 'admin' LIMIT 1")
          .get() as {found: number} | undefined;
        hasAdmin = Boolean(row?.found);
      } catch {
        hasAdmin = false;
      }
    }
    return {
      exists: true,
      filename,
      sizeBytes,
      totalTables: summary.totalTables,
      totalRows: summary.totalRows,
      hasAdmin,
      lastBackupAt: meta?.lastBackupAt ?? null,
      sourceHost: meta?.sourceHost ?? null,
      sourceDatabase: meta?.sourceDatabase ?? null,
    };
  } catch {
    return {
      exists: sizeBytes > 0,
      filename,
      sizeBytes,
      totalTables: 0,
      totalRows: 0,
      hasAdmin: false,
      lastBackupAt: meta?.lastBackupAt ?? null,
      sourceHost: meta?.sourceHost ?? null,
      sourceDatabase: meta?.sourceDatabase ?? null,
    };
  } finally {
    if (localDb) {
      try {
        localDb.close();
      } catch {
        // ignore close failure
      }
    }
  }
}

export function saveRuntimePostgresProfile(
  config: ParsedPostgresConfig,
  sqlite?: Database.Database | null,
  sqliteBackup?: SqliteBackupMeta | null,
): MaskedPostgresTarget {
  const existing = readExistingRuntimeProfileSync();
  const masterKey = getOrCreateLocalBootstrapWrapKeySync(sqlite);
  const encryptedPayload = encryptScopedSecret(
    JSON.stringify(config),
    masterKey,
    'huduma-db-runtime-v1',
  );
  const target = maskPostgresConfig(config);
  writeRuntimeProfileAtomic({
    version: 1,
    driver: 'postgres',
    target,
    encryptedPayload,
    sqliteBackup: sqliteBackup !== undefined ? sqliteBackup : existing?.sqliteBackup ?? null,
    updatedAt: new Date().toISOString(),
  });
  return target;
}

export function saveRuntimeSqliteProfile(sqliteBackup?: SqliteBackupMeta | null): void {
  const existing = readExistingRuntimeProfileSync();
  writeRuntimeProfileAtomic({
    version: 1,
    driver: 'sqlite',
    target: null,
    sqliteBackup: sqliteBackup !== undefined ? sqliteBackup : existing?.sqliteBackup ?? null,
    updatedAt: new Date().toISOString(),
  });
}

function readSqliteOnlyBootstrapWrapKeySync(): string | null {
  const dbPath = getConfiguredSqliteDbPath();
  if (!fs.existsSync(dbPath)) return null;
  const localDb = new BetterSqlite3(dbPath, {readonly: true});
  try {
    const existing = localDb
      .prepare("SELECT value FROM app_config WHERE key = 'system_encryption_key' LIMIT 1")
      .get() as {value: string} | undefined;
    return existing?.value?.trim() || null;
  } catch {
    return null;
  } finally {
    localDb.close();
  }
}

export function loadSavedRuntimePostgresConfigSync(): {
  config: ParsedPostgresConfig;
  target: MaskedPostgresTarget;
  updatedAt: string;
} | null {
  try {
    const parsed = readExistingRuntimeProfileSync();
    if (!parsed || parsed.driver !== 'postgres' || !parsed.encryptedPayload) {
      return null;
    }
    const candidateKeys = Array.from(
      new Set(
        [readLocalBootstrapWrapKeySync(), readSqliteOnlyBootstrapWrapKeySync()].filter(
          (k): k is string => Boolean(k && k.trim()),
        ),
      ),
    );
    let plainJson: string | null = null;
    for (const key of candidateKeys) {
      plainJson = decryptScopedSecret(parsed.encryptedPayload, key, 'huduma-db-runtime-v1');
      if (plainJson) break;
    }
    if (!plainJson) return null;
    const cfg = JSON.parse(plainJson) as ParsedPostgresConfig;
    if (!cfg.host || !cfg.user || !cfg.database) return null;
    return {
      config: {
        host: cfg.host,
        port: Number(cfg.port) || 5432,
        user: cfg.user,
        password: String(cfg.password || ''),
        database: cfg.database,
        sslMode: normalizeSslMode(cfg.sslMode),
      },
      target: parsed.target || maskPostgresConfig(cfg),
      updatedAt: parsed.updatedAt || '',
    };
  } catch {
    return null;
  }
}

export function getEnvPostgresConfig(): ParsedPostgresConfig | null {
  const host = (process.env.PGHOST || process.env.SQL_HOST || '').trim();
  const user = (process.env.PGUSER || process.env.SQL_USER || '').trim();
  const password = process.env.PGPASSWORD ?? process.env.SQL_PASSWORD ?? '';
  const database = (process.env.PGDATABASE || process.env.SQL_DB_NAME || '').trim();
  const port = Number(process.env.PGPORT || 5432) || 5432;
  const rawSsl = (process.env.PGSSL || '').trim().toLowerCase();
  const rejectUnauthorized = process.env.PGSSL_REJECT_UNAUTHORIZED !== 'false';
  const sslMode: PgSslMode =
    rawSsl === 'no-verify'
      ? 'no-verify'
      : rawSsl === 'true' || rawSsl === 'require' || rawSsl === '1'
        ? rejectUnauthorized
          ? 'require'
          : 'no-verify'
        : rawSsl === 'false' || rawSsl === 'disable' || rawSsl === '0'
          ? 'disable'
          : 'auto';

  if (host && database && user) {
    return {
      host,
      port,
      user,
      password,
      database,
      sslMode,
    };
  }

  const databaseUrl = process.env.DATABASE_URL?.trim();
  if (databaseUrl && /^postgres(ql)?:\/\//i.test(databaseUrl)) {
    return parseAndValidatePostgresUrl(databaseUrl, sslMode);
  }
  return null;
}
