CREATE TABLE IF NOT EXISTS users (
  address TEXT PRIMARY KEY,
  display_name TEXT UNIQUE,
  profile_id TEXT,
  created_at INTEGER NOT NULL,
  last_played_day INTEGER,
  referral_code TEXT UNIQUE,
  referred_by TEXT
);

CREATE TABLE IF NOT EXISTS auth_nonces (
  nonce TEXT PRIMARY KEY,
  address TEXT NOT NULL,
  issued_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  used INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS crews (
  code TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  owner_address TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS crew_members (
  code TEXT NOT NULL,
  address TEXT NOT NULL,
  joined_at INTEGER NOT NULL,
  PRIMARY KEY (code, address)
);

CREATE TABLE IF NOT EXISTS scores (
  season INTEGER NOT NULL,
  address TEXT NOT NULL,
  crew_code TEXT NOT NULL DEFAULT '',
  best_altitude INTEGER NOT NULL,
  best_ledge INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (season, address, crew_code)
);

CREATE TABLE IF NOT EXISTS runs (
  run_id TEXT PRIMARY KEY,
  address TEXT NOT NULL,
  path_json TEXT NOT NULL,
  banked INTEGER NOT NULL,
  ledge INTEGER NOT NULL,
  digest TEXT UNIQUE NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS share_codes (
  code TEXT PRIMARY KEY,
  kind TEXT NOT NULL,
  ref TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS rate_limits (
  key TEXT PRIMARY KEY,
  window_start INTEGER NOT NULL,
  count INTEGER NOT NULL
);
