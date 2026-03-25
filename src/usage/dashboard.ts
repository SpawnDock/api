import type { Request, Response, NextFunction, Router } from "express";
import express from "express";
import Database from "better-sqlite3";
import { getUsageDbPath, isUsageRecordingEnabled } from "./db.js";

function requireOpsAuth(req: Request, res: Response, next: NextFunction): void {
  const user = process.env.OPS_USAGE_USER?.trim();
  const pass = process.env.OPS_USAGE_PASSWORD?.trim();
  if (!user || !pass) {
    res.status(503).type("text/plain").send("Usage dashboard not configured (set OPS_USAGE_USER and OPS_USAGE_PASSWORD)");
    return;
  }
  const hdr = req.headers.authorization;
  if (!hdr?.startsWith("Basic ")) {
    res.setHeader("WWW-Authenticate", 'Basic realm="spawndock-usage"');
    res.status(401).end();
    return;
  }
  const decoded = Buffer.from(hdr.slice(6), "base64").toString("utf8");
  const i = decoded.indexOf(":");
  const u = i === -1 ? decoded : decoded.slice(0, i);
  const p = i === -1 ? "" : decoded.slice(i + 1);
  if (u !== user || p !== pass) {
    res.status(401).end();
    return;
  }
  next();
}

function openReadonlyDb(): Database.Database | null {
  const path = getUsageDbPath();
  if (!path) {
    return null;
  }
  try {
    return new Database(path, { readonly: true, fileMustExist: true });
  } catch {
    return null;
  }
}

function sinceMs(hours: number): number {
  return Date.now() - hours * 60 * 60 * 1000;
}

/** Bucket width: hourly for short windows, daily for longer. */
export function usageTimeBucketMs(hours: number): number {
  return hours <= 48 ? 60 * 60 * 1000 : 24 * 60 * 60 * 1000;
}

function fillTimeBuckets(
  points: { t: number; c: number }[],
  tsCut: number,
  now: number,
  bucketMs: number,
): { t: number; c: number }[] {
  const map = new Map(points.map((p) => [p.t, p.c]));
  const start = Math.floor(tsCut / bucketMs) * bucketMs;
  const end = Math.floor(now / bucketMs) * bucketMs;
  const out: { t: number; c: number }[] = [];
  for (let t = start; t <= end; t += bucketMs) {
    out.push({ t, c: map.get(t) ?? 0 });
  }
  return out;
}

/** Event counts over time (filled buckets, zeros between) for charts. */
export function buildUsageTimeSeriesJson(hours: number): Record<string, unknown> {
  const now = Date.now();
  const tsCut = sinceMs(hours);
  const bucketMs = usageTimeBucketMs(hours);
  const db = openReadonlyDb();
  if (!db) {
    return {
      enabled: isUsageRecordingEnabled(),
      error: "database_unavailable",
      hours,
      bucketMs,
      bucketUnit: bucketMs === 3600000 ? "hour" : "day",
      points: [],
    };
  }
  try {
    const rows = db
      .prepare(
        `SELECT (CAST(ts / @bucket AS INTEGER) * @bucket) AS bucket_ts, COUNT(*) AS c
         FROM usage_events WHERE ts >= @cut
         GROUP BY bucket_ts ORDER BY bucket_ts`,
      )
      .all({ bucket: bucketMs, cut: tsCut }) as { bucket_ts: number; c: number }[];
    const raw = rows.map((r) => ({ t: r.bucket_ts, c: r.c }));
    const points = fillTimeBuckets(raw, tsCut, now, bucketMs);
    return {
      enabled: true,
      hours,
      bucketMs,
      bucketUnit: bucketMs === 3600000 ? "hour" : "day",
      points,
    };
  } finally {
    db.close();
  }
}

