import { describe, expect, it, beforeEach, afterEach } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { buildUsageSummaryJson, buildUsageTimeSeriesJson } from "../usage/dashboard.js";
import { recordUsageEvent, resetUsageDbForTests } from "../usage/db.js";

describe("usage SQLite", () => {
  let dir: string;

  beforeEach(() => {
    resetUsageDbForTests();
    dir = mkdtempSync(join(tmpdir(), "usage-test-"));
    process.env.USAGE_DATABASE_PATH = join(dir, "events.sqlite");
    process.env.USAGE_ACTOR_SALT = "test-salt";
  });

  afterEach(() => {
    resetUsageDbForTests();
    delete process.env.USAGE_DATABASE_PATH;
    delete process.env.USAGE_ACTOR_SALT;
    try {
      rmSync(dir, { recursive: true, force: true });
    } catch {
      /* ignore */
    }
  });

  it("records events and summary counts them", () => {
    recordUsageEvent({
      service: "mcp",
      eventType: "http_post",
      actorType: "api_token",
      actorKey: "hash1",
      status: 200,
    });
    recordUsageEvent({
      service: "search",
      eventType: "search_query",
      actorType: "anonymous_ip",
      actorKey: "hash2",
      tier: "free",
      status: 200,
    });
    recordUsageEvent({
      service: "search",
      eventType: "search_rate_limit",
      tier: "free",
      status: 429,
    });

    const summary = buildUsageSummaryJson(24) as {
      enabled?: boolean;
      totalEvents: number;
      byService: { service: string; c: number }[];
    };
    expect(summary.enabled).toBe(true);
    expect(summary.totalEvents).toBe(3);
    const mcp = summary.byService.find((r) => r.service === "mcp");
    const search = summary.byService.find((r) => r.service === "search");
    expect(mcp?.c).toBe(1);
    expect(search?.c).toBe(2);
  });

  it("time series sums to total events in window", () => {
    recordUsageEvent({
      service: "search",
      eventType: "search_query",
      actorType: "anonymous_ip",
      actorKey: "a",
      tier: "free",
    });
    recordUsageEvent({
      service: "landing",
      eventType: "pixel",
      actorType: "anonymous_ip",
      actorKey: "b",
    });

    const series = buildUsageTimeSeriesJson(24) as {
      enabled?: boolean;
      points: { t: number; c: number }[];
    };
    expect(series.enabled).toBe(true);
    const sumBuckets = series.points.reduce((acc, p) => acc + p.c, 0);
    const summary = buildUsageSummaryJson(24) as { totalEvents: number };
    expect(sumBuckets).toBe(summary.totalEvents);
  });
});
