"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { AgentName, Check, Match, Plan, Profile, Retrieved, Value } from "@/lib/schemas";
import { researchMode } from "@/lib/research-mode";
import AgentBoard from "./AgentBoard";
import ApiKey from "./ApiKey";
import ConfirmScreen from "./ConfirmScreen";
import MatchScreen from "./MatchScreen";
import PlanScreen from "./PlanScreen";
import PrintPlan from "./PrintPlan";
import StartScreen, { type StartInput } from "./StartScreen";
import TokenTelemetry, { useTokenTelemetry } from "./TokenTelemetry";
import { callAgent, EMPTY, load, save, type CaseFile, type Step } from "./state";

const STEPS: { id: Step; label: string }[] = [
  { id: "start", label: "Your product" },
  { id: "confirm", label: "Check the facts" },
  { id: "match", label: "Similar products" },
  { id: "plan", label: "Your plan" },
];

export default function Copilot() {
  const [file, setFile] = useState<CaseFile>(EMPTY);
  const [ready, setReady] = useState(false);
  const [pdfUrl, setPdfUrl] = useState<string | null>(null);
  const current = useRef(file);
  const running = useRef<Partial<Record<AgentName, AbortController>>>({});
  const lastStart = useRef<StartInput | null>(null);
  const telemetry = useTokenTelemetry();

  const update = useCallback((change: Partial<CaseFile> | ((f: CaseFile) => Partial<CaseFile>)) => {
    const patch = typeof change === "function" ? change(current.current) : change;
    current.current = { ...current.current, ...patch };
    setFile(current.current);
    save(current.current);
  }, []);

  useEffect(() => {
    const saved = load();
    if (saved) {
      current.current = saved;
      setFile(saved);
    }
    setReady(true);
  }, []);

  const setAgent = useCallback(
    (name: AgentName, patch: Partial<CaseFile["agents"][AgentName]>) =>
      update((f) => ({ agents: { ...f.agents, [name]: { ...f.agents[name], ...patch } } })),
    [update],
  );

  const stop = (...names: AgentName[]) => {
    for (const name of names) {
      running.current[name]?.abort();
      delete running.current[name];
      setAgent(name, EMPTY.agents[name]);
    }
  };

  async function run<T>(name: AgentName, input: unknown) {
    running.current[name]?.abort();
    const abort = new AbortController();
    running.current[name] = abort;
    const startedAt = Date.now();
    setAgent(name, { status: "working", text: "Starting", startedAt, ms: 0 });
    try {
      const result = await callAgent<T>(
        name,
        input,
        (text) => !abort.signal.aborted && setAgent(name, { text }),
        abort.signal,
        current.current.mode,
        telemetry.record,
      );
      if (abort.signal.aborted) return null;
      setAgent(name, { status: "done", text: "Done", ms: Date.now() - startedAt });
      return result;
    } catch (error) {
      if (abort.signal.aborted) return null;
      setAgent(name, {
        status: "failed",
        text: error instanceof Error ? error.message : "Something went wrong",
        ms: Date.now() - startedAt,
      });
      return null;
    }
  }

  async function runIntake(input: StartInput) {
    lastStart.current = input;
    stop("match", "plan", "value", "checker");
    setPdfUrl((old) => {
      if (old) URL.revokeObjectURL(old);
      return input.file ? URL.createObjectURL(input.file) : null;
    });
    update({
      ...EMPTY,
      agents: current.current.agents,
      mode: current.current.mode,
      record: input.record,
      relation: input.relation,
      description: input.text,
    });
    const result = await run<Profile>("intake", {
      pdf: input.pdf,
      text: input.text,
      kNumber: input.record?.k_number,
      relation: input.relation ?? undefined,
    });
    if (result) update({ profile: result.data, step: "confirm" });
  }

  async function runMatch() {
    const { profile, record, relation } = current.current;
    if (!profile) return;
    stop("plan", "value", "checker");
    update({ step: "match", match: null, picked: null, plan: null, value: null, check: null, before: null });
    const result = await run<Match>("match", {
      profile,
      ownNumber: relation === "mine" ? record?.k_number : undefined,
      pinned: relation === "similar" ? record?.k_number : undefined,
    });
    if (result) update({ match: result.data });
  }

  const researchInput = () => {
    const { profile, match, picked, answers } = current.current;
    return {
      profile,
      similar: match?.candidates.find((c) => c.k_number === picked) ?? null,
      answers,
    };
  };

  async function runPlan() {
    const result = await run<Plan>("plan", researchInput());
    if (result)
      update((f) => ({ plan: result.data, retrieved: { ...f.retrieved, plan: result.retrieved } }));
    return result;
  }

  async function runValue() {
    const result = await run<Value>("value", researchInput());
    if (result)
      update((f) => ({ value: result.data, retrieved: { ...f.retrieved, value: result.retrieved } }));
    return result;
  }

  async function runChecker() {
    const { plan, value, retrieved } = current.current;
    if (!plan && !value) return;
    update({ check: null });
    const all: Retrieved[] = [...retrieved.plan, ...retrieved.value];
    const result = await run<Check>("checker", { plan, value, retrieved: all });
    if (result) update({ check: result.data });
  }

  const checkWhenSettled = () => {
    const { plan, value } = current.current.agents;
    if (plan.status !== "working" && value.status !== "working") return runChecker();
  };

  async function runResearch(picked: string | null, before: CaseFile["before"] = null) {
    stop("checker");
    update({ step: "plan", picked, plan: null, value: null, check: null, before, retrieved: EMPTY.retrieved });
    const [plan, value] = await Promise.all([runPlan(), runValue()]);
    if (plan || value) await checkWhenSettled();
  }

  async function retry(name: AgentName) {
    if (name === "intake" && lastStart.current) return runIntake(lastStart.current);
    if (name === "match") return runMatch();
    if (name === "checker") return runChecker();
    if (name === "plan" || name === "value") {
      stop("checker");
      update({ check: null });
      const result = await (name === "plan" ? runPlan() : runValue());
      if (result) await checkWhenSettled();
    }
  }

  function tryPlace(place: string) {
    const { profile, plan, picked } = current.current;
    if (!profile || !plan) return;
    const old = profile.facts.find((f) => f.field === "care_setting")?.value || "Not known";
    update({
      profile: {
        ...profile,
        facts: profile.facts.map((f) =>
          f.field === "care_setting"
            ? { ...f, value: place, status: "founder", confidence: "high", page: 0, quote: "", quote_found: null }
            : f,
        ),
      },
    });
    void runResearch(picked, { setting: old, plan });
  }

  function reset() {
    stop("intake", "match", "plan", "value", "checker");
    if (pdfUrl) URL.revokeObjectURL(pdfUrl);
    setPdfUrl(null);
    lastStart.current = null;
    update({ ...EMPTY, mode: current.current.mode });
  }

  const reached = (step: Step) =>
    step === "start" ||
    (step === "confirm" && file.profile) ||
    (step === "match" && (file.match || file.step === "match")) ||
    (step === "plan" && (file.plan || file.value || file.step === "plan"));

  if (!ready) return null;

  const canRetry = (name: AgentName) => name !== "intake" || lastStart.current !== null;

  return (
    <>
      <div className="screen">
        <header className="top">
          <div className="brand">
            <strong>GALSI</strong>
            <span>Reimbursement &amp; Market Access Copilot</span>
          </div>
          {file.step !== "start" && (
            <button className="quiet" onClick={reset}>
              Start over
            </button>
          )}
        </header>
        <ApiKey />
        <nav className="steps" aria-label="Progress">
          {STEPS.map((step, i) => (
            <button
              key={step.id}
              disabled={!reached(step.id)}
              aria-current={file.step === step.id ? "step" : undefined}
              onClick={() => update({ step: step.id })}
            >
              <b>{i + 1}</b> {step.label}
            </button>
          ))}
        </nav>
        <AgentBoard agents={file.agents} onRetry={retry} canRetry={canRetry} />
        <label className="research-mode">
          Research depth
          <select
            value={file.mode}
            disabled={Object.values(file.agents).some((agent) => agent.status === "working")}
            onChange={(event) => update({ mode: researchMode(event.target.value) })}
          >
            <option value="quick">Quick</option>
            <option value="standard">Standard</option>
            <option value="deep">Deep (includes market estimates)</option>
          </select>
        </label>
        <main>
          {file.step === "start" && (
            <StartScreen busy={file.agents.intake.status === "working"} onStart={runIntake} />
          )}
          {file.step === "confirm" && file.profile && (
            <ConfirmScreen
              profile={file.profile}
              record={file.relation === "mine" ? file.record : null}
              pdfUrl={pdfUrl}
              text={file.description}
              onChange={(profile) => update({ profile })}
              onConfirm={runMatch}
              onUpload={() => update({ step: "start" })}
            />
          )}
          {file.step === "match" && (
            <MatchScreen
              match={file.match}
              status={file.agents.match.status}
              answers={file.answers}
              onAnswers={(answers) => update({ answers })}
              onPick={(k) => runResearch(k)}
            />
          )}
          {file.step === "plan" && (
            <PlanScreen
              file={file}
              onPrice={(price) => update({ price })}
              onTryPlace={tryPlace}
              onEditFacts={() => update({ step: "confirm" })}
            />
          )}
        </main>
        <footer>
          A first draft for expert review. Not legal, billing or regulatory advice.
          <TokenTelemetry rows={telemetry.rows} />
        </footer>
      </div>
      {file.plan && <PrintPlan file={file} />}
    </>
  );
}