export function buildUsageSummaryJson(hours: number): Record<string, unknown> {
  const db = openReadonlyDb();
  if (!db) {
    return {
      enabled: isUsageRecordingEnabled(),
      error: "database_unavailable",
      hours,
    };
  }
  try {
    const tsCut = sinceMs(hours);
    const byService = db
      .prepare(
        `SELECT service, COUNT(*) AS c FROM usage_events WHERE ts >= ? GROUP BY service ORDER BY c DESC`,
      )
      .all(tsCut) as { service: string; c: number }[];

    const uniqueActors = db
      .prepare(
        `SELECT actor_type AS t, COUNT(DISTINCT actor_key) AS c
         FROM usage_events WHERE ts >= ? AND actor_key IS NOT NULL AND actor_key != ''
         GROUP BY actor_type`,
      )
      .all(tsCut) as { t: string; c: number }[];

    const searchRows = db
      .prepare(
        `SELECT event_type, tier, COUNT(*) AS c FROM usage_events
         WHERE ts >= ? AND service = 'search' GROUP BY event_type, tier`,
      )
      .all(tsCut) as { event_type: string; tier: string | null; c: number }[];

    const totalEvents = db.prepare(`SELECT COUNT(*) AS c FROM usage_events WHERE ts >= ?`).get(tsCut) as {
      c: number;
    };

    const serviceMatrix = db
      .prepare(
        `SELECT actor_key, GROUP_CONCAT(DISTINCT service) AS services
         FROM usage_events WHERE ts >= ? AND actor_key IS NOT NULL AND actor_key != ''
         GROUP BY actor_key
         HAVING COUNT(DISTINCT service) > 1
         LIMIT 50`,
      )
      .all(tsCut) as { actor_key: string; services: string }[];

    return {
      enabled: true,
      hours,
      since: new Date(tsCut).toISOString(),
      totalEvents: totalEvents.c,
      byService,
      uniqueActorsByType: Object.fromEntries(uniqueActors.map((row) => [row.t || "null", row.c])),
      searchBreakdown: searchRows,
      sampleCrossServiceActors: serviceMatrix.length,
    };
  } finally {
    db.close();
  }
}

function escapeHtml(s: string): string {
  return s
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

/** Safe embedding of JSON inside <script> (closes script if `<` left as-is). */
function jsonForScript(value: unknown): string {
  return JSON.stringify(value).replaceAll("<", "\\u003c");
}

function parseHoursQuery(raw: unknown): number {
  return Math.min(168 * 4, Math.max(1, parseInt(String(raw ?? "24"), 10) || 24));
}

function renderUsageDashboardHtml(hours: number): string {
  const summary = buildUsageSummaryJson(hours);
  const series = buildUsageTimeSeriesJson(hours);
  const dbPath = getUsageDbPath() || "not set";
  const payload = jsonForScript({ summary, series, hours, dbPath });

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>SpawnDock usage</title>
  <script src="https://cdn.jsdelivr.net/npm/chart.js@4.4.6/dist/chart.umd.min.js" crossorigin="anonymous"></script>
  <style>
    :root {
      --bg: #111;
      --surface: #1a1a1a;
      --border: #333;
      --muted: #888;
      --text: #eee;
      --accent: #8ab4f8;
    }
    * { box-sizing: border-box; }
    body { font-family: system-ui, -apple-system, sans-serif; margin: 0; padding: 1rem 1.25rem 2rem; background: var(--bg); color: var(--text); line-height: 1.45; }
    h1 { font-size: 1.35rem; font-weight: 600; margin: 0 0 0.25rem; }
    .toolbar { display: flex; flex-wrap: wrap; gap: 0.75rem 1rem; align-items: center; margin: 0.75rem 0 1.25rem; }
    .toolbar a { color: var(--accent); text-decoration: none; }
    .toolbar a:hover { text-decoration: underline; }
    .muted { color: var(--muted); font-size: 0.875rem; }
    .kpis {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(140px, 1fr));
      gap: 0.75rem;
      margin-bottom: 1.25rem;
    }
    .kpi {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 8px;
      padding: 0.85rem 1rem;
    }
    .kpi .val { font-size: 1.5rem; font-weight: 700; font-variant-numeric: tabular-nums; }
    .kpi .lbl { font-size: 0.75rem; color: var(--muted); text-transform: uppercase; letter-spacing: 0.04em; margin-top: 0.25rem; }
    .grid-charts {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(280px, 1fr));
      gap: 1rem;
      margin-bottom: 1.5rem;
    }
    .chart-card {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 8px;
      padding: 1rem;
      min-height: 260px;
    }
    .chart-card h2 { font-size: 0.95rem; margin: 0 0 0.75rem; font-weight: 600; }
    .chart-wrap { position: relative; height: 220px; }
    .tables { display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 1rem; }
    .table-card {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 8px;
      padding: 0 0 0.75rem;
      overflow: hidden;
    }
    .table-card h2 { font-size: 0.9rem; margin: 0; padding: 0.85rem 1rem; border-bottom: 1px solid var(--border); font-weight: 600; }
    table { width: 100%; border-collapse: collapse; font-size: 0.875rem; }
    th, td { text-align: left; padding: 0.5rem 1rem; border-bottom: 1px solid var(--border); }
    th { color: var(--muted); font-weight: 500; font-size: 0.75rem; text-transform: uppercase; letter-spacing: 0.03em; }
    tr:last-child td { border-bottom: none; }
    td.num { font-variant-numeric: tabular-nums; text-align: right; }
    details.raw { margin-top: 1.5rem; }
    details.raw summary { cursor: pointer; color: var(--accent); font-size: 0.875rem; }
    details.raw pre {
      margin-top: 0.75rem;
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 8px;
      padding: 1rem;
      overflow: auto;
      font-size: 0.8rem;
      white-space: pre-wrap;
    }
    .empty-note { color: var(--muted); font-size: 0.875rem; padding: 1rem; }
  </style>
