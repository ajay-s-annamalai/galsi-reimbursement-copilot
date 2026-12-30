import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";
import { hasFallback, modelFor } from "./models";
import { pickPassages } from "./pages";
import type { ResearchMode } from "./research-mode";
import type { AgentName, Retrieved, TokenUsage } from "./schemas";

type Block = Anthropic.Beta.BetaContentBlockParam;

export type LocalTool = {
  name: string;
  description: string;
  input: z.ZodObject;
  label: (input: any) => string;
  run: (input: any) => Promise<{ content: string; retrieved?: Retrieved[] }>;
};

export class AgentError extends Error {}
class BadShape extends Error {}

export type FetchedPage = { url: string; kind: "pdf" | "text"; data: string };

type Options<T extends z.ZodType> = {
  system: string;
  content: Block[];
  schema: T;
  agent: AgentName;
  emit: (text: string) => void;
  signal: AbortSignal;
  apiKey?: string;
  mode?: ResearchMode;
  usage?: (usage: TokenUsage) => void;
  localUses?: number;
  localTools?: LocalTool[];
  search?: { domains: string[]; maxUses: number };
  fetch?: { domains: string[]; maxUses: number };
};

const MAX_TURNS = 8;
const MAX_PAGE_TOKENS = 5000;

export async function runAgent<T extends z.ZodType>(original: Options<T>) {
  let options = original;
  let narrowed = false;
  let receivedUsage = false;
  const usage = (report: TokenUsage) => {
    receivedUsage = true;
    original.usage?.(report);
  };
  for (;;) {
    try {
      return await runOnce({ ...options, usage });
    } catch (error) {
      const allowed = narrowed || receivedUsage ? null : withoutBlockedSites(options, error);
      if (allowed) {
        options = allowed;
        narrowed = true;
        continue;
      }
      throw friendly(error);
    }
  }
}

function withoutBlockedSites<T extends z.ZodType>(options: Options<T>, error: unknown) {
  if (!(error instanceof Anthropic.BadRequestError) || !/domain/i.test(error.message)) return null;
  const keep = (domains: string[]) => domains.filter((d) => !error.message.includes(d));
  const search = options.search && { ...options.search, domains: keep(options.search.domains) };
  const fetch = options.fetch && { ...options.fetch, domains: keep(options.fetch.domains) };
  const changed =
    search?.domains.length !== options.search?.domains.length ||
    fetch?.domains.length !== options.fetch?.domains.length;
  if (!changed) return null;
  return {
    ...options,
    search: search?.domains.length ? search : undefined,
    fetch: fetch?.domains.length ? fetch : undefined,
  };
}

