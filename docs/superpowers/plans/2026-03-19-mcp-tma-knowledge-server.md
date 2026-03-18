# MCP TMA Knowledge Server — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Рефакторинг MCP-сервера из action-oriented (5 tools: scaffold, inject, customize, deploy, setup) в knowledge-сервер (1 tool: search) с Qwen Code в качестве поискового движка.

**Architecture:** Express HTTP-сервер с rate limiting оборачивает MCP SSE транспорт. Единственный tool `search` принимает запрос на естественном языке, передаёт его Qwen Code (OpenAI-compatible API в Docker-контейнере), возвращает ответ + ссылки на источники. Отдельный npm-пакет mcp-tma-client работает как stdio-to-SSE bridge.

**Tech Stack:** TypeScript, Express, `@modelcontextprotocol/sdk`, Qwen Code (Docker), vitest

**Spec:** `docs/superpowers/specs/2026-03-19-mcp-tma-knowledge-server-design.md`

---

## File Map

| File | Responsibility |
|------|---------------|
| `src/index.ts` | Entry point: запуск Express сервера |
| `src/server.ts` | Express app: CORS, rate limit, health, SSE mount |
| `src/mcp.ts` | MCP server: регистрация tool search |
| `src/config.ts` | Загрузка env-переменных с дефолтами |
| `src/qwen/client.ts` | HTTP-клиент к Qwen OpenAI-compatible API |
| `src/qwen/prompts.ts` | Системный промпт для Qwen |
| `src/qwen/parser.ts` | Парсинг ответа Qwen, fallback |
| `src/qwen/__tests__/parser.test.ts` | Тесты парсера |
| `src/qwen/__tests__/client.test.ts` | Тесты клиента (мок HTTP) |
| `src/__tests__/mcp.test.ts` | Тесты MCP search tool |
| `src/__tests__/server.test.ts` | Тесты Express (health, rate limit) |
| `knowledge/guides/*.md` | Гайды по TMA-разработке |
| `knowledge/templates/*/prompt.md` | Системные промпты для шаблонов |
| `knowledge/templates/*/components.md` | Описание компонентов шаблонов |
| `knowledge/reference/*.md` | Справочники API |
| `packages/mcp-tma-client/src/index.ts` | stdio-to-SSE bridge |
| `packages/mcp-tma-client/package.json` | Package config клиента |
| `Dockerfile` | Docker-образ mcp-server |
| `docker-compose.yml` | Инфраструктура: mcp-server + qwen |
| `.env.example` | Пример env-переменных |

---

## Task 1: Project Restructure

**Files:**
- Remove: `src/cloudflare/`, `src/docker-git/`, `src/license/`, `src/supabase/`, `src/telegram/`, `src/tools/`, `src/templates/`, `src/utils/`, `src/server.ts`, `src/server.test.ts`, `src/index.ts`, `src/__tests__/`
- Modify: `package.json`
- Create: `.env.example`
- Create: `src/config.ts`

- [ ] **Step 1: Remove old source files**

```bash
cd mcp-tma-builder
rm -rf src/cloudflare src/docker-git src/license src/supabase src/telegram src/tools src/templates src/utils src/__tests__ src/server.ts src/server.test.ts src/index.ts dist/
```

Keep `templates/` directory at root (knowledge base will use content from it later).

- [ ] **Step 2: Update package.json — remove old deps, add new**

```bash
npm uninstall @supabase/supabase-js uuid
npm install express cors express-rate-limit
npm install -D @types/express @types/cors
```

- [ ] **Step 3: Create .env.example**

```
PORT=3000
RATE_LIMIT_RPS=10
QWEN_API_URL=http://localhost:8080
QWEN_TIMEOUT_MS=60000
```

- [ ] **Step 4: Create src/config.ts**

```typescript
// src/config.ts
export const config = {
  port: parseInt(process.env.PORT || "3000", 10),
  rateLimitRps: parseInt(process.env.RATE_LIMIT_RPS || "10", 10),
  qwenApiUrl: process.env.QWEN_API_URL || "http://localhost:8080",
  qwenTimeoutMs: parseInt(process.env.QWEN_TIMEOUT_MS || "60000", 10),
};
```

- [ ] **Step 5: Create stub src/index.ts**

```typescript
// src/index.ts — placeholder, will be completed in Task 6
console.log("MCP TMA Knowledge Server — not yet wired.");
```

- [ ] **Step 6: Verify project compiles**

```bash
npx tsc --noEmit
```

- [ ] **Step 7: Commit**

