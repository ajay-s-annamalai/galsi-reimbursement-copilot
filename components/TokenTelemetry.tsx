import { useEffect, useRef, useState } from "react";
import type { TokenUsage } from "@/lib/schemas";
import { AGENTS } from "./state";

const KEY = "galsi-token-usage";
const categories = [
  ["input", "Fresh input"],
  ["cacheWrite", "Cache write"],
  ["cacheRead", "Cache read"],
  ["output", "Output"],
] as const;
type UsageRow = Omit<TokenUsage, "repair"> & { requests: number; repairTokens: number };
const total = (row: TokenUsage | UsageRow) => categories.reduce((sum, [key]) => sum + row[key], 0);
const format = (value: number) => value.toLocaleString("en-US");

export function useTokenTelemetry() {
  const [rows, setRows] = useState<UsageRow[]>([]);
  const rowsRef = useRef<UsageRow[]>([]);
  useEffect(() => {
    try {
      const saved = JSON.parse(sessionStorage.getItem(KEY) ?? "[]");
      if (Array.isArray(saved)) {
        rowsRef.current = saved;
        setRows(saved);
      }
    } catch {
      // Storage may be unavailable.
    }
  }, []);

  function record({ repair, ...usage }: TokenUsage) {
    const previous = rowsRef.current.find((row) => row.agent === usage.agent && row.model === usage.model);
    const next: UsageRow = {
      ...usage,
      requests: (previous?.requests ?? 0) + 1,
      repairTokens: (previous?.repairTokens ?? 0) + (repair ? total({ ...usage, repair }) : 0),
    };
    for (const key of ["input", "cacheWrite", "cacheRead", "output", "searches", "pageReads"] as const) {
      next[key] += previous?.[key] ?? 0;
    }
    const updated = previous ? rowsRef.current.map((row) => row === previous ? next : row) : [...rowsRef.current, next];
    rowsRef.current = updated;
    setRows(updated);
    try {
      sessionStorage.setItem(KEY, JSON.stringify(updated));
    } catch {
      // Keep recording in memory.
    }
  }

  return { rows, record };
}

export default function TokenTelemetry({ rows }: { rows: UsageRow[] }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    function open(event: KeyboardEvent) {
      if (event.altKey && event.shiftKey && event.code === "KeyT" && !dialog.current?.open) {
        event.preventDefault();
        dialog.current?.showModal();
      }
    }
    window.addEventListener("keydown", open);
    return () => window.removeEventListener("keydown", open);
  }, []);

  const allTokens = rows.reduce((sum, row) => sum + total(row), 0);
  const sorted = AGENTS.flatMap(({ name, label }) =>
    rows.filter((row) => row.agent === name).map((row) => ({ ...row, label })),
  );
  return (
    <>
      <button className="quiet small telemetry-trigger" type="button" onClick={() => dialog.current?.showModal()}>
        Token telemetry
      </button>
      <dialog ref={dialog} className="telemetry" aria-labelledby="token-telemetry-title">
        <form method="dialog" className="telemetry-heading">
          <h2 id="token-telemetry-title">Token telemetry</h2>
          <button className="small">Close</button>
        </form>
        {rows.length ? (
          <>
            <p><strong>{format(allTokens)} tokens</strong> reported in this tab</p>
            <ul className="telemetry-distribution">
              {categories.map(([key, label]) => {
                const count = rows.reduce((sum, row) => sum + row[key], 0);
                return (
                  <li key={key}>
                    <span>{label}</span>
                    <progress aria-label={label} max={allTokens || 1} value={count} />
                    <span>{format(count)} ({allTokens ? (100 * count / allTokens).toFixed(1) : "0"}%)</span>
                  </li>
                );
              })}
            </ul>
            <div className="telemetry-table">
              <table>
                <caption>Usage by agent and model</caption>
                <thead><tr>
                  <th scope="col">Agent / model</th>
                  {categories.map(([key, label]) => <th key={key} scope="col">{label}</th>)}
                  <th scope="col">Total</th><th scope="col">Share</th>
                  <th scope="col">Requests</th><th scope="col">Searches</th><th scope="col">Page reads</th>
                </tr></thead>
                <tbody>
                  {sorted.map((row) => (
                    <tr key={`${row.agent}:${row.model}`}>
                      <th scope="row">{row.label}<br /><small>{row.model}</small></th>
                      {categories.map(([key]) => <td key={key}>{format(row[key])}</td>)}
                      <td>{format(total(row))}</td>
                      <td>{allTokens ? (100 * total(row) / allTokens).toFixed(1) : "0"}%</td>
                      <td>{row.requests}</td><td>{row.searches}</td><td>{row.pageReads}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="hint">Repair requests used {format(rows.reduce((sum, row) => sum + row.repairTokens, 0))} of the reported tokens.</p>
            <p className="hint">Counts come from completed API responses. Searches and page reads are request counts. The API groups document and tool text with other input.</p>
          </>
        ) : <p>Run an agent to see token usage here.</p>}
      </dialog>
    </>
  );
}
