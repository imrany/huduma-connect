-- Adds optional per-user Two-Factor Face Verification enforcement.

-- @sqlite
ALTER TABLE users ADD COLUMN IF NOT EXISTS face_2fa_enabled INTEGER NOT NULL DEFAULT 0;

-- @postgres
ALTER TABLE users ADD COLUMN IF NOT EXISTS face_2fa_enabled BOOLEAN NOT NULL DEFAULT FALSE;
