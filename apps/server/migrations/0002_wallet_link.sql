ALTER TABLE users ADD COLUMN address TEXT;
ALTER TABLE users ADD COLUMN linked_at INTEGER;
ALTER TABLE users ADD COLUMN profile_id TEXT;
ALTER TABLE users ADD COLUMN allows_write INTEGER NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN remind_hour INTEGER;
ALTER TABLE users ADD COLUMN last_played_day INTEGER;
ALTER TABLE users ADD COLUMN last_reminded_day INTEGER;

CREATE UNIQUE INDEX IF NOT EXISTS users_address ON users(address);

CREATE TABLE link_nonces (
  nonce TEXT PRIMARY KEY,
  tg_id TEXT NOT NULL,
  address TEXT NOT NULL,
  message TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  used INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE rate_limits (
  bucket TEXT NOT NULL,
  window_start INTEGER NOT NULL,
  count INTEGER NOT NULL,
  PRIMARY KEY (bucket, window_start)
);
