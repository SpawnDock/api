import { describe, expect, it } from "vitest";
import { shouldForwardTunnelResponseHeader } from "../tunnel.js";

describe("shouldForwardTunnelResponseHeader", () => {
  it("strips content-encoding because tunnel bodies arrive already decoded", () => {
    expect(shouldForwardTunnelResponseHeader("content-encoding")).toBe(false);
    expect(shouldForwardTunnelResponseHeader("Content-Encoding")).toBe(false);
  });

  it("continues forwarding ordinary content metadata", () => {
    expect(shouldForwardTunnelResponseHeader("content-type")).toBe(true);
    expect(shouldForwardTunnelResponseHeader("cache-control")).toBe(true);
  });
});
