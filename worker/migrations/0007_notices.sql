-- The bell in the app: messages from the owner, new lessons, and for the owner who joined.

-- Whether this member wants them. Only they can change it, as with `notify` for e-mail.
ALTER TABLE members ADD COLUMN bell INTEGER NOT NULL DEFAULT 1;
-- Everything up to this moment was seen.
ALTER TABLE users ADD COLUMN bell_read_at TEXT NOT NULL DEFAULT '';

-- Who joined and what feedback waits is read from those tables, so it disappears with them.
CREATE TABLE notices (
  class_id TEXT NOT NULL REFERENCES classes (class_id) ON DELETE CASCADE,
  notice_id TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('message', 'lesson')),
  -- What the owner wrote, or the title of the lesson.
  body TEXT NOT NULL,
  lesson_id TEXT,
  -- JSON array of user IDs. NULL for everyone in the class.
  recipients TEXT,
  created_at TEXT NOT NULL,
  PRIMARY KEY (class_id, notice_id)
) WITHOUT ROWID;
