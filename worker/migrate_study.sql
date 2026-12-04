CREATE TABLE IF NOT EXISTS generated_sets (
  cache_key TEXT PRIMARY KEY,
  payload TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS weak_topics (
  user_id TEXT NOT NULL,
  topic TEXT NOT NULL,
  hits INTEGER NOT NULL DEFAULT 1,
  last_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, topic)
);

ALTER TABLE users ADD COLUMN last_active INTEGER NOT NULL DEFAULT 0;
