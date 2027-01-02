import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import {fileURLToPath} from 'url';
import type Database from 'better-sqlite3';
import type {Pool} from 'pg';
import type {DbDriver} from './driver.ts';

export interface MigrationFile {
  version: string;
  name: string;
  filename: string;
  filePath: string;
  checksum: string;
  rawSql: string;
}

export interface AppliedMigrationRecord {
  version: string;
  name: string;
  filename: string;
  checksum: string;
  applied_at: string;
  execution_ms: number;
}

export interface MigrationRunResult {
  driver: DbDriver;
  migrationsDir: string;
  applied: Array<{version: string; name: string; filename: string; executionMs: number}>;
  skipped: Array<{version: string; name: string; filename: string}>;
}

export interface MigrationStatusEntry {
  version: string;
  name: string;
  filename: string;
  checksum: string;
  status: 'applied' | 'pending' | 'checksum_mismatch';
  appliedAt: string | null;
  executionMs: number | null;
}

export interface MigrationStatusReport {
  driver: DbDriver;
  migrationsDir: string;
  appliedCount: number;
  pendingCount: number;
  entries: MigrationStatusEntry[];
}

type DialectSection = 'all' | 'sqlite' | 'postgres';

const MIGRATION_FILENAME_RE = /^(\d{4,})_([a-z0-9_]+)\.sql$/i;
const IDENTIFIER_RE = /^[a-zA-Z_][a-zA-Z0-9_]*$/;
const PG_MIGRATION_LOCK_KEY = 748291045;

export function resolveMigrationsDir(customDir?: string): string {
  if (customDir) {
    return path.resolve(customDir);
  }
  const cwdCandidate = path.resolve(process.cwd(), 'migrations');
  if (fs.existsSync(cwdCandidate)) {
    return cwdCandidate;
  }
  const __dirname = path.dirname(fileURLToPath(import.meta.url));
  return path.resolve(__dirname, '../../migrations');
}

export function discoverMigrationFiles(migrationsDir = resolveMigrationsDir()): MigrationFile[] {
  if (!fs.existsSync(migrationsDir)) {
    throw new Error(`Migrations directory not found: ${migrationsDir}`);
  }

  const entries = fs.readdirSync(migrationsDir, {withFileTypes: true});
  const parsed: MigrationFile[] = [];
  const seenVersions = new Set<string>();

  for (const entry of entries) {
    if (!entry.isFile()) continue;
    const match = MIGRATION_FILENAME_RE.exec(entry.name);
    if (!match) continue;

    const version = match[1];
    const name = match[2];
    if (seenVersions.has(version)) {
      throw new Error(`Duplicate migration version prefix "${version}" found in ${migrationsDir}`);
    }
    seenVersions.add(version);

    const filePath = path.join(migrationsDir, entry.name);
    const normalizedSql = fs.readFileSync(filePath, 'utf8').replace(/\r\n/g, '\n');
    const checksum = crypto.createHash('sha256').update(normalizedSql, 'utf8').digest('hex');

    parsed.push({
      version,
      name,
      filename: entry.name,
      filePath,
      checksum,
      rawSql: normalizedSql,
    });
  }

  parsed.sort((a, b) => {
    const numDiff = Number(a.version) - Number(b.version);
    if (Number.isFinite(numDiff) && numDiff !== 0) return numDiff;
    return a.version.localeCompare(b.version);
  });

  return parsed;
}

function parseDialectDirective(line: string): DialectSection | null {
  const trimmed = line.trim();
  const match = /^--\s*@(?:dialect\s+)?(all|sqlite|postgres)\s*$/i.exec(trimmed);
  if (!match) return null;
  return match[1].toLowerCase() as DialectSection;
}

function filterSqlForDriver(rawSql: string, driver: DbDriver): string {
  const lines = rawSql.split('\n');
  let activeSection: DialectSection = 'all';
  const keptLines: string[] = [];

  for (const line of lines) {
    const directive = parseDialectDirective(line);
    if (directive) {
      activeSection = directive;
      continue;
    }
    if (activeSection === 'all' || activeSection === driver) {
      keptLines.push(line);
    }
  }

  return keptLines.join('\n');
}

