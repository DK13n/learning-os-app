-- A Google access token lasts an hour. Reusing it saves each scheduled run a request.
ALTER TABLE drive_connections ADD COLUMN access_token_enc TEXT;
ALTER TABLE drive_connections ADD COLUMN access_token_iv TEXT;
ALTER TABLE drive_connections ADD COLUMN access_expires_at TEXT;

CREATE TABLE classes (
  class_id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES users (user_id) ON DELETE CASCADE,
  project_id TEXT NOT NULL,
  title TEXT NOT NULL,
  course_plan_file_id TEXT NOT NULL,
  plan_revision INTEGER NOT NULL,
  course_plan TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('provisioning', 'active', 'paused')),
  next_run_at TEXT NOT NULL,
  lock_until TEXT NOT NULL DEFAULT '',
  last_error TEXT,
  created_at TEXT NOT NULL,
  UNIQUE (owner_id, project_id)
);
CREATE INDEX classes_due ON classes (status, next_run_at);

-- One row for each file and folder. file_id is NULL until it exists in Drive.
CREATE TABLE slots (
  class_id TEXT NOT NULL REFERENCES classes (class_id) ON DELETE CASCADE,
  slot_key TEXT NOT NULL,
  position INTEGER NOT NULL,
  file_type TEXT NOT NULL,
  path TEXT NOT NULL,
  title TEXT NOT NULL,
  parent_key TEXT,
  status TEXT NOT NULL,
  file_id TEXT,
  PRIMARY KEY (class_id, slot_key)
) WITHOUT ROWID;
