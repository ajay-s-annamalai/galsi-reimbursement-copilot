import { pageTexts } from "./pdf";
import type { FetchedPage } from "./runner";

const MAX_PAGES = 60;
const CHUNK = 500;
const DAY = 86_400_000;
const cache = new Map<string, { text: string; expires: number }>();

export const cleanUrl = (u: string) =>
  u.trim().replace(/^https?:\/\/(www\.)?/i, "").replace(/^([^/?#]+)/, (host) => host.toLowerCase())
    .replace(/#.*$/, "").replace(/\/$/, "");

/** Keeps pages an agent opened, so the Checker can test claims without downloading them again. */
export async function rememberPages(pages: FetchedPage[]) {
  for (const page of pages) {
    try {
      const text =
        page.kind === "pdf"
          ? (await pageTexts(new Uint8Array(Buffer.from(page.data, "base64")))).join("\n")
          : page.data;
      if (!text.trim()) continue;
      cache.delete(cleanUrl(page.url));
      cache.set(cleanUrl(page.url), { text, expires: Date.now() + DAY });
    } catch {
      continue;
    }
  }
  while (cache.size > MAX_PAGES) cache.delete(cache.keys().next().value!);
}

const terms = (s: string) => new Set(s.toLowerCase().replace(/(\d),(?=\d)/g, "$1").match(/[a-z]{4,}|[a-z]?\d[\d.]*/g) ?? []);

/** The few passages of a remembered page that share the most words and numbers with a claim. */
export function passagesFor(url: string, claim: string, count = 3): string[] {
  const key = cleanUrl(url);
  const entry = cache.get(key);
  if (!entry) return [];
  if (entry.expires <= Date.now()) {
    cache.delete(key);
    return [];
  }
  return pickPassages(entry.text, claim, count);
}

export function pickPassages(source: string, claim: string, count: number): string[] {
  const text = source.replace(/\s+/g, " ");
  if (!text) return [];
  const wanted = terms(claim);
  const chunks: { at: number; text: string; score: number }[] = [];
  for (let at = 0; at < text.length; at += CHUNK) {
    // Overlap a little so a sentence on a boundary stays whole in one passage.
    const piece = text.slice(Math.max(0, at - 100), at + CHUNK);
    let score = 0;
    for (const t of terms(piece)) if (wanted.has(t)) score += /\d/.test(t) ? 3 : 1;
    if (score) chunks.push({ at, text: piece, score });
  }
  return chunks
    .sort((a, b) => b.score - a.score)
    .slice(0, count)
    .sort((a, b) => a.at - b.at)
    .map((c) => c.text);
}
