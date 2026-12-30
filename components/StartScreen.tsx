"use client";

import { useState } from "react";
import type { FdaRecord } from "@/lib/schemas";

export type StartInput = {
  file: File | null;
  pdf?: string;
  text: string;
  record: FdaRecord | null;
  relation: "mine" | "similar" | null;
};

const MAX_MB = 20;

const toBase64 = (file: File) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1] ?? "");
    reader.onerror = () => reject(new Error("That file couldn't be read."));
    reader.readAsDataURL(file);
  });

export default function StartScreen({
  busy,
  onStart,
}: {
  busy: boolean;
  onStart: (input: StartInput) => void;
}) {
  const [file, setFile] = useState<File | null>(null);
  const [number, setNumber] = useState("");
  const [record, setRecord] = useState<FdaRecord | null>(null);
  const [relation, setRelation] = useState<"mine" | "similar" | null>(null);
  const [text, setText] = useState("");
  const [agreed, setAgreed] = useState(false);
  const [looking, setLooking] = useState(false);
  const [error, setError] = useState("");
  const [dragging, setDragging] = useState(false);

  function choose(next: File | undefined) {
    setError("");
    if (!next) return;
    if (next.type !== "application/pdf" && !next.name.toLowerCase().endsWith(".pdf")) {
      return setError("That file isn't a PDF. Save the summary as a PDF and try again.");
    }
    if (next.size > MAX_MB * 1024 * 1024) {
      return setError(`That PDF is over ${MAX_MB} MB. Upload only the 510(k) summary section.`);
    }
    setFile(next);
  }

  async function find(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    setRecord(null);
    setRelation(null);
    setLooking(true);
    try {
      const response = await fetch(`/api/fda?number=${encodeURIComponent(number)}`);
      const body = await response.json();
      if (response.ok) setRecord(body);
      else setError(body.message);
    } catch {
      setError("The FDA lookup failed. Check your connection and try again.");
    }
    setLooking(false);
  }

  async function start() {
    setError("");
    try {
      onStart({
        file,
        pdf: file ? await toBase64(file) : undefined,
        text: text.trim(),
        record: relation ? record : null,
        relation: record ? relation : null,
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : "That file couldn't be read.");
    }
  }

  const hasProduct =
    Boolean(file) || relation === "mine" || (relation === "similar" && text.trim().length > 30);

  return (
    <div className="start">
      <h1>FDA clearance lets you sell it. It doesn&rsquo;t mean anyone will pay for it.</h1>
      <p className="lead">
        Upload your 510(k) summary, draft or final. You&rsquo;ll see how products like yours get paid
        for, and leave with a sourced draft plan.
      </p>

      <div className="two">
        <section className="card">
          <h2>Upload a 510(k) summary</h2>
          <label
            className={`drop ${dragging ? "over" : ""}`}
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragging(false);
              choose(e.dataTransfer.files[0]);
            }}
          >
            <input
              type="file"
              accept="application/pdf,.pdf"
              onChange={(e) => choose(e.target.files?.[0])}
            />
            <strong>{file ? file.name : "Choose a PDF or drop it here"}</strong>
            <span>
              {file ? "Click to choose a different file" : "A draft works. You don't need clearance yet."}
            </span>
          </label>
        </section>

        <section className="card">
          <h2>Or enter a 510(k) number</h2>
          <form className="row" onSubmit={find}>
            <input
              type="text"
              aria-label="510(k) number"
              placeholder="K123456"
              value={number}
              onChange={(e) => setNumber(e.target.value)}
            />
            <button disabled={looking || !number.trim()}>{looking ? "Looking" : "Look it up"}</button>
          </form>
          {record && (
            <div className="found">
              <strong>{record.device_name}</strong>
              <span>
                {record.applicant}, cleared {record.decision_date}
              </span>
              <fieldset>
                <legend>Is this your product or a similar one?</legend>
                {(["mine", "similar"] as const).map((r) => (
                  <label key={r} className="pill">
                    <input
                      type="radio"
                      name="relation"
                      checked={relation === r}
                      onChange={() => setRelation(r)}
                    />
                    {r === "mine" ? "It's mine" : "It's similar to mine"}
                  </label>
                ))}
              </fieldset>
              {relation === "mine" && !file && (
                <p className="hint">
                  FDA&rsquo;s site sometimes blocks tools from reading summaries. For a fuller result,{" "}
                  <a href={record.summary_url} target="_blank" rel="noreferrer">
                    open the summary
                  </a>{" "}
                  and upload it on the left.
                </p>
              )}
              {relation === "similar" && (
                <label className="stack">
                  What does yours do, and how is it different?
                  <textarea
                    rows={4}
                    value={text}
                    onChange={(e) => setText(e.target.value)}
                    placeholder="What it does, which patients, where it's used, and what the clinician does with it"
                  />
                </label>
              )}
            </div>
          )}
        </section>
      </div>

      <label className="consent">
        <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} />
        <span>
          I understand that what I upload is sent to Anthropic, the company that runs the AI, and may be
          kept there for 30 days. It contains no patient information, and I&rsquo;m allowed to share it.
          Web searches leave out your company and product names.
        </span>
      </label>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <button className="primary" disabled={!hasProduct || !agreed || busy} onClick={start}>
        {busy ? "Reading your summary" : "Read my summary"}
      </button>
    </div>
  );
}
