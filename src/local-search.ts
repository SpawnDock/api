import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, extname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { rankCorpusWithMiniSearch } from "./corpus-minisearch.js";
import type { SearchResult } from "./qwen/parser.js";

interface KnowledgeDocument {
  file: string;
  content: string;
}

interface RankedDocument {
  file: string;
  score: number;
  section: string;
  snippet: string;
}

export const KNOWLEDGE_ROOT_DIR = resolve(dirname(fileURLToPath(import.meta.url)), "../knowledge");

const KNOWLEDGE_DIR = KNOWLEDGE_ROOT_DIR;
const MAX_RESULTS = 5;
const MAX_KNOWLEDGE_FILE_BYTES = 2 * 1024 * 1024;

export function getKnowledgeRootDir(): string {
  return KNOWLEDGE_ROOT_DIR;
}

/** Lists `.md` files under `rootDir` (for tests and diagnostics); skips symlinks and oversized files. */
export function listKnowledgeMarkdownRelPaths(rootDir: string): string[] {
  try {
    return walkKnowledgeTree(rootDir).map((p) => relative(rootDir, p).replaceAll("\\", "/"));
  } catch {
    return [];
  }
}
const MIN_TOKEN_LENGTH = 2;
const STOP_WORDS = new Set([
  "a",
  "an",
  "and",
  "are",
  "for",
  "how",
  "is",
  "into",
  "that",
  "the",
  "this",
  "what",
  "with",
]);

export function searchLocalKnowledge(
  query: string,
  documents = loadKnowledgeDocuments(),
): SearchResult {
  const rankedDocuments = rankDocuments(query, documents).slice(0, MAX_RESULTS);

  if (rankedDocuments.length === 0) {
    return {
      answer: "No direct local knowledge base matches were found for this query.",
      sources: [],
    };
  }

  const lines = rankedDocuments.map((document) =>
    `- ${document.file} (${document.section}): ${document.snippet}`,
  );

  return {
    answer: `Local knowledge base fallback results:\n${lines.join("\n")}`,
    sources: rankedDocuments.map((document) => ({
      file: document.file,
      section: document.section,
    })),
  };
}

export function searchLocalKnowledgeContext(
  query: string,
  documents = loadKnowledgeDocuments(),
): ReadonlyArray<RankedDocument> {
  return rankDocuments(query, documents).slice(0, MAX_RESULTS);
}

export function rankDocuments(
  query: string,
  documents: ReadonlyArray<KnowledgeDocument>,
): ReadonlyArray<RankedDocument> {
  const mode = (process.env.SEARCH_RANKER || "minisearch").toLowerCase();
  if (mode === "legacy") {
    return rankDocumentsLegacy(query, documents);
  }
  const mini = rankCorpusWithMiniSearch(query, documents);
  if (mini.length > 0) {
    return mini;
  }
  return rankDocumentsLegacy(query, documents);
}

function rankDocumentsLegacy(
  query: string,
  documents: ReadonlyArray<KnowledgeDocument>,
): ReadonlyArray<RankedDocument> {
  const tokens = tokenizeQuery(query);

  if (tokens.length === 0) {
    return [];
  }

  return documents
    .map((document) => {
      const lowerContent = document.content.toLowerCase();
      const lowerFile = document.file.toLowerCase();

      let score = 0;
      let firstMatchIndex = Number.POSITIVE_INFINITY;

      for (const token of tokens) {
        const fileMatches = countOccurrences(lowerFile, token);
        const contentMatches = countOccurrences(lowerContent, token);
        const matchIndex = lowerContent.indexOf(token);

        score += fileMatches * 10 + contentMatches;

        if (matchIndex !== -1 && matchIndex < firstMatchIndex) {
          firstMatchIndex = matchIndex;
        }
      }

      if (score === 0) {
        return null;
      }

      const resolvedMatchIndex = Number.isFinite(firstMatchIndex) ? firstMatchIndex : 0;

      return {
        file: document.file,
        score,
        section: resolveSection(document.content, resolvedMatchIndex),
        snippet: extractSnippet(document.content, resolvedMatchIndex),
      } satisfies RankedDocument;
    })
    .filter((document): document is RankedDocument => document !== null)
    .sort((left, right) => right.score - left.score || left.file.localeCompare(right.file));
}

export function tokenizeQuery(query: string): ReadonlyArray<string> {
  return query
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((token) => token.length >= MIN_TOKEN_LENGTH && !STOP_WORDS.has(token));
}

/** Loads `.md` documents from `rootDir` (same rules as the default corpus: symlinks skipped, size cap). */
export function loadKnowledgeDocumentsFromDir(rootDir: string): ReadonlyArray<KnowledgeDocument> {
  return loadKnowledgeDocuments(rootDir);
}

function loadKnowledgeDocuments(dir = KNOWLEDGE_DIR): ReadonlyArray<KnowledgeDocument> {
  let paths: ReadonlyArray<string>;
  try {
    paths = walkKnowledgeTree(dir);
  } catch {
    return [];
  }

  return paths.flatMap((filePath) => {
    try {
      return [{
        file: relative(dir, filePath).replaceAll("\\", "/"),
        content: readFileSync(filePath, "utf8"),
      }];
    } catch {
      return [];
    }
  });
}

function walkKnowledgeTree(dir: string): ReadonlyArray<string> {
  const entries = readdirSync(dir, { withFileTypes: true });
  const files: string[] = [];

  for (const entry of entries) {
    const fullPath = join(dir, entry.name);

    if (entry.isSymbolicLink()) {
      continue;
    }

    if (entry.isDirectory()) {
      files.push(...walkKnowledgeTree(fullPath));
      continue;
    }

    if (entry.isFile() && extname(entry.name) === ".md") {
      let size = 0;
      try {
        size = statSync(fullPath).size;
      } catch {
        continue;
      }
      if (size > MAX_KNOWLEDGE_FILE_BYTES) {
        continue;
      }
      files.push(fullPath);
    }
  }

  return files;
}

function resolveSection(content: string, matchIndex: number): string {
  const lines = content.split("\n");
  let offset = 0;
  let section = "Overview";

  for (const line of lines) {
    const lineStart = offset;
    const lineEnd = offset + line.length;

    if (/^#{1,6}\s+.+$/.test(line)) {
      section = line.replace(/^#{1,6}\s+/, "").trim();
    }

    if (matchIndex <= lineEnd) {
      return section;
    }

    offset = lineEnd + 1;
  }

  return section;
}

function extractSnippet(content: string, matchIndex: number): string {
  const windowStart = Math.max(0, matchIndex - 120);
  const windowEnd = Math.min(content.length, matchIndex + 220);
  const rawSnippet = content
    .slice(windowStart, windowEnd)
    .replace(/\s+/g, " ")
    .trim();

  if (rawSnippet.length <= 220) {
    return rawSnippet;
  }

  return `${rawSnippet.slice(0, 217)}...`;
}

function countOccurrences(content: string, token: string): number {
  let count = 0;
  let index = content.indexOf(token);

  while (index !== -1) {
    count += 1;
    index = content.indexOf(token, index + token.length);
  }

  return count;
}
