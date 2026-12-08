CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  pw TEXT NOT NULL,
  salt TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  avatar TEXT NOT NULL DEFAULT '',
  frame TEXT NOT NULL DEFAULT '',
  banner TEXT NOT NULL DEFAULT '',
  chat_bg TEXT NOT NULL DEFAULT '',
  featured INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS sessions (
  token TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS attempts (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  paper TEXT NOT NULL,
  score REAL NOT NULL,
  total REAL NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_attempts_user ON attempts (user_id, created_at);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions (user_id);

-- Chat image library, public sharing and VPS registry
CREATE TABLE IF NOT EXISTS chat_images (
  id TEXT PRIMARY KEY,
  chat_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  media_id TEXT NOT NULL,
  prompt TEXT,
  message_id TEXT,
  created_at INTEGER NOT NULL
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
