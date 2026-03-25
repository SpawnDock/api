import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));

/** Offline check: OpenAPI file matches PRD paths (no network). */
describe("knowledge OpenAPI contract", () => {
  it("contains v1 health and search paths", () => {
    const p = resolve(__dirname, "../../openapi/knowledge-v1.yaml");
    const yaml = readFileSync(p, "utf8");
    expect(yaml).toContain("/v1/health");
    expect(yaml).toContain("/v1/search");
    expect(yaml).toContain("servers:");
    expect(yaml).toContain("/knowledge/api");
    expect(yaml).not.toContain("locale");
  });
});
