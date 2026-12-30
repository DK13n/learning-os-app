-- Results from the progress file of an old class, kept by address until that person joins.
CREATE TABLE imported_progress (
  class_id TEXT NOT NULL REFERENCES classes (class_id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('learner', 'attempt', 'lesson')),
  record_key TEXT NOT NULL,
  -- When it was attempted or completed.
  at TEXT,
  json TEXT NOT NULL,
  -- Only for `learner`, which stays: a second import must not undo what the person chose since.
  claimed INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (class_id, email, kind, record_key)
) WITHOUT ROWID;
