import Database from 'better-sqlite3';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const DB_PATH = join(__dirname, '..', 'data', 'telegenie.db');

// Ensure data directory exists
import { mkdirSync } from 'fs';
mkdirSync(join(__dirname, '..', 'data'), { recursive: true });

const db = new Database(DB_PATH);

// Enable WAL mode for better concurrent performance
db.pragma('journal_mode = WAL');

// Create tables
db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    telegram_id INTEGER PRIMARY KEY,
    username TEXT,
    first_name TEXT,
    created_at TEXT DEFAULT (datetime('now')),
    total_queries INTEGER DEFAULT 0,
    total_stars_spent INTEGER DEFAULT 0,
    paid_credits INTEGER DEFAULT 0,
    is_premium INTEGER DEFAULT 0
  );

  CREATE TABLE IF NOT EXISTS usage_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    telegram_id INTEGER NOT NULL,
    command TEXT NOT NULL,
    tokens_used INTEGER DEFAULT 0,
    was_paid INTEGER DEFAULT 0,
    created_at TEXT DEFAULT (datetime('now')),
    FOREIGN KEY (telegram_id) REFERENCES users(telegram_id)
  );

  CREATE TABLE IF NOT EXISTS payments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    telegram_id INTEGER NOT NULL,
    stars_amount INTEGER NOT NULL,
    credits_added INTEGER NOT NULL,
    telegram_charge_id TEXT,
    provider_charge_id TEXT,
    created_at TEXT DEFAULT (datetime('now')),
    FOREIGN KEY (telegram_id) REFERENCES users(telegram_id)
  );
`);

// Prepared statements
const getUser = db.prepare('SELECT * FROM users WHERE telegram_id = ?');
const createUser = db.prepare(`
  INSERT OR IGNORE INTO users (telegram_id, username, first_name) VALUES (?, ?, ?)
`);
const updateUserQuery = db.prepare(`
  UPDATE users SET total_queries = total_queries + 1 WHERE telegram_id = ?
`);
const addCredits = db.prepare(`
  UPDATE users SET paid_credits = paid_credits + ?, total_stars_spent = total_stars_spent + ? WHERE telegram_id = ?
`);
const useCredit = db.prepare(`
  UPDATE users SET paid_credits = paid_credits - 1 WHERE telegram_id = ? AND paid_credits > 0
`);
const logUsage = db.prepare(`
  INSERT INTO usage_log (telegram_id, command, tokens_used, was_paid) VALUES (?, ?, ?, ?)
`);
const logPayment = db.prepare(`
  INSERT INTO payments (telegram_id, stars_amount, credits_added, telegram_charge_id, provider_charge_id) VALUES (?, ?, ?, ?, ?)
`);
const getDailyUsage = db.prepare(`
  SELECT COUNT(*) as count FROM usage_log
  WHERE telegram_id = ? AND was_paid = 0
  AND created_at >= datetime('now', '-1 day')
`);
const getStats = db.prepare(`
  SELECT
    (SELECT COUNT(*) FROM users) as total_users,
    (SELECT SUM(total_queries) FROM users) as total_queries,
    (SELECT SUM(total_stars_spent) FROM users) as total_stars,
    (SELECT COUNT(*) FROM payments) as total_payments
`);

export function ensureUser(ctx) {
  const id = ctx.from.id;
  createUser.run(id, ctx.from.username || null, ctx.from.first_name || null);
  return getUser.get(id);
}

export function canUseForFree(telegramId, dailyLimit) {
  const usage = getDailyUsage.get(telegramId);
  return usage.count < dailyLimit;
}

export function hasPaidCredits(telegramId) {
  const user = getUser.get(telegramId);
  return user && user.paid_credits > 0;
}

export function recordQuery(telegramId, command, tokensUsed, wasPaid) {
  updateUserQuery.run(telegramId);
  logUsage.run(telegramId, command, tokensUsed, wasPaid ? 1 : 0);
  if (wasPaid) {
    useCredit.run(telegramId);
  }
}

export function recordPayment(telegramId, starsAmount, creditsAdded, telegramChargeId, providerChargeId) {
  addCredits.run(creditsAdded, starsAmount, telegramId);
  logPayment.run(telegramId, starsAmount, creditsAdded, telegramChargeId, providerChargeId);
}

export function getUserInfo(telegramId) {
  return getUser.get(telegramId);
}

export function getFreeUsageRemaining(telegramId, dailyLimit) {
  const usage = getDailyUsage.get(telegramId);
  return Math.max(0, dailyLimit - usage.count);
}

export function getBotStats() {
  return getStats.get();
}

export default db;
