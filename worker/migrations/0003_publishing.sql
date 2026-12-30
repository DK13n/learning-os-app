-- The Phase 1 trial is replaced by scanning whole classes.
DROP TABLE probe_files;
DROP INDEX drive_connections_due;
ALTER TABLE drive_connections DROP COLUMN next_scan_at;
ALTER TABLE drive_connections DROP COLUMN lock_until;
ALTER TABLE drive_connections DROP COLUMN last_scan_at;
ALTER TABLE drive_connections DROP COLUMN last_scan_by;
ALTER TABLE drive_connections DROP COLUMN last_scan_error;

-- The version of course_plan.json last read ('' to read it again), and why it was refused.
ALTER TABLE classes ADD COLUMN plan_modified_time TEXT NOT NULL DEFAULT '';
ALTER TABLE classes ADD COLUMN plan_issues TEXT NOT NULL DEFAULT '[]';
ALTER TABLE classes ADD COLUMN last_scan_at TEXT;
-- When to look for changes again. Files the Worker has to write come before that.
ALTER TABLE classes ADD COLUMN next_scan_at TEXT NOT NULL DEFAULT '';
-- More changed files are ready to be read.
ALTER TABLE classes ADD COLUMN scan_pending INTEGER NOT NULL DEFAULT 0;
-- 00_Write_Map.json and 00_Project_Manifest.json no longer say what they should.
ALTER TABLE classes ADD COLUMN map_dirty INTEGER NOT NULL DEFAULT 0;
ALTER TABLE classes ADD COLUMN manifest_dirty INTEGER NOT NULL DEFAULT 0;
ALTER TABLE classes ADD COLUMN map_revision INTEGER NOT NULL DEFAULT 1;
ALTER TABLE classes ADD COLUMN map_hash TEXT;
-- Runs started since the last one that ended, counting the current one.
ALTER TABLE classes ADD COLUMN unfinished_runs INTEGER NOT NULL DEFAULT 0;

-- The version of the file last checked, '' to check it again.
ALTER TABLE slots ADD COLUMN drive_modified_time TEXT NOT NULL DEFAULT '';
ALTER TABLE slots ADD COLUMN errors TEXT NOT NULL DEFAULT '[]';
ALTER TABLE slots ADD COLUMN auto_repaired INTEGER NOT NULL DEFAULT 0;
-- 0 once the course plan no longer has it.
ALTER TABLE slots ADD COLUMN in_plan INTEGER NOT NULL DEFAULT 1;
-- About the version in contents; published_at is NULL when there is none.
ALTER TABLE slots ADD COLUMN published_at TEXT;
ALTER TABLE slots ADD COLUMN content_hash TEXT;
-- JSON array of the IDs that later versions of the file must keep.
ALTER TABLE slots ADD COLUMN known_ids TEXT NOT NULL DEFAULT '[]';

-- What learners see. Stays as it is while a newer version of the file is refused.
CREATE TABLE contents (
  class_id TEXT NOT NULL,
  slot_key TEXT NOT NULL,
  json TEXT NOT NULL,
  PRIMARY KEY (class_id, slot_key),
  FOREIGN KEY (class_id, slot_key) REFERENCES slots (class_id, slot_key) ON DELETE CASCADE
);
