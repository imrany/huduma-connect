-- Baseline database schema for Huduma Hub (SQLite & PostgreSQL).
-- Idempotent so both fresh installations and pre-existing databases adopt
-- migration tracking cleanly without losing existing records.

-- @sqlite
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

-- Legacy SQLite column upgrades (checked via PRAGMA table_info by the migrator)
ALTER TABLE departments ADD COLUMN IF NOT EXISTS description TEXT NOT NULL DEFAULT '';
ALTER TABLE departments ADD COLUMN IF NOT EXISTS rules TEXT NOT NULL DEFAULT '';
ALTER TABLE departments ADD COLUMN IF NOT EXISTS company_email TEXT;
ALTER TABLE departments ADD COLUMN IF NOT EXISTS company_phone TEXT;
ALTER TABLE departments ADD COLUMN IF NOT EXISTS registration_number TEXT;
ALTER TABLE departments ADD COLUMN IF NOT EXISTS office_location TEXT;
ALTER TABLE departments ADD COLUMN IF NOT EXISTS counter_number TEXT NOT NULL DEFAULT '';
ALTER TABLE departments ADD COLUMN IF NOT EXISTS floor_wing TEXT NOT NULL DEFAULT '';
ALTER TABLE departments ADD COLUMN IF NOT EXISTS service_hours TEXT NOT NULL DEFAULT '';
ALTER TABLE departments ADD COLUMN IF NOT EXISTS services_offered TEXT NOT NULL DEFAULT '';
ALTER TABLE departments ADD COLUMN IF NOT EXISTS logo_url TEXT;
ALTER TABLE departments ADD COLUMN IF NOT EXISTS room_type TEXT NOT NULL DEFAULT 'department';
ALTER TABLE departments ADD COLUMN IF NOT EXISTS created_by_id INTEGER;
ALTER TABLE departments ADD COLUMN IF NOT EXISTS is_public INTEGER NOT NULL DEFAULT 1;
ALTER TABLE departments ADD COLUMN IF NOT EXISTS is_approved INTEGER NOT NULL DEFAULT 1;
ALTER TABLE departments ADD COLUMN IF NOT EXISTS is_blocked INTEGER NOT NULL DEFAULT 0;
ALTER TABLE departments ADD COLUMN IF NOT EXISTS requires_face_verification INTEGER NOT NULL DEFAULT 0;

UPDATE departments SET room_type = 'general' WHERE is_general = 1 AND room_type != 'general';

ALTER TABLE users ADD COLUMN IF NOT EXISTS phone TEXT NOT NULL DEFAULT '';
ALTER TABLE users ADD COLUMN IF NOT EXISTS national_id TEXT NOT NULL DEFAULT '';
ALTER TABLE users ADD COLUMN IF NOT EXISTS national_id_status TEXT NOT NULL DEFAULT 'unverified';
ALTER TABLE users ADD COLUMN IF NOT EXISTS national_id_kind TEXT NOT NULL DEFAULT '';
ALTER TABLE users ADD COLUMN IF NOT EXISTS national_id_verified_at TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS national_id_verified_method TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS national_id_card_url TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS location TEXT NOT NULL DEFAULT '';
ALTER TABLE users ADD COLUMN IF NOT EXISTS recovery_email TEXT NOT NULL DEFAULT '';
ALTER TABLE users ADD COLUMN IF NOT EXISTS passcode_hash TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS avatar_url TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS face_reference_url TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS face_captured_at TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS is_blocked INTEGER NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN IF NOT EXISTS failed_login_attempts INTEGER NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN IF NOT EXISTS locked_until TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS lock_reason TEXT NOT NULL DEFAULT '';
ALTER TABLE users ADD COLUMN IF NOT EXISTS terms_accepted_at TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS privacy_accepted_at TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS biometric_consent_at TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS consent_version TEXT NOT NULL DEFAULT '';
ALTER TABLE users ADD COLUMN IF NOT EXISTS pending_restore_role TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS permissions TEXT NOT NULL DEFAULT '{}';

ALTER TABLE user_sessions ADD COLUMN IF NOT EXISTS device_id TEXT NOT NULL DEFAULT '';
ALTER TABLE user_sessions ADD COLUMN IF NOT EXISTS device_name TEXT NOT NULL DEFAULT 'Web browser';
ALTER TABLE user_sessions ADD COLUMN IF NOT EXISTS browser TEXT NOT NULL DEFAULT '';
ALTER TABLE user_sessions ADD COLUMN IF NOT EXISTS os TEXT NOT NULL DEFAULT '';
ALTER TABLE user_sessions ADD COLUMN IF NOT EXISTS ip_address TEXT NOT NULL DEFAULT '';
ALTER TABLE user_sessions ADD COLUMN IF NOT EXISTS last_active_at TEXT;
ALTER TABLE user_sessions ADD COLUMN IF NOT EXISTS revoked_reason TEXT NOT NULL DEFAULT '';

ALTER TABLE phone_change_requests ADD COLUMN IF NOT EXISTS face_verification_id INTEGER;

ALTER TABLE messages ADD COLUMN IF NOT EXISTS recipient_id INTEGER REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE messages ADD COLUMN IF NOT EXISTS reply_to_message_id INTEGER;
ALTER TABLE messages ADD COLUMN IF NOT EXISTS send_as_department INTEGER NOT NULL DEFAULT 0;
ALTER TABLE messages ADD COLUMN IF NOT EXISTS is_pinned INTEGER NOT NULL DEFAULT 0;
ALTER TABLE messages ADD COLUMN IF NOT EXISTS pinned_at TEXT;
ALTER TABLE messages ADD COLUMN IF NOT EXISTS pinned_by_id INTEGER REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE messages ADD COLUMN IF NOT EXISTS edited_at TEXT;

ALTER TABLE inquiry_tickets ADD COLUMN IF NOT EXISTS resolved_at TEXT;
ALTER TABLE department_tasks ADD COLUMN IF NOT EXISTS assignee_ids TEXT NOT NULL DEFAULT '[]';

UPDATE department_tasks
SET assignee_ids = '[' || assignee_id || ']'
WHERE assignee_id IS NOT NULL
  AND (assignee_ids IS NULL OR assignee_ids = '' OR assignee_ids = '[]');

ALTER TABLE face_verifications ADD COLUMN IF NOT EXISTS reviewed_at TEXT;
ALTER TABLE face_verifications ADD COLUMN IF NOT EXISTS review_note TEXT NOT NULL DEFAULT '';

-- @postgres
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

-- @all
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
