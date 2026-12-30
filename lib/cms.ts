const API = "https://api.coverage.cms.gov/v1/reports";
const SITE = "https://www.cms.gov/medicare-coverage-database/view";
const HOUR = 3_600_000;

export type Policy = {
  id: string;
  title: string;
  level: "national" | "regional final" | "regional proposed";
  contractor: string;
  note: string;
  updated: string;
  effective: string;
  url: string;
};

const REPORTS = {
  national: "national-coverage-ncd",
  "regional final": "local-coverage-final-lcds",
  "regional proposed": "local-coverage-proposed-lcds",
} as const;

let cache: { at: number; policies: Policy[] } | null = null;

async function load(level: Policy["level"]): Promise<Policy[]> {
  const response = await fetch(`${API}/${REPORTS[level]}`, {
    signal: AbortSignal.timeout(20000),
    next: { revalidate: HOUR / 1000 },
  });
  if (!response.ok) throw new Error(`Medicare's coverage database returned ${response.status}`);
  const body = await response.json();
  return (body.data as Record<string, any>[]).map((row) => ({
    id: row.document_display_id,
    title: row.title,
    level,
    contractor: String(row.contractor_name_type ?? "").split(/[\r\n(]/)[0].trim(),
    note: row.note ?? "",
    updated: row.updated_on ?? row.last_updated ?? "",
    effective: row.effective_date ?? "",
    url:
      level === "national"
        ? `${SITE}/ncd.aspx?ncdid=${row.document_id}&ncdver=${row.document_version}`
        : `${SITE}/lcd.aspx?lcdid=${row.document_id}&ver=${row.document_version}`,
  }));
}

export async function findPolicies(terms: string[]): Promise<Policy[]> {
  if (!cache || Date.now() - cache.at > HOUR) {
    const levels = Object.keys(REPORTS) as Policy["level"][];
    cache = { at: Date.now(), policies: (await Promise.all(levels.map(load))).flat() };
  }
  const wanted = terms.map((t) => t.toLowerCase().trim()).filter((t) => t.length > 2);
  const score = (p: Policy) => wanted.filter((t) => p.title.toLowerCase().includes(t)).length;
  return cache.policies
    .filter((p) => !/retired/i.test(p.note) && score(p) > 0)
    .sort((a, b) => score(b) - score(a))
    .slice(0, 12);
}
