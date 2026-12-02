-- Esquema inicial de los TIMOs

CREATE TABLE students (
  code TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  name_key TEXT NOT NULL UNIQUE,
  house TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE TABLE questions (
  subject TEXT NOT NULL,
  idx INTEGER NOT NULL,
  text TEXT NOT NULL,
  options TEXT NOT NULL,
  correct INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (subject, idx)
);

CREATE TABLE practicals (
  subject TEXT PRIMARY KEY,
  scenario TEXT NOT NULL,
  notes TEXT NOT NULL DEFAULT '',
  shuffle INTEGER NOT NULL DEFAULT 1,
  updated_at INTEGER NOT NULL
);

CREATE TABLE attempts (
  id TEXT PRIMARY KEY,
  token TEXT NOT NULL UNIQUE,
  code TEXT NOT NULL,
  subject TEXT NOT NULL,
  started_at INTEGER NOT NULL,
  deadline INTEGER NOT NULL,
  submitted_at INTEGER,
  answers TEXT NOT NULL DEFAULT '[]',
  perms TEXT NOT NULL,
  practical TEXT NOT NULL DEFAULT '',
  pastes TEXT NOT NULL DEFAULT '[]',
  theory INTEGER,
  scores TEXT,
  comment TEXT NOT NULL DEFAULT '',
  graded_at INTEGER,
  UNIQUE (code, subject)
);
CREATE INDEX attempts_subject ON attempts (subject);

CREATE TABLE justified (
  code TEXT NOT NULL,
  subject TEXT NOT NULL,
  PRIMARY KEY (code, subject)
);

CREATE TABLE overrides (
  subject TEXT PRIMARY KEY,
  opens_at INTEGER NOT NULL,
  duration_min INTEGER NOT NULL
);
