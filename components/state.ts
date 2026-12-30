import type {
  AgentEvent,
  AgentName,
  Check,
  FdaRecord,
  Match,
  Plan,
  Profile,
  Retrieved,
  Value,
  TokenUsage,
} from "@/lib/schemas";
import { KEY_HEADER } from "@/lib/key";
import type { ResearchMode } from "@/lib/research-mode";

export type Step = "start" | "confirm" | "match" | "plan";

export type AgentState = {
  status: "idle" | "working" | "done" | "failed";
  text: string;
  startedAt: number;
  ms: number;
};

export type Answers = { clinician: string; replaces: string; breakthrough: string };

export type CaseFile = {
  step: Step;
  record: FdaRecord | null;
  relation: "mine" | "similar" | null;
  description: string;
  profile: Profile | null;
  match: Match | null;
  picked: string | null;
  answers: Answers;
  plan: Plan | null;
  value: Value | null;
  check: Check | null;
  retrieved: { plan: Retrieved[]; value: Retrieved[] };
  price: string;
  before: { setting: string; plan: Plan } | null;
  agents: Record<AgentName, AgentState>;
  mode: ResearchMode;
};

const idle: AgentState = { status: "idle", text: "", startedAt: 0, ms: 0 };

export const EMPTY: CaseFile = {
  step: "start",
  record: null,
  relation: null,
  description: "",
  profile: null,
  match: null,
  picked: null,
  answers: { clinician: "", replaces: "", breakthrough: "" },
  plan: null,
  value: null,
  check: null,
  retrieved: { plan: [], value: [] },
  price: "",
  before: null,
  agents: { intake: idle, match: idle, plan: idle, value: idle, checker: idle },
  mode: "standard",
};

export const AGENTS: { name: AgentName; label: string; job: string }[] = [
  { name: "intake", label: "Intake", job: "Reads your summary" },
  { name: "match", label: "Match", job: "Finds similar products" },
  { name: "plan", label: "Payment plan", job: "Codes, coverage, route" },
  { name: "value", label: "Value research", job: "What care costs today" },
  { name: "checker", label: "Checker", job: "Tests claims against sources" },
];

const KEY = "galsi-case";

export function load(): CaseFile | null {
  try {
    const saved = sessionStorage.getItem(KEY);
    if (!saved) return null;
    const file = { ...EMPTY, ...JSON.parse(saved) } as CaseFile;
    for (const agent of Object.keys(file.agents) as AgentName[]) {
      if (file.agents[agent].status === "working") {
        file.agents[agent] = { ...idle, status: "failed", text: "Stopped when the page reloaded." };
      }
    }
    return file;
  } catch {
    return null;
  }
}

export function save(file: CaseFile) {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(file));
  } catch {
    return;
  }
}

const API_KEY = "galsi-api-key";

// Kept apart from the case file, so it never ends up in saved results or the printed plan.
export function loadKey(): string {
  try {
    return sessionStorage.getItem(API_KEY) ?? "";
  } catch {
    return "";
  }
}

export function saveKey(key: string) {
  try {
    if (key) sessionStorage.setItem(API_KEY, key);
    else sessionStorage.removeItem(API_KEY);
  } catch {
    return;
  }
}

export async function callAgent<T>(
  name: AgentName,
  input: unknown,
  onProgress: (text: string) => void,
  signal: AbortSignal,
  mode: ResearchMode,
  onUsage: (usage: TokenUsage) => void,
): Promise<{ data: T; retrieved: Retrieved[] }> {
  const key = loadKey();
  const response = await fetch(`/api/agent/${name}`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-research-mode": mode, ...(key ? { [KEY_HEADER]: key } : {}) },
    body: JSON.stringify(input),
    signal,
  });
  if (!response.ok || !response.body) throw new Error("The app's server didn't respond. Is it still running?");
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  for (;;) {
    const { done, value } = await reader.read();
    buffer += value ?? "";
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";
    for (const line of lines) {
      if (!line) continue;
      const event = JSON.parse(line) as AgentEvent;
      if (event.type === "progress") onProgress(event.text);
      if (event.type === "usage") onUsage(event.usage);
      if (event.type === "error") throw new Error(event.message);
      if (event.type === "result") return { data: event.data as T, retrieved: event.retrieved };
    }
    if (done) throw new Error("The connection closed before this step finished.");
  }
}
