# Server: Control Plane + Telegram Bot + Tunnel Server

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add control plane (project management, pairing, tunnel brokering), Telegram bot, and WebSocket tunnel server to the existing MCP Express backend.

**Architecture:** Extend existing Express server with control plane API routes and WebSocket tunnel. Bot runs as a separate process polling Telegram and calling the control plane API. State stored in JSON file. Pure business logic ported from SpawnDock (no Effect-TS).

**Tech Stack:** Express 5, `ws` (WebSocket), native `node:crypto`, JSON file storage, Telegram Bot API via fetch

**Spec:** `docs/superpowers/specs/2026-03-19-vps-infra-design.md`

---

## Dependencies to add

```bash
npm install ws
npm install -D @types/ws
```

---

## File Map

| File | Action | Responsibility |
|------|--------|----------------|
| `src/types.ts` | Create | All entity types (Project, PairingToken, DeviceCredential, TunnelSession, StoreState) |
| `src/store.ts` | Create | JSON file persistence — load/save state |
| `src/projects.ts` | Create | Pure business logic — createProject, claimPairingToken, connectTunnel, etc. |
| `src/tunnel.ts` | Create | WebSocket tunnel server — upgrade handler, message routing, HTTP proxy relay |
| `src/routes/projects.ts` | Create | Express routes: POST /api/projects, POST /api/pairing/claim, GET /api/projects/:slug/launch-url |
| `src/routes/preview.ts` | Create | Express route: GET /preview/:slug/* — proxy to tunnel |
| `src/bot/telegram.ts` | Create | Telegram Bot API client (fetch-based) |
| `src/bot/commands.ts` | Create | Command parsing + message formatting |
| `src/bot/polling.ts` | Create | Polling loop + entry point |
| `src/bot/config.ts` | Create | Bot environment config |
| `src/config.ts` | Modify | Add PUBLIC_ORIGIN, STATE_FILE, TUNNEL_PATH, PREVIEW_PREFIX |
| `src/server.ts` | Modify | Mount new routes, attach WebSocket upgrade |
| `src/index.ts` | Modify | Initialize store, pass runtime to server |
| `package.json` | Modify | Add `ws` dependency, `bot` script |
| `docker-compose.prod.yml` | Modify | Add bot service |
| `infra/cloud-init.yml.tpl` | Modify | Add TELEGRAM_BOT_TOKEN, start bot |

---

### Task 1: Entity types

**Files:**
- Create: `src/types.ts`

- [ ] **Step 1: Create types.ts**

```typescript
// src/types.ts
export type ProjectStatus = "draft" | "active";
export type TunnelStatus = "connected" | "disconnected";

export interface Project {
  id: string;
  slug: string;
  title: string;
  templateId: string;
  ownerTelegramId: number | null;
  createdAt: string;
  status: ProjectStatus;
}

export interface PairingToken {
  token: string;
  projectId: string;
  createdAt: string;
  expiresAt: string;
  claimedAt: string | null;
  claimedDeviceId: string | null;
}

export interface DeviceCredential {
  id: string;
  projectId: string;
  label: string;
  secret: string;
  mcpApiKey: string;
  createdAt: string;
  revokedAt: string | null;
}

export interface TunnelSession {
  id: string;
  projectId: string;
  deviceId: string;
  localOrigin: string;
  connectedAt: string;
  lastHeartbeatAt: string;
  status: TunnelStatus;
}

export interface StoreState {
  projects: Project[];
  pairingTokens: PairingToken[];
  deviceCredentials: DeviceCredential[];
  tunnelSessions: TunnelSession[];
}

export interface Runtime {
  state: StoreState;
  connectionsBySlug: Map<string, ActiveTunnelConnection>;
  pendingResponses: Map<string, PendingResponse>;
}

export interface ActiveTunnelConnection {
  sessionId: string;
  projectSlug: string;
  deviceId: string;
  ws: import("ws").WebSocket;
}

export interface PendingResponse {
  response: import("express").Response;
  slug: string;
  timeoutId: NodeJS.Timeout;
}

// Tunnel protocol messages
export interface SerializedHttpRequest {
  requestId: string;
  method: string;
  path: string;
  headers: [string, string][];
  body?: { encoding: "utf8" | "base64"; value: string };
}

export interface SerializedHttpResponse {
  requestId: string;
  status: number;
  headers: [string, string][];
  body?: { encoding: "utf8" | "base64"; value: string };
}

export type TunnelClientMessage =
  | { type: "hello"; projectSlug: string; port: number; protocolVersion: 1 }
  | { type: "heartbeat"; projectSlug: string; timestamp: number }
  | { type: "http-response"; response: SerializedHttpResponse }
  | { type: "pong"; nonce: string }
  | { type: "error"; requestId?: string; message: string };
```

- [ ] **Step 2: Verify build**

Run: `npx tsc --noEmit`

- [ ] **Step 3: Commit**

```bash
git add src/types.ts
git commit -m "feat: add entity types for control plane"
```

---

### Task 2: JSON file store

**Files:**
- Create: `src/store.ts`
- Create: `src/__tests__/store.test.ts`

- [ ] **Step 1: Create store.ts**

```typescript
// src/store.ts
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";
import type { StoreState } from "./types.js";

export const emptyState = (): StoreState => ({
  projects: [],
  pairingTokens: [],
  deviceCredentials: [],
  tunnelSessions: [],
});

export function loadState(filePath: string): StoreState {
  try {
    const data = readFileSync(filePath, "utf-8");
    return JSON.parse(data) as StoreState;
  } catch {
    return emptyState();
  }
}

export function saveState(filePath: string, state: StoreState): void {
  mkdirSync(dirname(filePath), { recursive: true });
  writeFileSync(filePath, JSON.stringify(state, null, 2));
}
```

- [ ] **Step 2: Write test**

```typescript
// src/__tests__/store.test.ts
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { existsSync, unlinkSync, mkdirSync } from "node:fs";
import { loadState, saveState, emptyState } from "../store.js";

const TEST_FILE = ".test-state/state.json";

describe("store", () => {
  beforeEach(() => {
    mkdirSync(".test-state", { recursive: true });
  });

  afterEach(() => {
    try { unlinkSync(TEST_FILE); } catch {}
  });

  it("returns empty state when file does not exist", () => {
    const state = loadState(".test-state/nonexistent.json");
    expect(state).toEqual(emptyState());
  });

  it("saves and loads state", () => {
    const state = { ...emptyState(), projects: [{ id: "1", slug: "test", title: "Test", templateId: "nextjs", ownerTelegramId: null, createdAt: "2026-01-01", status: "draft" as const }] };
    saveState(TEST_FILE, state);
    expect(existsSync(TEST_FILE)).toBe(true);
    const loaded = loadState(TEST_FILE);
    expect(loaded.projects).toHaveLength(1);
    expect(loaded.projects[0].slug).toBe("test");
  });
});
```

- [ ] **Step 3: Run tests**

Run: `npx vitest run src/__tests__/store.test.ts`

- [ ] **Step 4: Commit**

```bash
git add src/store.ts src/__tests__/store.test.ts
git commit -m "feat: add JSON file state store"
```

---

### Task 3: Pure business logic

**Files:**
- Create: `src/projects.ts`
- Create: `src/__tests__/projects.test.ts`

- [ ] **Step 1: Create projects.ts**

Port all pure functions from spawndock's `spawndock.ts` WITHOUT Effect-TS. Key functions:

```typescript
// src/projects.ts
import { randomUUID } from "node:crypto";
import type {
  StoreState, Project, PairingToken, DeviceCredential,
  TunnelSession,
} from "./types.js";

export function makeId(prefix: string): string {
  return `${prefix}_${randomUUID().replace(/-/g, "")}`;
}

export function normalizeSlug(input: string): string {
  const normalized = input.trim().toLowerCase().replaceAll(/[^a-z0-9]+/g, "-");
  let start = 0, end = normalized.length;
  while (start < end && normalized[start] === "-") start++;
  while (end > start && normalized[end - 1] === "-") end--;
  const trimmed = normalized.slice(start, end);
  return trimmed.length > 0 ? trimmed : "project";
}

export function uniqueSlug(state: StoreState, base: string): string {
  if (!state.projects.some((p) => p.slug === base)) return base;
  let i = 2;
  while (state.projects.some((p) => p.slug === `${base}-${i}`)) i++;
  return `${base}-${i}`;
}

export function addMinutes(iso: string, minutes: number): string {
  const d = new Date(iso);
  d.setMinutes(d.getMinutes() + minutes);
  return d.toISOString();
}

export function buildLaunchUrl(publicOrigin: string, slug: string, previewPrefix = "/preview"): string {
  const origin = publicOrigin.replace(/\/$/, "");
  const prefix = previewPrefix.startsWith("/") ? previewPrefix : `/${previewPrefix}`;
  return `${origin}${prefix.replace(/\/$/, "")}/${slug}`;
}

export function createProject(
  state: StoreState,
  input: { title: string; slug?: string; templateId?: string; ownerTelegramId?: number | null }
): { state: StoreState; project: Project; pairingToken: PairingToken } {
  const now = new Date().toISOString();
  const projectId = makeId("project");
  const slug = uniqueSlug(state, normalizeSlug(input.slug ?? input.title));

  const project: Project = {
    id: projectId,
    slug,
    title: input.title,
    templateId: input.templateId ?? "nextjs-template",
    ownerTelegramId: input.ownerTelegramId ?? null,
    createdAt: now,
    status: "draft",
  };

  const pairingToken: PairingToken = {
    token: makeId("pair"),
    projectId,
    createdAt: now,
    expiresAt: addMinutes(now, 10),
    claimedAt: null,
    claimedDeviceId: null,
  };

  return {
    state: {
      ...state,
      projects: [project, ...state.projects],
      pairingTokens: [pairingToken, ...state.pairingTokens],
    },
    project,
    pairingToken,
  };
}

export type ClaimError = "TokenNotFound" | "TokenExpired" | "TokenAlreadyClaimed" | "ProjectNotFound";

export function claimPairingToken(
  state: StoreState,
  token: string,
  deviceLabel = "SpawnDock device"
): { state: StoreState; project: Project; deviceCredential: DeviceCredential; mcpApiKey: string } | { error: ClaimError } {
  const tokenRecord = state.pairingTokens.find((t) => t.token === token) ?? null;
  if (!tokenRecord) return { error: "TokenNotFound" };
  if (tokenRecord.claimedAt) return { error: "TokenAlreadyClaimed" };
  if (Date.parse(tokenRecord.expiresAt) <= Date.now()) return { error: "TokenExpired" };

  const project = state.projects.find((p) => p.id === tokenRecord.projectId) ?? null;
  if (!project) return { error: "ProjectNotFound" };

  const deviceId = makeId("device");
  const deviceSecret = makeId("secret");
  const mcpApiKey = makeId("mcp");
  const now = new Date().toISOString();

  const deviceCredential: DeviceCredential = {
    id: deviceId,
    projectId: project.id,
    label: deviceLabel,
    secret: deviceSecret,
    mcpApiKey,
    createdAt: now,
    revokedAt: null,
  };

  const updatedToken: PairingToken = { ...tokenRecord, claimedAt: now, claimedDeviceId: deviceId };

  return {
    state: {
      ...state,
      projects: state.projects.map((p) => p.id === project.id ? { ...p, status: "active" as const } : p),
      pairingTokens: state.pairingTokens.map((t) => t.token === token ? updatedToken : t),
      deviceCredentials: [deviceCredential, ...state.deviceCredentials],
    },
    project,
    deviceCredential,
    mcpApiKey,
  };
}

export type ConnectTunnelError = "ProjectNotFound" | "DeviceNotFound" | "DeviceRevoked" | "DeviceSecretMismatch";

export function connectTunnelSession(
  state: StoreState,
  input: { projectSlug: string; deviceId: string; deviceSecret: string; localOrigin: string }
): { state: StoreState; project: Project; session: TunnelSession } | { error: ConnectTunnelError } {
  const project = state.projects.find((p) => p.slug === input.projectSlug) ?? null;
  if (!project) return { error: "ProjectNotFound" };

  const device = state.deviceCredentials.find((d) => d.id === input.deviceId && d.projectId === project.id) ?? null;
  if (!device) return { error: "DeviceNotFound" };
  if (device.revokedAt) return { error: "DeviceRevoked" };
  if (device.secret !== input.deviceSecret) return { error: "DeviceSecretMismatch" };

  const now = new Date().toISOString();
  const session: TunnelSession = {
    id: makeId("session"),
    projectId: project.id,
    deviceId: device.id,
    localOrigin: input.localOrigin,
    connectedAt: now,
    lastHeartbeatAt: now,
    status: "connected",
  };

  return {
    state: {
      ...state,
      projects: state.projects.map((p) => p.id === project.id ? { ...p, status: "active" as const } : p),
      tunnelSessions: [
        ...state.tunnelSessions.map((s) =>
          s.projectId === project.id && s.status === "connected"
            ? { ...s, status: "disconnected" as const, lastHeartbeatAt: now }
            : s
        ),
        session,
      ],
    },
    project,
    session,
  };
}

export function disconnectTunnelSession(state: StoreState, sessionId: string): StoreState {
  const now = new Date().toISOString();
  return {
    ...state,
    tunnelSessions: state.tunnelSessions.map((s) =>
      s.id === sessionId ? { ...s, status: "disconnected" as const, lastHeartbeatAt: now } : s
    ),
  };
}

export function heartbeatTunnelSession(state: StoreState, sessionId: string): StoreState {
  const now = new Date().toISOString();
  return {
    ...state,
    tunnelSessions: state.tunnelSessions.map((s) =>
      s.id === sessionId ? { ...s, lastHeartbeatAt: now } : s
    ),
  };
}

export function findProjectBySlug(state: StoreState, slug: string): Project | null {
  return state.projects.find((p) => p.slug === slug) ?? null;
}

export function findConnectedSession(state: StoreState, slug: string): TunnelSession | null {
  const project = findProjectBySlug(state, slug);
  if (!project) return null;
  return state.tunnelSessions.find((s) => s.projectId === project.id && s.status === "connected") ?? null;
}

export function resolveProjectLaunchInfo(state: StoreState, slug: string, publicOrigin: string, previewPrefix = "/preview") {
  const project = findProjectBySlug(state, slug);
  const session = findConnectedSession(state, slug);
  return {
    slug,
    launchUrl: buildLaunchUrl(publicOrigin, slug, previewPrefix),
    status: session ? "connected" as const : "offline" as const,
    project,
    session,
  };
}

export function parsePreviewRoute(pathname: string, previewPrefix = "/preview"): { slug: string; path: string } | null {
  const prefix = previewPrefix.startsWith("/") ? previewPrefix : `/${previewPrefix}`;
  if (!pathname.startsWith(`${prefix}/`)) return null;
  const remaining = pathname.slice(prefix.length + 1);
  const sepIdx = remaining.indexOf("/");
  const slug = sepIdx === -1 ? remaining : remaining.slice(0, sepIdx);
  const path = sepIdx === -1 ? "/" : remaining.slice(sepIdx) || "/";
  return slug.length > 0 ? { slug, path } : null;
}
```

- [ ] **Step 2: Write tests for key functions**

```typescript
// src/__tests__/projects.test.ts
import { describe, it, expect } from "vitest";
import { normalizeSlug, createProject, claimPairingToken, parsePreviewRoute, buildLaunchUrl } from "../projects.js";
import { emptyState } from "../store.js";

describe("normalizeSlug", () => {
  it("lowercases and replaces non-alphanumeric", () => {
    expect(normalizeSlug("My App 2")).toBe("my-app-2");
  });
  it("trims leading/trailing dashes", () => {
    expect(normalizeSlug("--hello--")).toBe("hello");
  });
  it("returns 'project' for empty input", () => {
    expect(normalizeSlug("   ")).toBe("project");
  });
});

describe("buildLaunchUrl", () => {
  it("builds correct URL", () => {
    expect(buildLaunchUrl("http://localhost:3000", "my-app")).toBe("http://localhost:3000/preview/my-app");
  });
});

describe("createProject", () => {
  it("creates project with pairing token", () => {
    const result = createProject(emptyState(), { title: "Test App" });
    expect(result.project.title).toBe("Test App");
    expect(result.project.status).toBe("draft");
    expect(result.pairingToken.claimedAt).toBeNull();
    expect(result.state.projects).toHaveLength(1);
    expect(result.state.pairingTokens).toHaveLength(1);
  });
});

describe("claimPairingToken", () => {
  it("claims valid token and creates device credential with mcpApiKey", () => {
    const { state, pairingToken } = createProject(emptyState(), { title: "Test" });
    const result = claimPairingToken(state, pairingToken.token);
    expect("error" in result).toBe(false);
    if (!("error" in result)) {
      expect(result.deviceCredential.mcpApiKey).toBeTruthy();
      expect(result.project.status).toBe("draft"); // project object from before claim
      expect(result.state.deviceCredentials).toHaveLength(1);
    }
  });

  it("rejects unknown token", () => {
    const result = claimPairingToken(emptyState(), "nonexistent");
    expect("error" in result && result.error).toBe("TokenNotFound");
  });
});

describe("parsePreviewRoute", () => {
  it("parses /preview/slug/path", () => {
    expect(parsePreviewRoute("/preview/my-app/index.html")).toEqual({ slug: "my-app", path: "/index.html" });
  });
  it("returns null for non-preview paths", () => {
    expect(parsePreviewRoute("/api/projects")).toBeNull();
  });
});
```

- [ ] **Step 3: Run tests**

Run: `npx vitest run src/__tests__/projects.test.ts`

- [ ] **Step 4: Commit**

```bash
git add src/projects.ts src/__tests__/projects.test.ts
git commit -m "feat: add control plane business logic"
```

---

### Task 4: Project API routes

**Files:**
- Create: `src/routes/projects.ts`

- [ ] **Step 1: Create routes**

```typescript
// src/routes/projects.ts
import { Router } from "express";
import type { Runtime } from "../types.js";
import { createProject, claimPairingToken, resolveProjectLaunchInfo, buildLaunchUrl } from "../projects.js";
import { saveState } from "../store.js";
import { config } from "../config.js";

export function projectRoutes(runtime: Runtime, stateFilePath: string): Router {
  const router = Router();

  // Create project
  router.post("/api/projects", (req, res) => {
    const { title, slug, templateId, ownerTelegramId } = req.body ?? {};
    if (!title || typeof title !== "string") {
      res.status(400).json({ error: "title is required" });
      return;
    }

    const result = createProject(runtime.state, {
      title,
      slug,
      templateId,
      ownerTelegramId: typeof ownerTelegramId === "number" ? ownerTelegramId : null,
    });

    runtime.state = result.state;
    saveState(stateFilePath, runtime.state);

    res.status(201).json({
      project: result.project,
      pairingToken: { token: result.pairingToken.token, expiresAt: result.pairingToken.expiresAt },
      claimUrl: `${config.publicOrigin}/api/pairing/claim`,
      launchUrl: buildLaunchUrl(config.publicOrigin, result.project.slug, config.previewPrefix),
      tunnelPath: config.tunnelPath,
    });
  });

  // Claim pairing token — extracted as named function for reuse on /v1/bootstrap/claim
  const handleClaim: import("express").RequestHandler = (req, res) => {
    const { token, deviceLabel } = req.body ?? {};
    if (!token || typeof token !== "string") {
      res.status(400).json({ error: "token is required" });
      return;
    }

    const result = claimPairingToken(runtime.state, token, deviceLabel);
    if ("error" in result) {
      const statusMap: Record<string, number> = {
        TokenNotFound: 404, TokenExpired: 410, TokenAlreadyClaimed: 409, ProjectNotFound: 404,
      };
      res.status(statusMap[result.error] ?? 400).json({ error: result.error });
      return;
    }

    runtime.state = result.state;
    saveState(stateFilePath, runtime.state);

    const project = result.project;
    res.status(201).json({
      project,
      deviceCredential: { id: result.deviceCredential.id, label: result.deviceCredential.label },
      deviceSecret: result.deviceCredential.secret,
      mcpApiKey: result.mcpApiKey,
      launchUrl: buildLaunchUrl(config.publicOrigin, project.slug, config.previewPrefix),
      tunnelWsUrl: `${config.publicOrigin.replace(/^http/, "ws")}${config.tunnelPath}?token=${result.deviceCredential.secret}`,
      controlPlaneUrl: config.publicOrigin,
    });
  });

  // Also support /v1/bootstrap/claim (same handler as /api/pairing/claim)
  router.post("/v1/bootstrap/claim", handleClaim);

  // Get project launch info
  router.get("/api/projects/:slug/launch-url", (req, res) => {
    const info = resolveProjectLaunchInfo(runtime.state, req.params.slug, config.publicOrigin, config.previewPrefix);
    if (!info.project) {
      res.status(404).json({ error: "project_not_found" });
      return;
    }
    res.json(info);
  });

  return router;
}
```

- [ ] **Step 2: Verify build**

Run: `npx tsc --noEmit`

- [ ] **Step 3: Commit**

```bash
git add src/routes/projects.ts
git commit -m "feat: add project API routes"
```

---

### Task 5: WebSocket tunnel server

**Files:**
- Create: `src/tunnel.ts`

- [ ] **Step 1: Create tunnel.ts**

```typescript
// src/tunnel.ts
import { WebSocketServer, WebSocket } from "ws";
import type { Server } from "node:http";
import type { Runtime, ActiveTunnelConnection, SerializedHttpResponse } from "./types.js";
import { connectTunnelSession, disconnectTunnelSession, heartbeatTunnelSession, findProjectBySlug } from "./projects.js";
import { saveState } from "./store.js";
import { config } from "./config.js";

export function attachTunnelServer(server: Server, runtime: Runtime, stateFilePath: string): void {
  const wss = new WebSocketServer({ noServer: true });

  server.on("upgrade", (request, socket, head) => {
    const url = new URL(request.url ?? "/", config.publicOrigin);
    if (url.pathname !== config.tunnelPath) {
      socket.destroy();
      return;
    }

    const deviceToken = url.searchParams.get("token");
    if (!deviceToken) {
      socket.destroy();
      return;
    }

    wss.handleUpgrade(request, socket, head, (ws) => {
      handleTunnelConnection(ws, deviceToken, runtime, stateFilePath);
    });
  });
}

function handleTunnelConnection(ws: WebSocket, deviceToken: string, runtime: Runtime, stateFilePath: string): void {
  let sessionId: string | null = null;
  let projectSlug: string | null = null;

  ws.on("message", (data) => {
    let msg: any;
    try { msg = JSON.parse(data.toString()); } catch { return; }

    // First message must be "hello"
    if (!sessionId) {
      if (msg.type !== "hello" || !msg.projectSlug) {
        ws.close();
        return;
      }

      // Find device by secret
      const device = runtime.state.deviceCredentials.find((d) => d.secret === deviceToken && !d.revokedAt);
      if (!device) { ws.close(); return; }

      const result = connectTunnelSession(runtime.state, {
        projectSlug: msg.projectSlug,
        deviceId: device.id,
        deviceSecret: deviceToken,
        localOrigin: `http://127.0.0.1:${msg.port ?? 3000}`,
      });

      if ("error" in result) { ws.close(); return; }

      runtime.state = result.state;
      sessionId = result.session.id;
      projectSlug = result.project.slug;

      runtime.connectionsBySlug.set(projectSlug, {
        sessionId,
        projectSlug,
        deviceId: device.id,
        ws,
      });

      saveState(stateFilePath, runtime.state);
      ws.send(JSON.stringify({ type: "connected", sessionId, projectSlug }));
      return;
    }

    // Subsequent messages
    if (msg.type === "heartbeat" && sessionId) {
      runtime.state = heartbeatTunnelSession(runtime.state, sessionId);
      return;
    }

    if (msg.type === "http-response" && msg.response) {
      const resp = msg.response as SerializedHttpResponse;
      const pending = runtime.pendingResponses.get(resp.requestId);
      if (!pending) return;

      runtime.pendingResponses.delete(resp.requestId);
      clearTimeout(pending.timeoutId);

      // Send proxied response
      const expressRes = pending.response;
      for (const [name, value] of resp.headers) {
        expressRes.setHeader(name, value);
      }
      if (resp.body) {
        const buf = resp.body.encoding === "base64"
          ? Buffer.from(resp.body.value, "base64")
          : Buffer.from(resp.body.value, "utf-8");
        expressRes.status(resp.status).send(buf);
      } else {
        expressRes.status(resp.status).end();
      }
    }
  });

  ws.on("close", () => {
    if (sessionId && projectSlug) {
      runtime.connectionsBySlug.delete(projectSlug);
      runtime.state = disconnectTunnelSession(runtime.state, sessionId);
      saveState(stateFilePath, runtime.state);

      // Fail pending responses for this slug
      for (const [reqId, pending] of runtime.pendingResponses) {
        if (pending.slug === projectSlug) {
          clearTimeout(pending.timeoutId);
          pending.response.status(503).json({ error: "tunnel_disconnected" });
          runtime.pendingResponses.delete(reqId);
        }
      }
    }
  });
}
```

- [ ] **Step 2: Verify build**

Run: `npx tsc --noEmit`

- [ ] **Step 3: Commit**

```bash
git add src/tunnel.ts
git commit -m "feat: add WebSocket tunnel server"
```

---

### Task 6: Preview proxy route

**Files:**
- Create: `src/routes/preview.ts`

- [ ] **Step 1: Create preview route**

```typescript
// src/routes/preview.ts
import { Router } from "express";
import { randomUUID } from "node:crypto";
import type { Runtime } from "../types.js";
import { parsePreviewRoute, findProjectBySlug, buildLaunchUrl } from "../projects.js";
import { config } from "../config.js";

export function previewRoutes(runtime: Runtime): Router {
  const router = Router();

  router.use("/preview/:slug", (req, res) => {
    const slug = req.params.slug;
    const project = findProjectBySlug(runtime.state, slug);
    if (!project) {
      res.status(404).json({ error: "project_not_found" });
      return;
    }

    const connection = runtime.connectionsBySlug.get(slug);
    if (!connection) {
      res.status(503).json({
        error: "preview_offline",
        launchUrl: buildLaunchUrl(config.publicOrigin, slug, config.previewPrefix),
      });
      return;
    }

    const requestId = randomUUID();
    const previewPath = req.originalUrl.slice(`/preview/${slug}`.length) || "/";

    // Collect request body
    const chunks: Buffer[] = [];
    req.on("data", (chunk: Buffer) => chunks.push(chunk));
    req.on("end", () => {
      const body = Buffer.concat(chunks);
      const timeoutId = setTimeout(() => {
        runtime.pendingResponses.delete(requestId);
        res.status(504).json({ error: "tunnel_timeout" });
      }, config.requestTimeoutMs);

      runtime.pendingResponses.set(requestId, { response: res, slug, timeoutId });

      const headers: [string, string][] = [];
      for (const [name, value] of Object.entries(req.headers)) {
        if (typeof value === "string") headers.push([name, value]);
        else if (Array.isArray(value)) value.forEach((v) => headers.push([name, v]));
      }

      connection.ws.send(JSON.stringify({
        type: "http-request",
        request: {
          requestId,
          method: req.method,
          path: previewPath + (req.url?.includes("?") ? "?" + req.url.split("?")[1] : ""),
          headers,
          ...(body.length > 0 ? { body: { encoding: "base64" as const, value: body.toString("base64") } } : {}),
        },
      }));
    });
  });

  return router;
}
```

- [ ] **Step 2: Verify build**

Run: `npx tsc --noEmit`

- [ ] **Step 3: Commit**

```bash
git add src/routes/preview.ts
git commit -m "feat: add preview proxy route"
```

---

### Task 7: Telegram Bot — API client

**Files:**
- Create: `src/bot/telegram.ts`

- [ ] **Step 1: Create telegram.ts**

Plain fetch-based Telegram API client (no Effect-TS):

```typescript
// src/bot/telegram.ts
export interface TelegramUpdate {
  updateId: number;
  message?: {
    chat: { id: number };
    from?: { id: number };
    text?: string;
  };
}

const apiUrl = (token: string, method: string) =>
  `https://api.telegram.org/bot${token}/${method}`;

export async function getUpdates(token: string, offset: number, timeout: number): Promise<TelegramUpdate[]> {
  const res = await fetch(apiUrl(token, "getUpdates"), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ allowed_updates: ["message"], offset, timeout }),
  });
  if (!res.ok) throw new Error(`getUpdates: ${res.status}`);
  const data = (await res.json()) as any;
  if (!data.result || !Array.isArray(data.result)) return [];
  return data.result.map((item: any) => ({
    updateId: item.update_id,
    message: item.message?.chat?.id != null ? {
      chat: { id: item.message.chat.id },
      from: item.message.from?.id != null ? { id: item.message.from.id } : undefined,
      text: typeof item.message.text === "string" ? item.message.text : undefined,
    } : undefined,
  }));
}

export async function sendMessage(token: string, chatId: number, html: string, launchUrl?: string): Promise<void> {
  const res = await fetch(apiUrl(token, "sendMessage"), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      chat_id: chatId,
      text: html,
      parse_mode: "HTML",
      disable_web_page_preview: true,
      reply_markup: launchUrl ? { inline_keyboard: [[{ text: "Open Preview", url: launchUrl }]] } : undefined,
    }),
  });
  if (!res.ok) throw new Error(`sendMessage: ${res.status}`);
}

export async function deleteWebhook(token: string): Promise<void> {
  const res = await fetch(apiUrl(token, "deleteWebhook"), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ drop_pending_updates: true }),
  });
  if (!res.ok) throw new Error(`deleteWebhook: ${res.status}`);
}

export async function setMyCommands(token: string): Promise<void> {
  const res = await fetch(apiUrl(token, "setMyCommands"), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      commands: [
        { command: "new", description: "Создать TMA и получить bootstrap-команду" },
        { command: "launch", description: "Получить текущий preview URL проекта" },
        { command: "help", description: "Показать справку" },
      ],
    }),
  });
  if (!res.ok) throw new Error(`setMyCommands: ${res.status}`);
}
```

- [ ] **Step 2: Commit**

```bash
git add src/bot/telegram.ts
git commit -m "feat: add Telegram Bot API client"
```

---

### Task 8: Bot — commands + messages

**Files:**
- Create: `src/bot/commands.ts`
- Create: `src/__tests__/bot-commands.test.ts`

- [ ] **Step 1: Create commands.ts**

```typescript
// src/bot/commands.ts
export type BotCommand =
  | { tag: "start" }
  | { tag: "help" }
  | { tag: "new"; title: string }
  | { tag: "launch"; slug: string }
  | { tag: "unknown"; input: string };

export function parseCommand(input: string): BotCommand {
  const text = input.trim().replace(/\s+/g, " ");
  if (text === "/start") return { tag: "start" };
  if (text === "/help") return { tag: "help" };
  if (text.startsWith("/new")) {
    const title = text.slice(4).trim();
    return { tag: "new", title: title || "SpawnDock App" };
  }
  if (text.startsWith("/launch")) {
    const slug = text.slice(7).trim();
    return slug ? { tag: "launch", slug } : { tag: "unknown", input: text };
  }
  return { tag: "unknown", input: text };
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export function welcomeMessage(): string {
  return [
    "SpawnDock bot готов.",
    "",
    "Команды:",
    "/new &lt;название проекта&gt; — создать TMA и получить bootstrap-команду",
    "/launch &lt;slug&gt; — получить текущий preview URL проекта",
    "/help — показать справку",
  ].join("\n");
}

export function unknownMessage(): string {
  return "Не понял команду.\n\nИспользуй /new &lt;название проекта&gt; или /help.";
}

export function createdMessage(slug: string, bootstrapCmd: string, pairingToken: string, launchUrl: string): string {
  return [
    `Проект <b>${esc(slug)}</b> создан.`,
    "",
    "Запусти bootstrap-команду локально:",
    `<code>${esc(bootstrapCmd)}</code>`,
    "",
    "После bootstrap выполни в проекте:",
    "<code>npm run dev</code>",
    "",
    `Pairing token: <code>${esc(pairingToken)}</code>`,
    `Preview URL: <code>${esc(launchUrl)}</code>`,
    "",
    "MCP API Key будет выдан при claim через CLI.",
  ].join("\n");
}

export function launchMessage(slug: string, launchUrl: string): string {
  return [
    `Проект <b>${esc(slug)}</b>.`,
    "",
    `Текущий preview URL: <code>${esc(launchUrl)}</code>`,
    "",
    "Если preview офлайн, подними локально проект командой <code>npm run dev</code>.",
  ].join("\n");
}
```

- [ ] **Step 2: Write test**

```typescript
// src/__tests__/bot-commands.test.ts
import { describe, it, expect } from "vitest";
import { parseCommand } from "../bot/commands.js";

describe("parseCommand", () => {
  it("parses /start", () => {
    expect(parseCommand("/start")).toEqual({ tag: "start" });
  });
  it("parses /new with title", () => {
    expect(parseCommand("/new My App")).toEqual({ tag: "new", title: "My App" });
  });
  it("parses /new without title", () => {
    expect(parseCommand("/new")).toEqual({ tag: "new", title: "SpawnDock App" });
  });
  it("parses /launch with slug", () => {
    expect(parseCommand("/launch my-app")).toEqual({ tag: "launch", slug: "my-app" });
  });
  it("rejects /launch without slug", () => {
    expect(parseCommand("/launch").tag).toBe("unknown");
  });
  it("returns unknown for random text", () => {
    expect(parseCommand("hello").tag).toBe("unknown");
  });
});
```

- [ ] **Step 3: Run tests**

Run: `npx vitest run src/__tests__/bot-commands.test.ts`

- [ ] **Step 4: Commit**

```bash
git add src/bot/commands.ts src/__tests__/bot-commands.test.ts
git commit -m "feat: add bot command parsing and message formatting"
```

---

### Task 9: Bot — polling loop + entry point

**Files:**
- Create: `src/bot/config.ts`
- Create: `src/bot/polling.ts`

- [ ] **Step 1: Create bot/config.ts**

```typescript
// src/bot/config.ts
export interface BotConfig {
  telegramBotToken: string;
  controlPlaneUrl: string;
  pollingTimeout: number;
}

export function readBotConfig(): BotConfig {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) throw new Error("TELEGRAM_BOT_TOKEN is required");
  return {
    telegramBotToken: token,
    controlPlaneUrl: process.env.CONTROL_PLANE_URL || "http://localhost:3000",
    pollingTimeout: parseInt(process.env.BOT_POLL_TIMEOUT || "25", 10),
  };
}
```

- [ ] **Step 2: Create bot/polling.ts**

```typescript
// src/bot/polling.ts
import { readBotConfig } from "./config.js";
import { getUpdates, sendMessage, deleteWebhook, setMyCommands, type TelegramUpdate } from "./telegram.js";
import { parseCommand, welcomeMessage, unknownMessage, createdMessage, launchMessage } from "./commands.js";

async function createProjectViaApi(controlPlaneUrl: string, ownerTelegramId: number, title: string) {
  const res = await fetch(`${controlPlaneUrl}/api/projects`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ title, ownerTelegramId }),
  });
  if (!res.ok) throw new Error(`Create project failed: ${res.status}`);
  return (await res.json()) as any;
}

async function getLaunchInfo(controlPlaneUrl: string, slug: string) {
  const res = await fetch(`${controlPlaneUrl}/api/projects/${slug}/launch-url`);
  if (!res.ok) throw new Error(`Launch info failed: ${res.status}`);
  return (await res.json()) as any;
}

async function processUpdate(cfg: ReturnType<typeof readBotConfig>, update: TelegramUpdate): Promise<void> {
  const msg = update.message;
  if (!msg?.text || !msg.from) return;

  const cmd = parseCommand(msg.text);

  if (cmd.tag === "start" || cmd.tag === "help") {
    await sendMessage(cfg.telegramBotToken, msg.chat.id, welcomeMessage());
    return;
  }

  if (cmd.tag === "new") {
    const data = await createProjectViaApi(cfg.controlPlaneUrl, msg.from.id, cmd.title);
    const slug = data.project.slug;
    const token = data.pairingToken.token;
    const launchUrl = data.launchUrl;
    const bootstrapCmd = `npx @spawn-dock/create-spawn-dock --token ${token} --control-plane-url ${cfg.controlPlaneUrl} ${slug}`;
    // NOTE: Do NOT auto-claim the token here. The CLI bootstrap will claim it
    // and receive the deviceSecret + mcpApiKey. The bot just shows the pairing token.
    await sendMessage(cfg.telegramBotToken, msg.chat.id, createdMessage(slug, bootstrapCmd, token, launchUrl), launchUrl);
    return;
  }

  if (cmd.tag === "launch") {
    const data = await getLaunchInfo(cfg.controlPlaneUrl, cmd.slug);
    await sendMessage(cfg.telegramBotToken, msg.chat.id, launchMessage(cmd.slug, data.launchUrl), data.launchUrl);
    return;
  }

  await sendMessage(cfg.telegramBotToken, msg.chat.id, unknownMessage());
}

async function main(): Promise<void> {
  const cfg = readBotConfig();
  await deleteWebhook(cfg.telegramBotToken);
  await setMyCommands(cfg.telegramBotToken);
  console.log(`SpawnDock bot polling started against ${cfg.controlPlaneUrl}`);

  let offset = 0;
  while (true) {
    try {
      const updates = await getUpdates(cfg.telegramBotToken, offset > 0 ? offset + 1 : 0, cfg.pollingTimeout);
      for (const update of updates) {
        try {
          await processUpdate(cfg, update);
        } catch (err: any) {
          console.error(`Error processing update ${update.updateId}: ${err.message}`);
        }
        offset = update.updateId;
      }
    } catch (err: any) {
      console.error(`Polling error: ${err.message}`);
      await new Promise((r) => setTimeout(r, 1000));
    }
  }
}

main().catch((err) => {
  console.error(`Bot fatal error: ${err.message}`);
  process.exit(1);
});
```

- [ ] **Step 3: Verify build**

Run: `npx tsc --noEmit`

- [ ] **Step 4: Commit**

```bash
git add src/bot/config.ts src/bot/polling.ts
git commit -m "feat: add Telegram bot polling loop"
```

---

### Task 10: Update config, server, index, package.json

**Files:**
- Modify: `src/config.ts`
- Modify: `src/server.ts`
- Modify: `src/index.ts`
- Modify: `package.json`

- [ ] **Step 1: Update config.ts**

Add new config fields:

```typescript
// src/config.ts
export const config = {
  port: parseInt(process.env.PORT || "3000", 10),
  rateLimitRps: parseInt(process.env.RATE_LIMIT_RPS || "10", 10),
  qwenApiUrl: process.env.QWEN_API_URL || "http://localhost:8080",
  qwenTimeoutMs: parseInt(process.env.QWEN_TIMEOUT_MS || "60000", 10),
  hfToken: process.env.HF_TOKEN || "",
  qwenModel: process.env.QWEN_MODEL || "qwen3-coder",
  publicOrigin: process.env.PUBLIC_ORIGIN || "http://localhost:3000",
  stateFile: process.env.STATE_FILE || ".spawndock/state.json",
  tunnelPath: process.env.TUNNEL_PATH || "/tunnel/connect",
  previewPrefix: process.env.PREVIEW_PREFIX || "/preview",
  requestTimeoutMs: parseInt(process.env.REQUEST_TIMEOUT_MS || "15000", 10),
};
```

- [ ] **Step 2: Update server.ts**

Replace entire `src/server.ts` with the complete merged version. CRITICAL: keep all existing middleware and routes, add new ones:

```typescript
// src/server.ts
import express from "express";
import cors from "cors";
import rateLimit from "express-rate-limit";
import { SSEServerTransport } from "@modelcontextprotocol/sdk/server/sse.js";
import { createMcpServer } from "./mcp.js";
import { config } from "./config.js";
import { projectRoutes } from "./routes/projects.js";
import { previewRoutes } from "./routes/preview.js";
import type { Runtime } from "./types.js";

export function createApp(runtime: Runtime) {
  const app = express();

  app.use(cors());

  app.use(rateLimit({
    windowMs: 1000,
    max: config.rateLimitRps,
    standardHeaders: true,
    legacyHeaders: false,
  }));

  app.get("/health", (_req, res) => {
    res.json({ status: "ok" });
  });

  // Mount JSON body parsing ONLY on API routes (not preview — preview reads raw body)
  const apiRouter = express.Router();
  apiRouter.use(express.json());
  apiRouter.use(projectRoutes(runtime, config.stateFile));
  app.use(apiRouter);

  // Preview proxy — MUST be before express.json() to read raw body stream
  app.use(previewRoutes(runtime));

  // SSE endpoint for MCP clients
  const transports: Record<string, SSEServerTransport> = {};

  app.get("/sse", async (req, res) => {
    const transport = new SSEServerTransport("/messages", res);
    const sessionId = transport.sessionId;
    transports[sessionId] = transport;

    const server = createMcpServer();
    await server.connect(transport);

    res.on("close", () => {
      delete transports[sessionId];
    });
  });

  app.post("/messages", express.json(), async (req, res) => {
    const sessionId = req.query.sessionId as string;
    const transport = transports[sessionId];
    if (!transport) {
      res.status(400).json({ error: "Unknown session" });
      return;
    }
    await transport.handlePostMessage(req, res);
  });

  return app;
}
```

NOTE: `express.json()` is scoped to API routes and `/messages` only. Preview route reads raw body via stream events. This prevents `express.json()` from consuming the body before the preview proxy reads it.

- [ ] **Step 3: Update index.ts**

Initialize runtime and attach tunnel:

```typescript
// src/index.ts
import { createApp } from "./server.js";
import { config } from "./config.js";
import { loadState } from "./store.js";
import { attachTunnelServer } from "./tunnel.js";
import type { Runtime } from "./types.js";

const runtime: Runtime = {
  state: loadState(config.stateFile),
  connectionsBySlug: new Map(),
  pendingResponses: new Map(),
};

const app = createApp(runtime);
const server = app.listen(config.port, () => {
  console.log(`MCP server running on port ${config.port}`);
});

attachTunnelServer(server, runtime, config.stateFile);
```

- [ ] **Step 4: Update package.json**

Add `ws` dependency and `bot` script:

```json
{
  "scripts": {
    "bot": "node dist/bot/polling.js",
    "bot:dev": "tsx src/bot/polling.ts"
  }
}
```

Run: `npm install ws && npm install -D @types/ws`

- [ ] **Step 5: Update existing tests**

The existing `src/__tests__/server.test.ts` calls `createApp()` with zero arguments. Update it to pass a mock runtime:

```typescript
// In server.test.ts, add before createApp() calls:
import type { Runtime } from "../types.js";
const mockRuntime: Runtime = {
  state: { projects: [], pairingTokens: [], deviceCredentials: [], tunnelSessions: [] },
  connectionsBySlug: new Map(),
  pendingResponses: new Map(),
};
// Then: createApp(mockRuntime) instead of createApp()
```

Do the same for `src/__tests__/mcp.test.ts` if it uses `createApp()`.

- [ ] **Step 6: Verify build and tests**

Run: `npx tsc --noEmit && npx vitest run`

- [ ] **Step 7: Commit**

```bash
git add src/config.ts src/server.ts src/index.ts src/__tests__/ package.json package-lock.json
git commit -m "feat: integrate control plane, tunnel, and bot into MCP server"
```

---

### Task 11: Update docker-compose and infra

NOTE: `infra/` files already exist from the previous VPS infra plan. These are modifications to existing files.

**Files:**
- Modify: `docker-compose.prod.yml`
- Modify: `infra/cloud-init.yml.tpl`
- Modify: `infra/variables.tf`
- Modify: `infra/main.tf` (add telegram_bot_token to templatefile)
- Modify: `infra/terraform.tfvars.example`

- [ ] **Step 1: Update docker-compose.prod.yml**

```yaml
services:
  mcp-server:
    build:
      context: .
      dockerfile: Dockerfile
    ports:
      - "3000:3000"
    env_file:
      - .env
    restart: unless-stopped

  bot:
    build:
      context: .
      dockerfile: Dockerfile
    command: ["node", "dist/bot/polling.js"]
    env_file:
      - .env
    environment:
      - CONTROL_PLANE_URL=http://mcp-server:3000
    restart: unless-stopped
    depends_on:
      - mcp-server
```

- [ ] **Step 2: Update infra/variables.tf**

Add `telegram_bot_token` variable:

```hcl
variable "telegram_bot_token" {
  description = "Telegram Bot API token"
  type        = string
  sensitive   = true
}
```

- [ ] **Step 3: Update cloud-init.yml.tpl**

Add `TELEGRAM_BOT_TOKEN` and new config vars to `.env` printf:

```yaml
  - |
    printf '%s\n' \
      'PORT=3000' \
      'QWEN_API_URL=https://router.huggingface.co/hf-inference/v1' \
      'HF_TOKEN=${hf_token}' \
      'QWEN_MODEL=Qwen/Qwen3-Coder' \
      'QWEN_TIMEOUT_MS=60000' \
      'RATE_LIMIT_RPS=10' \
      'PUBLIC_ORIGIN=${public_origin}' \
      'TELEGRAM_BOT_TOKEN=${telegram_bot_token}' \
      'STATE_FILE=/opt/mcp/.spawndock/state.json' \
      > /opt/mcp/.env
```

Update `main.tf` templatefile call to pass new variables.

- [ ] **Step 4: Update terraform.tfvars.example**

```hcl
hcloud_token        = "your-hetzner-api-token"
hf_token            = "hf_your-huggingface-token"
telegram_bot_token  = "123456:ABC-your-bot-token"
ssh_public_key_path = "~/.ssh/id_ed25519.pub"
```

- [ ] **Step 5: Commit**

```bash
git add docker-compose.prod.yml infra/
git commit -m "feat: update infra for bot and control plane"
```

---

### Task 12: Run all tests and final check

- [ ] **Step 1: Run tests**

Run: `npx vitest run`
Expected: all tests pass

- [ ] **Step 2: Verify build**

Run: `npx tsc --noEmit`
Expected: no errors

- [ ] **Step 3: Git status**

Run: `git status`
Expected: clean working tree