```bash
git add -A && git commit -m "refactor: strip old tools, restructure for knowledge server"
```

---

## Task 2: Qwen Client — Prompts, Parser, HTTP Client

**Files:**
- Create: `src/qwen/prompts.ts`
- Create: `src/qwen/parser.ts`
- Create: `src/qwen/client.ts`
- Test: `src/qwen/__tests__/parser.test.ts`
- Test: `src/qwen/__tests__/client.test.ts`

- [ ] **Step 1: Create prompts.ts**

```typescript
// src/qwen/prompts.ts
export const SYSTEM_PROMPT = `You are a knowledge assistant for Telegram Mini App (TMA) development.
You have access to documentation files in /data/knowledge/.

When answering questions:
1. Search the documentation files for relevant information
2. Provide a clear, actionable answer in Russian
3. Include code examples when applicable
4. Always respond with valid JSON in this format:
{
  "answer": "your detailed answer here",
  "sources": [
    {"file": "relative/path/to/file.md", "section": "Section Title"}
  ]
}

If you cannot find relevant information, set sources to an empty array
and answer based on your general knowledge about TMA development.`;
```

- [ ] **Step 2: Write failing test for parser**

```typescript
// src/qwen/__tests__/parser.test.ts
import { describe, it, expect } from "vitest";
import { parseQwenResponse } from "../parser.js";

describe("parseQwenResponse", () => {
  it("parses valid JSON response", () => {
    const raw = JSON.stringify({
      answer: "Use MainButton for checkout",
      sources: [{ file: "guides/webapp-api.md", section: "MainButton" }],
    });
    const result = parseQwenResponse(raw);
    expect(result.answer).toBe("Use MainButton for checkout");
    expect(result.sources).toHaveLength(1);
    expect(result.sources[0].file).toBe("guides/webapp-api.md");
  });

  it("falls back for plain text response", () => {
    const raw = "Just use WebApp.ready() on mount";
    const result = parseQwenResponse(raw);
    expect(result.answer).toBe("Just use WebApp.ready() on mount");
    expect(result.sources).toEqual([]);
  });

  it("falls back for malformed JSON", () => {
    const raw = '{"answer": "test", broken';
    const result = parseQwenResponse(raw);
    expect(result.answer).toContain("test");
    expect(result.sources).toEqual([]);
  });

  it("handles response with answer but no sources field", () => {
    const raw = JSON.stringify({ answer: "Some answer" });
    const result = parseQwenResponse(raw);
    expect(result.answer).toBe("Some answer");
    expect(result.sources).toEqual([]);
  });
});
```

- [ ] **Step 3: Run test to verify it fails**

```bash
npx vitest run src/qwen/__tests__/parser.test.ts
```
Expected: FAIL — module not found

- [ ] **Step 4: Implement parser.ts**

```typescript
// src/qwen/parser.ts
export interface SearchResult {
  answer: string;
  sources: { file: string; section: string }[];
}

export function parseQwenResponse(raw: string): SearchResult {
  try {
    const parsed = JSON.parse(raw);
    return {
      answer: typeof parsed.answer === "string" ? parsed.answer : raw,
      sources: Array.isArray(parsed.sources) ? parsed.sources : [],
    };
  } catch {
    return { answer: raw, sources: [] };
  }
}
```

- [ ] **Step 5: Run test to verify it passes**

```bash
npx vitest run src/qwen/__tests__/parser.test.ts
```
Expected: PASS

- [ ] **Step 6: Write failing test for client**

```typescript
// src/qwen/__tests__/client.test.ts
import { describe, it, expect, vi, beforeEach } from "vitest";
import { queryQwen } from "../client.js";

const mockFetch = vi.fn();
vi.stubGlobal("fetch", mockFetch);

describe("queryQwen", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("sends query and returns parsed result", async () => {
    mockFetch.mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({
        choices: [{
          message: {
            content: JSON.stringify({
              answer: "Call WebApp.ready()",
              sources: [{ file: "guides/webapp-api.md", section: "Initialization" }],
            }),
          },
        }],
      }),
    });

    const result = await queryQwen("how to init TMA", {
      apiUrl: "http://localhost:8080",
      timeoutMs: 5000,
    });

    expect(result.answer).toBe("Call WebApp.ready()");
    expect(result.sources).toHaveLength(1);
    expect(mockFetch).toHaveBeenCalledWith(
      "http://localhost:8080/v1/chat/completions",
      expect.objectContaining({ method: "POST" }),
    );
  });

  it("throws on non-ok response", async () => {
    mockFetch.mockResolvedValue({
      ok: false,
      status: 500,
      text: () => Promise.resolve("Internal error"),
    });

    await expect(queryQwen("test", {
      apiUrl: "http://localhost:8080",
      timeoutMs: 5000,
    })).rejects.toThrow("Qwen API error");
  });

  it("handles timeout via AbortSignal", async () => {
    mockFetch.mockRejectedValue(new DOMException("aborted", "AbortError"));

    await expect(queryQwen("test", {
      apiUrl: "http://localhost:8080",
      timeoutMs: 100,
    })).rejects.toThrow("Search timeout");
  });
});
```

