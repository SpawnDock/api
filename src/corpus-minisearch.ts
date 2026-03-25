/**
 * MiniSearch (BM25) ranking over Markdown sections — same strategy as docker/search/knowledge-rank.mjs.
 */
import MiniSearch from "minisearch";

export interface CorpusDocument {
  file: string;
  content: string;
}

export interface RankedCorpusChunk {
  file: string;
  score: number;
  section: string;
  snippet: string;
}

const MAX_RESULTS = 5;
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

function unicodeTokenize(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((t) => t.length > 0);
}

/** Exported for tests and snippet logic aligned with legacy ranker. */
export function tokenizeRankTerms(query: string): string[] {
  return unicodeTokenize(query).filter(
    (token) => token.length >= MIN_TOKEN_LENGTH && !STOP_WORDS.has(token),
  );
}

export function splitIntoSections(
  relPath: string,
  content: string,
): ReadonlyArray<{ file: string; section: string; content: string }> {
  const lines = content.split(/\r?\n/);
  const out: { file: string; section: string; content: string }[] = [];
  let sectionTitle = "Overview";
  const buf: string[] = [];
  const flush = () => {
    const text = buf.join("\n").trim();
    if (text.length > 0) {
      out.push({ file: relPath, section: sectionTitle, content: text });
    }
    buf.length = 0;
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

function snippetFromContent(content: string, query: string): string {
  const terms = tokenizeRankTerms(query);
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
  const idx = best === -1 ? 0 : best;
  return extractSnippet(content, idx);
}

/**
 * Rank corpus slices with MiniSearch (per-heading chunks). Rebuilds index each call — fine for MCP corpus sizes.
 */
export function rankCorpusWithMiniSearch(
  query: string,
  documents: ReadonlyArray<CorpusDocument>,
): ReadonlyArray<RankedCorpusChunk> {
  const rows: { id: number; file: string; section: string; content: string }[] = [];
  let id = 0;
  for (const doc of documents) {
    for (const sec of splitIntoSections(doc.file, doc.content)) {
      rows.push({ id: id++, file: sec.file, section: sec.section, content: sec.content });
    }
  }
  if (rows.length === 0) {
    return [];
  }

  const mini = new MiniSearch({
    fields: ["content", "section", "file"],
    storeFields: ["file", "section", "content"],
    idField: "id",
    tokenize: (string) => unicodeTokenize(string).filter((t) => t.length >= 1),
  });
  mini.addAll(rows);

  const hits = mini.search(query, {
    prefix: true,
    fuzzy: 0.12,
    boost: { section: 2.2, file: 1.65, content: 1 },
  });

  const byId = new Map(rows.map((r) => [r.id, r]));
  const out: RankedCorpusChunk[] = [];
  for (const h of hits.slice(0, MAX_RESULTS)) {
    const hid = h.id as number;
    const stored = byId.get(hid);
    if (!stored) {
      continue;
    }
    out.push({
      file: stored.file,
      score: h.score,
      section: stored.section,
      snippet: snippetFromContent(stored.content, query),
    });
  }
  return out;
}
