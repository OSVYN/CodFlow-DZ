-- CodFlow DZ — initial schema
-- Money is always stored as integer cents.

PRAGMA foreign_keys = ON;

CREATE TABLE users (
  id            TEXT PRIMARY KEY,
  email         TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  password_salt TEXT NOT NULL,
  iterations    INTEGER NOT NULL,
  created_at    TEXT NOT NULL
);

CREATE TABLE sessions (
  id          TEXT PRIMARY KEY,          -- sha256 of the cookie token
  user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  csrf_token  TEXT NOT NULL,
  ip_hash     TEXT,
  created_at  TEXT NOT NULL,
  last_seen_at TEXT NOT NULL,
  expires_at  TEXT NOT NULL
);
CREATE INDEX idx_sessions_user ON sessions(user_id);
CREATE INDEX idx_sessions_expiry ON sessions(expires_at);

CREATE TABLE shops (
  id                 TEXT PRIMARY KEY,
  user_id            TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  shop_domain        TEXT NOT NULL UNIQUE,
  shop_name          TEXT,
  currency_code      TEXT,
  scope              TEXT,
  access_token_enc   TEXT,
  refresh_token_enc  TEXT,
  token_expires_at   TEXT,
  connected_at       TEXT NOT NULL,
  disconnected_at    TEXT
);
CREATE INDEX idx_shops_user ON shops(user_id);

CREATE TABLE forms (
  id             TEXT PRIMARY KEY,
  public_id      TEXT NOT NULL UNIQUE,
  user_id        TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  shop_id        TEXT REFERENCES shops(id) ON DELETE SET NULL,
  name           TEXT NOT NULL,
  status         TEXT NOT NULL DEFAULT 'inactive',
  template_id    TEXT NOT NULL,
  language       TEXT NOT NULL DEFAULT 'ar',
  display_mode   TEXT NOT NULL DEFAULT 'embedded',
  config_json    TEXT NOT NULL,
  export_version INTEGER NOT NULL DEFAULT 1,
  created_at     TEXT NOT NULL,
  updated_at     TEXT NOT NULL
);
CREATE INDEX idx_forms_user ON forms(user_id);
CREATE INDEX idx_forms_shop ON forms(shop_id);

CREATE TABLE coupons (
  id           TEXT PRIMARY KEY,
  form_id      TEXT NOT NULL REFERENCES forms(id) ON DELETE CASCADE,
  code         TEXT NOT NULL,
  type         TEXT NOT NULL,
  value        INTEGER NOT NULL,
  min_qty      INTEGER,
  min_subtotal INTEGER,
  starts_at    TEXT,
  ends_at      TEXT,
  active       INTEGER NOT NULL DEFAULT 1,
  usage_limit  INTEGER,
  used_count   INTEGER NOT NULL DEFAULT 0,
  created_at   TEXT NOT NULL,
  updated_at   TEXT NOT NULL,
  UNIQUE (form_id, code)
);
CREATE INDEX idx_coupons_form ON coupons(form_id);

CREATE TABLE coupon_usages (
  id              TEXT PRIMARY KEY,
  coupon_id       TEXT NOT NULL REFERENCES coupons(id) ON DELETE CASCADE,
  form_id         TEXT NOT NULL,
  idempotency_key TEXT NOT NULL,
  order_name      TEXT,
  created_at      TEXT NOT NULL,
  UNIQUE (coupon_id, idempotency_key)
);

CREATE TABLE idempotency_keys (
  key         TEXT PRIMARY KEY,
  form_id     TEXT NOT NULL,
  status      TEXT NOT NULL,            -- processing | completed | failed | unknown
  order_gid   TEXT,
  order_name  TEXT,
  error       TEXT,
  created_at  TEXT NOT NULL,
  updated_at  TEXT NOT NULL
);

CREATE TABLE rate_limits (
  bucket_key   TEXT PRIMARY KEY,        -- hmac(scope:identity)::window
  window_start INTEGER NOT NULL,
  count        INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE product_cache (
  shop_id     TEXT NOT NULL,
  variant_gid TEXT NOT NULL,
  payload     TEXT NOT NULL,
  fetched_at  TEXT NOT NULL,
  PRIMARY KEY (shop_id, variant_gid)
);