- [ ] **Step 7: Run test to verify it fails**

```bash
npx vitest run src/qwen/__tests__/client.test.ts
```
Expected: FAIL

- [ ] **Step 8: Implement client.ts**

```typescript
// src/qwen/client.ts
import { SYSTEM_PROMPT } from "./prompts.js";
import { parseQwenResponse, type SearchResult } from "./parser.js";

export interface QwenOptions {
  apiUrl: string;
  timeoutMs: number;
}

export async function queryQwen(query: string, options: QwenOptions): Promise<SearchResult> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), options.timeoutMs);

  try {
    const res = await fetch(`${options.apiUrl}/v1/chat/completions`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: "qwen3-coder",
        messages: [
          { role: "system", content: SYSTEM_PROMPT },
          { role: "user", content: query },
        ],
        temperature: 0.3,
      }),
      signal: controller.signal,
    });

    if (!res.ok) {
      const text = await res.text();
      throw new Error(`Qwen API error (${res.status}): ${text}`);
    }

    const data = await res.json() as {
      choices: [{ message: { content: string } }];
    };

    const raw = data.choices[0].message.content;
    return parseQwenResponse(raw);
  } catch (err: any) {
    if (err.name === "AbortError") {
      throw new Error("Search timeout");
    }
    throw err;
  } finally {
    clearTimeout(timeout);
  }
}
```

- [ ] **Step 9: Run all tests**

```bash
npx vitest run
```
Expected: all PASS

- [ ] **Step 10: Commit**

```bash
git add -A && git commit -m "feat: add Qwen client — prompts, parser, HTTP client"
```

---

## Task 3: MCP Server — search tool

**Files:**
- Create: `src/mcp.ts`
- Test: `src/__tests__/mcp.test.ts`

- [ ] **Step 1: Write failing test**

```typescript
// src/__tests__/mcp.test.ts
import { describe, it, expect, vi } from "vitest";

const mockQueryQwen = vi.fn();
vi.mock("../qwen/client.js", () => ({
  queryQwen: mockQueryQwen,
}));

import { createMcpServer } from "../mcp.js";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";

async function callSearch(query: string) {
  const server = createMcpServer();
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  await server.connect(serverTransport);
  const client = new Client({ name: "test", version: "0.1.0" });
  await client.connect(clientTransport);
  return client.callTool({ name: "search", arguments: { query } });
}

describe("MCP search tool", () => {
  it("server is defined", () => {
    const server = createMcpServer();
    expect(server).toBeDefined();
  });

  it("returns search results on valid query", async () => {
    mockQueryQwen.mockResolvedValue({
      answer: "Use WebApp.ready()",
      sources: [{ file: "guides/webapp-api.md", section: "Init" }],
    });
    const result = await callSearch("how to init TMA");
    const text = (result.content as any)[0].text;
    const parsed = JSON.parse(text);
    expect(parsed.answer).toBe("Use WebApp.ready()");
    expect(parsed.sources).toHaveLength(1);
  });

  it("returns error for empty query", async () => {
    const result = await callSearch("");
    const text = (result.content as any)[0].text;
    const parsed = JSON.parse(text);
    expect(parsed.error).toBe("Query is required and must be under 2000 characters");
  });

  it("returns error for too long query", async () => {
    const result = await callSearch("a".repeat(2001));
    const text = (result.content as any)[0].text;
    const parsed = JSON.parse(text);
    expect(parsed.error).toBe("Query is required and must be under 2000 characters");
  });

  it("returns 'Knowledge service unavailable' on Qwen API error", async () => {
    mockQueryQwen.mockRejectedValue(new Error("Qwen API error (500): down"));
    const result = await callSearch("test");
    const text = (result.content as any)[0].text;
    expect(JSON.parse(text).error).toBe("Knowledge service unavailable");
  });

  it("returns 'Search timeout' on timeout", async () => {
    mockQueryQwen.mockRejectedValue(new Error("Search timeout"));
    const result = await callSearch("test");
    const text = (result.content as any)[0].text;
    expect(JSON.parse(text).error).toBe("Search timeout");
  });
});
```

