"use client";

import { useState } from "react";
import type { RunResult } from "@/lib/pipeline";
import type { Row } from "./OutcomeMap";
import type { Override } from "./Report";
import { verdictOf } from "./verdicts";

export function Letter({ result, rows, overrides, onCite }: { result: RunResult; rows: Row[]; overrides: Record<string, Override>; onCite: (id: string) => void }) {
  const [text, setText] = useState(result.letter.letter);
  const [problems, setProblems] = useState(result.letter.problems);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [copied, setCopied] = useState(false);
  const edited = Object.keys(overrides).length > 0;
  const ids = new Set([...rows.map((r) => r.id), ...result.reported.outcomes.map((o) => o.id)]);

  async function redraft() {
    setBusy(true); setErr("");
    try {
      const comparison = {
        ...result.comparison,
        prespecified: result.comparison.prespecified.map((p) => {
          const o = overrides[p.id];
          return o ? { ...p, verdict: o.verdict, reason: `A reviewer set this verdict${o.note ? `: ${o.note}` : "."}` } : p;
        }),
      };
      const res = await fetch("/api/letter", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: result.paper.title, source: result.source, paper: result.paper.pmcid, prespecified: result.prespecified, reported: result.reported.outcomes, comparison }),
      });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error ?? `HTTP ${res.status}`);
      setText(j.letter); setProblems(j.problems);
    } catch (e) { setErr((e as Error).message); }
    setBusy(false);
  }

  const parts = text.split(/(\[[PSR]\d+\])/g);
  return (
    <section aria-labelledby="letter-h" className="rounded-2xl border border-line bg-card">
      <div className="flex flex-wrap items-center gap-2 px-5 py-3 border-b border-line print:hidden">
        <h2 id="letter-h" className="font-serif text-xl font-semibold flex-1">Draft letter to the editor</h2>
        {edited && <button type="button" disabled={busy} onClick={redraft} className="rounded-lg bg-ink text-paper px-3 py-1.5 text-sm disabled:opacity-60">{busy ? "Redrafting…" : "Redraft with your review"}</button>}
        <button type="button" onClick={() => setEditing(!editing)} className="rounded-lg border border-line px-3 py-1.5 text-sm hover:border-muted">{editing ? "Done" : "Edit"}</button>
        <button type="button" onClick={async () => { await navigator.clipboard.writeText(text); setCopied(true); setTimeout(() => setCopied(false), 1500); }}
          className="rounded-lg border border-line px-3 py-1.5 text-sm hover:border-muted">{copied ? "Copied ✓" : "Copy"}</button>
      </div>
      <div className="px-5 py-4">
        <textarea id="letter-text" value={text} onChange={(e) => setText(e.target.value)} rows={14} hidden={!editing}
          className="w-full rounded-lg border border-line bg-paper p-3 font-serif text-[15px] leading-relaxed" aria-label="Letter text" />
        {!editing && (
          <div className="font-serif text-[15px] leading-relaxed whitespace-pre-wrap max-w-3xl">
            {parts.map((p, i) => {
              const id = p.match(/^\[([PSR]\d+)\]$/)?.[1];
              if (!id || !ids.has(id)) return <span key={i}>{p}</span>;
              const row = rows.find((r) => r.id === id);
              return (
                <button key={i} type="button" onClick={() => onCite(id)} title={row ? verdictOf(row.verdict).label : "Reported outcome"}
                  className="font-mono text-[12px] align-baseline rounded px-1 mx-px underline-offset-2 hover:underline"
                  style={{ background: row ? verdictOf(row.verdict).bg : "var(--v-added-bg)", color: row ? verdictOf(row.verdict).color : "var(--v-added)" }}>
                  {id}
                </button>
              );
            })}
          </div>
        )}
        <div className="mt-4 text-xs flex flex-wrap gap-x-4 gap-y-1 print:hidden">
          {problems.length === 0
            ? <span style={{ color: "var(--v-correct)" }}>✓ Every cited outcome exists · ✓ wording fits each verdict · ✓ counts stated</span>
            : problems.map((p) => <span key={p} style={{ color: "var(--v-incorrect)" }}>⚠ {p}</span>)}
          {err && <span style={{ color: "var(--v-missing)" }}>Redraft failed: {err}</span>}
        </div>
      </div>
    </section>
  );
}
