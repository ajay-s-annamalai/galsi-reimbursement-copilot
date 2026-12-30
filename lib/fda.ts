import type { FdaRecord } from "./schemas";

const BASE = "https://api.fda.gov/device";
const DAY = 86_400_000;
const publicLookups = new Map<string, {
  expires: number;
  result: Promise<Record<string, any>[]>;
}>();

export class FdaUnavailable extends Error {}

export function normalizeNumber(input: string): string | null {
  const clean = input.toUpperCase().replace(/[^A-Z0-9]/g, "");
  return /^(K\d{6}|DEN\d{6})$/.test(clean) ? clean : null;
}

export function summaryUrl(id: string): string {
  const root = "https://www.accessdata.fda.gov/cdrh_docs";
  if (id.startsWith("DEN")) return `${root}/reviews/${id}.pdf`;
  const year = Number(id.slice(1, 3));
  const folder = year >= 76 ? "pdf" : year < 2 ? "pdf" : `pdf${year}`;
  return `${root}/${folder}/${id}.pdf`;
}

function recordUrl(id: string): string {
  const cdrh = "https://www.accessdata.fda.gov/scripts/cdrh/cfdocs";
  return id.startsWith("DEN")
    ? `${cdrh}/cfpmn/denovo.cfm?id=${id}`
    : `${cdrh}/cfpmn/pmn.cfm?ID=${id}`;
}

async function query(path: string, search: string, limit: number, sort?: string, cachePublic = false) {
  const params = new URLSearchParams({ search, limit: String(limit) });
  if (sort) params.set("sort", sort);
  let response: Response;
  try {
    response = await fetch(`${BASE}/${path}.json?${params}`, {
      signal: AbortSignal.timeout(15000),
      ...(cachePublic ? { next: { revalidate: DAY / 1000 } } : { cache: "no-store" }),
    });
  } catch {
    throw new FdaUnavailable("FDA's database did not respond. Try again in a moment.");
  }
  if (response.status === 404) return [];
  if (!response.ok) {
    throw new FdaUnavailable(`FDA's database returned an error (${response.status}). Try again.`);
  }
  const body = await response.json();
  return (body.results ?? []) as Record<string, any>[];
}

function publicLookup(path: string, search: string, limit: number, sort?: string) {
  const key = JSON.stringify([path, search, limit, sort]);
  const cached = publicLookups.get(key);
  if (cached && cached.expires > Date.now()) return cached.result;
  publicLookups.delete(key);
  const result = query(path, search, limit, sort, true).catch((error) => {
    if (publicLookups.get(key)?.result === result) publicLookups.delete(key);
    throw error;
  });
  publicLookups.set(key, { expires: Date.now() + DAY, result });
  if (publicLookups.size > 256) publicLookups.delete(publicLookups.keys().next().value!);
  return result;
}

function toRecord(r: Record<string, any>): FdaRecord {
  return {
    k_number: r.k_number,
    device_name: r.device_name ?? "",
    applicant: r.applicant ?? "",
    decision_date: r.decision_date ?? "",
    product_code: r.product_code ?? "",
    product_code_name: r.openfda?.device_name ?? "",
    device_class: r.openfda?.device_class ?? "",
    regulation_number: r.openfda?.regulation_number ?? "",
    decision: r.decision_description ?? "",
    has_summary: r.statement_or_summary === "Summary" || String(r.k_number).startsWith("DEN"),
    summary_url: summaryUrl(r.k_number),
    record_url: recordUrl(r.k_number),
  };
}

const words = (text: string) =>
  (text.toLowerCase().match(/[a-z0-9]+/g) ?? []).filter((w) => w.length > 2).slice(0, 5);

const allOf = (field: string, terms: string[]) => terms.map((t) => `${field}:${t}`).join(" AND ");

export async function lookup(id: string): Promise<FdaRecord | null> {
  const number = normalizeNumber(id);
  if (!number) return null;
  const rows = await publicLookup("510k", `k_number:"${number}"`, 1);
  return rows[0] ? toRecord(rows[0]) : null;
}

export async function byProductCode(code: string): Promise<FdaRecord[]> {
  if (!/^[A-Za-z]{3}$/.test(code)) return [];
  const rows = await publicLookup(
    "510k",
    `product_code:"${code.toUpperCase()}"`,
    8,
    "decision_date:desc",
  );
  return rows.map(toRecord);
}

export async function byWords(text: string): Promise<FdaRecord[]> {
  const terms = words(text);
  if (!terms.length) return [];
  const rows = await query(
    "510k",
    `(${allOf("device_name", terms)}) OR (${allOf("openfda.device_name", terms)})`,
    8,
    "decision_date:desc",
  );
  return rows.map(toRecord);
}

export async function productCodes(text: string) {
  const terms = words(text);
  if (!terms.length) return [];
  const rows = await query(
    "classification",
    `(${allOf("device_name", terms)}) OR (${allOf("definition", terms)})`,
    6,
  );
  return rows.map((r) => ({
    product_code: r.product_code as string,
    name: r.device_name as string,
    device_class: r.device_class as string,
    regulation_number: r.regulation_number as string,
    definition: String(r.definition ?? "").slice(0, 150),
  }));
}