function stripLeadingComments(statement: string): string {
  let rest = statement.trimStart();
  while (rest.length > 0) {
    if (rest.startsWith('--')) {
      const nl = rest.indexOf('\n');
      rest = nl === -1 ? '' : rest.slice(nl + 1).trimStart();
      continue;
    }
    if (rest.startsWith('/*')) {
      const end = rest.indexOf('*/');
      rest = end === -1 ? '' : rest.slice(end + 2).trimStart();
      continue;
    }
    break;
  }
  return rest.trim();
}

export function splitSqlStatements(sqlText: string): string[] {
  const statements: string[] = [];
  let current = '';
  let inSingleQuote = false;
  let inDoubleQuote = false;
  let inLineComment = false;
  let inBlockComment = false;

  for (let i = 0; i < sqlText.length; i++) {
    const ch = sqlText[i];
    const next = i + 1 < sqlText.length ? sqlText[i + 1] : '';

    if (inLineComment) {
      current += ch;
      if (ch === '\n') inLineComment = false;
      continue;
    }

    if (inBlockComment) {
      current += ch;
      if (ch === '*' && next === '/') {
        current += next;
        i += 1;
        inBlockComment = false;
      }
      continue;
    }

    if (inSingleQuote) {
      current += ch;
      if (ch === "'") {
        if (next === "'") {
          current += next;
          i += 1;
        } else {
          inSingleQuote = false;
        }
      }
      continue;
    }

    if (inDoubleQuote) {
      current += ch;
      if (ch === '"') {
        if (next === '"') {
          current += next;
          i += 1;
        } else {
          inDoubleQuote = false;
        }
      }
      continue;
    }

    if (ch === '-' && next === '-') {
      inLineComment = true;
      current += ch + next;
      i += 1;
      continue;
    }

    if (ch === '/' && next === '*') {
      inBlockComment = true;
      current += ch + next;
      i += 1;
      continue;
    }

    if (ch === "'") {
      inSingleQuote = true;
      current += ch;
      continue;
    }

    if (ch === '"') {
      inDoubleQuote = true;
      current += ch;
      continue;
    }

    if (ch === ';') {
      const cleaned = stripLeadingComments(current);
      if (cleaned.length > 0) {
        statements.push(cleaned);
      }
      current = '';
      continue;
    }

    current += ch;
  }

  const trailing = stripLeadingComments(current);
  if (trailing.length > 0) {
    statements.push(trailing);
  }

  return statements;
}

const SQLITE_ADD_COL_IF_NOT_EXISTS_RE =
  /^ALTER\s+TABLE\s+(?:"([a-zA-Z_][a-zA-Z0-9_]*)"|([a-zA-Z_][a-zA-Z0-9_]*))\s+ADD\s+COLUMN\s+IF\s+NOT\s+EXISTS\s+(?:"([a-zA-Z_][a-zA-Z0-9_]*)"|([a-zA-Z_][a-zA-Z0-9_]*))\s+([\s\S]+)$/i;

function executeSqliteStatement(sqlite: Database.Database, statement: string): void {
  const match = SQLITE_ADD_COL_IF_NOT_EXISTS_RE.exec(statement);
  if (match) {
    const table = match[1] || match[2];
    const column = match[3] || match[4];
    const definition = match[5].trim();
    if (!IDENTIFIER_RE.test(table) || !IDENTIFIER_RE.test(column)) {
      throw new Error(`Invalid SQLite table or column identifier in migration: ${statement}`);
    }
    const cols = sqlite.prepare(`PRAGMA table_info("${table}")`).all() as Array<{name: string}>;
    if (cols.some((c) => c.name === column)) {
      return;
    }
    sqlite.exec(`ALTER TABLE "${table}" ADD COLUMN "${column}" ${definition}`);
    return;
  }

  sqlite.exec(statement);
}

