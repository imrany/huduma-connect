-- Add event_images table to store optimized WebP event gallery photos (thumbnail + full display variant)
-- Shared SQLite and PostgreSQL migration.

-- @sqlite
CREATE TABLE IF NOT EXISTS event_images (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  event_id INTEGER NOT NULL REFERENCES centre_events(id) ON DELETE CASCADE,
  filename TEXT NOT NULL,
  thumb_filename TEXT NOT NULL,
  original_name TEXT NOT NULL DEFAULT '',
  caption TEXT NOT NULL DEFAULT '',
  width INTEGER NOT NULL DEFAULT 0,
  height INTEGER NOT NULL DEFAULT 0,
  size_bytes INTEGER NOT NULL DEFAULT 0,
  thumb_size_bytes INTEGER NOT NULL DEFAULT 0,
  position INTEGER NOT NULL DEFAULT 0,
  uploaded_by_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS event_images_event_pos_idx ON event_images (event_id, position, id);

-- @postgres
CREATE TABLE IF NOT EXISTS event_images (
  id SERIAL PRIMARY KEY,
  event_id INTEGER NOT NULL REFERENCES centre_events(id) ON DELETE CASCADE,
  filename TEXT NOT NULL,
  thumb_filename TEXT NOT NULL,
  original_name TEXT NOT NULL DEFAULT '',
  caption TEXT NOT NULL DEFAULT '',
  width INTEGER NOT NULL DEFAULT 0,
  height INTEGER NOT NULL DEFAULT 0,
  size_bytes INTEGER NOT NULL DEFAULT 0,
  thumb_size_bytes INTEGER NOT NULL DEFAULT 0,
  position INTEGER NOT NULL DEFAULT 0,
  uploaded_by_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS event_images_event_pos_idx ON event_images (event_id, position, id);
