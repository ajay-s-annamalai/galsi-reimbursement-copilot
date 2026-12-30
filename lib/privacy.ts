import { FIELD_LABELS, type FactField, type Profile } from "./schemas";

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

const fieldsByPurpose = {
  match: ["what_it_does", "condition", "patient_group", "technology", "care_setting", "clinician_action", "who_uses_it"],
  plan: ["what_it_does", "condition", "patient_group", "clinician_action", "care_setting", "who_uses_it", "fda_status", "evidence_so_far", "what_it_replaces", "single_use_or_reusable", "who_pays"],
  value: ["condition", "patient_group", "care_setting", "what_it_replaces", "who_uses_it", "who_pays"],
} satisfies Record<string, FactField[]>;

export function safeProfile(profile: Profile, purpose: keyof typeof fieldsByPurpose) {
  const hide = redactor(profile);
  const fields = new Set<FactField>(fieldsByPurpose[purpose]);
  return {
    summary: hide(profile.one_line),
    ...(purpose !== "value" ? { fda_product_codes: profile.product_codes } : {}),
    facts: profile.facts.filter((f) =>
      fields.has(f.field) && f.value && f.status !== "missing" && f.status !== "unsure" && f.quote_found !== false
    ).map((f) => ({
      topic: FIELD_LABELS[f.field],
      value: hide(f.value),
      basis: f.status,
      confidence: f.confidence,
    })),
  };
}
