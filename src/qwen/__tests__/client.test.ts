import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

// Mock config before importing client
vi.mock("../../config.js", () => ({
  config: {
    hfToken: "",
    qwenModel: "qwen3-coder",
  },
}));

import { queryQwen } from "../client.js";
import { config } from "../../config.js";

const MOCK_RESPONSE = {
  choices: [{ message: { content: '{"answer":"test answer","sources":[]}' } }],
};

describe("queryQwen", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn());
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("sends request without Authorization header when hfToken is empty", async () => {
    (config as any).hfToken = "";
    (fetch as any).mockResolvedValue({
      ok: true,
      json: () => Promise.resolve(MOCK_RESPONSE),
    });

    await queryQwen("test", { apiUrl: "http://localhost:8080", timeoutMs: 5000 });

    const callHeaders = (fetch as any).mock.calls[0][1].headers;
    expect(callHeaders).not.toHaveProperty("Authorization");
    expect(callHeaders["Content-Type"]).toBe("application/json");
  });

  it("sends Authorization header when hfToken is set", async () => {
    (config as any).hfToken = "hf_test_token";
    (fetch as any).mockResolvedValue({
      ok: true,
      json: () => Promise.resolve(MOCK_RESPONSE),
    });

    await queryQwen("test", { apiUrl: "https://api.hf.co", timeoutMs: 5000 });

    const callHeaders = (fetch as any).mock.calls[0][1].headers;
    expect(callHeaders["Authorization"]).toBe("Bearer hf_test_token");
  });

  it("uses qwenModel from config in request body", async () => {
    (config as any).qwenModel = "Qwen/Qwen3-Coder";
    (fetch as any).mockResolvedValue({
      ok: true,
      json: () => Promise.resolve(MOCK_RESPONSE),
    });

    await queryQwen("test", { apiUrl: "http://localhost:8080", timeoutMs: 5000 });

    const body = JSON.parse((fetch as any).mock.calls[0][1].body);
    expect(body.model).toBe("Qwen/Qwen3-Coder");
  });

  it("preformattedPrompt sends a single user message (no duplicate system prompt)", async () => {
    (fetch as any).mockResolvedValue({
      ok: true,
      json: () => Promise.resolve(MOCK_RESPONSE),
    });

    await queryQwen("full prompt body", {
      apiUrl: "http://localhost:8080",
      timeoutMs: 5000,
      preformattedPrompt: true,
    });

    const body = JSON.parse((fetch as any).mock.calls[0][1].body);
    expect(body.messages).toEqual([{ role: "user", content: "full prompt body" }]);
  });

  it("throws on non-ok response", async () => {
    (fetch as any).mockResolvedValue({
      ok: false,
      status: 401,
      text: () => Promise.resolve("Unauthorized"),
    });

    await expect(
      queryQwen("test", { apiUrl: "http://localhost:8080", timeoutMs: 5000 })
    ).rejects.toThrow("Qwen API error (401): Unauthorized");
  });
});
