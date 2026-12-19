"use client";

import { useEffect, useState } from "react";
import type { TraceEvent } from "@/lib/pipeline";

type StepEvent = Extract<TraceEvent, { type: "step" }>;

export const STEPS: { agent: string; kind: "tool" | "agent"; does: string; checks: string }[] = [
  { agent: "Registry reader", kind: "tool", does: "Fetches the trial's record from ClinicalTrials.gov: registered outcomes, dates and linked papers.", checks: "Flags records edited after the trial started." },
  { agent: "Registry agent", kind: "agent", does: "Splits each registered outcome into single items: one measure at one timepoint.", checks: "Code checks that every item comes from a real registry entry and restores any entry the model skipped." },
  { agent: "Paper reader", kind: "tool", does: "Fetches the full text from PubMed Central and splits it into citable sections, tables and figures.", checks: "Only open full text is used." },
  { agent: "Paper agent", kind: "agent", does: "Lists every outcome the paper reports, each with a location and a verbatim quote.", checks: "Code checks every quote against the cited section or table; unverified quotes do not count." },
  { agent: "Comparer", kind: "agent", does: "Matches each pre-specified outcome to reported ones and names the type of difference.", checks: "The verdict is derived in code from the match and the difference type; skipped outcomes are re-asked." },
  { agent: "Locator", kind: "agent", does: "Looks only at the results tables and figures for each pre-specified outcome.", checks: "A location counts only if its quote is found in that table or figure." },
  { agent: "Referee", kind: "agent", does: "Re-checks disputed outcomes (called switched, or found only by the locator) with a fresh context and only verified evidence.", checks: "It must cite evidence keys; code re-derives the verdict, and a ruling without valid evidence leaves the verdict as it was." },
  { agent: "Writer", kind: "agent", does: "Drafts a letter to the editor from the verdicts.", checks: "Code checks every cited outcome exists, the wording fits its verdict, and the counts are stated." },
];

export type StepState = { status: "waiting" | "running" | "done" | "error" | "skipped"; message?: string; ms?: number; data?: unknown };

export function stepStates(events: StepEvent[]): Record<string, StepState> {
  const s: Record<string, StepState> = {};
  for (const st of STEPS) s[st.agent] = { status: "waiting" };
  for (const e of events) {
    s[e.agent] = { status: e.status === "start" ? "running" : e.status, message: e.message, ms: e.ms, data: e.data ?? s[e.agent]?.data };
  }
  return s;
}

// Replays a recorded trace, compressed so the whole run plays in about `seconds`.
export function useReplay(trace: StepEvent[], seconds = 7, enabled = true) {
  const [shown, setShown] = useState(enabled ? 0 : trace.length);
  useEffect(() => {
    if (!enabled) return;
    const total = Math.max(...trace.map((e) => e.t), 1);
    const timers = trace.map((e, i) => setTimeout(() => setShown((n) => Math.max(n, i + 1)), 300 + (e.t / total) * seconds * 1000));
    return () => timers.forEach(clearTimeout);
  }, [trace, seconds, enabled]);
  return { events: trace.slice(0, shown), done: shown >= trace.length, skip: () => setShown(trace.length) };
}

function Icon({ status }: { status: StepState["status"] }) {
  if (status === "running") return <span className="pulse-dot inline-block w-2.5 h-2.5 rounded-full bg-accent" aria-hidden="true" />;
  if (status === "done") return <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><path d="M2.5 7.5l3 3 6-7" fill="none" stroke="var(--v-correct)" strokeWidth="2" strokeLinecap="round" /></svg>;
  if (status === "error") return <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><path d="M3 3l8 8M11 3l-8 8" stroke="var(--v-missing)" strokeWidth="2" strokeLinecap="round" /></svg>;
  if (status === "skipped") return <span className="inline-block w-2.5 h-[2px] bg-muted" aria-hidden="true" />;
  return <span className="inline-block w-2.5 h-2.5 rounded-full border border-line" aria-hidden="true" />;
}

export function Pipeline({ events, selected, onSelect }: { events: StepEvent[]; selected?: string | null; onSelect?: (agent: string) => void }) {
  const states = stepStates(events);
  return (
    <ol className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2" aria-label="Agent pipeline">
      {STEPS.map((st, i) => {
        const s = states[st.agent];
        const active = s.status === "running";
        return (
          <li key={st.agent} className="relative">
            <button type="button" onClick={() => onSelect?.(st.agent)} disabled={s.status === "waiting"}
              aria-pressed={selected === st.agent} title={st.kind === "agent" ? "A model does the work; code checks its output" : "Plain code, no model"} aria-label={`${st.agent}: ${s.status}${s.message ? `. ${s.message}` : ""}`}
              className={`w-full h-full text-left rounded-xl border p-3 transition bg-card disabled:cursor-default
                ${selected === st.agent ? "border-ink shadow-sm" : active ? "border-accent" : "border-line hover:border-muted"}
                ${s.status === "waiting" ? "opacity-55" : ""}`}>
              <div className="flex items-center gap-2 text-[11px] uppercase tracking-wide text-muted">
                <span className="tabular-nums">{i + 1}</span>
                <span className={`rounded px-1.5 py-px ${st.kind === "agent" ? "bg-[var(--v-elsewhere-bg)] text-[var(--v-elsewhere)]" : "bg-[var(--v-undecided-bg)]"}`}>
                  {st.kind === "agent" ? "AI" : "tool"}
                </span>
                <span className="flex-1" />
                <Icon status={s.status} />
              </div>
              <div className="font-medium text-sm mt-1.5">{st.agent}</div>
              <div className="text-xs text-muted mt-1 line-clamp-3 min-h-[3em]">
                {s.status === "waiting" ? "" : s.message}
              </div>
              {s.ms != null && <div className="text-[11px] text-muted mt-1 tabular-nums">{(s.ms / 1000).toFixed(1)} s</div>}
            </button>
          </li>
        );
      })}
    </ol>
  );
}

export function StepDetail({ agent, state, onClose }: { agent: string; state: StepState; onClose: () => void }) {
  const st = STEPS.find((s) => s.agent === agent)!;
  return (
    <div className="rise rounded-xl border border-line bg-card p-4 mt-3 text-sm">
      <div className="flex items-start gap-3">
        <div className="flex-1">
          <div className="font-medium">{agent}</div>
          <p className="text-muted mt-1">{st.does}</p>
          <p className="mt-2"><span className="font-medium">Checks in code: </span>{st.checks}</p>
          {state.message && <p className="mt-2"><span className="font-medium">This run: </span>{state.message}</p>}
        </div>
        <button type="button" onClick={onClose} className="text-muted hover:text-ink" aria-label="Close step details">✕</button>
      </div>
      {state.data != null && (
        <details className="mt-3">
          <summary className="cursor-pointer text-accent">Raw output (JSON)</summary>
          <pre className="mt-2 max-h-80 overflow-auto text-xs font-mono bg-paper rounded-lg p-3">{JSON.stringify(state.data, null, 2)}</pre>
        </details>
      )}
    </div>
  );
}
