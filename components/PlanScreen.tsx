"use client";

import { useState } from "react";
import type { Plan, SourceRef } from "@/lib/schemas";
import { dollars, highestPrice, percent, requiredReduction, span } from "@/lib/breakeven";
import { APPLIES, expertQuestions, FIGURES, FIT, POSITION, unconfirmed, VERDICT_TEXT } from "./claims";
import type { CaseFile } from "./state";

const PLACES = ["Clinic", "Patient's home", "Hospital inpatient stay", "Hospital outpatient department"];

export default function PlanScreen({
  file,
  onPrice,
  onTryPlace,
  onEditFacts,
}: {
  file: CaseFile;
  onPrice: (price: string) => void;
  onTryPlace: (place: string) => void;
  onEditFacts: () => void;
}) {
  const { plan, value, check, agents } = file;
  const checking = agents.checker.status;
  const setting = file.profile?.facts.find((f) => f.field === "care_setting")?.value ?? "";
  const settled = agents.plan.status !== "working" && agents.value.status !== "working" && checking !== "working";

  function Proof({ id, source }: { id?: string; source: SourceRef }) {
    const v = id ? check?.verdicts[id] : undefined;
    return (
      <div className="proof">
        {id &&
          (v ? (
            <span className={`tag v-${v.verdict}`}>{VERDICT_TEXT[v.verdict]}</span>
          ) : (
            <span className="tag">
              {checking === "failed" || checking === "done" ? "Not checked" : "Waiting for check"}
            </span>
          ))}
        {v?.stale && <span className="tag v-partly">May be outdated</span>}
        {source.url && /^https?:\/\//.test(source.url) && (
          <a href={source.url} target="_blank" rel="noreferrer">
            {source.title || "Source"}
          </a>
        )}
        {source.date && <span className="date">{source.date}</span>}
      </div>
    );
  }

  const why = (id: string, note?: string) => {
    const checkerNote = check?.verdicts[id]?.note;
    if (!note && !checkerNote) return null;
    return (
      <details>
        <summary>Why?</summary>
        {note && <p>{note}</p>}
        {checkerNote && <p>Checker: {checkerNote}</p>}
      </details>
    );
  };

  const doubt = (id: string) => (unconfirmed(check, id) ? "doubt" : "");

  return (
    <>
      <div className="plan-head">
        <div>
          <h1>{plan ? plan.headline : agents.plan.status === "failed" ? "The plan didn't finish" : "Drafting your plan"}</h1>
          <p className="lead">
            {plan
              ? "Draft, not yet expert reviewed."
              : agents.plan.status === "failed"
                ? "Use Try again on the Payment plan agent above."
                : "Sections appear here as each agent finishes."}
          </p>
        </div>
        {plan && (
          <button className="solid" disabled={!settled} onClick={() => window.print()}>
            {settled ? "Save as PDF" : "PDF ready after checks"}
          </button>
        )}
      </div>

      {file.before && plan && <Compare before={file.before} after={plan} setting={setting} />}

      {plan && (
        <>
          <div className="two routes">
            {([["For now", plan.route_now], ["For later", plan.route_later]] as const).map(([label, r]) => (
              <section className="card" key={label}>
                <span className="when">{label}</span>
                <h2>{r.name}</h2>
                <p>{r.why}</p>
                <ol>{r.first_steps.map((s, i) => <li key={i}>{s}</li>)}</ol>
                <p>
                  <strong>The catch:</strong> {r.catch}
                </p>
                <details>
                  <summary>What would change this?</summary>
                  <p>{r.would_change_if}</p>
                </details>
                <Proof source={r.source} />
              </section>
            ))}
          </div>
          <section className="risk">
            <h2>Biggest risk</h2>
            <p>{plan.biggest_risk}</p>
          </section>

          <section>
            <h2>Will payers cover it?</h2>
            <div className="table">
              {plan.coverage.map((c, i) => (
                <div key={i} className={`line ${doubt(`coverage.${i}`)}`}>
                  <div>
                    <strong>{c.payer}</strong>
                    <span className={`position ${c.position}`}>{POSITION[c.position]}</span>
                    <small>{APPLIES[c.applies_to]}</small>
                  </div>
                  <div>
                    <p>{c.detail}</p>
                    <Proof id={`coverage.${i}`} source={c.source} />
                    {why(`coverage.${i}`)}
                  </div>
                </div>
              ))}
              {!plan.coverage.length && <p>No coverage policies were found.</p>}
            </div>
          </section>

          <section>
            <h2>Is there a billing code?</h2>
            <p>{plan.service_description}</p>
            <div className="table">
              {plan.codes.map((c, i) => (
                <div key={i} className={`line ${doubt(`codes.${i}`)}`}>
                  <div>
                    <strong>{c.code}</strong>
                    <span className="position">{FIT[c.fit]}</span>
                  </div>
                  <div>
                    <p>{c.plain_description}</p>
                    <Proof id={`codes.${i}`} source={c.source} />
                    {why(`codes.${i}`, c.why)}
                  </div>
                </div>
              ))}
              {!plan.codes.length && <p>No existing code looked close enough to list.</p>}
              <div className={`line ${doubt("bundled")}`}>
                <div>
                  <strong>Paid in a bundle?</strong>
                  <span className="position">
                    {{ yes: "Yes", no: "No", depends: "Depends" }[plan.bundled.answer]}
                  </span>
                </div>
                <div>
                  <p>{plan.bundled.explanation}</p>
                  <Proof id="bundled" source={plan.bundled.source} />
                  {why("bundled")}
                </div>
              </div>
            </div>
          </section>

          <section>
            <h2>What proof is missing?</h2>
            <div className="table">
              {plan.evidence_gaps.map((g, i) => (
                <div key={i} className={`gap ${doubt(`evidence.${i}`)}`}>
                  <div>
                    <h3>Payers want</h3>
                    <p>{g.payers_want}</p>
                    <Proof id={`evidence.${i}`} source={g.source} />
                    {why(`evidence.${i}`)}
                  </div>
                  <div>
                    <h3>You have</h3>
                    <p>{g.you_have}</p>
                  </div>
                  <div>
                    <h3>Next study</h3>
                    <p>{g.next_study}</p>
                  </div>
                </div>
              ))}
            </div>
          </section>
        </>
      )}

      <section>
        <h2>Does it pay for itself?</h2>
        {!value && (
          <p>
            {agents.value.status === "failed"
              ? "The research didn't finish. Use Try again on the Value research agent above."
              : "Looking up what care costs today."}
          </p>
        )}
        {value && (
          <>
            <div className="three figures">
              {FIGURES.map(([key, label]) => {
                const f = value[key];
                const money = key === "care_cost_per_patient_year";
                return (
                  <div className={`card ${doubt(key)}`} key={key}>
                    <h3>{label}</h3>
                    <strong className="figure">
                      {f.found
                        ? span(f.low, f.high, money ? dollars : (n) => n.toLocaleString("en-US"))
                        : !money && value.marketEstimatesDeferred ? "Deferred" : "Not found"}
                    </strong>
                    {f.found && (
                      <small>
                        {f.unit}
                        {f.year && `, ${f.year} data`}
                      </small>
                    )}
                    <p>{f.meaning}</p>
                    {f.found && <Proof id={key} source={f.source} />}
                  </div>
                );
              })}
            </div>
            <BreakEven file={file} onPrice={onPrice} />
            <div className="two">
              <div className="card">
                <h3>Who buys it</h3>
                <p>{value.buyer}</p>
                <h3>Who keeps the savings</h3>
                <p>{value.saver}</p>
                <p className={value.same_party ? "hint" : "notice"}>{value.buyer_saver_note}</p>
              </div>
              <div className="card">
                <h3>Where savings could come from</h3>
                <ul>{value.savings_come_from.map((s, i) => <li key={i}>{s}</li>)}</ul>
                {value.similar_product_results.length > 0 && <h3>What studies of similar products found</h3>}
                {value.similar_product_results.map((r, i) => (
                  <div key={i} className={doubt(`results.${i}`)}>
                    <p>{r.finding}</p>
                    <Proof id={`results.${i}`} source={r.source} />
                  </div>
                ))}
              </div>
            </div>
          </>
        )}
      </section>

      {plan && settled && (
        <section className="card whatif">
          <h2>What if it were used somewhere else?</h2>
          <p>
            Where a product is used changes who pays. This reruns the research, so it takes about as long as
            the first draft. Now: {setting || "not known"}.
          </p>
          <div className="row">
            {PLACES.map((p) => (
              <button key={p} disabled={setting === p} onClick={() => onTryPlace(p)}>
                {p}
              </button>
            ))}
            <button className="link" onClick={onEditFacts}>
              Change another fact
            </button>
          </div>
        </section>
      )}

      {plan && settled && <Questions items={expertQuestions(file)} />}
    </>
  );
}

