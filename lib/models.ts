import type { AgentName } from "./schemas";

export type ModelChoice = {
  model: "claude-opus-5-6" | "claude-sonnet-5-6" | "claude-haiku-5-5";
  effort: "low" | "medium" | "high";
};

export const MODELS: Record<AgentName, ModelChoice> = {
  intake: { model: "claude-haiku-5-5", effort: "low" },
  match: { model: "claude-sonnet-5-6", effort: "low" },
  plan: { model: "claude-opus-5-6", effort: "low" },
  value: { model: "claude-sonnet-5-6", effort: "low" },
  checker: { model: "claude-sonnet-5-6", effort: "low" },
};

export const hasFallback = (model: ModelChoice["model"]) => model !== "claude-haiku-5-5";
