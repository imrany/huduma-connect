-- Links user accounts to specific Huduma partners so assigned partner managers
-- can manage their partnership profile and ad campaigns without full admin rights.
-- Shared SQLite and PostgreSQL migration.

-- @sqlite
CREATE TABLE IF NOT EXISTS sponsor_managers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  sponsor_id INTEGER NOT NULL REFERENCES sponsors(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  assigned_by_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS sponsor_managers_unique_idx
  ON sponsor_managers (sponsor_id, user_id);
CREATE INDEX IF NOT EXISTS sponsor_managers_user_idx
  ON sponsor_managers (user_id);

-- @postgres
CREATE TABLE IF NOT EXISTS sponsor_managers (
  id SERIAL PRIMARY KEY,
  sponsor_id INTEGER NOT NULL REFERENCES sponsors(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  assigned_by_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS sponsor_managers_unique_idx
  ON sponsor_managers (sponsor_id, user_id);
CREATE INDEX IF NOT EXISTS sponsor_managers_user_idx
  ON sponsor_managers (user_id);
