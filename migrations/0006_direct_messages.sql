-- Adds 1-to-1 private direct message conversations, messages, media assets, and reactions.

-- @sqlite
CREATE TABLE IF NOT EXISTS direct_conversations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_one_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  user_two_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  last_message_at TEXT,
  user_one_last_read_msg_id INTEGER,
  user_two_last_read_msg_id INTEGER,
  created_at TEXT NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS direct_conversations_pair_idx
  ON direct_conversations(user_one_id, user_two_id);

CREATE INDEX IF NOT EXISTS direct_conversations_user_two_idx
  ON direct_conversations(user_two_id);

CREATE TABLE IF NOT EXISTS direct_messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  conversation_id INTEGER NOT NULL REFERENCES direct_conversations(id) ON DELETE CASCADE,
  sender_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  recipient_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  reply_to_message_id INTEGER,
  quoted_room_message_id INTEGER,
  quoted_room_slug TEXT,
  quoted_room_name TEXT,
  quoted_sender_name TEXT,
  quoted_content TEXT NOT NULL DEFAULT '',
  content TEXT NOT NULL DEFAULT '',
  attachment_url TEXT,
  attachment_name TEXT,
  attachment_type TEXT,
  attachment_size INTEGER,
  client_temp_id TEXT,
  created_at TEXT NOT NULL,
  edited_at TEXT
);

CREATE UNIQUE INDEX IF NOT EXISTS direct_messages_sender_temp_idx
  ON direct_messages(sender_id, client_temp_id);

CREATE INDEX IF NOT EXISTS direct_messages_conversation_idx
  ON direct_messages(conversation_id, id);

CREATE TABLE IF NOT EXISTS direct_media_assets (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  message_id INTEGER NOT NULL REFERENCES direct_messages(id) ON DELETE CASCADE,
  conversation_id INTEGER NOT NULL REFERENCES direct_conversations(id) ON DELETE CASCADE,
  sender_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  recipient_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  media_kind TEXT NOT NULL,
  storage_filename TEXT NOT NULL,
  original_name TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  size_bytes INTEGER NOT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS direct_media_assets_message_idx
  ON direct_media_assets(message_id);

CREATE INDEX IF NOT EXISTS direct_media_assets_conversation_idx
  ON direct_media_assets(conversation_id);

CREATE TABLE IF NOT EXISTS direct_reactions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  message_id INTEGER NOT NULL REFERENCES direct_messages(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  emoji TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS direct_reactions_unique_idx
  ON direct_reactions(message_id, user_id, emoji);

-- @postgres
CREATE TABLE IF NOT EXISTS direct_conversations (
  id SERIAL PRIMARY KEY,
  user_one_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  user_two_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  last_message_at TEXT,
  user_one_last_read_msg_id INTEGER,
  user_two_last_read_msg_id INTEGER,
  created_at TEXT NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS direct_conversations_pair_idx
  ON direct_conversations(user_one_id, user_two_id);

CREATE INDEX IF NOT EXISTS direct_conversations_user_two_idx
  ON direct_conversations(user_two_id);

CREATE TABLE IF NOT EXISTS direct_messages (
  id SERIAL PRIMARY KEY,
  conversation_id INTEGER NOT NULL REFERENCES direct_conversations(id) ON DELETE CASCADE,
  sender_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  recipient_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  reply_to_message_id INTEGER,
  quoted_room_message_id INTEGER,
  quoted_room_slug TEXT,
  quoted_room_name TEXT,
  quoted_sender_name TEXT,
  quoted_content TEXT NOT NULL DEFAULT '',
  content TEXT NOT NULL DEFAULT '',
  attachment_url TEXT,
  attachment_name TEXT,
  attachment_type TEXT,
  attachment_size INTEGER,
  client_temp_id TEXT,
  created_at TEXT NOT NULL,
  edited_at TEXT
);

CREATE UNIQUE INDEX IF NOT EXISTS direct_messages_sender_temp_idx
  ON direct_messages(sender_id, client_temp_id);

CREATE INDEX IF NOT EXISTS direct_messages_conversation_idx
  ON direct_messages(conversation_id, id);

CREATE TABLE IF NOT EXISTS direct_media_assets (
  id SERIAL PRIMARY KEY,
  message_id INTEGER NOT NULL REFERENCES direct_messages(id) ON DELETE CASCADE,
  conversation_id INTEGER NOT NULL REFERENCES direct_conversations(id) ON DELETE CASCADE,
  sender_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  recipient_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  media_kind TEXT NOT NULL,
  storage_filename TEXT NOT NULL,
  original_name TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  size_bytes INTEGER NOT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS direct_media_assets_message_idx
  ON direct_media_assets(message_id);

CREATE INDEX IF NOT EXISTS direct_media_assets_conversation_idx
  ON direct_media_assets(conversation_id);

CREATE TABLE IF NOT EXISTS direct_reactions (
  id SERIAL PRIMARY KEY,
  message_id INTEGER NOT NULL REFERENCES direct_messages(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  emoji TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS direct_reactions_unique_idx
  ON direct_reactions(message_id, user_id, emoji);
