import { extractText, getDocumentProxy } from "unpdf";

export async function pageTexts(bytes: Uint8Array): Promise<string[]> {
  const pdf = await getDocumentProxy(bytes);
  const { text } = await extractText(pdf, { mergePages: false });
  return text;
}

const squash = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

export function findQuote(pages: string[], quote: string, claimed: number): number | null {
  const needle = squash(quote);
  if (needle.length < 8) return null;
  const flat = pages.map(squash);
  if (flat[claimed - 1]?.includes(needle)) return claimed;
  const index = flat.findIndex((p) => p.includes(needle));
  return index === -1 ? null : index + 1;
}
