export const RESEARCH_MODES = ["quick", "standard", "deep"] as const;
export type ResearchMode = (typeof RESEARCH_MODES)[number];

export function researchMode(value: unknown): ResearchMode {
  return value === "quick" || value === "deep" ? value : "standard";
}

export const RESEARCH_BUDGETS = {
  quick: { planSearch: 1, planFetch: 1, valueSearch: 1, valueFetch: 1, checkerFetch: 1 },
  standard: { planSearch: 3, planFetch: 2, valueSearch: 3, valueFetch: 1, checkerFetch: 3 },
  deep: { planSearch: 5, planFetch: 4, valueSearch: 5, valueFetch: 3, checkerFetch: 5 },
} satisfies Record<ResearchMode, Record<string, number>>;