function ensureSqliteMigrationsTable(sqlite: Database.Database): void {
  sqlite.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      filename TEXT NOT NULL,
      checksum TEXT NOT NULL,
      applied_at TEXT NOT NULL,
      execution_ms INTEGER NOT NULL DEFAULT 0
    );
  `);
}

async function ensurePostgresMigrationsTable(
  queryable: Pick<Pool, 'query'>,
): Promise<void> {
  await queryable.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      filename TEXT NOT NULL,
      checksum TEXT NOT NULL,
      applied_at TEXT NOT NULL,
      execution_ms INTEGER NOT NULL DEFAULT 0
    );
  `);
}

export async function runDatabaseMigrations(options: {
  driver: DbDriver;
  sqlite?: Database.Database | null;
  pgPool?: Pool | null;
  migrationsDir?: string;
}): Promise<MigrationRunResult> {
  const migrationsDir = resolveMigrationsDir(options.migrationsDir);
  const files = discoverMigrationFiles(migrationsDir);
  const applied: MigrationRunResult['applied'] = [];
  const skipped: MigrationRunResult['skipped'] = [];

  if (options.driver === 'sqlite') {
    const sqlite = options.sqlite;
    if (!sqlite) {
      throw new Error('SQLite connection is required to run SQLite migrations.');
    }

    ensureSqliteMigrationsTable(sqlite);

    const existingRows = sqlite
      .prepare(
        'SELECT version, name, filename, checksum, applied_at, execution_ms FROM schema_migrations ORDER BY version ASC',
      )
      .all() as AppliedMigrationRecord[];
    const existingMap = new Map(existingRows.map((row) => [row.version, row]));

    for (const migration of files) {
      const recorded = existingMap.get(migration.version);
      if (recorded) {
        if (recorded.checksum !== migration.checksum) {
          throw new Error(
            `Checksum mismatch for already-applied migration ${migration.filename} (expected ${recorded.checksum}, found ${migration.checksum}). Never edit applied migrations; create a new numbered migration file instead.`,
          );
        }
        skipped.push({
          version: migration.version,
          name: migration.name,
          filename: migration.filename,
        });
        continue;
      }

      const sqlForDriver = filterSqlForDriver(migration.rawSql, 'sqlite');
      const statements = splitSqlStatements(sqlForDriver);
      const startedAt = Date.now();

      sqlite.exec('BEGIN IMMEDIATE');
      try {
        for (const stmt of statements) {
          executeSqliteStatement(sqlite, stmt);
        }
        const executionMs = Math.max(0, Date.now() - startedAt);
        sqlite
          .prepare(
            'INSERT INTO schema_migrations (version, name, filename, checksum, applied_at, execution_ms) VALUES (?, ?, ?, ?, ?, ?)',
          )
          .run(
            migration.version,
            migration.name,
            migration.filename,
            migration.checksum,
            new Date().toISOString(),
            executionMs,
          );
        sqlite.exec('COMMIT');
        applied.push({
          version: migration.version,
          name: migration.name,
          filename: migration.filename,
          executionMs,
        });
      } catch (err) {
        try {
          sqlite.exec('ROLLBACK');
        } catch {
          // ignore rollback error
        }
        const message = err instanceof Error ? err.message : String(err);
        throw new Error(`Migration ${migration.filename} failed on SQLite: ${message}`);
      }
    }

    sqlite.pragma('optimize');
    return {
      driver: 'sqlite',
      migrationsDir,
      applied,
      skipped,
    };
  }

  const pgPool = options.pgPool;
  if (!pgPool) {
    throw new Error('PostgreSQL pool is required to run PostgreSQL migrations.');
  }

  const client = await pgPool.connect();
  try {
    await client.query('BEGIN');
    await client.query('SELECT pg_advisory_xact_lock($1)', [PG_MIGRATION_LOCK_KEY]);
    await ensurePostgresMigrationsTable(client);

    const existingRes = await client.query<AppliedMigrationRecord>(
      'SELECT version, name, filename, checksum, applied_at, execution_ms FROM schema_migrations ORDER BY version ASC',
    );
    const existingMap = new Map(existingRes.rows.map((row) => [row.version, row]));

    for (const migration of files) {
      const recorded = existingMap.get(migration.version);
      if (recorded) {
        if (recorded.checksum !== migration.checksum) {
          throw new Error(
            `Checksum mismatch for already-applied migration ${migration.filename} (expected ${recorded.checksum}, found ${migration.checksum}). Never edit applied migrations; create a new numbered migration file instead.`,
          );
        }
        skipped.push({
          version: migration.version,
          name: migration.name,
          filename: migration.filename,
        });
        continue;
      }

      const sqlForDriver = filterSqlForDriver(migration.rawSql, 'postgres');
      const statements = splitSqlStatements(sqlForDriver);
      const startedAt = Date.now();

      for (const stmt of statements) {
        await client.query(stmt);
      }

      const executionMs = Math.max(0, Date.now() - startedAt);
      await client.query(
        'INSERT INTO schema_migrations (version, name, filename, checksum, applied_at, execution_ms) VALUES ($1, $2, $3, $4, $5, $6)',
        [
          migration.version,
          migration.name,
          migration.filename,
          migration.checksum,
          new Date().toISOString(),
          executionMs,
        ],
      );

      applied.push({
        version: migration.version,
        name: migration.name,
        filename: migration.filename,
        executionMs,
      });
    }

    await client.query('COMMIT');
    return {
      driver: 'postgres',
      migrationsDir,
      applied,
      skipped,
    };
  } catch (err) {
    try {
      await client.query('ROLLBACK');
    } catch {
      // ignore rollback error
    }
    const message = err instanceof Error ? err.message : String(err);
    throw new Error(`PostgreSQL migrations failed: ${message}`);
  } finally {
    client.release();
  }
}

