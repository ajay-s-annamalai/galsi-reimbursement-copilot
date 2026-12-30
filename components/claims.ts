import type { Check, Plan, Value, Verdict } from "@/lib/schemas";
import { FIELD_LABELS } from "@/lib/schemas";
import type { CaseFile } from "./state";

export const VERDICT_TEXT: Record<Verdict, string> = {
  supported: "Checked against source",
  partly: "Partly supported",
  not_supported: "Source doesn't support this",
  could_not_open: "Couldn't open source",
  no_source: "No source found",
  source_not_seen: "Source not confirmed",
  not_reviewed: "Not reviewed",
};

export const unconfirmed = (check: Check | null, id: string) =>
  ["not_supported", "no_source", "source_not_seen"].includes(check?.verdicts[id]?.verdict ?? "");

export const POSITION: Record<Plan["coverage"][number]["position"], string> = {
  covered: "Covered",
  covered_with_limits: "Covered with limits",
  not_covered: "Not covered",
  proposed_not_covered: "Proposed non-coverage",
  no_policy_found: "No policy found",
  case_by_case: "Case by case",
};

export const APPLIES: Record<Plan["coverage"][number]["applies_to"], string> = {
  your_type_of_product: "About your type of product",
  similar_product: "About a similar product",
  same_condition_only: "Same condition only",
};

export const FIT = { may_fit: "May fit", unlikely: "Unlikely to fit", fallback: "Fallback" };

export const FIGURES = [
  ["care_cost_per_patient_year", "Cost of care today"],
  ["patients_in_us", "Patients in the US"],
  ["patients_per_site_year", "Patients per site, per year"],
] as const;

export function claimLabel(id: string, plan: Plan | null, value: Value | null): string {
  const [group, index] = id.split(".");
  const i = Number(index);
  if (group === "codes") return `Code ${plan?.codes[i]?.code ?? ""}`;
  if (group === "coverage") return `${plan?.coverage[i]?.payer ?? "Payer"} coverage`;
  if (group === "evidence") return `What payers want: ${plan?.evidence_gaps[i]?.payers_want ?? ""}`;
  if (group === "results") return `Similar product result: ${value?.similar_product_results[i]?.finding ?? ""}`;
  if (group === "bundled") return "Whether it's paid as part of a bundle";
  return FIGURES.find(([key]) => key === id)?.[1] ?? id;
}

export function expertQuestions({ profile, plan, value, check, match, picked }: CaseFile): string[] {
  const list: string[] = [];
  if (!picked) list.push("No similar product was chosen. Is there one we missed?");
  const chosen = match?.candidates.find((c) => c.k_number === picked);
  if (chosen?.payment_similarity === "low") {
    list.push(`${chosen.k_number} may be billed differently from this product`);
  }
  for (const f of profile?.facts ?? []) {
    if (f.status === "unsure") list.push(`${FIELD_LABELS[f.field]}: you weren't sure`);
    if (f.quote_found === false) list.push(`${FIELD_LABELS[f.field]}: quote not found in the document`);
  }
  profile?.conflicts.forEach((c) => list.push(`${FIELD_LABELS[c.field]}: ${c.detail}`));
  for (const [id, v] of Object.entries(check?.verdicts ?? {})) {
    if (v.verdict !== "supported") list.push(`${claimLabel(id, plan, value)}: ${VERDICT_TEXT[v.verdict].toLowerCase()}`);
  }
  check?.bad_k_numbers.forEach((k) => list.push(`${k} is mentioned but isn't in FDA's database`));
  return list;
}
