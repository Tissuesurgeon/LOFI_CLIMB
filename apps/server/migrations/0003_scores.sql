ALTER TABLE runs ADD COLUMN path_json TEXT;
ALTER TABLE runs ADD COLUMN group_code TEXT;
ALTER TABLE ghosts ADD COLUMN code TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS ghosts_code ON ghosts(code);

CREATE TABLE scores (
  season INTEGER NOT NULL,
  scope TEXT NOT NULL,
  address TEXT NOT NULL,
  tg_id TEXT,
  best INTEGER NOT NULL,
  ledge INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (season, scope, address)
);
