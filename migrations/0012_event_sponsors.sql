-- Link centre events with sponsoring/partnering organizations.
-- Shared SQLite and PostgreSQL migration.

-- @sqlite
CREATE TABLE IF NOT EXISTS event_sponsors (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  event_id INTEGER NOT NULL REFERENCES centre_events(id) ON DELETE CASCADE,
  sponsor_id INTEGER NOT NULL REFERENCES sponsors(id) ON DELETE CASCADE,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS event_sponsors_unique_idx ON event_sponsors (event_id, sponsor_id);
CREATE INDEX IF NOT EXISTS event_sponsors_event_order_idx ON event_sponsors (event_id, sort_order, id);
CREATE INDEX IF NOT EXISTS event_sponsors_sponsor_idx ON event_sponsors (sponsor_id);

-- @postgres
CREATE TABLE IF NOT EXISTS event_sponsors (
  id SERIAL PRIMARY KEY,
  event_id INTEGER NOT NULL REFERENCES centre_events(id) ON DELETE CASCADE,
  sponsor_id INTEGER NOT NULL REFERENCES sponsors(id) ON DELETE CASCADE,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS event_sponsors_unique_idx ON event_sponsors (event_id, sponsor_id);
CREATE INDEX IF NOT EXISTS event_sponsors_event_order_idx ON event_sponsors (event_id, sort_order, id);
CREATE INDEX IF NOT EXISTS event_sponsors_sponsor_idx ON event_sponsors (sponsor_id);
