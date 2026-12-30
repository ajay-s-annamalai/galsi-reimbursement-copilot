import { z } from "zod";

export const FACT_FIELDS = [
  "what_it_does",
  "condition",
  "patient_group",
  "technology",
  "care_setting",
  "who_uses_it",
  "clinician_action",
  "fda_status",
  "evidence_so_far",
  "what_it_replaces",
  "single_use_or_reusable",
  "price",
  "who_pays",
] as const;

export type FactField = (typeof FACT_FIELDS)[number];

export const FIELD_LABELS: Record<FactField, string> = {
  what_it_does: "What it does",
  condition: "Condition",
  patient_group: "Patients",
  technology: "Technology",
  care_setting: "Where it's used",
  who_uses_it: "Who uses it",
  clinician_action: "What the clinician does with it",
  fda_status: "FDA status",
  evidence_so_far: "Evidence so far",
  what_it_replaces: "What it replaces or adds to",
  single_use_or_reusable: "Single-use or reusable",
  price: "Price",
  who_pays: "Who pays today",
};

const Level = z.enum(["high", "medium", "low"]);

export const IntakeSchema = z.object({
  is_device_document: z.boolean(),
  document_note: z.string(),
  summary_read: z.boolean(),
  company_name: z.string(),
  product_name: z.string(),
  one_line: z.string(),
  product_codes: z.array(z.string()),
  facts: z.array(
    z.object({
      field: z.enum(FACT_FIELDS),
      value: z.string(),
      status: z.enum(["stated", "inferred", "missing"]),
      confidence: Level,
      page: z.number().int(),
      quote: z.string(),
    }),
  ),
  conflicts: z.array(z.object({ field: z.enum(FACT_FIELDS), detail: z.string() })),
  questions: z.array(
    z.object({ field: z.enum(FACT_FIELDS), question: z.string(), why: z.string() }),
  ),
});

export type Intake = z.infer<typeof IntakeSchema>;
export type FactStatus = "stated" | "inferred" | "missing" | "founder" | "unsure";
export type Fact = {
  field: FactField;
  value: string;
  status: FactStatus;
  confidence: "high" | "medium" | "low";
  page: number;
  quote: string;
  quote_found: boolean | null;
};
export type Profile = Omit<Intake, "facts"> & { facts: Fact[]; scanned: boolean };

export const MatchSchema = z.object({
  result: z.enum(["strong", "partial", "none"]),
  explanation: z.string(),
  candidates: z.array(
    z.object({
      k_number: z.string(),
      what_it_is: z.string(),
      same: z.array(z.string()),
      different: z.array(z.string()),
      fda_similarity: Level,
      payment_similarity: Level,
      payment_reason: z.string(),
      basis: z.enum(["summary", "record_only"]),
    }),
  ),
});

export type FdaRecord = {
  k_number: string;
  device_name: string;
  applicant: string;
  decision_date: string;
  product_code: string;
  product_code_name: string;
  device_class: string;
  regulation_number: string;
  decision: string;
  has_summary: boolean;
  summary_url: string;
  record_url: string;
};

export type Candidate = z.infer<typeof MatchSchema>["candidates"][number] & { record: FdaRecord };
export type Match = Omit<z.infer<typeof MatchSchema>, "candidates"> & {
  candidates: Candidate[];
  dropped: string[];
};

const Source = z.object({ url: z.string(), title: z.string(), date: z.string() });
export type SourceRef = z.infer<typeof Source>;

const Route = z.object({
  name: z.string(),
  why: z.string(),
  first_steps: z.array(z.string()),
  catch: z.string(),
  would_change_if: z.string(),
  source: Source,
});

export const PlanSchema = z.object({
  headline: z.string(),
  service_description: z.string(),
  route_now: Route,
  route_later: Route,
  biggest_risk: z.string(),
  bundled: z.object({
    answer: z.enum(["yes", "no", "depends"]),
    explanation: z.string(),
    source: Source,
  }),
  codes: z.array(
    z.object({
      code: z.string(),
      plain_description: z.string(),
      fit: z.enum(["may_fit", "unlikely", "fallback"]),
      why: z.string(),
      source: Source,
    }),
  ),
  coverage: z.array(
    z.object({
      payer: z.string(),
      kind: z.enum(["medicare_national", "medicare_regional", "private"]),
      position: z.enum([
        "covered",
        "covered_with_limits",
        "not_covered",
        "proposed_not_covered",
        "no_policy_found",
        "case_by_case",
      ]),
      applies_to: z.enum(["your_type_of_product", "similar_product", "same_condition_only"]),
      detail: z.string(),
      source: Source,
    }),
  ),
  evidence_gaps: z.array(
    z.object({
      payers_want: z.string(),
      you_have: z.string(),
      next_study: z.string(),
      source: Source,
    }),
  ),
});

export type Plan = z.infer<typeof PlanSchema>;

const Figure = z.object({
  found: z.boolean(),
  low: z.number(),
  high: z.number(),
  unit: z.string(),
  year: z.string(),
  meaning: z.string(),
  source: Source,
});

export const ValueSchema = z.object({
  buyer: z.string(),
  saver: z.string(),
  same_party: z.boolean(),
  buyer_saver_note: z.string(),
  care_cost_per_patient_year: Figure,
  patients_in_us: Figure,
  patients_per_site_year: Figure,
  savings_come_from: z.array(z.string()),
  similar_product_results: z.array(z.object({ finding: z.string(), source: Source })),
});

export type Value = z.infer<typeof ValueSchema> & { marketEstimatesDeferred?: boolean };
export type FigureT = z.infer<typeof Figure>;

export const VERDICTS = ["supported", "partly", "not_supported", "could_not_open"] as const;

export const CheckSchema = z.object({
  verdicts: z.array(z.object({ id: z.string(), verdict: z.enum(VERDICTS), note: z.string() })),
});

export type Verdict = (typeof VERDICTS)[number] | "no_source" | "source_not_seen" | "not_reviewed";
export type Check = {
  verdicts: Record<string, { verdict: Verdict; note: string; stale: boolean }>;
  bad_k_numbers: string[];
};

export type Retrieved = { url: string; title: string; note: string };

export type AgentName = "intake" | "match" | "plan" | "value" | "checker";

export type TokenUsage = {
  agent: AgentName;
  model: string;
  input: number;
  cacheWrite: number;
  cacheRead: number;
  output: number;
  searches: number;
  pageReads: number;
  repair: boolean;
};

export type AgentEvent =
  | { type: "progress"; text: string }
  | { type: "usage"; usage: TokenUsage }
  | { type: "result"; data: unknown; retrieved: Retrieved[] }
  | { type: "error"; message: string };
