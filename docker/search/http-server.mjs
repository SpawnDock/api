#!/usr/bin/env node
/**
 * Knowledge search HTTP server: public /knowledge (Swagger + OpenAPI) and /knowledge/api/v1/* REST.
 * MCP calls http://search:<port>/knowledge/api/v1/search (no X-Forwarded-For → rate limit skipped).
 */
import http from "node:http";
import { spawn } from "node:child_process";
import { readFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { corpusMaxMtime, rankKnowledgeForQuery } from "./knowledge-rank.mjs";
import { hashActorValue, recordSearchUsage } from "./usage-log.mjs";

const __dirname = dirname(fileURLToPath(import.meta.url));
const PORT = parseInt(process.env.SEARCH_HTTP_PORT || process.env.QWEN_HTTP_PORT || "8790", 10);
const TIMEOUT_MS = parseInt(process.env.QWEN_TIMEOUT_MS || process.env.SEARCH_TIMEOUT_MS || "120000", 10);
const MAX_STDOUT = parseInt(process.env.QWEN_SEARCH_MAX_STDOUT || process.env.SEARCH_MAX_STDOUT || "524288", 10);
const LISTEN = process.env.SEARCH_HTTP_BIND || process.env.QWEN_HTTP_BIND || "0.0.0.0";
const API_TOKEN = (process.env.API_TOKEN || "").trim();
const SEARCH_RESPONSE_CACHE_MAX = parseInt(process.env.SEARCH_RESPONSE_CACHE_MAX || "64", 10);
const KNOWLEDGE_CACHE_REVISION = (process.env.KNOWLEDGE_CACHE_REVISION || "").trim();

const DEFAULT_TIERS = {
  free: { requests_per_minute: 1, requests_per_day: 10 },
  basic: { requests_per_minute: 10, requests_per_day: 200 },
};

function loadTiers() {
  const raw = process.env.SEARCH_RATE_LIMIT_TIERS;
  if (!raw) return { ...DEFAULT_TIERS };
  try {
    const parsed = JSON.parse(raw);
    return {
      free: { ...DEFAULT_TIERS.free, ...parsed.free },
      basic: { ...DEFAULT_TIERS.basic, ...parsed.basic },
    };
  } catch {
    return { ...DEFAULT_TIERS };
  }
}

const TIERS = loadTiers();
const rateState = new Map();

function openapiPath() {
  const container = "/opt/search/openapi.yaml";
  if (existsSync(container)) return container;
  return join(__dirname, "..", "..", "openapi", "knowledge-v1.yaml");
}

/** Corpus: prod mounts repo `knowledge` at /corpus; image also bakes /opt/search/knowledge. */
function resolveKnowledgeRoot() {
  const fromEnv = (process.env.KNOWLEDGE_ROOT || "").trim();
  if (fromEnv && existsSync(fromEnv)) {
    return fromEnv;
  }
  const candidates = ["/corpus", "/opt/search/knowledge", join(__dirname, "..", "..", "knowledge")];
  for (const c of candidates) {
    if (existsSync(c)) {
      return c;
    }
  }
  return "";
}

function buildSearchPrompt(query, matches) {
  const context =
    matches.length > 0
      ? matches
          .map(
            (m, i) =>
              [`Source ${i + 1}: ${m.file}`, `Section: ${m.section}`, `Snippet: ${m.snippet}`].join("\n"),
          )
          .join("\n\n")
      : "No local documentation excerpts were retrieved for this query (corpus missing or no token overlap).";

  return [
    "You are a knowledge assistant for Telegram Mini App (TMA) and SpawnDock documentation.",
    "Write the answer in the same language as the user query.",
    "When excerpts below are relevant, base your answer strictly on them.",
    'Respond with valid JSON only (no markdown fences): {"answer":"...","sources":[{"file":"path.md","section":"Heading"}]}',
    "List every excerpt source you used in \"sources\"; use [] only if excerpts were not used.",
    "",
    "Relevant local knowledge excerpts:",
    context,
    "",
    "User query:",
    query,
  ].join("\n");
}

function readOpenapiYaml() {
  return readFileSync(openapiPath(), "utf8");
}

/** LRU-ish: move key to end on get (Map preserves insertion order). */
const searchResponseCache = new Map();

function normalizeQueryForCache(q) {
  return q.trim().toLowerCase().replace(/\s+/g, " ");
}

function searchCacheKey(knowledgeRoot, query) {
  const mtime = knowledgeRoot ? corpusMaxMtime(knowledgeRoot) : 0;
  return `${KNOWLEDGE_CACHE_REVISION}|${mtime}|${normalizeQueryForCache(query)}`;
}

function searchCacheGet(key) {
  const v = searchResponseCache.get(key);
  if (v !== undefined) {
    searchResponseCache.delete(key);
    searchResponseCache.set(key, v);
  }
  return v;
}

function searchCacheSet(key, value) {
  if (SEARCH_RESPONSE_CACHE_MAX <= 0) {
    return;
  }
  if (searchResponseCache.has(key)) {
    searchResponseCache.delete(key);
  }
  searchResponseCache.set(key, value);
  while (searchResponseCache.size > SEARCH_RESPONSE_CACHE_MAX) {
    const first = searchResponseCache.keys().next().value;
    searchResponseCache.delete(first);
  }
}

function clientFacingIp(req) {
  const xff = req.headers["x-forwarded-for"];
  if (typeof xff === "string" && xff.trim().length > 0) {
    return xff.split(",")[0].trim();
  }
  const ra = req.socket.remoteAddress || "127.0.0.1";
  return ra.replace(/^::ffff:/, "");
}

/** Public clients come through Caddy and send X-Forwarded-For. Direct docker/internal calls do not. */
function isPublicFacingRequest(req) {
  const xff = req.headers["x-forwarded-for"];
  return typeof xff === "string" && xff.trim().length > 0;
}

function validateBearer(req) {
  const auth = req.headers.authorization;
  if (!auth || !auth.startsWith("Bearer ")) return "missing";
  const token = auth.slice(7).trim();
  if (!API_TOKEN) return token.length === 0 ? "missing" : "invalid";
  if (token === API_TOKEN) return "ok";
  return "invalid";
}

function resolveTier(req) {
  const v = validateBearer(req);
  if (v === "invalid") return "invalid";
  if (v === "ok") return "basic";
  return "free";
}

function searchUsageActor(req) {
  const auth = req.headers.authorization;
  if (typeof auth === "string" && auth.startsWith("Bearer ")) {
    const token = auth.slice(7).trim();
    if (token) {
      return { actorType: "api_token", actorKey: hashActorValue(token) };
    }
  }
  if (isPublicFacingRequest(req)) {
    return { actorType: "anonymous_ip", actorKey: hashActorValue(clientFacingIp(req)) };
  }
  const ra = req.socket.remoteAddress || "internal";
  return { actorType: "internal", actorKey: hashActorValue(`dock:${ra}`) };
}

function checkRateLimit(tier, keyId) {
  const t = TIERS[tier];
  if (!t) return { ok: true };
  const now = Date.now();
  const minuteIdx = Math.floor(now / 60000);
  const dayKey = new Date(now).toISOString().slice(0, 10);

  let s = rateState.get(keyId);
  if (!s) {
    s = { minuteIdx, minuteCount: 0, dayKey, dayCount: 0 };
    rateState.set(keyId, s);
  }
  if (s.dayKey !== dayKey) {
    s.dayKey = dayKey;
    s.dayCount = 0;
  }
  if (s.minuteIdx !== minuteIdx) {
    s.minuteIdx = minuteIdx;
    s.minuteCount = 0;
  }
  if (s.dayCount >= t.requests_per_day) {
    return { ok: false, reason: "day", limit: String(t.requests_per_day) };
  }
  if (s.minuteCount >= t.requests_per_minute) {
    return { ok: false, reason: "minute", limit: String(t.requests_per_minute) };
  }
  s.minuteCount += 1;
  s.dayCount += 1;
  return { ok: true };
}

function extractQwenCliResult(stdout) {
  const trimmed = stdout.trim();
  if (!trimmed) {
    throw new Error("Qwen returned empty output");
  }
  const parsed = JSON.parse(trimmed);
  if (!Array.isArray(parsed)) {
    throw new Error("Qwen output is not a JSON array");
  }
  const resultEvent = parsed.find((entry) => entry?.type === "result") ?? null;
  if (resultEvent === null || typeof resultEvent.result !== "string") {
    throw new Error("Qwen output is missing a final result event");
  }
  let text = resultEvent.result.trim();
  text = text
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/\s*```$/, "")
    .trim();
  return text;
}

function runQwenPrompt(prompt) {
  return new Promise((resolve, reject) => {
    const child = spawn("qwen", ["--output-format", "json", "--prompt", prompt], {
      env: {
        ...process.env,
        QWEN_OAUTH: process.env.QWEN_OAUTH || "true",
      },
      stdio: ["ignore", "pipe", "pipe"],
    });
    const chunks = [];
    let stderr = "";
    let size = 0;
    const timer = setTimeout(() => {
      try {
        child.kill("SIGKILL");
      } catch {
        /* ignore */
      }
      reject(new Error("Qwen search timeout"));
    }, TIMEOUT_MS);

    child.stdout?.on("data", (buf) => {
      size += buf.length;
      if (size > MAX_STDOUT) {
        clearTimeout(timer);
        try {
          child.kill("SIGKILL");
        } catch {
          /* ignore */
        }
        reject(new Error("Qwen stdout exceeded max size"));
        return;
      }
      chunks.push(buf);
    });
    child.stderr?.on("data", (buf) => {
      stderr += buf.toString();
    });
    child.on("error", (err) => {
      clearTimeout(timer);
      reject(err);
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      if (code !== 0) {
        const stdout = Buffer.concat(chunks).toString("utf8");
        const stdoutTrim = stdout.trim();
        const stderrTrim = stderr.trim();
        // Include both streams (truncated) to help diagnose OAuth/model/network issues.
        const stdoutShort = stdoutTrim.length > 2000 ? `${stdoutTrim.slice(0, 2000)}...` : stdoutTrim;
        const stderrShort = stderrTrim.length > 2000 ? `${stderrTrim.slice(0, 2000)}...` : stderrTrim;
        const detailParts = [];
        if (stderrShort) detailParts.push(`stderr: ${stderrShort}`);
        if (stdoutShort) detailParts.push(`stdout: ${stdoutShort}`);
        const detail = detailParts.join(" | ");
        reject(new Error(detail || `Qwen exited with status ${code}`));
        return;
      }
      resolve(Buffer.concat(chunks).toString("utf8"));
    });
  });
}

function normalizeSearchBody(rawText) {
  let text = rawText.trim();
  text = text
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/\s*```$/, "")
    .trim();
  try {
    const parsed = JSON.parse(text);
    const answer = typeof parsed.answer === "string" ? parsed.answer : text;
    let sources = Array.isArray(parsed.sources) ? parsed.sources : [];
    sources = sources.map((s) => {
      if (s && typeof s === "object") {
        const file = typeof s.file === "string" ? s.file : typeof s.path === "string" ? s.path : "";
        const section =
          typeof s.section === "string" ? s.section : typeof s.title === "string" ? s.title : "Reference";
        return { file, section };
      }
      return { file: String(s), section: "Reference" };
    });
    return { answer, sources };
  } catch {
    return { answer: rawText, sources: [] };
  }
}

