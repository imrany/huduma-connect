import 'dotenv/config';
import Database from 'better-sqlite3';
import {eq} from 'drizzle-orm';
import {drizzle} from 'drizzle-orm/better-sqlite3';
import fs from 'fs';
import path from 'path';
import * as schema from './schema.ts';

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

export const db = drizzle(sqlite, {schema});

function ensureColumn(table: string, column: string, definition: string): boolean {
  const cols = sqlite.prepare(`PRAGMA table_info(${table})`).all() as Array<{name: string}>;
  if (!cols.some((c) => c.name === column)) {
    sqlite.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
    return true;
  }
  return false;
}

export function initDatabase() {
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
      is_general INTEGER NOT NULL DEFAULT 0,
      is_public INTEGER NOT NULL DEFAULT 1,
      is_approved INTEGER NOT NULL DEFAULT 1,
      is_blocked INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      phone TEXT NOT NULL DEFAULT '',
      national_id TEXT NOT NULL DEFAULT '',
      location TEXT NOT NULL DEFAULT '',
      recovery_email TEXT NOT NULL DEFAULT '',
      password_hash TEXT NOT NULL,
      passcode_hash TEXT,
      role TEXT NOT NULL DEFAULT 'citizen',
      department_id INTEGER REFERENCES departments(id) ON DELETE SET NULL,
      pending_restore_role TEXT,
      permissions TEXT NOT NULL DEFAULT '{}',
      avatar_color TEXT NOT NULL DEFAULT '#059669',
      avatar_url TEXT,
      email_notifications INTEGER NOT NULL DEFAULT 1,
      push_notifications INTEGER NOT NULL DEFAULT 1,
      is_blocked INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      channel_id INTEGER NOT NULL REFERENCES departments(id) ON DELETE CASCADE,
      sender_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      recipient_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      citizen_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
      reply_to_message_id INTEGER,
      content TEXT NOT NULL DEFAULT '',
      attachment_url TEXT,
      attachment_name TEXT,
      attachment_type TEXT,
      attachment_size INTEGER,
      client_temp_id TEXT,
      status TEXT NOT NULL DEFAULT 'open',
      created_at TEXT NOT NULL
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
      expires_at INTEGER NOT NULL,
      revoked_at TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS phone_change_requests (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      current_phone TEXT NOT NULL,
      new_phone TEXT NOT NULL,
      reason TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'pending',
      reviewed_by_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      review_note TEXT NOT NULL DEFAULT '',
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
  `);

  // Safe migrations for existing columns
  ensureColumn('departments', 'description', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('departments', 'rules', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('departments', 'company_email', 'TEXT');
  ensureColumn('departments', 'company_phone', 'TEXT');
  ensureColumn('departments', 'registration_number', 'TEXT');
  ensureColumn('departments', 'office_location', 'TEXT');
  ensureColumn('departments', 'counter_number', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('departments', 'floor_wing', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('departments', 'service_hours', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('departments', 'services_offered', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('departments', 'logo_url', 'TEXT');
  ensureColumn('departments', 'room_type', "TEXT NOT NULL DEFAULT 'department'");
  ensureColumn('departments', 'created_by_id', 'INTEGER');
  const addedIsPublic = ensureColumn('departments', 'is_public', 'INTEGER NOT NULL DEFAULT 1');
  ensureColumn('departments', 'is_approved', 'INTEGER NOT NULL DEFAULT 1');
  ensureColumn('departments', 'is_blocked', 'INTEGER NOT NULL DEFAULT 0');

  // Ensure #general carries room_type = 'general' and migrate existing custom rooms to private
  sqlite.exec(`
    UPDATE departments SET room_type = 'general' WHERE is_general = 1 AND room_type != 'general';
  `);
  if (addedIsPublic) {
    sqlite.exec(`
      UPDATE departments SET is_public = 0 WHERE room_type = 'custom';
    `);
  }

  ensureColumn('users', 'phone', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('users', 'national_id', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('users', 'location', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('users', 'recovery_email', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('users', 'passcode_hash', 'TEXT');
  ensureColumn('users', 'avatar_url', 'TEXT');
  ensureColumn('users', 'is_blocked', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn('users', 'pending_restore_role', 'TEXT');
  ensureColumn('users', 'permissions', "TEXT NOT NULL DEFAULT '{}'");

  ensureColumn('messages', 'recipient_id', 'INTEGER REFERENCES users(id) ON DELETE SET NULL');
  ensureColumn('messages', 'reply_to_message_id', 'INTEGER');
  ensureColumn('messages', 'send_as_department', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn('messages', 'is_pinned', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn('messages', 'pinned_at', 'TEXT');
  ensureColumn('messages', 'pinned_by_id', 'INTEGER REFERENCES users(id) ON DELETE SET NULL');
  ensureColumn('messages', 'edited_at', 'TEXT');

  // Unique indexes on phone and national_id (skip empty values)
  sqlite.exec(`
    CREATE UNIQUE INDEX IF NOT EXISTS users_phone_unique_idx
      ON users(phone) WHERE phone != '';
    CREATE UNIQUE INDEX IF NOT EXISTS users_national_id_unique_idx
      ON users(national_id) WHERE national_id != '';
    CREATE INDEX IF NOT EXISTS phone_change_requests_user_status_idx
      ON phone_change_requests(user_id, status);
    CREATE INDEX IF NOT EXISTS centre_events_date_idx
      ON centre_events(event_date, is_published);
  `);
}

export function getDepartmentBySlug(slug: string) {
  return db
    .select()
    .from(schema.departments)
    .where(eq(schema.departments.slug, slug))
    .get();
}

export function getAppConfigMap(): Record<string, string> {
  const rows = db.select().from(schema.appConfig).all();
  const map: Record<string, string> = {};
  for (const r of rows) {
    map[r.key] = r.value;
  }
  return map;
}

export function setAppConfigValue(key: string, value: string) {
  const existing = db
    .select()
    .from(schema.appConfig)
    .where(eq(schema.appConfig.key, key))
    .get();
  if (existing) {
    db.update(schema.appConfig).set({value}).where(eq(schema.appConfig.key, key)).run();
  } else {
    db.insert(schema.appConfig).values({key, value}).run();
  }
}
