const Database = require('better-sqlite3');
const bcrypt = require('bcryptjs');

const db = new Database('krikbuzz.db');
db.pragma('journal_mode = WAL');

db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  name TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'fan'
);
CREATE TABLE IF NOT EXISTS matches (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'live'
);
CREATE TABLE IF NOT EXISTS balls (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  match_id TEXT NOT NULL,
  seq INTEGER NOT NULL,
  innings INTEGER NOT NULL DEFAULT 1,
  over INTEGER NOT NULL DEFAULT 0,
  ball_in_over INTEGER NOT NULL DEFAULT 0,
  runs INTEGER NOT NULL DEFAULT 0,
  extra INTEGER NOT NULL DEFAULT 0,
  is_wicket INTEGER NOT NULL DEFAULT 0,
  is_legal INTEGER NOT NULL DEFAULT 1,
  outcome TEXT,
  commentary TEXT,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(match_id, seq)
);
CREATE TABLE IF NOT EXISTS predictions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  match_id TEXT NOT NULL,
  user_id INTEGER NOT NULL,
  innings INTEGER NOT NULL,
  over INTEGER NOT NULL,
  bucket TEXT NOT NULL,
  points INTEGER NOT NULL DEFAULT 0,
  scored INTEGER NOT NULL DEFAULT 0,
  UNIQUE(match_id, user_id, innings, over)
);
CREATE TABLE IF NOT EXISTS chat_messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  match_id TEXT NOT NULL,
  user_id INTEGER NOT NULL,
  text TEXT NOT NULL,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
`);

db.prepare(`INSERT OR IGNORE INTO matches (id, name) VALUES ('demo', 'Demo Match')`).run();

const adminEmail = process.env.ADMIN_EMAIL || 'admin@krikbuzz.com';
const adminPassword = process.env.ADMIN_PASSWORD || 'admin123';
const exists = db.prepare('SELECT id FROM users WHERE email = ?').get(adminEmail);
if (!exists) {
  const hash = bcrypt.hashSync(adminPassword, 10);
  db.prepare(
    'INSERT INTO users (email, password_hash, name, role) VALUES (?, ?, ?, ?)'
  ).run(adminEmail, hash, 'Admin', 'admin');
  console.log('Seeded admin:', adminEmail);
}

module.exports = db;