Note: Uses `InMemoryTransport` from MCP SDK for proper tool invocation testing. If `InMemoryTransport` is not available in the installed SDK version, fall back to testing `createMcpServer()` definition only and test the handler logic separately.

- [ ] **Step 2: Run test to verify it fails**

```bash
npx vitest run src/__tests__/mcp.test.ts
```
Expected: FAIL

- [ ] **Step 3: Implement mcp.ts**

```typescript
// src/mcp.ts
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { queryQwen } from "./qwen/client.js";
import { config } from "./config.js";

const MAX_QUERY_LENGTH = 2000;

export function createMcpServer(): McpServer {
  const server = new McpServer({
    name: "mcp-tma-knowledge",
    version: "0.1.0",
  });

  server.tool(
    "search",
    "Search the TMA knowledge base for development guidance, templates, and best practices",
    {
      query: z.string(),
    },
    async ({ query }) => {
      // Manual validation for spec-compliant error messages
      if (!query || query.trim().length === 0 || query.length > MAX_QUERY_LENGTH) {
        return {
          content: [{
            type: "text" as const,
            text: JSON.stringify({ error: "Query is required and must be under 2000 characters" }),
          }],
          isError: true,
        };
      }

      try {
        const result = await queryQwen(query, {
          apiUrl: config.qwenApiUrl,
          timeoutMs: config.qwenTimeoutMs,
        });

        return {
          content: [{
            type: "text" as const,
            text: JSON.stringify(result, null, 2),
          }],
        };
      } catch (err: any) {
        const message = err.message.includes("timeout")
          ? "Search timeout"
          : err.message.includes("Qwen API")
            ? "Knowledge service unavailable"
            : err.message;

        return {
          content: [{
            type: "text" as const,
            text: JSON.stringify({ error: message }),
          }],
          isError: true,
        };
      }
    },
  );

  return server;
}
```

- [ ] **Step 4: Run test to verify it passes**

```bash
npx vitest run src/__tests__/mcp.test.ts
```
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add -A && git commit -m "feat: add MCP server with search tool"
```

---

## Task 4: Express HTTP Server

**Files:**
- Create: `src/server.ts`
- Test: `src/__tests__/server.test.ts`

- [ ] **Step 0: Install supertest**

```bash
npm install -D supertest @types/supertest
```

- [ ] **Step 1: Write failing test**

```typescript
// src/__tests__/server.test.ts
import { describe, it, expect, vi } from "vitest";
import request from "supertest";

vi.mock("../mcp.js", () => ({
  createMcpServer: vi.fn().mockReturnValue({
    connect: vi.fn(),
  }),
}));

import { createApp } from "../server.js";

