-- Add user_face_references table to store multi-angle encrypted Face ID reference snapshots & embeddings
-- Shared SQLite and PostgreSQL migration.

-- @sqlite
CREATE TABLE IF NOT EXISTS user_face_references (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  angle_key TEXT NOT NULL,
  image_url TEXT NOT NULL,
  embedding_json TEXT NOT NULL,
  yaw_deg INTEGER NOT NULL DEFAULT 0,
  pitch_deg INTEGER NOT NULL DEFAULT 0,
  roll_deg INTEGER NOT NULL DEFAULT 0,
  mean_luma INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS user_face_references_user_angle_idx ON user_face_references (user_id, angle_key);
CREATE INDEX IF NOT EXISTS user_face_references_image_url_idx ON user_face_references (image_url);

-- @postgres
CREATE TABLE IF NOT EXISTS user_face_references (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  angle_key TEXT NOT NULL,
  image_url TEXT NOT NULL,
  embedding_json TEXT NOT NULL,
  yaw_deg INTEGER NOT NULL DEFAULT 0,
  pitch_deg INTEGER NOT NULL DEFAULT 0,
  roll_deg INTEGER NOT NULL DEFAULT 0,
  mean_luma INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS user_face_references_user_angle_idx ON user_face_references (user_id, angle_key);
CREATE INDEX IF NOT EXISTS user_face_references_image_url_idx ON user_face_references (image_url);
