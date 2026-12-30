"use client";

import { useState } from "react";
import { FIELD_LABELS, type Fact, type FactField, type FdaRecord, type Profile } from "@/lib/schemas";

const STATUS: Record<Fact["status"], string> = {
  stated: "In your summary",
  inferred: "Our reading",
  missing: "Missing",
  founder: "You told us",
  unsure: "For your expert",
};

export default function ConfirmScreen({
  profile,
  record,
  pdfUrl,
  text,
  onChange,
  onConfirm,
  onUpload,
}: {
  profile: Profile;
  record: FdaRecord | null;
  pdfUrl: string | null;
  text: string;
  onChange: (profile: Profile) => void;
  onConfirm: () => void;
  onUpload: () => void;
}) {
  const [active, setActive] = useState<FactField | null>(null);
  const [editing, setEditing] = useState<FactField | null>(null);
  const [draft, setDraft] = useState("");
  const shown = profile.facts.find((f) => f.field === active) ?? null;
  const page = shown?.page || 1;

  const setFact = (field: FactField, value: string, status: Fact["status"]) => {
    onChange({
      ...profile,
      facts: profile.facts.map((f) =>
        f.field === field
          ? {
              ...f,
              value,
              status,
              confidence: status === "founder" ? "high" : "low",
              page: 0,
              quote: "",
              quote_found: null,
            }
          : f,
      ),
    });
    setEditing(null);
  };

  const open = (fact: Fact) => {
    setDraft(fact.value);
    setEditing(fact.field);
  };

  const pending = profile.questions.filter((q) => {
    const fact = profile.facts.find((f) => f.field === q.field);
    return fact && fact.status !== "founder" && fact.status !== "unsure";
  });

  const unproven = profile.facts.filter((f) => f.quote_found === false);

  const editor = (field: FactField) => (
    <form
      className="editor"
      onSubmit={(e) => {
        e.preventDefault();
        setFact(field, draft.trim(), draft.trim() ? "founder" : "missing");
      }}
    >
      <textarea
        autoFocus
        rows={2}
        aria-label={FIELD_LABELS[field]}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
      />
      <div className="row">
        <button className="small solid">Save</button>
        <button type="button" className="small" onClick={() => setFact(field, "", "unsure")}>
          Not sure
        </button>
        <button type="button" className="small" onClick={() => setEditing(null)}>
          Cancel
        </button>
      </div>
    </form>
  );

  return (
    <>
      <h1>Did we read this right?</h1>
      <p className="lead">
        Everything after this relies on these facts. Select one to see where it came from.
      </p>
      {!profile.summary_read && (
        <div className="notice">
          FDA&rsquo;s site wouldn&rsquo;t let us read the summary, so this comes from the basic FDA
          record.{" "}
          {record && (
            <a href={record.summary_url} target="_blank" rel="noreferrer">
              Open the summary
            </a>
          )}{" "}
          and <button className="link" onClick={onUpload}>upload it</button> for a fuller profile.
        </div>
      )}
      {profile.scanned && (
        <div className="notice">
          This looks like a scan, so we couldn&rsquo;t check quotes against the text. Read the facts
          closely.
        </div>
      )}
      <div className="split">
        <section className="doc" aria-label="Your document">
          {shown?.quote && (
            <blockquote>
              &ldquo;{shown.quote}&rdquo;
              <cite>
                {shown.quote_found === false
                  ? "We couldn't find this wording in the document. Check it."
                  : shown.page
                    ? `Page ${shown.page}`
                    : ""}
              </cite>
            </blockquote>
          )}
          {pdfUrl ? (
            <iframe key={page} title="Your 510(k) summary" src={`${pdfUrl}#page=${page}&navpanes=0&view=FitH`} />
          ) : text ? (
            <p className="own-text">{text}</p>
          ) : (
            <p className="empty">
              {record ? `Read from the FDA record for ${record.k_number}.` : "The document isn't kept after a page reload."}
            </p>
          )}
        </section>
        <section aria-label="Facts">
          {pending.length > 0 && (
            <div className="questions">
              <h2>
                {pending.length === 1 ? "One question" : `${pending.length} questions`} that would sharpen
                your plan
              </h2>
              {pending.map((q) => (
                <div key={q.field}>
                  <strong>{q.question}</strong>
                  <p>{q.why}</p>
                  {editing === q.field ? (
                    editor(q.field)
                  ) : (
                    <div className="row">
                      <button
                        className="small solid"
                        onClick={() => open(profile.facts.find((f) => f.field === q.field)!)}
                      >
                        Answer
                      </button>
                      <button className="small" onClick={() => setFact(q.field, "", "unsure")}>
                        Not sure
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
          {profile.conflicts.map((c, i) => (
            <div className="notice" key={i}>
              <strong>{FIELD_LABELS[c.field]}:</strong> {c.detail}
            </div>
          ))}
          {unproven.length > 0 && (
            <div className="notice">
              We couldn&rsquo;t find the wording behind{" "}
              {unproven.map((f) => FIELD_LABELS[f.field].toLowerCase()).join(", ")}, so your plan will leave
              it out. If it&rsquo;s right, choose Edit, then Save to keep it.
            </div>
          )}
          <ul className="facts">
            {profile.facts.map((fact) => {
              const asked = pending.some((q) => q.field === fact.field);
              return (
                <li key={fact.field} className={active === fact.field ? "active" : ""}>
                  {editing === fact.field && !asked ? (
                    <>
                      <span className="fact-label">{FIELD_LABELS[fact.field]}</span>
                      {editor(fact.field)}
                    </>
                  ) : (
                    <>
                      <button className="fact" onClick={() => setActive(fact.field)}>
                        <span className="fact-label">{FIELD_LABELS[fact.field]}</span>
                        <span className="fact-value">
                          {fact.value || (fact.status === "unsure" ? "Not sure" : "Not in the material")}
                        </span>
                        <span className={`tag ${fact.quote_found === false ? "bad" : fact.status}`}>
                          {fact.quote_found === false ? "Quote not found" : STATUS[fact.status]}
                        </span>
                      </button>
                      <button
                        className="small"
                        aria-label={`Edit ${FIELD_LABELS[fact.field]}`}
                        onClick={() => open(fact)}
                      >
                        {fact.value ? "Edit" : "Add"}
                      </button>
                    </>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      </div>
      <div className="actions">
        <button className="primary" onClick={onConfirm}>
          These facts are right
        </button>
        <span>Next, we look for similar products in FDA records.</span>
      </div>
    </>
  );
}
