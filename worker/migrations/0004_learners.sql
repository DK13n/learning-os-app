-- Learners: invites, members, progress and feedback.

-- One link for each class. Only its hash is kept, so a lost link has to be replaced.
CREATE TABLE invites (
  class_id TEXT PRIMARY KEY REFERENCES classes (class_id) ON DELETE CASCADE,
  code_hash TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL
);

CREATE TABLE members (
  class_id TEXT NOT NULL REFERENCES classes (class_id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users (user_id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('owner', 'learner')),
  notify INTEGER NOT NULL DEFAULT 1,
  joined_at TEXT NOT NULL,
  last_active_at TEXT NOT NULL,
  -- How many results they sent on `sent_day`, because everyone shares the free allowance.
  sent_day TEXT NOT NULL DEFAULT '',
  sent_count INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (class_id, user_id)
) WITHOUT ROWID;
CREATE INDEX members_user ON members (user_id);
INSERT INTO members (class_id, user_id, role, joined_at, last_active_at)
  SELECT class_id, owner_id, 'owner', created_at, created_at FROM classes;

-- What a member did disappears with the membership.
CREATE TABLE lesson_logs (
  class_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  log_key TEXT NOT NULL,
  lesson_id TEXT NOT NULL,
  completed_at TEXT,
  json TEXT NOT NULL,
  PRIMARY KEY (class_id, user_id, log_key),
  FOREIGN KEY (class_id, user_id) REFERENCES members (class_id, user_id) ON DELETE CASCADE
) WITHOUT ROWID;

CREATE TABLE exercise_attempts (
  class_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  attempt_id TEXT NOT NULL,
  attempted_at TEXT NOT NULL,
  score_pct REAL NOT NULL,
  json TEXT NOT NULL,
  PRIMARY KEY (class_id, user_id, attempt_id),
  FOREIGN KEY (class_id, user_id) REFERENCES members (class_id, user_id) ON DELETE CASCADE
) WITHOUT ROWID;

CREATE TABLE feedback (
  class_id TEXT NOT NULL,
  feedback_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  scope TEXT NOT NULL CHECK (scope IN ('lesson', 'class')),
  lesson_id TEXT,
  categories TEXT NOT NULL,
  comment TEXT,
  review_status TEXT NOT NULL CHECK (review_status IN ('pending', 'approved', 'rejected')),
  submitted_at TEXT NOT NULL,
  reviewed_at TEXT,
  PRIMARY KEY (class_id, feedback_id),
  FOREIGN KEY (class_id, user_id) REFERENCES members (class_id, user_id) ON DELETE CASCADE
) WITHOUT ROWID;
CREATE INDEX feedback_member ON feedback (class_id, user_id, submitted_at);

-- Approved feedback and what Gemini decided about it. Says nothing about who sent it, and stays
-- when they leave, because the guidelines go on referring to it.
CREATE TABLE feedback_decisions (
  class_id TEXT NOT NULL REFERENCES classes (class_id) ON DELETE CASCADE,
  feedback_id TEXT NOT NULL,
  decision TEXT,
  reason TEXT,
  fix_status TEXT,
  PRIMARY KEY (class_id, feedback_id)
) WITHOUT ROWID;

CREATE TABLE disabled_guidelines (
  class_id TEXT NOT NULL REFERENCES classes (class_id) ON DELETE CASCADE,
  guideline_id TEXT NOT NULL,
  disabled_at TEXT NOT NULL,
  PRIMARY KEY (class_id, guideline_id)
) WITHOUT ROWID;

-- Goes up whenever members can see something new.
ALTER TABLE classes ADD COLUMN content_revision INTEGER NOT NULL DEFAULT 1;
-- The file in Drive is behind while its version differs from the one written last.
ALTER TABLE classes ADD COLUMN feedback_version INTEGER NOT NULL DEFAULT 1;
ALTER TABLE classes ADD COLUMN feedback_written INTEGER NOT NULL DEFAULT 1;
ALTER TABLE classes ADD COLUMN progress_version INTEGER NOT NULL DEFAULT 1;
ALTER TABLE classes ADD COLUMN progress_written INTEGER NOT NULL DEFAULT 1;
ALTER TABLE classes ADD COLUMN progress_written_at TEXT NOT NULL DEFAULT '';
