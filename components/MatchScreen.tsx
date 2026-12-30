"use client";

import type { Match } from "@/lib/schemas";
import type { AgentState, Answers } from "./state";

const TITLES = {
  strong: "We found a close match",
  partial: "We found partial matches",
  none: "We didn't find a close match in the FDA records we searched",
};
const LEVEL = { high: "High", medium: "Medium", low: "Low" };

export default function MatchScreen({
  match,
  status,
  answers,
  onAnswers,
  onPick,
}: {
  match: Match | null;
  status: AgentState["status"];
  answers: Answers;
  onAnswers: (answers: Answers) => void;
  onPick: (kNumber: string | null) => void;
}) {
  if (!match) {
    return (
      <>
        <h1>{status === "failed" ? "The search didn't finish" : "Looking for products like yours"}</h1>
        <p className="lead">
          {status === "failed"
            ? "Use Try again on the Match agent above."
            : "Searching FDA records by category, condition and technology, then comparing summaries."}
        </p>
      </>
    );
  }
  return (
    <>
      <h1>{TITLES[match.result]}</h1>
      <p className="lead">{match.explanation}</p>
      {match.dropped.length > 0 && (
        <div className="notice">
          Left out {match.dropped.join(", ")} because the FDA database didn&rsquo;t confirm it.
        </div>
      )}
      <div className="matches">
        {match.candidates.map((c) => (
          <article className="card" key={c.k_number}>
            <h2>{c.record.device_name}</h2>
            <p className="meta">
              {c.record.applicant} &middot;{" "}
              <a href={c.record.record_url} target="_blank" rel="noreferrer">
                {c.k_number}
              </a>{" "}
              &middot; {c.record.decision_date}
            </p>
            <p>{c.what_it_is}</p>
            <dl className="scores">
              <div>
                <dt>Alike to the FDA</dt>
                <dd className={c.fda_similarity}>{LEVEL[c.fda_similarity]}</dd>
              </div>
              <div>
                <dt>Alike in how it&rsquo;s paid</dt>
                <dd className={c.payment_similarity}>{LEVEL[c.payment_similarity]}</dd>
              </div>
            </dl>
            <h3>Same</h3>
            <ul>{c.same.map((s, i) => <li key={i}>{s}</li>)}</ul>
            <h3>Different</h3>
            <ul>{c.different.map((s, i) => <li key={i}>{s}</li>)}</ul>
            <p className="hint">{c.payment_reason}</p>
            {c.basis === "record_only" && (
              <p className="hint">Compared using the basic FDA record. We couldn&rsquo;t open the summary.</p>
            )}
            <button className={match.result === "none" ? "" : "solid"} onClick={() => onPick(c.k_number)}>
              See how this one gets paid
            </button>
          </article>
        ))}
      </div>
      <section className="card none">
        <h2>{match.candidates.length ? "None of these fit?" : "Plan from the service instead"}</h2>
        <p>
          Billing codes describe what a clinician does, so we can work from that. Leave anything blank
          if you&rsquo;re not sure.
        </p>
        <div className="three">
          <label className="stack">
            What does the clinician do with it?
            <textarea
              rows={3}
              value={answers.clinician}
              onChange={(e) => onAnswers({ ...answers, clinician: e.target.value })}
            />
          </label>
          <label className="stack">
            What does it replace?
            <textarea
              rows={3}
              value={answers.replaces}
              onChange={(e) => onAnswers({ ...answers, replaces: e.target.value })}
            />
          </label>
          <label className="stack">
            Is it an FDA Breakthrough device?
            <select
              value={answers.breakthrough}
              onChange={(e) => onAnswers({ ...answers, breakthrough: e.target.value })}
            >
              <option value="">Not sure</option>
              <option>Yes</option>
              <option>No</option>
              <option>We applied</option>
            </select>
          </label>
        </div>
        <button className={match.result === "none" ? "solid" : ""} onClick={() => onPick(null)}>
          Continue without a match
        </button>
      </section>
      <p className="hint">
        &ldquo;Similar&rdquo; here is about payment. Choosing a predicate for the FDA is a decision for a
        regulatory expert.
      </p>
    </>
  );
}
