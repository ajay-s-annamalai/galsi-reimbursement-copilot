"use client";

import { useEffect, useState } from "react";
import { KEY_HEADER, looksLikeKey } from "@/lib/key";
import { loadKey, saveKey } from "./state";

export default function ApiKey() {
  const [key, setKey] = useState("");
  const [onServer, setOnServer] = useState<boolean | null>(null);
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState("");
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const saved = loadKey();
    setKey(saved);
    fetch("/api/key")
      .then((r) => r.json())
      .then((body: { onServer: boolean }) => {
        setOnServer(body.onServer);
        if (!saved && !body.onServer) setOpen(true);
      })
      .catch(() => setOnServer(false));
  }, []);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const next = draft.trim();
    setError("");
    if (!looksLikeKey(next)) {
      return setError("That doesn't look like a Claude API key. It should start with sk-ant-.");
    }
    setChecking(true);
    try {
      const response = await fetch("/api/key", { method: "POST", headers: { [KEY_HEADER]: next } });
      if (response.ok) {
        saveKey(next);
        setKey(next);
        setDraft("");
        setOpen(false);
      } else {
        setError((await response.json()).message);
      }
    } catch {
      setError("The app's server didn't respond. Is it still running?");
    }
    setChecking(false);
  }

  function remove() {
    saveKey("");
    setKey("");
    setError("");
    setOpen(!onServer);
  }

  const status = key
    ? `Using your key ending in ${key.slice(-4)}`
    : onServer
      ? "Using the key in .env.local"
      : onServer === false
        ? "Add a Claude API key to start"
        : "";

  return (
    <section className="key" aria-label="Claude API key">
      <div className="row">
        <span className={!key && onServer === false ? "error" : undefined}>{status}</span>
        {!open && (
          <button className="link" onClick={() => setOpen(true)}>
            {key ? "Change" : onServer ? "Use a different key" : "Add key"}
          </button>
        )}
        {key && (
          <button className="link" onClick={remove}>
            Remove
          </button>
        )}
      </div>
      {open && (
        <form className="row" onSubmit={submit}>
          <input
            type="password"
            aria-label="Claude API key"
            placeholder="Paste your key, sk-ant-..."
            autoComplete="off"
            spellCheck={false}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
          />
          <button className="solid" disabled={checking || !draft.trim()}>
            {checking ? "Checking" : "Save key"}
          </button>
          {(key || onServer) && (
            <button
              type="button"
              className="quiet"
              onClick={() => {
                setOpen(false);
                setDraft("");
                setError("");
              }}
            >
              Cancel
            </button>
          )}
        </form>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {open && (
        <p className="hint">
          Get a key from the{" "}
          <a href="https://platform.claude.com/settings/keys" target="_blank" rel="noreferrer">
            Claude Console
          </a>
          . It stays in this browser tab and is forgotten when you close it. Runs are billed to this key.
        </p>
      )}
    </section>
  );
}
