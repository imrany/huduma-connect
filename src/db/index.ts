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

function ensureSqliteColumn(
  sqlite: Database.Database,
  table: string,
  column: string,
  definition: string,
): boolean {
  const cols = sqlite.prepare(`PRAGMA table_info(${table})`).all() as Array<{name: string}>;
  if (!cols.some((c) => c.name === column)) {
    sqlite.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
    return true;
  }
  return false;
}

function initSqliteSchema(sqlite: Database.Database): void {
  sqlite.exec(`
    CREATE TABLE IF NOT EXISTS departments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      slug TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      short_code TEXT NOT NULL,
      description TEXT NOT NULL,
      rules TEXT NOT NULL DEFAULT '',
      company_email TEXT,
      company_phone TEXT,
      registration_number TEXT,
      office_location TEXT,
      counter_number TEXT NOT NULL DEFAULT '',
      floor_wing TEXT NOT NULL DEFAULT '',
      service_hours TEXT NOT NULL DEFAULT '',
      services_offered TEXT NOT NULL DEFAULT '',
      logo_url TEXT,
      icon_name TEXT NOT NULL DEFAULT 'building',
      accent_color TEXT NOT NULL DEFAULT '#059669',
      room_type TEXT NOT NULL DEFAULT 'department',
      created_by_id INTEGER,
      is_general INTEGER NOT NULL DEFAULT 0,
      is_public INTEGER NOT NULL DEFAULT 1,
      is_approved INTEGER NOT NULL DEFAULT 1,
      is_blocked INTEGER NOT NULL DEFAULT 0,
      requires_face_verification INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      phone TEXT NOT NULL DEFAULT '',
      national_id TEXT NOT NULL DEFAULT '',
      national_id_status TEXT NOT NULL DEFAULT 'unverified',
      national_id_kind TEXT NOT NULL DEFAULT '',
      national_id_verified_at TEXT,
      national_id_verified_method TEXT,
      national_id_card_url TEXT,
      location TEXT NOT NULL DEFAULT '',
      location_source TEXT NOT NULL DEFAULT 'self_declared',
      location_verified_at TEXT,
      recovery_email TEXT NOT NULL DEFAULT '',
      password_hash TEXT NOT NULL,
      passcode_hash TEXT,
      role TEXT NOT NULL DEFAULT 'citizen',
      department_id INTEGER REFERENCES departments(id) ON DELETE SET NULL,
      pending_restore_role TEXT,
      permissions TEXT NOT NULL DEFAULT '{}',
      avatar_color TEXT NOT NULL DEFAULT '#059669',
      avatar_url TEXT,
      face_reference_url TEXT,
      face_captured_at TEXT,
      email_notifications INTEGER NOT NULL DEFAULT 1,
      push_notifications INTEGER NOT NULL DEFAULT 1,
      is_blocked INTEGER NOT NULL DEFAULT 0,
      failed_login_attempts INTEGER NOT NULL DEFAULT 0,
      locked_until TEXT,
      lock_reason TEXT NOT NULL DEFAULT '',
      terms_accepted_at TEXT,
      privacy_accepted_at TEXT,
      biometric_consent_at TEXT,
      consent_version TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      channel_id INTEGER NOT NULL REFERENCES departments(id) ON DELETE CASCADE,
      sender_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      recipient_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      citizen_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
      reply_to_message_id INTEGER,
      send_as_department INTEGER NOT NULL DEFAULT 0,
      content TEXT NOT NULL DEFAULT '',
      attachment_url TEXT,
      attachment_name TEXT,
      attachment_type TEXT,
      attachment_size INTEGER,
      client_temp_id TEXT,
      status TEXT NOT NULL DEFAULT 'open',
      is_pinned INTEGER NOT NULL DEFAULT 0,
      pinned_at TEXT,
      pinned_by_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL,
      edited_at TEXT
    );

    CREATE UNIQUE INDEX IF NOT EXISTS messages_sender_temp_idx
      ON messages(sender_id, client_temp_id)
      WHERE client_temp_id IS NOT NULL;

    CREATE TABLE IF NOT EXISTS media_assets (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      message_id INTEGER NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
      channel_id INTEGER NOT NULL REFERENCES departments(id) ON DELETE CASCADE,
      sender_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      recipient_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      citizen_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
      media_kind TEXT NOT NULL,
      storage_filename TEXT NOT NULL,
      original_name TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      size_bytes INTEGER NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS reactions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      message_id INTEGER NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      emoji TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE UNIQUE INDEX IF NOT EXISTS reactions_unique_idx
      ON reactions(message_id, user_id, emoji);

    CREATE TABLE IF NOT EXISTS push_subscriptions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      endpoint TEXT NOT NULL UNIQUE,
      p256dh TEXT NOT NULL,
      auth TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS email_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      recipient_email TEXT NOT NULL,
      subject TEXT NOT NULL,
      body_preview TEXT NOT NULL,
      status TEXT NOT NULL,
      preview_url TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS app_config (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS recovery_codes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      code_hash TEXT NOT NULL,
      used_at TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS password_reset_tokens (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      token_hash TEXT NOT NULL UNIQUE,
      expires_at TEXT NOT NULL,
      used_at TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS user_departments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      department_id INTEGER NOT NULL REFERENCES departments(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL
    );

    CREATE UNIQUE INDEX IF NOT EXISTS user_departments_unique_idx
      ON user_departments(user_id, department_id);

    CREATE TABLE IF NOT EXISTS user_sessions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      token_hash TEXT NOT NULL UNIQUE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      device_id TEXT NOT NULL DEFAULT '',
      device_name TEXT NOT NULL DEFAULT 'Web browser',
      browser TEXT NOT NULL DEFAULT '',
      os TEXT NOT NULL DEFAULT '',
      ip_address TEXT NOT NULL DEFAULT '',
      last_active_at TEXT,
      revoked_reason TEXT NOT NULL DEFAULT '',
      expires_at INTEGER NOT NULL,
      revoked_at TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS user_devices (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      device_id TEXT NOT NULL,
      device_name TEXT NOT NULL,
      browser TEXT NOT NULL DEFAULT '',
      os TEXT NOT NULL DEFAULT '',
      ip_address TEXT NOT NULL DEFAULT '',
      verified_via TEXT NOT NULL DEFAULT 'initial_login',
      first_seen_at TEXT NOT NULL,
      last_seen_at TEXT NOT NULL,
      last_verified_at TEXT,
      revoked_at TEXT
    );

    CREATE UNIQUE INDEX IF NOT EXISTS user_devices_user_device_idx
      ON user_devices(user_id, device_id);

    CREATE TABLE IF NOT EXISTS phone_change_requests (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      current_phone TEXT NOT NULL,
      new_phone TEXT NOT NULL,
      reason TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'pending',
      reviewed_by_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      review_note TEXT NOT NULL DEFAULT '',
      face_verification_id INTEGER,
      created_at TEXT NOT NULL,
      reviewed_at TEXT
    );

    CREATE TABLE IF NOT EXISTS room_members (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      channel_id INTEGER NOT NULL REFERENCES departments(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      added_by_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL
    );

    CREATE UNIQUE INDEX IF NOT EXISTS room_members_unique_idx
      ON room_members(channel_id, user_id);

    CREATE TABLE IF NOT EXISTS centre_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      summary TEXT NOT NULL DEFAULT '',
      category TEXT NOT NULL DEFAULT 'Service Clinic',
      location TEXT NOT NULL DEFAULT '',
      event_date TEXT NOT NULL,
      start_time TEXT NOT NULL DEFAULT '',
      end_time TEXT NOT NULL DEFAULT '',
      is_all_day INTEGER NOT NULL DEFAULT 0,
      requirements TEXT NOT NULL DEFAULT '',
      cover_image_url TEXT,
      accent_color TEXT NOT NULL DEFAULT '#DC2626',
      capacity INTEGER,
      linked_channel_id INTEGER REFERENCES departments(id) ON DELETE SET NULL,
      is_cancelled INTEGER NOT NULL DEFAULT 0,
      is_published INTEGER NOT NULL DEFAULT 1,
      created_by_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS event_rsvps (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      event_id INTEGER NOT NULL REFERENCES centre_events(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL
    );

    CREATE UNIQUE INDEX IF NOT EXISTS event_rsvps_unique_idx
      ON event_rsvps(event_id, user_id);

    CREATE TABLE IF NOT EXISTS inquiry_tickets (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      channel_id INTEGER NOT NULL REFERENCES departments(id) ON DELETE CASCADE,
      citizen_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      status TEXT NOT NULL DEFAULT 'open',
      priority TEXT NOT NULL DEFAULT 'normal',
      queue_lane TEXT NOT NULL DEFAULT 'intake',
      priority_order INTEGER NOT NULL DEFAULT 0,
      assigned_officer_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      assigned_by_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      assigned_at TEXT,
      escalated_to_channel_id INTEGER REFERENCES departments(id) ON DELETE SET NULL,
      escalation_note TEXT NOT NULL DEFAULT '',
      internal_notes TEXT NOT NULL DEFAULT '',
      updated_by_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      resolved_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE UNIQUE INDEX IF NOT EXISTS inquiry_tickets_channel_citizen_idx
      ON inquiry_tickets(channel_id, citizen_id);

    CREATE TABLE IF NOT EXISTS department_tasks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      department_id INTEGER NOT NULL REFERENCES departments(id) ON DELETE CASCADE,
      channel_id INTEGER NOT NULL REFERENCES departments(id) ON DELETE CASCADE,
      citizen_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      title TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      priority TEXT NOT NULL DEFAULT 'normal',
      status TEXT NOT NULL DEFAULT 'todo',
      assignee_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      assignee_ids TEXT NOT NULL DEFAULT '[]',
      created_by_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      due_date TEXT,
      completed_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS face_verifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      channel_id INTEGER REFERENCES departments(id) ON DELETE SET NULL,
      requested_by_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      purpose TEXT NOT NULL DEFAULT 'self_check',
      snapshot_url TEXT,
      status TEXT NOT NULL DEFAULT 'pending',
      confidence INTEGER,
      summary TEXT NOT NULL DEFAULT '',
      method TEXT NOT NULL DEFAULT 'manual_review',
      reviewed_by_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      reviewed_at TEXT,
      review_note TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      completed_at TEXT
    );

    CREATE TABLE IF NOT EXISTS national_id_verifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      national_id_number TEXT NOT NULL,
      id_kind TEXT NOT NULL DEFAULT 'national_id',
      id_card_image_url TEXT,
      selfie_snapshot_url TEXT,
      status TEXT NOT NULL DEFAULT 'pending_review',
      decision_mode TEXT NOT NULL DEFAULT 'auto_queued',
      match_confidence INTEGER,
      id_face_detected INTEGER NOT NULL DEFAULT 0,
      liveness_passed INTEGER NOT NULL DEFAULT 0,
      summary TEXT NOT NULL DEFAULT '',
      consent_accepted_at TEXT NOT NULL,
      photo_deleted_at TEXT,
      photo_deletion_reason TEXT,
      reviewed_by_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      review_note TEXT NOT NULL DEFAULT '',
      reviewed_at TEXT,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL,
      completed_at TEXT
    );

    CREATE TABLE IF NOT EXISTS compliance_audit_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      actor_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      target_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      category TEXT NOT NULL DEFAULT 'security',
      action TEXT NOT NULL,
      summary TEXT NOT NULL DEFAULT '',
      ip_address TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS data_export_requests (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      reason TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'pending',
      reviewed_by_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      review_note TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      reviewed_at TEXT,
      downloaded_at TEXT,
      download_count INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS department_data_access_requests (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      channel_id INTEGER NOT NULL REFERENCES departments(id) ON DELETE CASCADE,
      requested_by_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      citizen_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      scope TEXT NOT NULL DEFAULT 'national_id',
      purpose TEXT NOT NULL DEFAULT 'other',
      reason TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'approved',
      decision_mode TEXT NOT NULL DEFAULT 'auto_approved',
      decision_note TEXT NOT NULL DEFAULT '',
      expires_at TEXT NOT NULL,
      revoked_at TEXT,
      revoked_by_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      access_count INTEGER NOT NULL DEFAULT 0,
      last_accessed_at TEXT,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS dept_data_access_lookup_idx
      ON department_data_access_requests(channel_id, citizen_id, status);
  `);

  ensureSqliteColumn(sqlite, 'departments', 'description', "TEXT NOT NULL DEFAULT ''");
  ensureSqliteColumn(sqlite, 'departments', 'rules', "TEXT NOT NULL DEFAULT ''");
  ensureSqliteColumn(sqlite, 'departments', 'company_email', 'TEXT');
  ensureSqliteColumn(sqlite, 'departments', 'company_phone', 'TEXT');
  ensureSqliteColumn(sqlite, 'departments', 'registration_number', 'TEXT');
  ensureSqliteColumn(sqlite, 'departments', 'office_location', 'TEXT');
  ensureSqliteColumn(sqlite, 'departments', 'counter_number', "TEXT NOT NULL DEFAULT ''");
  ensureSqliteColumn(sqlite, 'departments', 'floor_wing', "TEXT NOT NULL DEFAULT ''");
  ensureSqliteColumn(sqlite, 'departments', 'service_hours', "TEXT NOT NULL DEFAULT ''");
  ensureSqliteColumn(sqlite, 'departments', 'services_offered', "TEXT NOT NULL DEFAULT ''");
  ensureSqliteColumn(sqlite, 'departments', 'logo_url', 'TEXT');
  ensureSqliteColumn(sqlite, 'departments', 'room_type', "TEXT NOT NULL DEFAULT 'department'");
  ensureSqliteColumn(sqlite, 'departments', 'created_by_id', 'INTEGER');
  const addedIsPublic = ensureSqliteColumn(
    sqlite,
    'departments',
    'is_public',
    'INTEGER NOT NULL DEFAULT 1',
  );
  ensureSqliteColumn(sqlite, 'departments', 'is_approved', 'INTEGER NOT NULL DEFAULT 1');
  ensureSqliteColumn(sqlite, 'departments', 'is_blocked', 'INTEGER NOT NULL DEFAULT 0');
  ensureSqliteColumn(
    sqlite,
    'departments',
    'requires_face_verification',
    'INTEGER NOT NULL DEFAULT 0',
  );

  sqlite.exec(`
    UPDATE departments SET room_type = 'general' WHERE is_general = 1 AND room_type != 'general';
  `);
  if (addedIsPublic) {
    sqlite.exec(`
      UPDATE departments SET is_public = 0 WHERE room_type = 'custom';
    `);
  }

  ensureSqliteColumn(sqlite, 'users', 'phone', "TEXT NOT NULL DEFAULT ''");
  ensureSqliteColumn(sqlite, 'users', 'national_id', "TEXT NOT NULL DEFAULT ''");
  ensureSqliteColumn(sqlite, 'users', 'national_id_status', "TEXT NOT NULL DEFAULT 'unverified'");
  ensureSqliteColumn(sqlite, 'users', 'national_id_kind', "TEXT NOT NULL DEFAULT ''");
  ensureSqliteColumn(sqlite, 'users', 'national_id_verified_at', 'TEXT');
  ensureSqliteColumn(sqlite, 'users', 'national_id_verified_method', 'TEXT');
  ensureSqliteColumn(sqlite, 'users', 'national_id_card_url', 'TEXT');
  ensureSqliteColumn(sqlite, 'users', 'location', "TEXT NOT NULL DEFAULT ''");
  ensureSqliteColumn(sqlite, 'users', 'location_source', "TEXT NOT NULL DEFAULT 'self_declared'");
  ensureSqliteColumn(sqlite, 'users', 'location_verified_at', 'TEXT');
  ensureSqliteColumn(sqlite, 'users', 'recovery_email', "TEXT NOT NULL DEFAULT ''");
  ensureSqliteColumn(sqlite, 'users', 'passcode_hash', 'TEXT');
  ensureSqliteColumn(sqlite, 'users', 'avatar_url', 'TEXT');
  ensureSqliteColumn(sqlite, 'users', 'face_reference_url', 'TEXT');
  ensureSqliteColumn(sqlite, 'users', 'face_captured_at', 'TEXT');
  ensureSqliteColumn(sqlite, 'users', 'is_blocked', 'INTEGER NOT NULL DEFAULT 0');
  ensureSqliteColumn(sqlite, 'users', 'failed_login_attempts', 'INTEGER NOT NULL DEFAULT 0');
  ensureSqliteColumn(sqlite, 'users', 'locked_until', 'TEXT');
  ensureSqliteColumn(sqlite, 'users', 'lock_reason', "TEXT NOT NULL DEFAULT ''");
  ensureSqliteColumn(sqlite, 'users', 'terms_accepted_at', 'TEXT');
  ensureSqliteColumn(sqlite, 'users', 'privacy_accepted_at', 'TEXT');
  ensureSqliteColumn(sqlite, 'users', 'biometric_consent_at', 'TEXT');
  ensureSqliteColumn(sqlite, 'users', 'consent_version', "TEXT NOT NULL DEFAULT ''");
  ensureSqliteColumn(sqlite, 'users', 'pending_restore_role', 'TEXT');
  ensureSqliteColumn(sqlite, 'users', 'permissions', "TEXT NOT NULL DEFAULT '{}'");
  ensureSqliteColumn(sqlite, 'user_sessions', 'device_id', "TEXT NOT NULL DEFAULT ''");
  ensureSqliteColumn(sqlite, 'user_sessions', 'device_name', "TEXT NOT NULL DEFAULT 'Web browser'");
  ensureSqliteColumn(sqlite, 'user_sessions', 'browser', "TEXT NOT NULL DEFAULT ''");
  ensureSqliteColumn(sqlite, 'user_sessions', 'os', "TEXT NOT NULL DEFAULT ''");
  ensureSqliteColumn(sqlite, 'user_sessions', 'ip_address', "TEXT NOT NULL DEFAULT ''");
  ensureSqliteColumn(sqlite, 'user_sessions', 'last_active_at', 'TEXT');
  ensureSqliteColumn(sqlite, 'user_sessions', 'revoked_reason', "TEXT NOT NULL DEFAULT ''");
  ensureSqliteColumn(sqlite, 'phone_change_requests', 'face_verification_id', 'INTEGER');

  ensureSqliteColumn(
    sqlite,
    'messages',
    'recipient_id',
    'INTEGER REFERENCES users(id) ON DELETE SET NULL',
  );
  ensureSqliteColumn(sqlite, 'messages', 'reply_to_message_id', 'INTEGER');
  ensureSqliteColumn(sqlite, 'messages', 'send_as_department', 'INTEGER NOT NULL DEFAULT 0');
  ensureSqliteColumn(sqlite, 'messages', 'is_pinned', 'INTEGER NOT NULL DEFAULT 0');
  ensureSqliteColumn(sqlite, 'messages', 'pinned_at', 'TEXT');
  ensureSqliteColumn(
    sqlite,
    'messages',
    'pinned_by_id',
    'INTEGER REFERENCES users(id) ON DELETE SET NULL',
  );
  ensureSqliteColumn(sqlite, 'messages', 'edited_at', 'TEXT');
  ensureSqliteColumn(sqlite, 'inquiry_tickets', 'resolved_at', 'TEXT');
  ensureSqliteColumn(sqlite, 'department_tasks', 'assignee_ids', "TEXT NOT NULL DEFAULT '[]'");
  sqlite.exec(`
    UPDATE department_tasks
    SET assignee_ids = '[' || assignee_id || ']'
    WHERE assignee_id IS NOT NULL
      AND (assignee_ids IS NULL OR assignee_ids = '' OR assignee_ids = '[]');
  `);
  ensureSqliteColumn(sqlite, 'face_verifications', 'reviewed_at', 'TEXT');
  ensureSqliteColumn(sqlite, 'face_verifications', 'review_note', "TEXT NOT NULL DEFAULT ''");

  sqlite.exec(`
    CREATE UNIQUE INDEX IF NOT EXISTS users_phone_unique_idx
      ON users(phone) WHERE phone != '';
    CREATE UNIQUE INDEX IF NOT EXISTS users_national_id_unique_idx
      ON users(national_id) WHERE national_id != '';
    CREATE INDEX IF NOT EXISTS phone_change_requests_user_status_idx
      ON phone_change_requests(user_id, status);
    CREATE INDEX IF NOT EXISTS data_export_requests_user_status_idx
      ON data_export_requests(user_id, status);
    CREATE INDEX IF NOT EXISTS centre_events_date_idx
      ON centre_events(event_date, is_published);
    CREATE INDEX IF NOT EXISTS messages_channel_id_idx
      ON messages(channel_id, id);
    CREATE INDEX IF NOT EXISTS messages_channel_citizen_id_idx
      ON messages(channel_id, citizen_id, id);
    CREATE INDEX IF NOT EXISTS messages_channel_pinned_idx
      ON messages(channel_id, is_pinned, id);
    CREATE INDEX IF NOT EXISTS messages_channel_status_citizen_idx
      ON messages(channel_id, status, citizen_id);
    CREATE INDEX IF NOT EXISTS users_role_blocked_idx
      ON users(role, is_blocked);
    CREATE INDEX IF NOT EXISTS media_assets_message_idx
      ON media_assets(message_id);
    CREATE INDEX IF NOT EXISTS media_assets_filename_idx
      ON media_assets(storage_filename);
    CREATE INDEX IF NOT EXISTS reactions_message_idx
      ON reactions(message_id);
    CREATE INDEX IF NOT EXISTS user_sessions_user_idx
      ON user_sessions(user_id);
    CREATE INDEX IF NOT EXISTS user_sessions_expires_idx
      ON user_sessions(expires_at);
    CREATE INDEX IF NOT EXISTS room_members_user_idx
      ON room_members(user_id);
    CREATE INDEX IF NOT EXISTS user_departments_dept_idx
      ON user_departments(department_id);
    CREATE INDEX IF NOT EXISTS user_departments_dept_user_idx
      ON user_departments(department_id, user_id);
    CREATE INDEX IF NOT EXISTS event_rsvps_user_idx
      ON event_rsvps(user_id);
    CREATE INDEX IF NOT EXISTS departments_room_flags_idx
      ON departments(room_type, is_blocked, is_public);
    CREATE INDEX IF NOT EXISTS inquiry_tickets_dept_priority_idx
      ON inquiry_tickets(channel_id, priority, assigned_officer_id);
    CREATE INDEX IF NOT EXISTS department_tasks_dept_status_idx
      ON department_tasks(department_id, status, assignee_id);
    CREATE INDEX IF NOT EXISTS face_verifications_user_channel_idx
      ON face_verifications(user_id, channel_id, id);
    CREATE INDEX IF NOT EXISTS national_id_verifications_user_status_idx
      ON national_id_verifications(user_id, status, id);
    CREATE INDEX IF NOT EXISTS national_id_verifications_expires_idx
      ON national_id_verifications(status, expires_at);
    CREATE INDEX IF NOT EXISTS compliance_audit_logs_created_idx
      ON compliance_audit_logs(id);
    CREATE INDEX IF NOT EXISTS compliance_audit_logs_target_idx
      ON compliance_audit_logs(target_user_id, id);
  `);
  sqlite.pragma('optimize');
}

