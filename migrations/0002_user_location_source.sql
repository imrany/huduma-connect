-- Tracks how a citizen's residency location was provided ('self_declared' or 'gps').
-- Shared across SQLite (PRAGMA-guarded by migrator) and PostgreSQL.

ALTER TABLE users ADD COLUMN IF NOT EXISTS location_source TEXT NOT NULL DEFAULT 'self_declared';
