// src/qwen/source-guard.ts
import { normalize, relative, resolve } from "node:path";
import type { SearchResult } from "./parser.js";

type SourceEntry = SearchResult["sources"][number];

function coerceSources(sources: ReadonlyArray<SourceEntry | string>): SourceEntry[] {
  return sources.flatMap((entry) => {
    if (typeof entry === "string" && entry.length > 0) {
      return [{ file: entry, section: "Reference" }];
    }
    if (entry && typeof entry === "object" && typeof entry.file === "string") {
      const section = typeof entry.section === "string" ? entry.section : "Reference";
      return [{ file: entry.file, section }];
    }
    return [];
  });
}

export function sanitizeSearchResultSources(
  result: SearchResult,
  knowledgeRootAbs: string,
): SearchResult {
  const root = resolve(knowledgeRootAbs);
  const coerced = coerceSources(result.sources);
  const safe = coerced.filter((s) => {
    if (s.file.length === 0) return false;
    if (s.file.includes("..")) return false;
    const joined = resolve(root, normalize(s.file));
    const rel = relative(root, joined);
    if (rel.startsWith("..") || rel === "..") return false;
    return true;
  });
  return { ...result, sources: safe };
}
