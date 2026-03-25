/**
 * Rank local markdown corpus for public search (mirrors src/local-search.ts logic).
 * Uses Unicode-aware tokenization so Cyrillic queries match the corpus.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { extname, join, relative } from "node:path";

const MAX_RESULTS = 5;
const MAX_KNOWLEDGE_FILE_BYTES = 2 * 1024 * 1024;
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

function tokenizeQuery(query) {
  return query
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((token) => token.length >= MIN_TOKEN_LENGTH && !STOP_WORDS.has(token));
}

function countOccurrences(content, token) {
  let count = 0;
  let index = content.indexOf(token);
  while (index !== -1) {
    count += 1;
    index = content.indexOf(token, index + token.length);
  }
  return count;
}

function resolveSection(content, matchIndex) {
  const lines = content.split("\n");
  let offset = 0;
  let section = "Overview";
  for (const line of lines) {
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

function extractSnippet(content, matchIndex) {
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

function rankDocuments(query, documents) {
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
      };
    })
    .filter((d) => d !== null)
    .sort((left, right) => right.score - left.score || left.file.localeCompare(right.file));
}

function walkKnowledgeTree(dir) {
  const entries = readdirSync(dir, { withFileTypes: true });
  const files = [];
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

function loadKnowledgeDocuments(dir) {
  let paths;
  try {
    paths = walkKnowledgeTree(dir);
  } catch {
    return [];
  }
  return paths.flatMap((filePath) => {
    try {
      return [
        {
          file: relative(dir, filePath).replaceAll("\\", "/"),
          content: readFileSync(filePath, "utf8"),
        },
      ];
    } catch {
      return [];
    }
  });
}

/**
 * @param {string} query
 * @param {string} rootDir
 * @returns {ReadonlyArray<{ file: string, section: string, snippet: string }>}
 */
export function rankKnowledgeForQuery(query, rootDir) {
  const documents = loadKnowledgeDocuments(rootDir);
  const ranked = rankDocuments(query, documents);
  return ranked.slice(0, MAX_RESULTS).map((d) => ({
    file: d.file,
    section: d.section,
    snippet: d.snippet,
  }));
}
