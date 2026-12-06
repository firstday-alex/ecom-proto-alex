CREATE TABLE IF NOT EXISTS templates (
  path         TEXT PRIMARY KEY,          -- templates/product.uniified-default-v2.json
  kind         TEXT NOT NULL,             -- page | product
  suffix       TEXT,
  source_url   TEXT,                      -- e.g. /pages/tdk-behind-the-science-lp
  handle       TEXT,                      -- page/product handle that owns content metafields
  byte_size    INTEGER,
  status       TEXT NOT NULL,             -- seeded | raw_harvested
  seeded_at    TEXT,
  harvested_at TEXT,
  raw_json     TEXT,                      -- full template JSON, fetched once
  notes        TEXT
);

CREATE TABLE IF NOT EXISTS sections (
  template_path   TEXT NOT NULL,
  instance_id     TEXT NOT NULL,
  type            TEXT,
  name            TEXT,                   -- theme-editor name (raw harvest only)
  order_idx       INTEGER,
  disabled        INTEGER NOT NULL DEFAULT 0,
  summary         TEXT,                   -- seeded distilled description from recipes
  settings_json   TEXT,                   -- raw harvest only
  custom_css_json TEXT,                   -- raw harvest only
  blocks_json     TEXT,                   -- raw harvest only: {blocks, block_order}
  slot_refs_json  TEXT,                   -- metafield references found in settings/blocks
  source          TEXT NOT NULL,          -- seed | raw
  PRIMARY KEY (template_path, instance_id)
);

CREATE TABLE IF NOT EXISTS recipe_values (
  template_path TEXT NOT NULL,
  instance_id   TEXT NOT NULL,            -- '*' for template-wide values
  key           TEXT NOT NULL,
  value         TEXT NOT NULL,
  source        TEXT NOT NULL,            -- T | L | S, comma-joined when mixed (e.g. "T,L")
  PRIMARY KEY (template_path, instance_id, key)
);

CREATE TABLE IF NOT EXISTS assets (
  url       TEXT PRIMARY KEY,
  gid       TEXT,
  filename  TEXT,
  width     INTEGER,
  height    INTEGER,
  mime      TEXT,
  note      TEXT,
  source    TEXT NOT NULL,                -- seed | api
  resolved_at TEXT
);

CREATE TABLE IF NOT EXISTS corrections (
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  scope     TEXT NOT NULL,                -- template path, instance id, or '*'
  text      TEXT NOT NULL UNIQUE
);

CREATE TABLE IF NOT EXISTS render_orders (
  template_path TEXT NOT NULL,
  instance_id   TEXT NOT NULL,
  breakpoint    TEXT NOT NULL,            -- desktop | mobile
  order_json    TEXT NOT NULL,            -- ["heading","media","badge","body","cta"]
  source        TEXT NOT NULL,            -- L (live measurement) | T
  note          TEXT,
  PRIMARY KEY (template_path, instance_id, breakpoint)
);

CREATE TABLE IF NOT EXISTS metafield_cache (
  owner_kind TEXT NOT NULL,               -- page | product
  owner      TEXT NOT NULL,               -- handle
  key        TEXT NOT NULL,               -- namespace.key
  json       TEXT,
  error      TEXT,
  fetched_at TEXT NOT NULL,
  PRIMARY KEY (owner_kind, owner, key)
);

CREATE TABLE IF NOT EXISTS variants (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  name        TEXT NOT NULL,
  composition TEXT NOT NULL,              -- JSON: [{template_path, instance_id, slots:{...}}]
  created_at  TEXT NOT NULL,
  updated_at  TEXT NOT NULL
);

-- Live storefront render cache (public, read-only GET of the published page; fetched once, refreshed on request).
CREATE TABLE IF NOT EXISTS live_pages (
  template_path TEXT PRIMARY KEY,
  url           TEXT NOT NULL,
  fetched_at    TEXT NOT NULL,
  head_css      TEXT NOT NULL,            -- theme stylesheet links + head <style> blocks
  html_class    TEXT,
  body_attrs    TEXT,
  main_attrs    TEXT,
  prefix        TEXT,                     -- template--<id>__
  section_order TEXT NOT NULL,            -- JSON [instance_id] in live page order
  error         TEXT
);

CREATE TABLE IF NOT EXISTS live_sections (
  template_path TEXT NOT NULL,
  instance_id   TEXT NOT NULL,
  html          TEXT NOT NULL,            -- cleaned section HTML (scripts removed)
  css_class     TEXT,                     -- wrapper class (type hint when no admin inventory)
  scripts_removed INTEGER NOT NULL DEFAULT 0,
  fetched_at    TEXT NOT NULL,
  PRIMARY KEY (template_path, instance_id)
);

CREATE TABLE IF NOT EXISTS catalog (
  id         INTEGER PRIMARY KEY CHECK (id = 1),
  json       TEXT NOT NULL,
  fetched_at TEXT NOT NULL,
  sources    TEXT NOT NULL                -- e.g. "admin+sitemap" or "sitemap"
);

CREATE TABLE IF NOT EXISTS image_library (
  id         INTEGER PRIMARY KEY CHECK (id = 1),
  json       TEXT NOT NULL,
  fetched_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS files_library (
  id         INTEGER PRIMARY KEY CHECK (id = 1),
  json       TEXT NOT NULL,
  fetched_at TEXT NOT NULL
);
