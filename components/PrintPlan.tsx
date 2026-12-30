import { dollars, highestPrice, percent, requiredReduction, span } from "@/lib/breakeven";
import { FIT, POSITION, unconfirmed } from "./claims";
import type { CaseFile } from "./state";

export default function PrintPlan({ file }: { file: CaseFile }) {
  const { plan, value, check, profile, match, picked } = file;
  if (!plan) return null;
  const similar = match?.candidates.find((c) => c.k_number === picked);
  const cost = value?.care_cost_per_patient_year;
  const costOk = cost?.found && !unconfirmed(check, "care_cost_per_patient_year");
  const need = costOk ? requiredReduction(Number(file.price), cost) : null;
  const mark = (id: string) => {
    const v = check?.verdicts[id];
    if (!v) return " [not checked]";
    const labels = [
      v.verdict === "supported" ? "" : v.verdict === "partly" ? "partly supported" : "not confirmed",
      v.stale ? "may be outdated" : "",
    ].filter(Boolean);
    return labels.length ? ` [${labels.join(", ")}]` : "";
  };
  const sources = [
    ...plan.coverage.map((c, i) => ({ id: `coverage.${i}`, s: c.source })),
    ...plan.codes.map((c, i) => ({ id: `codes.${i}`, s: c.source })),
    ...(cost?.found ? [{ id: "care_cost_per_patient_year", s: cost.source }] : []),
  ].filter(({ id, s }) => s.url && !unconfirmed(check, id));
  const unique = [...new Map(sources.map(({ s }) => [s.url, s])).values()].slice(0, 6);

  const length = [
    plan.headline,
    plan.route_now.why,
    plan.route_now.catch,
    plan.route_later.why,
    plan.route_later.catch,
    plan.biggest_risk,
    value?.buyer,
    value?.saver,
    ...plan.coverage.map((c) => `${c.payer}${" ".repeat(50)}`),
    ...plan.codes.map((c) => `${c.code}${" ".repeat(50)}`),
    ...plan.evidence_gaps.slice(0, 3).map((g) => g.next_study),
    ...unique.map((s) => s.title || s.url),
  ].join(" ").length;
  const density = length > 3000 ? "tightest" : length > 2100 ? "tight" : "";

  return (
    <article className={`print ${density}`}>
      <header>
        <div>
          <b>{profile?.product_name || "Reimbursement plan"}</b>
          <span>
            {profile?.company_name}
            {profile?.company_name && " · "}
            {new Date().toLocaleDateString("en-US", { dateStyle: "long" })}
          </span>
        </div>
        <em>Draft, not yet expert reviewed</em>
      </header>
      <h1>{plan.headline}</h1>
      <div className="cols">
        <section>
          <h2>Route for now: {plan.route_now.name}</h2>
          <p>{plan.route_now.why}</p>
          <p>Catch: {plan.route_now.catch}</p>
        </section>
        <section>
          <h2>Route for later: {plan.route_later.name}</h2>
          <p>{plan.route_later.why}</p>
          <p>Catch: {plan.route_later.catch}</p>
        </section>
      </div>
      <section className="print-risk">
        <h2>Biggest risk</h2>
        <p>{plan.biggest_risk}</p>
      </section>
      <div className="cols">
        <section>
          <h2>Coverage today</h2>
          <ul>
            {plan.coverage.map((c, i) => (
              <li key={i}>
                <b>{c.payer}:</b> {POSITION[c.position].toLowerCase()}
                {c.applies_to !== "your_type_of_product" &&
                  (c.applies_to === "similar_product" ? " (similar product)" : " (same condition)")}
                {mark(`coverage.${i}`)}
              </li>
            ))}
          </ul>
          <h2>Billing codes</h2>
          <ul>
            {plan.codes.map((c, i) => (
              <li key={i}>
                <b>{c.code}:</b> {FIT[c.fit].toLowerCase()}
                {mark(`codes.${i}`)}
              </li>
            ))}
            {!plan.codes.length && <li>No close code found</li>}
          </ul>
        </section>
        <section>
          <h2>Evidence to build</h2>
          <ul>{plan.evidence_gaps.slice(0, 3).map((g, i) => <li key={i}>{g.next_study}</li>)}</ul>
          <h2>Break-even</h2>
          <p>
            {!costOk
              ? "Not calculated. No confirmed yearly cost of care."
              : need
                ? need.best > 1
                  ? `At ${dollars(Number(file.price))} per patient per year, the price is higher than the yearly cost of care.`
                  : `At ${dollars(Number(file.price))} per patient per year, it must cut the ${span(cost.low, cost.high, dollars)} yearly cost of care by ${span(need.best, need.worst, percent)}.`
                : `If it cuts the ${span(cost.low, cost.high, dollars)} yearly cost of care by 10%, the most it could charge is ${span(highestPrice(0.1, cost).low, highestPrice(0.1, cost).high, dollars)} per patient per year.`}
            {costOk && mark("care_cost_per_patient_year")}
          </p>
          {value && (
            <p>
              Buyer: {value.buyer} {!value.same_party && `Savings go to: ${value.saver}`}
            </p>
          )}
        </section>
      </div>
      <footer>
        {similar && (
          <p>
            Closest similar product: {similar.record.device_name} ({similar.k_number}).
          </p>
        )}
        {unique.length > 0 && <p>Sources: {unique.map((s) => `${s.title || s.url}${s.date ? ` (${s.date})` : ""}`).join("; ")}.</p>}
        <p>
          Drafted with AI from public sources. Not legal, billing or regulatory advice. Break-even is a target,
          not a savings claim.
        </p>
      </footer>
    </article>
  );
}