export async function getMigrationStatus(options: {
  driver: DbDriver;
  sqlite?: Database.Database | null;
  pgPool?: Pool | null;
  migrationsDir?: string;
}): Promise<MigrationStatusReport> {
  const migrationsDir = resolveMigrationsDir(options.migrationsDir);
  const files = discoverMigrationFiles(migrationsDir);
  const existingMap = new Map<string, AppliedMigrationRecord>();

  if (options.driver === 'sqlite') {
    const sqlite = options.sqlite;
    if (!sqlite) {
      throw new Error('SQLite connection is required to inspect migration status.');
    }
    const tableExists = sqlite
      .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='schema_migrations'")
      .get() as {name: string} | undefined;
    if (tableExists) {
      const rows = sqlite
        .prepare(
          'SELECT version, name, filename, checksum, applied_at, execution_ms FROM schema_migrations ORDER BY version ASC',
        )
        .all() as AppliedMigrationRecord[];
      for (const row of rows) {
        existingMap.set(row.version, row);
      }
    }
  } else {
    const pgPool = options.pgPool;
    if (!pgPool) {
      throw new Error('PostgreSQL pool is required to inspect migration status.');
    }
    const tableExists = await pgPool.query<{exists: boolean}>(
      "SELECT to_regclass('public.schema_migrations') IS NOT NULL AS exists",
    );
    if (tableExists.rows[0]?.exists) {
      const res = await pgPool.query<AppliedMigrationRecord>(
        'SELECT version, name, filename, checksum, applied_at, execution_ms FROM schema_migrations ORDER BY version ASC',
      );
      for (const row of res.rows) {
        existingMap.set(row.version, row);
      }
    }
  }

  let appliedCount = 0;
  let pendingCount = 0;
  const entries: MigrationStatusEntry[] = files.map((file) => {
    const recorded = existingMap.get(file.version);
    if (!recorded) {
      pendingCount += 1;
      return {
        version: file.version,
        name: file.name,
        filename: file.filename,
        checksum: file.checksum,
        status: 'pending',
        appliedAt: null,
        executionMs: null,
      };
    }
    if (recorded.checksum !== file.checksum) {
      return {
        version: file.version,
        name: file.name,
        filename: file.filename,
        checksum: file.checksum,
        status: 'checksum_mismatch',
        appliedAt: recorded.applied_at,
        executionMs: recorded.execution_ms,
      };
    }
    appliedCount += 1;
    return {
      version: file.version,
      name: file.name,
      filename: file.filename,
      checksum: file.checksum,
      status: 'applied',
      appliedAt: recorded.applied_at,
      executionMs: recorded.execution_ms,
    };
  });

  return {
    driver: options.driver,
    migrationsDir,
    appliedCount,
    pendingCount,
    entries,
  };
}
