// src/__tests__/server.test.ts
import { describe, it, expect, vi } from "vitest";
import request from "supertest";
import type { Runtime } from "../types.js";

vi.mock("../mcp.js", () => ({
  createMcpServer: vi.fn().mockReturnValue({
    connect: vi.fn(),
  }),
}));

import { createApp } from "../server.js";

const mockRuntime: Runtime = {
  state: { projects: [], pairingTokens: [], deviceCredentials: [], tunnelSessions: [] },
  connectionsBySlug: new Map(),
  pendingResponses: new Map(),
};

describe("Express server", () => {
  it("GET /health returns 200 with status ok", async () => {
    const app = createApp(mockRuntime);
    const res = await request(app).get("/health");
    expect(res.status).toBe(200);
    expect(res.body.status).toBe("ok");
  });

  it("POST /messages with unknown session returns 400", async () => {
    const app = createApp(mockRuntime);
    const res = await request(app)
      .post("/messages?sessionId=nonexistent")
      .send({});
    expect(res.status).toBe(400);
    expect(res.body.error).toBe("Unknown session");
  });
});
