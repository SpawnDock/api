export interface SearchResult {
  answer: string;
  sources: { file: string; section: string }[];
}

export function parseQwenResponse(raw: string): SearchResult {
  try {
    const parsed = JSON.parse(raw);
    return {
      answer: typeof parsed.answer === "string" ? parsed.answer : raw,
      sources: Array.isArray(parsed.sources) ? parsed.sources : [],
    };
  } catch {
    return { answer: raw, sources: [] };
  }
}
