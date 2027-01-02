-- Adds per-participant mute, pin, clear-history cutoff, and hide timestamps to direct conversations.

-- @sqlite
ALTER TABLE direct_conversations ADD COLUMN IF NOT EXISTS user_one_muted INTEGER NOT NULL DEFAULT 0;
ALTER TABLE direct_conversations ADD COLUMN IF NOT EXISTS user_two_muted INTEGER NOT NULL DEFAULT 0;
ALTER TABLE direct_conversations ADD COLUMN IF NOT EXISTS user_one_pinned INTEGER NOT NULL DEFAULT 0;
ALTER TABLE direct_conversations ADD COLUMN IF NOT EXISTS user_two_pinned INTEGER NOT NULL DEFAULT 0;
ALTER TABLE direct_conversations ADD COLUMN IF NOT EXISTS user_one_cleared_before_msg_id INTEGER;
ALTER TABLE direct_conversations ADD COLUMN IF NOT EXISTS user_two_cleared_before_msg_id INTEGER;
ALTER TABLE direct_conversations ADD COLUMN IF NOT EXISTS user_one_hidden_at TEXT;
ALTER TABLE direct_conversations ADD COLUMN IF NOT EXISTS user_two_hidden_at TEXT;

-- @postgres
ALTER TABLE direct_conversations ADD COLUMN IF NOT EXISTS user_one_muted BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE direct_conversations ADD COLUMN IF NOT EXISTS user_two_muted BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE direct_conversations ADD COLUMN IF NOT EXISTS user_one_pinned BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE direct_conversations ADD COLUMN IF NOT EXISTS user_two_pinned BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE direct_conversations ADD COLUMN IF NOT EXISTS user_one_cleared_before_msg_id INTEGER;
ALTER TABLE direct_conversations ADD COLUMN IF NOT EXISTS user_two_cleared_before_msg_id INTEGER;
ALTER TABLE direct_conversations ADD COLUMN IF NOT EXISTS user_one_hidden_at TEXT;
ALTER TABLE direct_conversations ADD COLUMN IF NOT EXISTS user_two_hidden_at TEXT;
