'use strict';
const path      = require('path');
const fs        = require('fs');
const Database  = require('better-sqlite3');
const bcrypt    = require('bcrypt');
const { v4: uuidv4 } = require('uuid');

const DB_PATH     = path.join(__dirname, 'bakery.db');
const SCHEMA_PATH = path.join(__dirname, 'schema.sql');

// Open (or create) database
const db = new Database(DB_PATH);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

// Run schema
const schema = fs.readFileSync(SCHEMA_PATH, 'utf8');
db.exec(schema);

// Seed default users if none exist
const userCount = db.prepare('SELECT COUNT(*) as cnt FROM users').get().cnt;
if (userCount === 0) {
  const adminRole = db.prepare("SELECT id FROM roles WHERE name = 'admin'").get();
  const staffRole = db.prepare("SELECT id FROM roles WHERE name = 'staff'").get();

  const insertUser = db.prepare(`
    INSERT INTO users (id, username, display_name, password_hash, role_id)
    VALUES (?, ?, ?, ?, ?)
  `);

  const adminHash = bcrypt.hashSync('admin123', 10);
  const staffHash = bcrypt.hashSync('staff123', 10);

  insertUser.run(uuidv4(), 'admin', 'Admin User',  adminHash, adminRole.id);
  insertUser.run(uuidv4(), 'staff', 'Staff User',  staffHash, staffRole.id);

  console.log('[DB] Seeded default users: admin/admin123, staff/staff123');
}

// Seed sample categories/tags if empty
const tagCount = db.prepare('SELECT COUNT(*) as cnt FROM tags').get().cnt;
if (tagCount === 0) {
  const insertTag = db.prepare('INSERT OR IGNORE INTO tags (name) VALUES (?)');
  ['Sourdough', 'Laminated', 'Enriched', 'Vegan', 'Gluten-Free', 'Signature'].forEach(t => insertTag.run(t));
  console.log('[DB] Seeded default tags');
}

module.exports = db;