async function initPostgresSchema(pool: Pool): Promise<void> {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS departments (
      id SERIAL PRIMARY KEY,
      slug TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      short_code TEXT NOT NULL,
      description TEXT NOT NULL,
      rules TEXT NOT NULL DEFAULT '',
      company_email TEXT,
      company_phone TEXT,
      registration_number TEXT,
      office_location TEXT,
      counter_number TEXT NOT NULL DEFAULT '',
      floor_wing TEXT NOT NULL DEFAULT '',
      service_hours TEXT NOT NULL DEFAULT '',
      services_offered TEXT NOT NULL DEFAULT '',
      logo_url TEXT,
      icon_name TEXT NOT NULL DEFAULT 'building',
      accent_color TEXT NOT NULL DEFAULT '#059669',
      room_type TEXT NOT NULL DEFAULT 'department',
      created_by_id INTEGER,
      is_general BOOLEAN NOT NULL DEFAULT FALSE,
      is_public BOOLEAN NOT NULL DEFAULT TRUE,
      is_approved BOOLEAN NOT NULL DEFAULT TRUE,
      is_blocked BOOLEAN NOT NULL DEFAULT FALSE,
      requires_face_verification BOOLEAN NOT NULL DEFAULT FALSE,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS users (
      id SERIAL PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      phone TEXT NOT NULL DEFAULT '',
      national_id TEXT NOT NULL DEFAULT '',
      national_id_status TEXT NOT NULL DEFAULT 'unverified',
      national_id_kind TEXT NOT NULL DEFAULT '',
      national_id_verified_at TEXT,
      national_id_verified_method TEXT,
      national_id_card_url TEXT,
      location TEXT NOT NULL DEFAULT '',
      location_source TEXT NOT NULL DEFAULT 'self_declared',
      location_verified_at TEXT,
      recovery_email TEXT NOT NULL DEFAULT '',
      password_hash TEXT NOT NULL,
      passcode_hash TEXT,
      role TEXT NOT NULL DEFAULT 'citizen',
      department_id INTEGER REFERENCES departments(id) ON DELETE SET NULL,
      pending_restore_role TEXT,
      permissions TEXT NOT NULL DEFAULT '{}',
      avatar_color TEXT NOT NULL DEFAULT '#059669',
      avatar_url TEXT,
      face_reference_url TEXT,
      face_captured_at TEXT,
      email_notifications BOOLEAN NOT NULL DEFAULT TRUE,
      push_notifications BOOLEAN NOT NULL DEFAULT TRUE,
      is_blocked BOOLEAN NOT NULL DEFAULT FALSE,
      failed_login_attempts INTEGER NOT NULL DEFAULT 0,
      locked_until TEXT,
      lock_reason TEXT NOT NULL DEFAULT '',
      terms_accepted_at TEXT,
      privacy_accepted_at TEXT,
      biometric_consent_at TEXT,
      consent_version TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS messages (
      id SERIAL PRIMARY KEY,
      channel_id INTEGER NOT NULL REFERENCES departments(id) ON DELETE CASCADE,
      sender_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      recipient_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      citizen_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
      reply_to_message_id INTEGER,
      send_as_department BOOLEAN NOT NULL DEFAULT FALSE,
      content TEXT NOT NULL DEFAULT '',
      attachment_url TEXT,
      attachment_name TEXT,
      attachment_type TEXT,
      attachment_size INTEGER,
      client_temp_id TEXT,
      status TEXT NOT NULL DEFAULT 'open',
      is_pinned BOOLEAN NOT NULL DEFAULT FALSE,
      pinned_at TEXT,
      pinned_by_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL,
      edited_at TEXT
    );

    CREATE UNIQUE INDEX IF NOT EXISTS messages_sender_temp_idx
      ON messages(sender_id, client_temp_id)
      WHERE client_temp_id IS NOT NULL;

    CREATE TABLE IF NOT EXISTS media_assets (
      id SERIAL PRIMARY KEY,
      message_id INTEGER NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
      channel_id INTEGER NOT NULL REFERENCES departments(id) ON DELETE CASCADE,
      sender_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      recipient_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      citizen_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
      media_kind TEXT NOT NULL,
      storage_filename TEXT NOT NULL,
      original_name TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      size_bytes INTEGER NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS reactions (
      id SERIAL PRIMARY KEY,
      message_id INTEGER NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      emoji TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE UNIQUE INDEX IF NOT EXISTS reactions_unique_idx
      ON reactions(message_id, user_id, emoji);

    CREATE TABLE IF NOT EXISTS push_subscriptions (
      id SERIAL PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      endpoint TEXT NOT NULL UNIQUE,
      p256dh TEXT NOT NULL,
      auth TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS email_logs (
      id SERIAL PRIMARY KEY,
      recipient_email TEXT NOT NULL,
      subject TEXT NOT NULL,
      body_preview TEXT NOT NULL,
      status TEXT NOT NULL,
      preview_url TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS app_config (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS recovery_codes (
      id SERIAL PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      code_hash TEXT NOT NULL,
      used_at TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS password_reset_tokens (
      id SERIAL PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      token_hash TEXT NOT NULL UNIQUE,
      expires_at TEXT NOT NULL,
      used_at TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS user_departments (
      id SERIAL PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      department_id INTEGER NOT NULL REFERENCES departments(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL
    );

    CREATE UNIQUE INDEX IF NOT EXISTS user_departments_unique_idx
      ON user_departments(user_id, department_id);

    CREATE TABLE IF NOT EXISTS user_sessions (
      id SERIAL PRIMARY KEY,
      token_hash TEXT NOT NULL UNIQUE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      device_id TEXT NOT NULL DEFAULT '',
      device_name TEXT NOT NULL DEFAULT 'Web browser',
      browser TEXT NOT NULL DEFAULT '',
      os TEXT NOT NULL DEFAULT '',
      ip_address TEXT NOT NULL DEFAULT '',
      last_active_at TEXT,
      revoked_reason TEXT NOT NULL DEFAULT '',
      expires_at BIGINT NOT NULL,
      revoked_at TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS user_devices (
      id SERIAL PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      device_id TEXT NOT NULL,
      device_name TEXT NOT NULL,
      browser TEXT NOT NULL DEFAULT '',
      os TEXT NOT NULL DEFAULT '',
      ip_address TEXT NOT NULL DEFAULT '',
      verified_via TEXT NOT NULL DEFAULT 'initial_login',
      first_seen_at TEXT NOT NULL,
      last_seen_at TEXT NOT NULL,
      last_verified_at TEXT,
      revoked_at TEXT
    );

    CREATE UNIQUE INDEX IF NOT EXISTS user_devices_user_device_idx
      ON user_devices(user_id, device_id);

    CREATE TABLE IF NOT EXISTS phone_change_requests (
      id SERIAL PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      current_phone TEXT NOT NULL,
      new_phone TEXT NOT NULL,
      reason TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'pending',
      reviewed_by_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      review_note TEXT NOT NULL DEFAULT '',
      face_verification_id INTEGER,
      created_at TEXT NOT NULL,
      reviewed_at TEXT
    );

    CREATE TABLE IF NOT EXISTS room_members (
      id SERIAL PRIMARY KEY,
      channel_id INTEGER NOT NULL REFERENCES departments(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      added_by_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL
    );

    CREATE UNIQUE INDEX IF NOT EXISTS room_members_unique_idx
      ON room_members(channel_id, user_id);

    CREATE TABLE IF NOT EXISTS centre_events (
      id SERIAL PRIMARY KEY,
      title TEXT NOT NULL,
      summary TEXT NOT NULL DEFAULT '',
      category TEXT NOT NULL DEFAULT 'Service Clinic',
      location TEXT NOT NULL DEFAULT '',
      event_date TEXT NOT NULL,
      start_time TEXT NOT NULL DEFAULT '',
      end_time TEXT NOT NULL DEFAULT '',
      is_all_day BOOLEAN NOT NULL DEFAULT FALSE,
      requirements TEXT NOT NULL DEFAULT '',
      cover_image_url TEXT,
      accent_color TEXT NOT NULL DEFAULT '#DC2626',
      capacity INTEGER,
      linked_channel_id INTEGER REFERENCES departments(id) ON DELETE SET NULL,
      is_cancelled BOOLEAN NOT NULL DEFAULT FALSE,
      is_published BOOLEAN NOT NULL DEFAULT TRUE,
      created_by_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS event_rsvps (
      id SERIAL PRIMARY KEY,
      event_id INTEGER NOT NULL REFERENCES centre_events(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL
    );

    CREATE UNIQUE INDEX IF NOT EXISTS event_rsvps_unique_idx
      ON event_rsvps(event_id, user_id);

    CREATE TABLE IF NOT EXISTS inquiry_tickets (
      id SERIAL PRIMARY KEY,
      channel_id INTEGER NOT NULL REFERENCES departments(id) ON DELETE CASCADE,
      citizen_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      status TEXT NOT NULL DEFAULT 'open',
      priority TEXT NOT NULL DEFAULT 'normal',
      queue_lane TEXT NOT NULL DEFAULT 'intake',
      priority_order INTEGER NOT NULL DEFAULT 0,
      assigned_officer_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      assigned_by_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      assigned_at TEXT,
      escalated_to_channel_id INTEGER REFERENCES departments(id) ON DELETE SET NULL,
      escalation_note TEXT NOT NULL DEFAULT '',
      internal_notes TEXT NOT NULL DEFAULT '',
      updated_by_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      resolved_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE UNIQUE INDEX IF NOT EXISTS inquiry_tickets_channel_citizen_idx
      ON inquiry_tickets(channel_id, citizen_id);

    CREATE TABLE IF NOT EXISTS department_tasks (
      id SERIAL PRIMARY KEY,
      department_id INTEGER NOT NULL REFERENCES departments(id) ON DELETE CASCADE,
      channel_id INTEGER NOT NULL REFERENCES departments(id) ON DELETE CASCADE,
      citizen_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      title TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      priority TEXT NOT NULL DEFAULT 'normal',
      status TEXT NOT NULL DEFAULT 'todo',
      assignee_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      assignee_ids TEXT NOT NULL DEFAULT '[]',
      created_by_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      due_date TEXT,
      completed_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS face_verifications (
      id SERIAL PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      channel_id INTEGER REFERENCES departments(id) ON DELETE SET NULL,
      requested_by_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      purpose TEXT NOT NULL DEFAULT 'self_check',
      snapshot_url TEXT,
      status TEXT NOT NULL DEFAULT 'pending',
      confidence INTEGER,
      summary TEXT NOT NULL DEFAULT '',
      method TEXT NOT NULL DEFAULT 'manual_review',
      reviewed_by_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      reviewed_at TEXT,
      review_note TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      completed_at TEXT
    );

    CREATE TABLE IF NOT EXISTS national_id_verifications (
      id SERIAL PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      national_id_number TEXT NOT NULL,
      id_kind TEXT NOT NULL DEFAULT 'national_id',
      id_card_image_url TEXT,
      selfie_snapshot_url TEXT,
      status TEXT NOT NULL DEFAULT 'pending_review',
      decision_mode TEXT NOT NULL DEFAULT 'auto_queued',
      match_confidence INTEGER,
      id_face_detected BOOLEAN NOT NULL DEFAULT FALSE,
      liveness_passed BOOLEAN NOT NULL DEFAULT FALSE,
      summary TEXT NOT NULL DEFAULT '',
      consent_accepted_at TEXT NOT NULL,
      photo_deleted_at TEXT,
      photo_deletion_reason TEXT,
      reviewed_by_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      review_note TEXT NOT NULL DEFAULT '',
      reviewed_at TEXT,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL,
      completed_at TEXT
    );

    CREATE TABLE IF NOT EXISTS compliance_audit_logs (
      id SERIAL PRIMARY KEY,
      actor_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      target_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      category TEXT NOT NULL DEFAULT 'security',
      action TEXT NOT NULL,
      summary TEXT NOT NULL DEFAULT '',
      ip_address TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS data_export_requests (
      id SERIAL PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      reason TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'pending',
      reviewed_by_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      review_note TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      reviewed_at TEXT,
      downloaded_at TEXT,
      download_count INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS department_data_access_requests (
      id SERIAL PRIMARY KEY,
      channel_id INTEGER NOT NULL REFERENCES departments(id) ON DELETE CASCADE,
      requested_by_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      citizen_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      scope TEXT NOT NULL DEFAULT 'national_id',
      purpose TEXT NOT NULL DEFAULT 'other',
      reason TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'approved',
      decision_mode TEXT NOT NULL DEFAULT 'auto_approved',
      decision_note TEXT NOT NULL DEFAULT '',
      expires_at TEXT NOT NULL,
      revoked_at TEXT,
      revoked_by_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      access_count INTEGER NOT NULL DEFAULT 0,
      last_accessed_at TEXT,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS dept_data_access_lookup_idx
      ON department_data_access_requests(channel_id, citizen_id, status);

    ALTER TABLE departments ADD COLUMN IF NOT EXISTS rules TEXT NOT NULL DEFAULT '';
    ALTER TABLE departments ADD COLUMN IF NOT EXISTS room_type TEXT NOT NULL DEFAULT 'department';
    ALTER TABLE departments ADD COLUMN IF NOT EXISTS created_by_id INTEGER;
    ALTER TABLE departments ADD COLUMN IF NOT EXISTS is_public BOOLEAN NOT NULL DEFAULT TRUE;
    ALTER TABLE departments ADD COLUMN IF NOT EXISTS is_approved BOOLEAN NOT NULL DEFAULT TRUE;
    ALTER TABLE departments ADD COLUMN IF NOT EXISTS is_blocked BOOLEAN NOT NULL DEFAULT FALSE;
    ALTER TABLE departments ADD COLUMN IF NOT EXISTS requires_face_verification BOOLEAN NOT NULL DEFAULT FALSE;
    ALTER TABLE users ADD COLUMN IF NOT EXISTS permissions TEXT NOT NULL DEFAULT '{}';
    ALTER TABLE users ADD COLUMN IF NOT EXISTS pending_restore_role TEXT;
    ALTER TABLE users ADD COLUMN IF NOT EXISTS face_reference_url TEXT;
    ALTER TABLE users ADD COLUMN IF NOT EXISTS face_captured_at TEXT;
    ALTER TABLE users ADD COLUMN IF NOT EXISTS national_id_status TEXT NOT NULL DEFAULT 'unverified';
    ALTER TABLE users ADD COLUMN IF NOT EXISTS national_id_kind TEXT NOT NULL DEFAULT '';
    ALTER TABLE users ADD COLUMN IF NOT EXISTS national_id_verified_at TEXT;
    ALTER TABLE users ADD COLUMN IF NOT EXISTS national_id_verified_method TEXT;
    ALTER TABLE users ADD COLUMN IF NOT EXISTS national_id_card_url TEXT;
    ALTER TABLE users ADD COLUMN IF NOT EXISTS location_source TEXT NOT NULL DEFAULT 'self_declared';
    ALTER TABLE users ADD COLUMN IF NOT EXISTS location_verified_at TEXT;
    ALTER TABLE phone_change_requests ADD COLUMN IF NOT EXISTS face_verification_id INTEGER;
    ALTER TABLE messages ADD COLUMN IF NOT EXISTS send_as_department BOOLEAN NOT NULL DEFAULT FALSE;
    ALTER TABLE messages ADD COLUMN IF NOT EXISTS is_pinned BOOLEAN NOT NULL DEFAULT FALSE;
    ALTER TABLE messages ADD COLUMN IF NOT EXISTS pinned_at TEXT;
    ALTER TABLE messages ADD COLUMN IF NOT EXISTS pinned_by_id INTEGER REFERENCES users(id) ON DELETE SET NULL;
    ALTER TABLE messages ADD COLUMN IF NOT EXISTS edited_at TEXT;
    ALTER TABLE inquiry_tickets ADD COLUMN IF NOT EXISTS resolved_at TEXT;
    ALTER TABLE users ADD COLUMN IF NOT EXISTS failed_login_attempts INTEGER NOT NULL DEFAULT 0;
    ALTER TABLE users ADD COLUMN IF NOT EXISTS locked_until TEXT;
    ALTER TABLE users ADD COLUMN IF NOT EXISTS lock_reason TEXT NOT NULL DEFAULT '';
    ALTER TABLE users ADD COLUMN IF NOT EXISTS terms_accepted_at TEXT;
    ALTER TABLE users ADD COLUMN IF NOT EXISTS privacy_accepted_at TEXT;
    ALTER TABLE users ADD COLUMN IF NOT EXISTS biometric_consent_at TEXT;
    ALTER TABLE users ADD COLUMN IF NOT EXISTS consent_version TEXT NOT NULL DEFAULT '';
    ALTER TABLE user_sessions ADD COLUMN IF NOT EXISTS device_id TEXT NOT NULL DEFAULT '';
    ALTER TABLE user_sessions ADD COLUMN IF NOT EXISTS device_name TEXT NOT NULL DEFAULT 'Web browser';
    ALTER TABLE user_sessions ADD COLUMN IF NOT EXISTS browser TEXT NOT NULL DEFAULT '';
    ALTER TABLE user_sessions ADD COLUMN IF NOT EXISTS os TEXT NOT NULL DEFAULT '';
    ALTER TABLE user_sessions ADD COLUMN IF NOT EXISTS ip_address TEXT NOT NULL DEFAULT '';
    ALTER TABLE user_sessions ADD COLUMN IF NOT EXISTS last_active_at TEXT;
    ALTER TABLE user_sessions ADD COLUMN IF NOT EXISTS revoked_reason TEXT NOT NULL DEFAULT '';
    ALTER TABLE face_verifications ADD COLUMN IF NOT EXISTS reviewed_at TEXT;
    ALTER TABLE face_verifications ADD COLUMN IF NOT EXISTS review_note TEXT NOT NULL DEFAULT '';
    ALTER TABLE department_tasks ADD COLUMN IF NOT EXISTS assignee_ids TEXT NOT NULL DEFAULT '[]';
    UPDATE department_tasks
    SET assignee_ids = '[' || assignee_id::text || ']'
    WHERE assignee_id IS NOT NULL
      AND (assignee_ids IS NULL OR assignee_ids = '' OR assignee_ids = '[]');

    UPDATE departments SET room_type = 'general' WHERE is_general = TRUE AND room_type != 'general';

    CREATE UNIQUE INDEX IF NOT EXISTS users_phone_unique_idx
      ON users(phone) WHERE phone != '';
    CREATE UNIQUE INDEX IF NOT EXISTS users_national_id_unique_idx
      ON users(national_id) WHERE national_id != '';
    CREATE INDEX IF NOT EXISTS phone_change_requests_user_status_idx
      ON phone_change_requests(user_id, status);
    CREATE INDEX IF NOT EXISTS data_export_requests_user_status_idx
      ON data_export_requests(user_id, status);
    CREATE INDEX IF NOT EXISTS centre_events_date_idx
      ON centre_events(event_date, is_published);
    CREATE INDEX IF NOT EXISTS messages_channel_id_idx
      ON messages(channel_id, id);
    CREATE INDEX IF NOT EXISTS messages_channel_citizen_id_idx
      ON messages(channel_id, citizen_id, id);
    CREATE INDEX IF NOT EXISTS messages_channel_pinned_idx
      ON messages(channel_id, is_pinned, id);
    CREATE INDEX IF NOT EXISTS messages_channel_status_citizen_idx
      ON messages(channel_id, status, citizen_id);
    CREATE INDEX IF NOT EXISTS users_role_blocked_idx
      ON users(role, is_blocked);
    CREATE INDEX IF NOT EXISTS media_assets_message_idx
      ON media_assets(message_id);
    CREATE INDEX IF NOT EXISTS media_assets_filename_idx
      ON media_assets(storage_filename);
    CREATE INDEX IF NOT EXISTS reactions_message_idx
      ON reactions(message_id);
    CREATE INDEX IF NOT EXISTS user_sessions_user_idx
      ON user_sessions(user_id);
    CREATE INDEX IF NOT EXISTS user_sessions_expires_idx
      ON user_sessions(expires_at);
    CREATE INDEX IF NOT EXISTS room_members_user_idx
      ON room_members(user_id);
    CREATE INDEX IF NOT EXISTS user_departments_dept_idx
      ON user_departments(department_id);
    CREATE INDEX IF NOT EXISTS user_departments_dept_user_idx
      ON user_departments(department_id, user_id);
    CREATE INDEX IF NOT EXISTS event_rsvps_user_idx
      ON event_rsvps(user_id);
    CREATE INDEX IF NOT EXISTS departments_room_flags_idx
      ON departments(room_type, is_blocked, is_public);
    CREATE INDEX IF NOT EXISTS inquiry_tickets_dept_priority_idx
      ON inquiry_tickets(channel_id, priority, assigned_officer_id);
    CREATE INDEX IF NOT EXISTS department_tasks_dept_status_idx
      ON department_tasks(department_id, status, assignee_id);
    CREATE INDEX IF NOT EXISTS face_verifications_user_channel_idx
      ON face_verifications(user_id, channel_id, id);
    CREATE INDEX IF NOT EXISTS national_id_verifications_user_status_idx
      ON national_id_verifications(user_id, status, id);
    CREATE INDEX IF NOT EXISTS national_id_verifications_expires_idx
      ON national_id_verifications(status, expires_at);
    CREATE INDEX IF NOT EXISTS compliance_audit_logs_created_idx
      ON compliance_audit_logs(id);
    CREATE INDEX IF NOT EXISTS compliance_audit_logs_target_idx
      ON compliance_audit_logs(target_user_id, id);
  `);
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
  if (activeDbDriver === 'postgres') {
    await initPostgresSchema(pgPoolInstance!);
  } else {
    initSqliteSchema(sqliteInstance!);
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
}
