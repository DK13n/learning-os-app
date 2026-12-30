-- users, sessions and drive_connections stay for the next phases. probe_files is for this trial only.
CREATE TABLE users (
  user_id TEXT PRIMARY KEY,
  google_sub TEXT NOT NULL UNIQUE,
  email TEXT NOT NULL,
  name TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users (user_id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL
);

CREATE TABLE drive_connections (
  user_id TEXT PRIMARY KEY REFERENCES users (user_id) ON DELETE CASCADE,
  refresh_token_enc TEXT NOT NULL,
  iv TEXT NOT NULL,
  key_version INTEGER NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('active', 'reconnect_required')),
  next_scan_at TEXT NOT NULL,
  lock_until TEXT NOT NULL DEFAULT '',
  last_scan_at TEXT,
  last_scan_by TEXT,
  last_scan_error TEXT
);
CREATE INDEX drive_connections_due ON drive_connections (status, next_scan_at);

CREATE TABLE probe_files (
  user_id TEXT NOT NULL REFERENCES users (user_id) ON DELETE CASCADE,
  slot_key TEXT NOT NULL,
  file_id TEXT NOT NULL,
  name TEXT NOT NULL,
  status TEXT NOT NULL,
  -- The version last checked, '' to check again.
  drive_modified_time TEXT NOT NULL,
  title TEXT,
  issues TEXT NOT NULL DEFAULT '[]',
  auto_repaired INTEGER NOT NULL DEFAULT 0,
  read_at TEXT,
  -- 'cron' proves that no browser was needed.
  read_by TEXT,
  PRIMARY KEY (user_id, slot_key)
);
