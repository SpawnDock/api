import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { EventEmitter } from "node:events";
import type { ChildProcessWithoutNullStreams } from "node:child_process";

const { mockSpawn } = vi.hoisted(() => ({
  mockSpawn: vi.fn(),
}));

vi.mock("node:child_process", async (importOriginal) => {
  const actual = await importOriginal<typeof import("node:child_process")>();
  return { ...actual, spawn: mockSpawn as typeof actual.spawn };
});

import {
  runQwenSearchInContainer,
  QwenContainerError,
  redactForLogs,
} from "../qwen/container-runner.js";

function makeChild(opts: { code: number | null; stdout?: string; stderr?: string; holdOpen?: boolean }) {
  const stdout = new EventEmitter() as NodeJS.ReadableStream & EventEmitter;
  const stderr = new EventEmitter() as NodeJS.ReadableStream & EventEmitter;
  const child = new EventEmitter() as ChildProcessWithoutNullStreams;
  child.stdout = stdout as never;
  child.stderr = stderr as never;
  child.kill = vi.fn();

  queueMicrotask(() => {
    if (opts.stdout) stdout.emit("data", Buffer.from(opts.stdout));
    if (opts.stderr) stderr.emit("data", Buffer.from(opts.stderr));
    if (!opts.holdOpen) child.emit("exit", opts.code);
  });

  return child;
}

const baseParams = {
  image: "img",
  runtime: "docker" as const,
  hostKnowledgePath: "/kb",
  containerCorpusPath: "/corpus",
  prompt: "q",
  timeoutMs: 10_000,
  maxStdoutBytes: 100_000,
  maxStderrBytes: 10_000,
};

describe("runQwenSearchInContainer", () => {
  beforeEach(() => {
    mockSpawn.mockReset();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("invokes docker with a read-only bind mount for the corpus", async () => {
    mockSpawn.mockImplementation((_cmd, args) => {
      const argv = args as string[];
      const vIndex = argv.indexOf("-v");
      expect(vIndex).toBeGreaterThan(-1);
      expect(argv[vIndex + 1]).toMatch(/:ro$/);
      expect(argv[vIndex + 1]).toContain("/corpus");
      return makeChild({
        code: 0,
        stdout: "[{\"type\":\"result\",\"result\":\"{\\\"answer\\\":\\\"ok\\\",\\\"sources\\\":[]}\"}]",
      }) as never;
    });

    await runQwenSearchInContainer({
      image: "spawndock/qwen-search:local",
      runtime: "docker",
      hostKnowledgePath: "/host/knowledge",
      containerCorpusPath: "/corpus",
      prompt: "test prompt",
      timeoutMs: 5000,
      maxStdoutBytes: 100_000,
      maxStderrBytes: 10_000,
    });

    expect(mockSpawn).toHaveBeenCalledWith(
      "docker",
      expect.arrayContaining([
        "run",
        "--rm",
        "-v",
        expect.stringMatching(/\/host\/knowledge:\/corpus:ro$/),
        "spawndock/qwen-search:local",
        "--term",
        "test prompt",
        "--output-format",
        "json",
      ]),
      expect.objectContaining({ stdio: ["ignore", "pipe", "pipe"] }),
    );
  });

  it("rejects with QwenContainerError on non-zero exit", async () => {
    mockSpawn.mockImplementation(() =>
      makeChild({ code: 1, stderr: "something failed" }) as never,
    );

    await expect(runQwenSearchInContainer(baseParams, "corr-nonzero")).rejects.toMatchObject({
      name: "QwenContainerError",
      correlationId: "corr-nonzero",
      message: expect.stringContaining("failed"),
    });
  });

  it("rejects with QwenContainerError on timeout", async () => {
    vi.useFakeTimers();
    mockSpawn.mockImplementation(() => makeChild({ code: 0, holdOpen: true }) as never);

    const pending = runQwenSearchInContainer(
      { ...baseParams, timeoutMs: 100 },
      "corr-timeout",
    );
    const assertion = expect(pending).rejects.toMatchObject({
      name: "QwenContainerError",
      correlationId: "corr-timeout",
      message: "Search timeout",
    });
    await vi.advanceTimersByTimeAsync(200);
    await assertion;
  });

  it("rejects when stdout exceeds max bytes", async () => {
    const big = "x".repeat(500);
    mockSpawn.mockImplementation(() =>
      makeChild({ code: 0, stdout: big }) as never,
    );

    await expect(
      runQwenSearchInContainer({ ...baseParams, maxStdoutBytes: 10 }, "corr-bigout"),
    ).rejects.toMatchObject({
      name: "QwenContainerError",
      message: expect.stringContaining("stdout exceeded"),
    });
  });
});

describe("redactForLogs", () => {
  it("masks bearer tokens and common secret env patterns", () => {
    const raw = "Bearer sk-12345678901234567890 OPENROUTER_KEY=secret HF_TOKEN=abc";
    const out = redactForLogs(raw);
    expect(out).not.toContain("secret");
    expect(out).not.toContain("sk-12345678901234567890");
    expect(out).toContain("[REDACTED]");
  });
});