describe("Express server", () => {
  it("GET /health returns 200 with status ok", async () => {
    const app = createApp();
    const res = await request(app).get("/health");
    expect(res.status).toBe(200);
    expect(res.body.status).toBe("ok");
  });

  it("POST /messages with unknown session returns 400", async () => {
    const app = createApp();
    const res = await request(app)
      .post("/messages?sessionId=nonexistent")
      .send({});
    expect(res.status).toBe(400);
    expect(res.body.error).toBe("Unknown session");
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

```bash
npx vitest run src/__tests__/server.test.ts
```
Expected: FAIL

- [ ] **Step 3: Implement server.ts**

```typescript
// src/server.ts
import express from "express";
import cors from "cors";
import rateLimit from "express-rate-limit";
import { SSEServerTransport } from "@modelcontextprotocol/sdk/server/sse.js";
import { createMcpServer } from "./mcp.js";
import { config } from "./config.js";

export function createApp() {
  const app = express();

  app.use(cors());
  app.use(express.json());

  app.use(rateLimit({
    windowMs: 1000,
    max: config.rateLimitRps,
    standardHeaders: true,
    legacyHeaders: false,
  }));

  app.get("/health", (_req, res) => {
    res.json({ status: "ok" });
  });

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

  app.post("/messages", async (req, res) => {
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

- [ ] **Step 4: Run test to verify it passes**

```bash
npx vitest run src/__tests__/server.test.ts
```
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add -A && git commit -m "feat: add Express HTTP server with SSE, rate limit, health check"
```

---

## Task 5: Entry Point — Wire Everything

**Files:**
- Modify: `src/index.ts`

- [ ] **Step 1: Implement index.ts**

```typescript
// src/index.ts
import { createApp } from "./server.js";
import { config } from "./config.js";

const app = createApp();

app.listen(config.port, () => {
  console.log(`MCP TMA Knowledge Server listening on port ${config.port}`);
});
```

- [ ] **Step 2: Verify build**

```bash
npx tsc --noEmit
```
Expected: no errors

- [ ] **Step 3: Run all tests**

```bash
npx vitest run
```
Expected: all PASS

- [ ] **Step 4: Add/update scripts in package.json**

Ensure scripts are:
```json
{
  "scripts": {
    "build": "tsc",
    "start": "node dist/index.js",
    "dev": "tsx src/index.ts",
    "test": "vitest run"
  }
}
```

- [ ] **Step 5: Verify full build**

```bash
npm run build
```
Expected: compiles without errors

- [ ] **Step 6: Commit**

```bash
git add -A && git commit -m "feat: wire entry point, verify build"
```

---

## Task 6: Knowledge Base — Markdown Files

**Files:**
- Create: `knowledge/guides/getting-started.md`
- Create: `knowledge/guides/webapp-api.md`
- Create: `knowledge/guides/navigation.md`
- Create: `knowledge/guides/theming.md`
- Create: `knowledge/guides/ton-connect.md`
- Create: `knowledge/guides/common-mistakes.md`
- Create: `knowledge/guides/deploy/cloudflare-pages.md`
- Create: `knowledge/guides/deploy/vercel.md`
- Create: `knowledge/guides/deploy/github-pages.md`
- Create: `knowledge/templates/{shop,game,landing,quiz,menu,portfolio}/prompt.md`
- Create: `knowledge/templates/{shop,game,landing,quiz,menu,portfolio}/components.md`
- Create: `knowledge/reference/twa-sdk.md`
- Create: `knowledge/reference/telegram-bot-api.md`

Каждый файл должен содержать реальную, полезную документацию по TMA-разработке. Контент основан на официальной документации Telegram Mini Apps, TWA SDK и best practices.

Гайды (guides/) должны быть практичными: примеры кода, пошаговые инструкции, типичные ошибки.

Templates prompt.md — перенести и дополнить контент из существующих `templates/*/prompt.md`.

Reference — краткий справочник API с сигнатурами и примерами.

- [ ] **Step 1: Create guides**

Создать все файлы в `knowledge/guides/` с реальным содержимым по TMA-разработке.

- [ ] **Step 2: Create template docs**

Создать `knowledge/templates/{type}/prompt.md` и `components.md` для всех 6 типов. Можно использовать контент из существующих `templates/*/prompt.md` как основу.

- [ ] **Step 3: Create reference docs**

Создать `knowledge/reference/twa-sdk.md` и `knowledge/reference/telegram-bot-api.md`.

- [ ] **Step 4: Commit**

```bash
git add -A && git commit -m "feat: add TMA knowledge base"
```

---

## Task 7: MCP Client — npm-пакет (stdio-to-SSE bridge)

**Files:**
- Create: `packages/mcp-tma-client/package.json`
- Create: `packages/mcp-tma-client/tsconfig.json`
- Create: `packages/mcp-tma-client/src/index.ts`

- [ ] **Step 1: Create package.json**

```json
{
  "name": "mcp-tma-client",
  "version": "0.1.0",
  "type": "module",
  "bin": {
    "mcp-tma-client": "./dist/index.js"
  },
  "scripts": {
    "build": "tsc",
    "start": "node dist/index.js"
  },
  "dependencies": {
    "@modelcontextprotocol/sdk": "^1.27.1",
    "zod": "^4.3.0"
  },
  "devDependencies": {
    "typescript": "^5.9.0",
    "@types/node": "^25.0.0"
  }
}
```

- [ ] **Step 2: Create tsconfig.json**

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "NodeNext",
    "moduleResolution": "NodeNext",
    "outDir": "dist",
    "rootDir": "src",
    "strict": true,
    "esModuleInterop": true,
    "declaration": true,
    "sourceMap": true
  },
  "include": ["src"],
  "exclude": ["node_modules", "dist"]
}
```

- [ ] **Step 3: Implement src/index.ts — stdio-to-SSE bridge**

```typescript
#!/usr/bin/env node
// packages/mcp-tma-client/src/index.ts
import { SSEClientTransport } from "@modelcontextprotocol/sdk/client/sse.js";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";

const serverUrl = process.env.MCP_SERVER_URL || "http://localhost:3000/sse";

async function main() {
  // Connect to remote MCP server as client
  const sseTransport = new SSEClientTransport(new URL(serverUrl));
  const client = new Client({ name: "mcp-tma-client", version: "0.1.0" });
  await client.connect(sseTransport);

  // Create local MCP server (stdio) that proxies to remote
  const localServer = new McpServer({
    name: "mcp-tma-client",
    version: "0.1.0",
  });

  // Register the search tool (known schema — matches server's tool)
  localServer.tool(
    "search",
    "Search the TMA knowledge base for development guidance, templates, and best practices",
    { query: z.string() },
    async (args) => {
      const result = await client.callTool({ name: "search", arguments: args });
      return result as any;
    },
  );

  // Connect local server to stdio
  const stdioTransport = new StdioServerTransport();
  await localServer.connect(stdioTransport);
}

main().catch((err) => {
  console.error("mcp-tma-client fatal:", err);
  process.exit(1);
});
```

- [ ] **Step 4: Install deps and build**

```bash
cd packages/mcp-tma-client && npm install && npm run build
```

- [ ] **Step 5: Commit**

```bash
cd ../.. && git add -A && git commit -m "feat: add mcp-tma-client npm package (stdio-to-SSE bridge)"
```

---

## Task 8: Docker Infrastructure

**Files:**
- Create: `Dockerfile`
- Create: `docker-compose.yml`

- [ ] **Step 1: Create Dockerfile**

```dockerfile
FROM node:20-alpine
WORKDIR /app
COPY package*.json ./
RUN npm ci --production
COPY dist/ ./dist/
EXPOSE 3000
CMD ["node", "dist/index.js"]
```

- [ ] **Step 2: Create docker-compose.yml**

```yaml
services:
  mcp-server:
    build:
      context: .
      dockerfile: Dockerfile
    ports:
      - "3000:3000"
    environment:
      - PORT=3000
      - QWEN_API_URL=http://qwen:8080
      - QWEN_TIMEOUT_MS=60000
      - RATE_LIMIT_RPS=10
    restart: unless-stopped
    depends_on:
      qwen:
        condition: service_healthy

  qwen:
    image: qwenlm/qwen3-coder
    volumes:
      - ./knowledge:/data/knowledge
    restart: unless-stopped
    healthcheck:
      test: ["CMD", "curl", "-f", "http://localhost:8080/v1/models"]
      interval: 10s
      timeout: 5s
      retries: 30
      start_period: 120s
```

- [ ] **Step 3: Create .dockerignore**

```
node_modules
src
*.ts
.env
.git
packages
```

- [ ] **Step 4: Verify docker build (without running)**

```bash
npm run build && docker build -t mcp-tma-knowledge .
```

- [ ] **Step 5: Commit**

```bash
git add -A && git commit -m "feat: add Docker infrastructure"
```

---

## Task 9: Final Build + Smoke Test

- [ ] **Step 1: Run full test suite**

```bash
npm test
```
Expected: all PASS

- [ ] **Step 2: Build**

```bash
npm run build
```
Expected: no errors

- [ ] **Step 3: Verify dist output**

```bash
ls dist/
```
Expected: `index.js`, `server.js`, `mcp.js`, `config.js`, `qwen/`

- [ ] **Step 4: Remove old templates directory**

Старые шаблоны (templates/) больше не нужны — контент перенесён в knowledge/.

```bash
rm -rf templates/
```

- [ ] **Step 5: Final commit**

```bash
git add -A && git commit -m "chore: final build verification, cleanup old templates"
```

---

## Subagent Execution Waves

### Wave 1: Foundation
- **Agent A**: Task 1 — Project Restructure

### Wave 2: Core Logic (параллельно, после Wave 1)
- **Agent B**: Task 2 — Qwen Client (prompts, parser, HTTP client + тесты)
- **Agent C**: Task 6 — Knowledge Base (markdown файлы, независимо от кода)

### Wave 3: MCP + HTTP (последовательно, после Wave 2)
- **Agent D**: Task 3 — MCP Server (search tool + тесты)
- затем **Agent E**: Task 4 — Express HTTP Server (+ тесты)
- затем **Agent F**: Task 5 — Entry Point Wiring

### Wave 4: Client + Docker (параллельно, после Wave 3)
- **Agent G**: Task 7 — MCP Client npm-пакет
- **Agent H**: Task 8 — Docker Infrastructure

### Wave 5: Final
- **Agent I**: Task 9 — Final Build + Smoke Test
