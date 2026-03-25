/**
 * Rank local markdown corpus for public search.
 * Primary: MiniSearch (BM25-style full-text, per-heading chunks).
 * Fallback: legacy token heuristic (Unicode), same as src/local-search.ts.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { extname, join, relative } from "node:path";
import MiniSearch from "minisearch";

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

/** @type {Map<string, { mtime: number, mini: import('minisearch').default, docs: Map<number, { file: string, section: string, content: string }> }>} */
const indexCache = new Map();

function unicodeTokenize(text) {
  return text
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((t) => t.length > 0);
}

function tokenizeQuery(query) {
  return unicodeTokenize(query).filter((token) => token.length >= MIN_TOKEN_LENGTH && !STOP_WORDS.has(token));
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

function snippetFromContent(content, query) {
  const terms = tokenizeQuery(query);
  if (terms.length === 0) {
    const fb = unicodeTokenize(query).filter((t) => t.length >= 1);
    for (const t of fb) {
      const i = content.toLowerCase().indexOf(t);
      if (i !== -1) {
        return extractSnippet(content, i);
      }
    }
    return extractSnippet(content, 0);
  }
  const lower = content.toLowerCase();
  let best = -1;
  for (const t of terms) {
    const i = lower.indexOf(t);
    if (i !== -1 && (best === -1 || i < best)) {
      best = i;
    }
  }
  if (best === -1) {
    best = 0;
  }
  return extractSnippet(content, best);
}

function rankDocumentsLegacy(query, documents) {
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

export function corpusMaxMtime(rootDir) {
  let max = 0;
  try {
    for (const p of walkKnowledgeTree(rootDir)) {
      try {
        const t = statSync(p).mtimeMs;
        if (t > max) {
          max = t;
        }
      } catch {
        /* skip */
      }
    }
  } catch {
    return 0;
  }
  return max;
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
 * Split a markdown file into heading-scoped sections for finer retrieval.
 * @param {string} relPath
 * @param {string} content
 */
export function splitIntoSections(relPath, content) {
  const lines = content.split(/\r?\n/);
  /** @type {{ file: string, section: string, content: string }[]} */
  const out = [];
  let sectionTitle = "Overview";
  /** @type {string[]} */
  let buf = [];
  const flush = () => {
    const text = buf.join("\n").trim();
    if (text.length > 0) {
      out.push({ file: relPath, section: sectionTitle, content: text });
    }
    buf = [];
  };
  for (const line of lines) {
    const m = /^#{1,6}\s+(.+)$/.exec(line);
    if (m) {
      flush();
      sectionTitle = m[1].trim();
      continue;
    }
    buf.push(line);
  }
  flush();
  return out;
}

function buildSectionRows(documents) {
  /** @type {{ id: number, file: string, section: string, content: string }[]} */
  const rows = [];
  let id = 0;
  for (const doc of documents) {
    for (const sec of splitIntoSections(doc.file, doc.content)) {
      rows.push({ id: id++, file: sec.file, section: sec.section, content: sec.content });
    }
  }
  return rows;
}

function getOrBuildMiniIndex(rootDir) {
  const mtime = corpusMaxMtime(rootDir);
  const cached = indexCache.get(rootDir);
  if (mtime > 0 && cached && cached.mtime === mtime) {
    return cached;
  }

  const documents = loadKnowledgeDocuments(rootDir);
  const rows = buildSectionRows(documents);
  /** @type {Map<number, { file: string, section: string, content: string }>} */
  const docs = new Map();
  for (const r of rows) {
    docs.set(r.id, { file: r.file, section: r.section, content: r.content });
  }

  const mini = new MiniSearch({
    fields: ["content", "section", "file"],
    storeFields: ["file", "section", "content"],
    idField: "id",
    tokenize: (string) => unicodeTokenize(string).filter((t) => t.length >= 1),
  });

  mini.addAll(rows);

  const entry = { mtime, mini, docs };
  if (mtime > 0) {
    indexCache.set(rootDir, entry);
  }
  return entry;
}

function rankMiniSearch(query, rootDir) {
  const { mini, docs } = getOrBuildMiniIndex(rootDir);
  if (docs.size === 0) {
    return [];
  }
  const hits = mini.search(query, {
    prefix: true,
    fuzzy: 0.12,
    boost: { section: 2.2, file: 1.65, content: 1 },
  });

  /** @type {{ file: string, section: string, snippet: string }[]} */
  const out = [];
  for (const h of hits.slice(0, MAX_RESULTS)) {
    const stored = docs.get(h.id);
    if (!stored) {
      continue;
    }
    out.push({
      file: stored.file,
      section: stored.section,
      snippet: snippetFromContent(stored.content, query),
    });
  }
  return out;
}

function mapLegacySlice(ranked) {
  return ranked.slice(0, MAX_RESULTS).map((d) => ({
    file: d.file,
    section: d.section,
    snippet: d.snippet,
  }));
}

/**
 * @param {string} query
 * @param {string} rootDir
 * @returns {ReadonlyArray<{ file: string, section: string, snippet: string }>}
 */
export function rankKnowledgeForQuery(query, rootDir) {
  const mode = (process.env.SEARCH_RANKER || "minisearch").toLowerCase();
  const documents = loadKnowledgeDocuments(rootDir);

  if (mode === "legacy") {
    const ranked = rankDocumentsLegacy(query, documents);
    return mapLegacySlice(ranked);
  }

  const miniHits = rankMiniSearch(query, rootDir);
  if (miniHits.length > 0) {
    return miniHits;
  }

  const ranked = rankDocumentsLegacy(query, documents);
  return mapLegacySlice(ranked);
}
