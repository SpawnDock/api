import Database from "better-sqlite3";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import type { UsageActorType, UsageService } from "./types.js";

let instance: Database.Database | null | undefined;

/** Reset singleton (tests only). */
export function resetUsageDbForTests(): void {
  if (instance) {
    try {
      instance.close();
    } catch {
      /* ignore */
    }
  }
  instance = undefined;
}

function openDb(): Database.Database | null {
  const path = process.env.USAGE_DATABASE_PATH?.trim();
  if (!path) {
    instance = null;
    return null;
  }
  if (instance !== undefined) {
    return instance;
  }
  try {
    if (path !== ":memory:" && !path.startsWith("file:memdb")) {
      mkdirSync(dirname(path), { recursive: true });
    }
  } catch {
    /* exists */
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
  instance = db;
  return db;
}

export function isUsageRecordingEnabled(): boolean {
  return Boolean(process.env.USAGE_DATABASE_PATH?.trim());
}

export interface UsageEventInput {
  service: UsageService;
  eventType: string;
  actorType?: UsageActorType;
  actorKey?: string;
  tier?: string;
  status?: number;
  meta?: Record<string, unknown>;
}

export function recordUsageEvent(input: UsageEventInput): void {
  const db = openDb();
  if (!db) {
    return;
  }
  const ts = Date.now();
  const metaJson = input.meta && Object.keys(input.meta).length > 0 ? JSON.stringify(input.meta) : null;
  try {
    db.prepare(
      `INSERT INTO usage_events (ts, service, event_type, actor_type, actor_key, tier, status, meta_json)
       VALUES (@ts, @service, @event_type, @actor_type, @actor_key, @tier, @status, @meta_json)`,
    ).run({
      ts,
      service: input.service,
      event_type: input.eventType,
      actor_type: input.actorType ?? null,
      actor_key: input.actorKey ?? null,
      tier: input.tier ?? null,
      status: input.status ?? null,
      meta_json: metaJson,
    });
  } catch (err) {
    console.error("usage_events insert failed:", err instanceof Error ? err.message : err);
  }
}

export function getUsageDbPath(): string | null {
  return process.env.USAGE_DATABASE_PATH?.trim() || null;
}