async function runOnce<T extends z.ZodType>(options: Options<T>) {
  const apiKey = options.apiKey?.trim() || process.env.ANTHROPIC_API_KEY?.trim();
  if (!apiKey) {
    throw new AgentError(
      "No Claude API key found. Paste your key at the top of the page, then retry.",
    );
  }
  const client = new Anthropic({ apiKey, authToken: null });
  const { model, effort } = modelFor(options.agent, options.mode ?? "standard");
  const format = zodOutputFormat(options.schema);
  const retrieved = new Map<string, Retrieved>();
  const pages: FetchedPage[] = [];
  const messages: Anthropic.Beta.BetaMessageParam[] = [{ role: "user", content: options.content }];
  let container: string | undefined;
  const used = { web_search: 0, web_fetch: 0, local: 0 };
  const spent = { input: 0, cacheWrite: 0, cacheRead: 0, output: 0 };
  let repair = false;

  const fix = (draft: string, pageStart: number) => {
    if (repair) throw new BadShape();
    repair = true;
    options.emit("Repairing the answer using the evidence already gathered");
    if (draft) messages.push({ role: "assistant", content: draft });
    const evidence = pages.slice(pageStart).filter((page) => page.kind === "text").map(({ url, data }) => ({
      url,
      passages: pickPassages(data, draft || options.system, 2),
    }));
    messages.push({ role: "user", content: `Return a complete answer matching the required schema. Preserve supported facts and mark unknowns. Use the evidence already gathered, including these sources and excerpts: ${JSON.stringify({ sources: [...retrieved.values()], evidence })}` });
  };

  for (let turn = 0; turn < MAX_TURNS + Number(repair); turn++) {
    const pageStart = pages.length;
    const stream = client.beta.messages.stream(
      {
        model,
        max_tokens: 16000,
        system: options.system,
        messages,
        tools: repair ? [] : buildTools(options, used),
        output_config: {
          effort,
          format: { type: "json_schema", schema: format.schema },
        },
        cache_control: { type: "ephemeral" },
        // Spending a lookup or entering repair changes the tools signed into prior thinking blocks.
        thinking: { type: "adaptive", block_binding: { prefix_mismatch_behavior: "drop_block" } },
        betas: [
          "thinking-binding-controls-2026-08-01",
          ...(hasFallback(model) ? ["server-side-fallback-2026-07-01"] : []),
        ],
        ...(hasFallback(model) ? { fallbacks: "default" as const } : {}),
        ...(container ? { container } : {}),
      },
      { signal: options.signal },
    );
    stream.on("contentBlock", (block) => report(block, options, retrieved, pages));
    let completed: Anthropic.Beta.BetaMessage | undefined;
    stream.on("streamEvent", (event, snapshot) => {
      if (event.type === "message_stop") completed = snapshot;
    });

    let message: Anthropic.Beta.BetaMessage;
    try {
      message = await stream.finalMessage();
    } catch (error) {
      if (!(error instanceof SyntaxError) || !completed) throw error;
      // The SDK can reject malformed JSON after receiving the complete usage report.
      message = completed;
    }
    container = message.container?.id ?? container;
    const calls = { web_search: 0, web_fetch: 0 };
    for (const block of message.content) {
      if (block.type === "server_tool_use" && (block.name === "web_search" || block.name === "web_fetch")) {
        calls[block.name]++;
      }
    }
    used.web_search += calls.web_search;
    used.web_fetch += calls.web_fetch;
    const usage = {
      agent: options.agent, model: message.model, repair,
      input: message.usage.input_tokens,
      cacheWrite: message.usage.cache_creation_input_tokens ?? 0,
      cacheRead: message.usage.cache_read_input_tokens ?? 0,
      output: message.usage.output_tokens,
      searches: message.usage.server_tool_use?.web_search_requests ?? calls.web_search,
      pageReads: message.usage.server_tool_use?.web_fetch_requests ?? calls.web_fetch,
    };
    options.usage?.(usage);
    for (const key of ["input", "cacheWrite", "cacheRead", "output"] as const) spent[key] += usage[key];
    console.log(`[tokens] ${options.agent} turn ${turn + 1}, running total:`, JSON.stringify(spent));

    if (message.stop_reason === "refusal") {
      throw new AgentError("Claude declined this request. Check the document and try again.");
    }
    const text = message.content.filter((b) => b.type === "text").at(-1)?.text ?? "";
    if (message.stop_reason === "schema_enforcement_failed") {
      fix(text, pageStart);
      continue;
    }

    if (message.stop_reason === "pause_turn") {
      if (repair) throw new BadShape();
      messages.push({ role: "assistant", content: message.content });
      continue;
    }
    if (message.stop_reason === "tool_use") {
      if (repair) throw new BadShape();
      messages.push({ role: "assistant", content: message.content });
      messages.push({ role: "user", content: await runLocal(message, options, retrieved, used) });
      continue;
    }
    if (message.stop_reason !== "end_turn") {
      throw new AgentError(`The answer was cut short (${message.stop_reason}). Try again.`);
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch {
      fix(text, pageStart);
      continue;
    }
    const checked = options.schema.safeParse(parsed);
    if (!checked.success) {
      fix(text, pageStart);
      continue;
    }
    return { data: checked.data as z.infer<T>, retrieved: [...retrieved.values()], pages };
  }
  throw new AgentError("This step used too many lookups without finishing. Try again.");
}

// max_uses applies to each request, so subtract what earlier turns used.
function buildTools(
  options: Options<z.ZodType>,
  used: { web_search: number; web_fetch: number; local: number },
): Anthropic.Beta.BetaToolUnion[] {
  const available = used.local < (options.localUses ?? Infinity) ? options.localTools : undefined;
  const tools: Anthropic.Beta.BetaToolUnion[] = (available ?? []).map((tool) => {
    const { $schema, ...schema } = z.toJSONSchema(tool.input) as Record<string, unknown>;
    return {
      name: tool.name,
      description: tool.description,
      input_schema: schema as Anthropic.Beta.BetaTool.InputSchema,
      eager_input_streaming: true,
    };
  });
  if (options.search && used.web_search < options.search.maxUses) {
    tools.push({
      type: "web_search_20260318",
      name: "web_search",
      max_uses: options.search.maxUses - used.web_search,
      allowed_domains: options.search.domains,
      allowed_callers: ["direct"],
    });
  }
  if (options.fetch && used.web_fetch < options.fetch.maxUses) {
    tools.push({
      type: "web_fetch_20260318",
      name: "web_fetch",
      max_uses: options.fetch.maxUses - used.web_fetch,
      allowed_domains: options.fetch.domains,
      max_content_tokens: MAX_PAGE_TOKENS,
      allowed_callers: ["direct"],
    });
  }
  return tools;
}

function report(
  block: Anthropic.Beta.BetaContentBlock,
  options: Options<z.ZodType>,
  retrieved: Map<string, Retrieved>,
  pages: FetchedPage[],
) {
  if (block.type === "server_tool_use") {
    const input = block.input as { query?: string; url?: string };
    if (input.query) options.emit(`Searching: ${input.query}`);
    if (input.url) options.emit(`Reading ${hostAndFile(input.url)}`);
  }
  if (block.type === "web_search_tool_result" && Array.isArray(block.content)) {
    for (const hit of block.content) {
      retrieved.set(hit.url, {
        url: hit.url,
        title: hit.title,
        note: hit.page_age ? `Page dated ${hit.page_age}` : "",
      });
    }
  }
  if (block.type === "web_fetch_tool_result") {
    if (block.content.type === "web_fetch_result") {
      const { url } = block.content;
      const { source } = block.content.content;
      pages.push({ url, kind: source.type === "base64" ? "pdf" : "text", data: source.data });
      const known = retrieved.get(url);
      retrieved.set(url, {
        url,
        title: known?.title || block.content.content.title || "",
        note: known?.note ?? "",
      });
    } else {
      options.emit("That page would not open. Looking elsewhere");
    }
  }
}

async function runLocal(
  message: Anthropic.Beta.BetaMessage,
  options: Options<z.ZodType>,
  retrieved: Map<string, Retrieved>,
  used: { local: number },
): Promise<Block[]> {
  const calls = message.content.filter((b) => b.type === "tool_use");
  return Promise.all(
    calls.map(async (call): Promise<Block> => {
      const fail = (content: string): Block => ({
        type: "tool_result",
        tool_use_id: call.id,
        is_error: true,
        content,
      });
      const tool = options.localTools?.find((t) => t.name === call.name);
      if (!tool) return fail("Unknown tool");
      const input = tool.input.safeParse(call.input);
      if (!input.success) return fail(`Invalid input: ${z.prettifyError(input.error)}`);
      if (used.local >= (options.localUses ?? Infinity)) return fail("Lookup budget exhausted");
      used.local++;
      options.emit(tool.label(input.data));
      try {
        const result = await tool.run(input.data);
        result.retrieved?.forEach((r) => retrieved.set(r.url, r));
        return { type: "tool_result", tool_use_id: call.id, content: result.content };
      } catch (error) {
        return fail(error instanceof Error ? error.message : "Lookup failed");
      }
    }),
  );
}

function hostAndFile(url: string) {
  try {
    const u = new URL(url);
    const file = u.pathname.split("/").filter(Boolean).at(-1);
    return `${u.hostname.replace(/^www\./, "")}${file ? `, ${decodeURIComponent(file).slice(0, 60)}` : ""}`;
  } catch {
    return "a source";
  }
}

function friendly(error: unknown): Error {
  if (error instanceof AgentError) return error;
  if (error instanceof BadShape) {
    return new AgentError("The answer could not be repaired. Try this step again.");
  }
  if (error instanceof Anthropic.AuthenticationError) {
    return new AgentError("Claude rejected the API key. Change it at the top of the page, then retry.");
  }
  if (error instanceof Anthropic.PermissionDeniedError) {
    return new AgentError("This API key doesn't have access to the Claude model the app uses.");
  }
  if (error instanceof Anthropic.RateLimitError) {
    return new AgentError("The API key has hit its rate or spending limit. Wait a minute, then retry.");
  }
  if (error instanceof Anthropic.APIUserAbortError) return new AgentError("Stopped.");
  if (error instanceof Anthropic.APIConnectionError) {
    return new AgentError("Couldn't reach Claude. Check your internet connection, then retry.");
  }
  if (error instanceof Anthropic.APIError) {
    return new AgentError(`Claude returned an error (${error.status ?? "unknown"}): ${error.message}`);
  }
  return error instanceof Error ? error : new Error("Something went wrong");
}
