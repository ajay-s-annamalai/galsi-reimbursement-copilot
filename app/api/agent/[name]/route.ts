import * as agents from "@/lib/agents";
import { KEY_HEADER } from "@/lib/key";
import { researchMode, type ResearchMode } from "@/lib/research-mode";
import type { AgentEvent, AgentName, Retrieved, TokenUsage } from "@/lib/schemas";

export const dynamic = "force-dynamic";
export const maxDuration = 600;

type Run = (
  input: any,
  ctx: { emit: (text: string) => void; signal: AbortSignal; apiKey?: string; mode: ResearchMode; usage: (usage: TokenUsage) => void },
) => Promise<{ data: unknown; retrieved: Retrieved[] }>;

const RUNS: Record<AgentName, Run> = {
  intake: agents.intake,
  match: agents.match,
  plan: agents.plan,
  value: agents.value,
  checker: agents.checker,
};

export async function POST(request: Request, { params }: { params: Promise<{ name: string }> }) {
  const { name } = await params;
  if (!Object.hasOwn(RUNS, name)) return new Response("Unknown agent", { status: 404 });
  if (!request.headers.get("content-type")?.startsWith("application/json")) {
    return new Response("Expected JSON", { status: 415 });
  }
  const input = await request.json();
  const abort = new AbortController();
  request.signal.addEventListener("abort", () => abort.abort());

  const encoder = new TextEncoder();
  const body = new ReadableStream({
    async start(controller) {
      const send = (event: AgentEvent) => {
        if (!abort.signal.aborted) controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
      };
      try {
        const result = await RUNS[name as AgentName](input, {
          emit: (text) => send({ type: "progress", text }),
          signal: abort.signal,
          apiKey: request.headers.get(KEY_HEADER) ?? undefined,
          mode: researchMode(request.headers.get("x-research-mode")),
          usage: (usage) => send({ type: "usage", usage }),
        });
        send({ type: "result", ...result });
      } catch (error) {
        send({
          type: "error",
          message: error instanceof Error ? error.message : "Something went wrong",
        });
      }
      if (!abort.signal.aborted) controller.close();
    },
    cancel() {
      abort.abort();
    },
  });
  return new Response(body, {
    headers: { "content-type": "application/x-ndjson", "cache-control": "no-store" },
  });
}
