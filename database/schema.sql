-- ============================================================
-- BAKERY RECIPE PRODUCTION MANAGEMENT SYSTEM
-- Database Schema v1.0
-- ============================================================

PRAGMA foreign_keys = ON;

-- ============================================================
-- ROLES
-- ============================================================
CREATE TABLE IF NOT EXISTS roles (
  id   INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE  -- 'admin' | 'staff'
);

INSERT OR IGNORE INTO roles (name) VALUES ('admin'), ('staff');

-- ============================================================
-- USERS
-- ============================================================
CREATE TABLE IF NOT EXISTS users (
  id            TEXT    PRIMARY KEY,  -- UUID
  username      TEXT    NOT NULL UNIQUE,
  display_name  TEXT    NOT NULL,
  password_hash TEXT    NOT NULL,
  role_id       INTEGER NOT NULL REFERENCES roles(id),
  active        INTEGER NOT NULL DEFAULT 1,  -- 0=inactive
  created_at    TEXT    NOT NULL DEFAULT (datetime('now'))
);

-- ============================================================
-- INGREDIENTS (central master database)
-- ============================================================
CREATE TABLE IF NOT EXISTS ingredients (
  id           TEXT    PRIMARY KEY,  -- UUID
  name         TEXT    NOT NULL UNIQUE COLLATE NOCASE,
  default_unit TEXT    NOT NULL,
  active       INTEGER NOT NULL DEFAULT 1,
  created_at   TEXT    NOT NULL DEFAULT (datetime('now')),
  updated_at   TEXT    NOT NULL DEFAULT (datetime('now'))
);

-- ============================================================
-- TAGS
-- ============================================================
CREATE TABLE IF NOT EXISTS tags (
  id   INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT    NOT NULL UNIQUE COLLATE NOCASE
);

-- ============================================================
-- RECIPES
-- ============================================================
CREATE TABLE IF NOT EXISTS recipes (
  id            TEXT    PRIMARY KEY,  -- UUID
  name          TEXT    NOT NULL,
  category      TEXT    NOT NULL,  -- Bread|Pastry|Cake|Filling|Sauce|Other
  base_yield    REAL    NOT NULL,
  yield_unit    TEXT    NOT NULL,
  description   TEXT,
  instructions  TEXT,
  status        TEXT    NOT NULL DEFAULT 'active',  -- active|archived
  last_updated  TEXT    NOT NULL DEFAULT (datetime('now')),
  updated_by    TEXT    REFERENCES users(id),
  created_at    TEXT    NOT NULL DEFAULT (datetime('now'))
);

-- ============================================================
-- RECIPE TAGS (many-to-many)
-- ============================================================
CREATE TABLE IF NOT EXISTS recipe_tags (
  recipe_id TEXT    NOT NULL REFERENCES recipes(id) ON DELETE CASCADE,
  tag_id    INTEGER NOT NULL REFERENCES tags(id)    ON DELETE CASCADE,
  PRIMARY KEY (recipe_id, tag_id)
);

-- ============================================================
-- RECIPE COMPONENTS
-- Each row is one ingredient or sub-recipe inside a recipe
-- ============================================================
CREATE TABLE IF NOT EXISTS recipe_components (
  id             TEXT    PRIMARY KEY,  -- UUID
  recipe_id      TEXT    NOT NULL REFERENCES recipes(id) ON DELETE CASCADE,
  component_type TEXT    NOT NULL,  -- 'ingredient' | 'sub_recipe'
  ref_id         TEXT    NOT NULL,  -- ingredient.id or recipe.id
  quantity       REAL    NOT NULL,
  unit           TEXT    NOT NULL,
  sort_order     INTEGER NOT NULL DEFAULT 0,
  created_at     TEXT    NOT NULL DEFAULT (datetime('now'))
);

-- ============================================================
-- INDEXES
-- ============================================================
CREATE INDEX IF NOT EXISTS idx_recipes_status   ON recipes(status);
CREATE INDEX IF NOT EXISTS idx_recipes_category ON recipes(category);
CREATE INDEX IF NOT EXISTS idx_components_recipe ON recipe_components(recipe_id);
CREATE INDEX IF NOT EXISTS idx_components_ref    ON recipe_components(ref_id, component_type);
