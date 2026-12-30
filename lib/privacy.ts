import { FIELD_LABELS, type Profile } from "./schemas";

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const SUFFIX = /[,\s]+(inc|llc|ltd|corp|corporation|co|company|gmbh|limited)\.?$/i;

export function redactor(profile: Pick<Profile, "company_name" | "product_name">) {
  const names: [string, string][] = [];
  for (const [name, label] of [
    [profile.company_name, "the company"],
    [profile.product_name, "the product"],
  ]) {
    const full = name.replace(/[®™©]/g, "").trim();
    const short = full.replace(SUFFIX, "").trim();
    for (const n of new Set([full, short])) if (n.length > 2) names.push([n, label]);
  }
  names.sort((a, b) => b[0].length - a[0].length);
  return (text: string) =>
    names.reduce(
      (out, [name, label]) =>
        out.replace(new RegExp(`(?<![A-Za-z0-9])${escape(name)}[®™©]?(?![A-Za-z0-9])`, "gi"), label),
      text.replace(/[®™©]/g, ""),
    );
}

export function safeProfile(profile: Profile) {
  const hide = redactor(profile);
  return {
    summary: hide(profile.one_line),
    fda_product_codes: profile.product_codes,
    facts: profile.facts.map((f) => ({
      topic: FIELD_LABELS[f.field],
      value:
        f.status === "unsure"
          ? "The founder is not sure"
          : f.status === "missing" || !f.value || f.quote_found === false
            ? "Not known"
            : hide(f.value),
      basis: f.quote_found === false ? "missing" : f.status,
      confidence: f.confidence,
    })),
  };
}
