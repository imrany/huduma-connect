-- Post-resolution citizen satisfaction feedback for department inquiries.
-- Shared SQLite and PostgreSQL migration.

-- @sqlite
CREATE TABLE IF NOT EXISTS inquiry_feedback (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  channel_id INTEGER NOT NULL REFERENCES departments(id) ON DELETE CASCADE,
  citizen_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  rating TEXT NOT NULL CHECK (rating IN ('helpful', 'needs_help')),
  comment TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS inquiry_feedback_channel_citizen_idx
  ON inquiry_feedback (channel_id, citizen_id);
CREATE INDEX IF NOT EXISTS inquiry_feedback_created_idx
  ON inquiry_feedback (created_at);

-- @postgres
CREATE TABLE IF NOT EXISTS inquiry_feedback (
  id SERIAL PRIMARY KEY,
  channel_id INTEGER NOT NULL REFERENCES departments(id) ON DELETE CASCADE,
  citizen_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  rating TEXT NOT NULL CHECK (rating IN ('helpful', 'needs_help')),
  comment TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS inquiry_feedback_channel_citizen_idx
  ON inquiry_feedback (channel_id, citizen_id);
CREATE INDEX IF NOT EXISTS inquiry_feedback_created_idx
  ON inquiry_feedback (created_at);
