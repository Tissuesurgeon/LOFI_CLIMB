CREATE TABLE users (
  telegram_id TEXT PRIMARY KEY,
  username TEXT,
  first_name TEXT,
  created_at INTEGER NOT NULL
);

CREATE TABLE wallets (
  telegram_id TEXT PRIMARY KEY,
  address TEXT NOT NULL UNIQUE,
  linked_at INTEGER NOT NULL
);

CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY,
  telegram_id TEXT NOT NULL,
  address TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);

CREATE TABLE nonces (
  nonce TEXT PRIMARY KEY,
  telegram_id TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  used INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE runs (
  tx_digest TEXT PRIMARY KEY,
  address TEXT NOT NULL,
  ledge INTEGER NOT NULL,
  altitude INTEGER NOT NULL,
  banked INTEGER NOT NULL,
  avalanche INTEGER NOT NULL,
  near_best INTEGER NOT NULL,
  season INTEGER NOT NULL,
  ended_at INTEGER NOT NULL
);

CREATE TABLE run_steps (
  tx_digest TEXT NOT NULL,
  step INTEGER NOT NULL,
  ledge INTEGER NOT NULL,
  altitude INTEGER NOT NULL,
  outcome TEXT NOT NULL,
  PRIMARY KEY (tx_digest, step)
);

CREATE TABLE leaderboard_week (
  season INTEGER NOT NULL,
  scope TEXT NOT NULL,
  address TEXT NOT NULL,
  best INTEGER NOT NULL,
  ledge INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (season, scope, address)
);

CREATE TABLE ghosts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  address TEXT NOT NULL,
  ledge INTEGER NOT NULL,
  steps_json TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE TABLE groups (
  code TEXT PRIMARY KEY,
  chat_id TEXT NOT NULL UNIQUE,
  title TEXT,
  created_at INTEGER NOT NULL
);

CREATE TABLE referrals (
  code TEXT PRIMARY KEY,
  telegram_id TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE TABLE link_codes (
  code TEXT PRIMARY KEY,
  telegram_id TEXT NOT NULL,
  nonce TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  used INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE reminders (
  telegram_id TEXT PRIMARY KEY,
  opted_in INTEGER NOT NULL DEFAULT 0,
  utc_offset_minutes INTEGER NOT NULL DEFAULT 0,
  last_sent_day INTEGER
);

CREATE TABLE seen_updates (
  update_id TEXT PRIMARY KEY,
  seen_at INTEGER NOT NULL
);

CREATE TABLE seen_init_hashes (
  hash TEXT PRIMARY KEY,
  seen_at INTEGER NOT NULL
);
