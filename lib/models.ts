import type { AgentName } from "./schemas";
import type { ResearchMode } from "./research-mode";

export type ModelChoice = {
  model: "claude-opus-5-6" | "claude-sonnet-5-6" | "claude-haiku-5-5";
  effort: "low" | "medium" | "high";
};

export const MODELS: Record<AgentName, ModelChoice> = {
  intake: { model: "claude-haiku-5-5", effort: "low" },
  match: { model: "claude-sonnet-5-6", effort: "low" },
  plan: { model: "claude-sonnet-5-6", effort: "low" },
  value: { model: "claude-sonnet-5-6", effort: "low" },
  checker: { model: "claude-sonnet-5-6", effort: "low" },
};

export function modelFor(agent: AgentName, mode: ResearchMode): ModelChoice {
  if (mode === "deep" && agent === "plan") return { model: "claude-opus-5-6", effort: "medium" };
  if (mode === "quick" && (agent === "match" || agent === "checker")) return MODELS.intake;
  return MODELS[agent];
}

export const hasFallback = (model: ModelChoice["model"]) => model !== "claude-haiku-5-5";
