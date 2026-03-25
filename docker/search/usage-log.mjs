/**
 * Optional usage_events SQLite writer (shared DB file with mcp-server, see USAGE_DATABASE_PATH).
 */
import { createHash } from "node:crypto";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import Database from "better-sqlite3";

let dbInstance;

function hashActorValue(value) {
  const salt = (process.env.USAGE_ACTOR_SALT || "usage-actor-salt-change-in-prod").trim();
  return createHash("sha256").update(salt).update("|").update(value).digest("hex").slice(0, 24);
}

function getDb() {
  const path = (process.env.USAGE_DATABASE_PATH || "").trim();
  if (!path) {
    return null;
  }
  if (dbInstance) {
    return dbInstance;
  }
  try {
    mkdirSync(dirname(path), { recursive: true });
  } catch {
    /* */
  }
  const db = new Database(path);
  db.pragma("journal_mode = WAL");
  db.pragma("synchronous = NORMAL");
  db.exec(`
    CREATE TABLE IF NOT EXISTS usage_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      ts INTEGER NOT NULL,
      service TEXT NOT NULL,
      event_type TEXT NOT NULL,
      actor_type TEXT,
      actor_key TEXT,
      tier TEXT,
      status INTEGER,
      meta_json TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_usage_ts ON usage_events(ts);
    CREATE INDEX IF NOT EXISTS idx_usage_service_ts ON usage_events(service, ts);
    CREATE INDEX IF NOT EXISTS idx_usage_actor ON usage_events(actor_type, actor_key, ts);
  `);
  dbInstance = db;
  return db;
}

/**
 * @param {object} p
 * @param {string} p.eventType
 * @param {string} [p.actorType]
 * @param {string} [p.actorKey]
 * @param {string} [p.tier]
 * @param {number} [p.status]
 * @param {Record<string, unknown>} [p.meta]
 */
export function recordSearchUsage(p) {
  const db = getDb();
  if (!db) {
    return;
  }
  const metaJson = p.meta && Object.keys(p.meta).length > 0 ? JSON.stringify(p.meta) : null;
  try {
    db.prepare(
      `INSERT INTO usage_events (ts, service, event_type, actor_type, actor_key, tier, status, meta_json)
       VALUES (?, 'search', ?, ?, ?, ?, ?, ?)`,
    ).run(Date.now(), p.eventType, p.actorType ?? null, p.actorKey ?? null, p.tier ?? null, p.status ?? null, metaJson);
  } catch (err) {
    console.error("search usage_events insert failed:", err instanceof Error ? err.message : err);
  }
}

export { hashActorValue };
