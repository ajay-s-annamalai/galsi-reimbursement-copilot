"use client";

import { useEffect, useState } from "react";
import type { AgentName } from "@/lib/schemas";
import { AGENTS, type CaseFile } from "./state";

const clock = (ms: number) => {
  const s = Math.max(0, Math.round(ms / 1000));
  return s < 60 ? `${s}s` : `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, "0")}s`;
};

export default function AgentBoard({
  agents,
  onRetry,
  canRetry,
}: {
  agents: CaseFile["agents"];
  onRetry: (name: AgentName) => void;
  canRetry: (name: AgentName) => boolean;
}) {
  const working = Object.values(agents).some((a) => a.status === "working");
  const [now, setNow] = useState(0);
  useEffect(() => {
    if (!working) return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [working]);

  return (
    <section className="board" aria-label="Agents">
      {AGENTS.map(({ name, label, job }) => {
        const agent = agents[name];
        return (
          <div key={name} className={`agent ${agent.status}`}>
            <div className="agent-head">
              <i aria-hidden />
              <strong>{label}</strong>
              {agent.status === "working" && <time>{clock(now - agent.startedAt)}</time>}
              {agent.status === "done" && <time>{clock(agent.ms)}</time>}
            </div>
            <p role={agent.status === "failed" ? "alert" : undefined}>
              {agent.status === "idle" || agent.status === "done" ? job : agent.text}
            </p>
            {agent.status === "failed" && canRetry(name) && (
              <button className="small" onClick={() => onRetry(name)}>
                Try again
              </button>
            )}
          </div>
        );
      })}
    </section>
  );
}