async function runSearchQuery(query) {
  const knowledgeRoot = resolveKnowledgeRoot();
  const cacheKey = searchCacheKey(knowledgeRoot, query);
  const cached = searchCacheGet(cacheKey);
  if (cached) {
    return {
      ...cached,
      meta: { ...cached.meta, cache_hit: true },
    };
  }

  let matches = [];
  if (knowledgeRoot) {
    try {
      matches = rankKnowledgeForQuery(query, knowledgeRoot);
    } catch (err) {
      console.error("knowledge rank error:", err instanceof Error ? err.message : err);
    }
  }
  const prompt = buildSearchPrompt(query, matches);
  const stdout = await runQwenPrompt(prompt);
  const normalized = normalizeSearchBody(extractQwenCliResult(stdout));
  let sources = normalized.sources;
  if (sources.length === 0 && matches.length > 0) {
    sources = matches.map((m) => ({ file: m.file, section: m.section }));
  }
  const meta = {};
  const result = { answer: normalized.answer, sources, meta };
  searchCacheSet(cacheKey, result);
  return result;
}

function sendJson(res, status, body) {
  res.writeHead(status, { "content-type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(body));
}

function sendError(res, status, code, message, extra = {}) {
  const payload = { error: { code, message }, ...extra };
  sendJson(res, status, payload);
}

const SWAGGER_HTML = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>Knowledge Search API</title>
  <link rel="stylesheet" href="https://unpkg.com/swagger-ui-dist@5/swagger-ui.css" crossorigin />
</head>
<body>
<div id="swagger-ui"></div>
<script src="https://unpkg.com/swagger-ui-dist@5/swagger-ui-bundle.js" crossorigin></script>
<script>
  window.onload = () => {
    window.ui = SwaggerUIBundle({
      url: '/knowledge/openapi.yaml',
      dom_id: '#swagger-ui',
      deepLinking: true,
      presets: [SwaggerUIBundle.presets.apis, SwaggerUIBundle.SwaggerUIStandalonePreset],
    });
  };
</script>
</body>
</html>`;

async function handleRequest(req, res) {
  const url = new URL(req.url || "/", "http://127.0.0.1");
  const path = url.pathname;

  if (req.method === "GET" && (path === "/knowledge" || path === "/knowledge/")) {
    res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
    res.end(SWAGGER_HTML);
    return;
  }

  if (req.method === "GET" && path === "/knowledge/openapi.yaml") {
    res.writeHead(200, { "content-type": "application/yaml; charset=utf-8" });
    res.end(readOpenapiYaml());
    return;
  }

  if (req.method === "GET" && path === "/knowledge/openapi.json") {
    res.writeHead(200, { "content-type": "application/json; charset=utf-8" });
    res.end(
      JSON.stringify({
        openapi: "3.0.3",
        info: { title: "Redirect", version: "1" },
        externalDocs: { description: "YAML spec", url: "/knowledge/openapi.yaml" },
      }),
    );
    return;
  }

  if (req.method === "GET" && path === "/knowledge/api/v1/health") {
    sendJson(res, 200, { status: "ok", service: "search", version: "v1" });
    return;
  }

  if (req.method === "POST" && path === "/knowledge/api/v1/search") {
    const tier = resolveTier(req);
    if (tier === "invalid") {
      sendError(res, 401, "invalid_token", "Invalid or expired API_TOKEN");
      return;
    }

    const rateTier = tier === "basic" ? "basic" : "free";
    const usageActor = searchUsageActor(req);

    if (isPublicFacingRequest(req)) {
      const keyId = `${rateTier}:${tier === "basic" ? "token" : clientFacingIp(req)}`;
      const rl = checkRateLimit(rateTier, keyId);
      if (!rl.ok) {
        recordSearchUsage({
          eventType: "search_rate_limit",
          actorType: usageActor.actorType,
          actorKey: usageActor.actorKey,
          tier: rateTier,
          status: 429,
          meta: { reason: rl.reason },
        });
        sendError(res, 429, "rate_limit", `Rate limit exceeded (${rl.reason})`, {
          tier: rateTier,
          limit: rl.limit,
        });
        return;
      }
    }

    let body = "";
    for await (const chunk of req) {
      body += chunk;
    }
    let json;
    try {
      json = JSON.parse(body || "{}");
    } catch {
      sendError(res, 400, "invalid_json", "Request body must be JSON");
      return;
    }
    const query = typeof json.query === "string" ? json.query : "";
    if (!query.trim()) {
      sendError(res, 400, "validation_error", "Field \"query\" is required and must be non-empty");
      return;
    }

    try {
      const result = await runSearchQuery(query);
      recordSearchUsage({
        eventType: "search_query",
        actorType: usageActor.actorType,
        actorKey: usageActor.actorKey,
        tier: rateTier,
        status: 200,
        meta: { cache_hit: result.meta?.cache_hit === true },
      });
      sendJson(res, 200, result);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      recordSearchUsage({
        eventType: "search_error",
        actorType: usageActor.actorType,
        actorKey: usageActor.actorKey,
        tier: rateTier,
        status: 502,
        meta: { message: message.slice(0, 500) },
      });
      sendError(res, 502, "search_failed", message);
    }
    return;
  }

  /* Legacy health for older healthchecks — redirect mindshare to v1 */
  if (req.method === "GET" && path === "/health") {
    sendJson(res, 200, { status: "ok", service: "search", version: "v1", note: "use /knowledge/api/v1/health" });
    return;
  }

  sendError(res, 404, "not_found", "Not found");
}

http
  .createServer((req, res) => {
    handleRequest(req, res).catch((err) => {
      const message = err instanceof Error ? err.message : String(err);
      if (!res.headersSent) {
        res.writeHead(500, { "content-type": "application/json; charset=utf-8" });
      }
      res.end(JSON.stringify({ error: { code: "internal_error", message } }));
    });
  })
  .listen(PORT, LISTEN, () => {
    console.error(`search HTTP listening on http://${LISTEN}:${PORT}`);
  });
