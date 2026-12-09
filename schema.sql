CREATE TABLE IF NOT EXISTS sightings (
  id TEXT PRIMARY KEY,
  video_id TEXT,
  source TEXT NOT NULL,
  status TEXT NOT NULL,
  confidence INTEGER NOT NULL DEFAULT 50,
  base_confidence INTEGER,
  title TEXT NOT NULL,
  landmark TEXT,
  city TEXT NOT NULL,
  country TEXT NOT NULL,
  country_code TEXT,
  lat REAL NOT NULL,
  lng REAL NOT NULL,
  precision TEXT NOT NULL DEFAULT 'city',
  radius_meters INTEGER NOT NULL DEFAULT 2000,
  timestamp TEXT NOT NULL,
  proof_url TEXT,
  reporter TEXT,
  notes TEXT,
  confirmations INTEGER NOT NULL DEFAULT 1,
  downvotes INTEGER NOT NULL DEFAULT 0,
  quarantined INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_sightings_timestamp ON sightings(timestamp DESC);
CREATE INDEX IF NOT EXISTS idx_sightings_city ON sightings(city);

CREATE TABLE IF NOT EXISTS confirmations_log (
  sighting_id TEXT NOT NULL,
  voter_hash TEXT NOT NULL,
  vote_type TEXT NOT NULL DEFAULT 'up',
  created_at TEXT NOT NULL,
  PRIMARY KEY (sighting_id, voter_hash),
  FOREIGN KEY (sighting_id) REFERENCES sightings(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS webhooks (
  url TEXT PRIMARY KEY,
  countries_json TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS geocode_cache (
  query TEXT PRIMARY KEY,
  result_json TEXT NOT NULL,
  cached_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS kv_cache (
  key TEXT PRIMARY KEY,
  value_json TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS rate_limits (
  bucket_key TEXT NOT NULL,
  hit_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_rate_limits_key_time ON rate_limits(bucket_key, hit_at);
