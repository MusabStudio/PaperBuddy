-- Chat images library, public chat shares, and VPS settings registry.
CREATE TABLE IF NOT EXISTS chat_images (
  id TEXT PRIMARY KEY,
  chat_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  media_id TEXT NOT NULL,
  prompt TEXT,
  message_id TEXT,
  created_at INTEGER NOT NULL,
  kind TEXT NOT NULL DEFAULT 'image',
  file_id TEXT NOT NULL DEFAULT '',
  name TEXT NOT NULL DEFAULT '',
  pages INTEGER NOT NULL DEFAULT 0
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_chat_images_unique ON chat_images(chat_id, media_id);
CREATE INDEX IF NOT EXISTS idx_chat_images_chat ON chat_images(chat_id, created_at);
CREATE INDEX IF NOT EXISTS idx_chat_images_user ON chat_images(user_id, created_at);

CREATE TABLE IF NOT EXISTS chat_shares (
  token TEXT PRIMARY KEY,
  chat_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_chat_shares_chat ON chat_shares(chat_id);
CREATE INDEX IF NOT EXISTS idx_chat_shares_user ON chat_shares(user_id, created_at);

CREATE TABLE IF NOT EXISTS app_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);