function BreakEven({ file, onPrice }: { file: CaseFile; onPrice: (price: string) => void }) {
  const cost = file.value!.care_cost_per_patient_year;
  if (!cost.found) {
    return <p className="notice">We need a yearly cost of care per patient to work out break-even, and didn&rsquo;t find one.</p>;
  }
  const price = Number(file.price);
  const need = requiredReduction(price, cost);
  const shaky = unconfirmed(file.check, "care_cost_per_patient_year");
  return (
    <div className="card breakeven">
      <label>
        Your price per patient, per year
        <span className="money">
          $
          <input
            type="number"
            min="0"
            inputMode="decimal"
            value={file.price}
            onChange={(e) => onPrice(e.target.value)}
          />
        </span>
      </label>
      <div>
        {need ? (
          need.best > 1 ? (
            <p className="answer">
              At {dollars(price)}, it costs more than a year of care does today. It can&rsquo;t pay for itself on
              savings alone.
            </p>
          ) : (
            <p className="answer">
              It has to cut the cost of care by <strong>{span(need.best, need.worst, percent)}</strong> to pay
              for itself.
            </p>
          )
        ) : (
          <>
            <p className="answer">No price yet? This is the most you could charge at each level of savings.</p>
            <table>
              <tbody>
                {[0.05, 0.1, 0.2, 0.3].map((r) => {
                  const max = highestPrice(r, cost);
                  return (
                    <tr key={r}>
                      <th scope="row">If it cuts costs {percent(r)}</th>
                      <td>{span(max.low, max.high, dollars)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </>
        )}
        <p className="hint">
          This is a target, not a claim that your product saves money.
          {shaky && " The cost figure behind it isn't confirmed, so don't share this number yet."}
        </p>
      </div>
    </div>
  );
}

function Compare({ before, after, setting }: { before: NonNullable<CaseFile["before"]>; after: Plan; setting: string }) {
  const codes = (p: Plan) => p.codes.map((c) => `${c.code} (${FIT[c.fit].toLowerCase()})`).join(", ") || "None";
  const rows = [
    ["Route for now", before.plan.route_now.name, after.route_now.name],
    ["Route for later", before.plan.route_later.name, after.route_later.name],
    ["Codes", codes(before.plan), codes(after)],
    ["Biggest risk", before.plan.biggest_risk, after.biggest_risk],
  ];
  return (
    <section className="card compare">
      <h2>What changed</h2>
      <table>
        <thead>
          <tr>
            <td />
            <th scope="col">Before: {before.setting}</th>
            <th scope="col">Now: {setting}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(([label, a, b]) => (
            <tr key={label}>
              <th scope="row">{label}</th>
              <td>{a}</td>
              <td className={a === b ? "" : "changed"}>{b}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

function Questions({ items }: { items: string[] }) {
  const [all, setAll] = useState(false);
  if (!items.length) return null;
  return (
    <section>
      <h2>For your expert review</h2>
      <ul>{(all ? items : items.slice(0, 6)).map((q, i) => <li key={i}>{q}</li>)}</ul>
      {items.length > 6 && (
        <button className="link" onClick={() => setAll(!all)}>
          {all ? "Show fewer" : `Show all ${items.length}`}
        </button>
      )}
    </section>
  );
}