</head>
<body>
  <h1>Usage dashboard</h1>
  <p class="muted">SQLite: <code>${escapeHtml(dbPath)}</code></p>
  <div class="toolbar">
    <span><a href="?hours=24">24h</a> · <a href="?hours=168">7d</a></span>
    <span class="muted">·</span>
    <span><a href="./api/summary?hours=24">JSON summary 24h</a> · <a href="./api/summary?hours=168">7d</a></span>
    <span class="muted">·</span>
    <span><a href="./api/timeseries?hours=24">JSON timeseries 24h</a> · <a href="./api/timeseries?hours=168">7d</a></span>
  </div>
  <div id="app"></div>
  <script>
(function () {
  var P = ${payload};
  var root = document.getElementById("app");
  var sum = P.summary || {};
  var ser = P.series || {};
  var enabled = sum.enabled !== false && !sum.error;
  var total = typeof sum.totalEvents === "number" ? sum.totalEvents : "—";
  var cross = typeof sum.sampleCrossServiceActors === "number" ? sum.sampleCrossServiceActors : "—";
  var actors = sum.uniqueActorsByType && typeof sum.uniqueActorsByType === "object"
    ? Object.values(sum.uniqueActorsByType).reduce(function (a, b) { return a + (typeof b === "number" ? b : 0); }, 0)
    : "—";
  var bucketLabel = ser.bucketUnit === "day" ? "day" : "hour";
  var since = sum.since || "";

  var kpis = document.createElement("div");
  kpis.className = "kpis";
  function kpiCard(val, lbl) {
    var d = document.createElement("div");
    d.className = "kpi";
    d.innerHTML = '<div class="val">' + val + '</div><div class="lbl">' + lbl + '</div>';
    return d;
  }
  kpis.appendChild(kpiCard(total, "Events (" + P.hours + "h)"));
  kpis.appendChild(kpiCard(actors, "Unique actors (sum by type)"));
  kpis.appendChild(kpiCard(cross, "Cross-service actors"));
  kpis.appendChild(kpiCard(bucketLabel, "Chart bucket"));
  root.appendChild(kpis);

  if (!enabled) {
    var err = document.createElement("p");
    err.className = "empty-note";
    err.textContent = sum.error === "database_unavailable"
      ? "Database not available for read-only stats (path missing or file not created yet)."
      : "Summary unavailable.";
    root.appendChild(err);
    return;
  }

  var chartsWrap = document.createElement("div");
  chartsWrap.className = "grid-charts";

  var lineCard = document.createElement("div");
  lineCard.className = "chart-card";
  lineCard.innerHTML = '<h2>Events over time</h2><div class="chart-wrap"><canvas id="chartSeries"></canvas></div>';
  chartsWrap.appendChild(lineCard);

  var doughCard = document.createElement("div");
  doughCard.className = "chart-card";
  doughCard.innerHTML = '<h2>By service</h2><div class="chart-wrap"><canvas id="chartService"></canvas></div>';
  chartsWrap.appendChild(doughCard);

  root.appendChild(chartsWrap);

  var points = Array.isArray(ser.points) ? ser.points : [];
  var labels = points.map(function (p) {
    var d = new Date(p.t);
    return ser.bucketUnit === "day"
      ? d.toLocaleDateString(undefined, { month: "short", day: "numeric" })
      : d.toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit" });
  });
  var dataSeries = points.map(function (p) { return p.c; });

  var gridCol = "rgba(138, 180, 248, 0.15)";
  var tickCol = "#888";
  var commonOpts = {
    responsive: true,
    maintainAspectRatio: false,
    plugins: { legend: { labels: { color: tickCol } } },
    scales: {
      x: { ticks: { color: tickCol, maxRotation: 45 }, grid: { color: gridCol } },
      y: { ticks: { color: tickCol }, grid: { color: gridCol }, beginAtZero: true }
    }
  };

  new Chart(document.getElementById("chartSeries"), {
    type: "line",
    data: {
      labels: labels,
      datasets: [{
        label: "Events",
        data: dataSeries,
        borderColor: "#8ab4f8",
        backgroundColor: "rgba(138, 180, 248, 0.2)",
        fill: true,
        tension: 0.2
      }]
    },
    options: commonOpts
  });

  var byServ = Array.isArray(sum.byService) ? sum.byService : [];
  var palette = ["#8ab4f8", "#81c995", "#fdd663", "#f28b82", "#c58af9", "#78d9ec", "#ff8bcb"];
  var doughCanvas = document.getElementById("chartService");
  if (byServ.length === 0) {
    doughCanvas.parentElement.innerHTML = '<p class="empty-note">No events by service in this window.</p>';
  } else {
    new Chart(doughCanvas, {
      type: "doughnut",
      data: {
        labels: byServ.map(function (r) { return r.service; }),
        datasets: [{
          data: byServ.map(function (r) { return r.c; }),
          backgroundColor: byServ.map(function (_, i) { return palette[i % palette.length]; })
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { position: "bottom", labels: { color: tickCol } } }
      }
    });
  }

  var tablesWrap = document.createElement("div");
  tablesWrap.className = "tables";

  function tableCard(title, headers, rows) {
    var card = document.createElement("div");
    card.className = "table-card";
    var h = document.createElement("h2");
    h.textContent = title;
    card.appendChild(h);
    if (!rows.length) {
      var empty = document.createElement("p");
      empty.className = "empty-note";
      empty.textContent = "No rows";
      card.appendChild(empty);
      return card;
    }
    var tbl = document.createElement("table");
    var thead = document.createElement("thead");
    var trh = document.createElement("tr");
    headers.forEach(function (x) {
      var th = document.createElement("th");
      th.textContent = x;
      trh.appendChild(th);
    });
    thead.appendChild(trh);
    tbl.appendChild(thead);
    var tbody = document.createElement("tbody");
    rows.forEach(function (cells) {
      var tr = document.createElement("tr");
      cells.forEach(function (c, i) {
        var td = document.createElement("td");
        if (i === cells.length - 1) td.className = "num";
        td.textContent = String(c);
        tr.appendChild(td);
      });
      tbody.appendChild(tr);
    });
    tbl.appendChild(tbody);
    card.appendChild(tbl);
    return card;
  }

  var actorRows = sum.uniqueActorsByType
    ? Object.keys(sum.uniqueActorsByType).sort().map(function (k) {
        return [k, sum.uniqueActorsByType[k]];
      })
    : [];
  tablesWrap.appendChild(tableCard("Unique actors by type", ["Type", "Count"], actorRows));

  tablesWrap.appendChild(
    tableCard(
      "By service",
      ["Service", "Events"],
      byServ.map(function (r) { return [r.service, r.c]; })
    )
  );

  var sb = Array.isArray(sum.searchBreakdown) ? sum.searchBreakdown : [];
  tablesWrap.appendChild(
    tableCard(
      "Search breakdown",
      ["Event", "Tier", "Count"],
      sb.map(function (r) { return [r.event_type, r.tier != null ? r.tier : "—", r.c]; })
    )
  );

  root.appendChild(tablesWrap);

  var det = document.createElement("details");
  det.className = "raw";
  det.innerHTML = '<summary>Raw JSON (summary + timeseries)</summary><pre></pre>';
  det.querySelector("pre").textContent = JSON.stringify({ summary: sum, series: ser }, null, 2);
  root.appendChild(det);
})();
  </script>
</body>
</html>`;
}

export function createUsageDashboardRouter(): Router {
  const r = express.Router();
  r.use(requireOpsAuth);

  r.get("/", (req, res) => {
    const hours = parseHoursQuery(req.query.hours);
    res.type("html").send(renderUsageDashboardHtml(hours));
  });

  r.get("/api/summary", (req, res) => {
    res.json(buildUsageSummaryJson(parseHoursQuery(req.query.hours)));
  });

  r.get("/api/timeseries", (req, res) => {
    res.json(buildUsageTimeSeriesJson(parseHoursQuery(req.query.hours)));
  });

  return r;
}

/** 1×1 transparent GIF — public endpoint for landing page embed (optional). */
export function landingPixelHandler(req: Request, res: Response): void {
  res.setHeader("Content-Type", "image/gif");
  res.setHeader("Cache-Control", "no-store");
  const gif = Buffer.from("R0lGODlhAQABAIAAAAUEBAAAACwAAAAAAQABAAACAkQBADs=", "base64");
  res.status(200).send(gif);
}
