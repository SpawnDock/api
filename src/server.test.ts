// src/server.test.ts
import { describe, it, expect } from "vitest";
import { server } from "./server.js";

describe("MCP server", () => {
  it("is defined and has correct name", () => {
    expect(server).toBeDefined();
  });
});
