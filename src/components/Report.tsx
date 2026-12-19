"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { RunResult, TraceEvent } from "@/lib/pipeline";
import { Pill, Scorecard, Timeline, type Counts } from "./bits";
import { OutcomeMap, AddedOutcomes, locLabel, type Row } from "./OutcomeMap";
import { Drawer, ExcerptView } from "./Drawer";
import { Pipeline, StepDetail, stepStates, useReplay } from "./Pipeline";
import { Letter } from "./Letter";
import { VERDICT, PRESPEC_VERDICTS, DIFFERENCE_LABEL, verdictOf, type Verdict } from "./verdicts";

type StepEvent = Extract<TraceEvent, { type: "step" }>;
export interface CompareKeyItem { id: string; kind: string; verdict: string | null }
export interface Override { verdict: Verdict; note: string; at: string }

// Recorded traces carry no step data; rebuild it from the result so every step can be inspected.
function stepData(r: RunResult): Record<string, unknown> {
  return {
    "Registry reader": r.trial.nctId ? { ...r.trial } : undefined,
    "Registry agent": { outcomes: r.prespecified, source: r.source },
    "Paper reader": r.paper,
    "Paper agent": r.reported,
    Comparer: r.comparison,
    Locator: r.located,
    Referee: r.rulings,
    Writer: r.letter,
  };
}

export function Report({ result, runKey, compareKey, replay = false, live = false, meta, frozen }: {
  frozen?: { agree: number; total: number; commit: string };
  result: RunResult;
  runKey: string; // localStorage key for reviewer overrides
  compareKey?: CompareKeyItem[];
  replay?: boolean; // animate the recorded trace before showing results
  live?: boolean;
  meta?: React.ReactNode;
}) {
  const trace = useMemo(() => result.trace.filter((e): e is StepEvent => e.type === "step"), [result]);
  const { events, done, skip } = useReplay(trace, 6, replay);
  const [step, setStep] = useState<string | null>(null);
  const [filter, setFilter] = useState<Verdict | "added" | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [overrides, setOverrides] = useState<Record<string, Override>>({});
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  // load saved review after hydration (localStorage is not available on the server)
  useEffect(() => {
    const id = requestAnimationFrame(() => {
      try { setOverrides(JSON.parse(localStorage.getItem(`review:${runKey}`) ?? "{}")); } catch {}
      setLoadedKey(runKey);
    });
    return () => cancelAnimationFrame(id);
  }, [runKey]);
  const saveOverrides = useCallback((o: Record<string, Override>) => {
    setOverrides(o);
    if (loadedKey !== runKey) return;
    try { localStorage.setItem(`review:${runKey}`, JSON.stringify(o)); } catch {}
  }, [runKey, loadedKey]);

  const reportedById = useMemo(() => new Map(result.reported.outcomes.map((o) => [o.id, o])), [result]);
  const keyById = useMemo(() => new Map((compareKey ?? []).map((k) => [k.id, k.verdict])), [compareKey]);

  const rows: Row[] = useMemo(() => result.comparison.prespecified.map((p) => {
    const pre = result.prespecified.find((x) => x.id === p.id)!;
    const ov = overrides[p.id];
    return {
      id: p.id, kind: pre.kind, text: pre.text,
      verdict: ov?.verdict ?? (p.verdict as Verdict), modelVerdict: p.verdict as Verdict, overridden: !!ov,
      difference: p.difference, reason: p.reason,
      matched: p.reportedIds.map((id) => reportedById.get(id)!).filter(Boolean),
      location: p.location,
      refereed: !!result.rulings?.some((g) => g.id === p.id && g.applied && g.before !== g.after),
      compare: compareKey ? (keyById.get(p.id) ?? null) : undefined,
    };
  }), [result, overrides, reportedById, compareKey, keyById]);

  const added = result.comparison.newOutcomes.map((n) => ({ r: reportedById.get(n.reportedId)!, verdict: n.verdict as Verdict })).filter((x) => x.r);

  const counts: Counts = useMemo(() => {
    const c = { correct: 0, incorrect: 0, elsewhere: 0, not_reported: 0, undecided: 0, added: added.length, addedUndeclared: added.filter((a) => a.verdict === "new_undisclosed").length, total: rows.length };
    for (const r of rows) c[r.verdict as "correct"] = (c[r.verdict as "correct"] ?? 0) + 1;
    return c;
  }, [rows, added]);

  const agreement = compareKey ? (() => {
    const scored = rows.filter((r) => r.compare && PRESPEC_VERDICTS.includes(r.compare as Verdict));
    return { agree: scored.filter((r) => r.compare === r.verdict).length, total: scored.length };
  })() : null;

  const shownRows = filter && filter !== "added" ? rows.filter((r) => r.verdict === filter) : rows;
  const states = stepStates(events);
  const data = stepData(result);
  const showResults = !replay || done;

  const openRow = rows.find((r) => r.id === open);
  const openReported = !openRow && open ? reportedById.get(open) : undefined;

  return (
    <div className="space-y-8">
      {/* Header */}
      <header className="space-y-3">
        <div className="text-xs uppercase tracking-wider text-muted flex flex-wrap gap-x-3 gap-y-1">
          {result.paper.journal && <span>{result.paper.journal}{result.paper.published ? `, ${result.paper.published.slice(0, 4)}` : ""}</span>}
          {result.trial.nctId && <a className="hover:text-ink underline-offset-2 hover:underline" href={result.trial.sourceUrl} target="_blank" rel="noreferrer">{result.trial.nctId} ↗</a>}
          <a className="hover:text-ink underline-offset-2 hover:underline" href={result.paper.url} target="_blank" rel="noreferrer">{result.paper.pmcid} ↗</a>
          {meta}
        </div>
        <h1 className="font-serif text-3xl sm:text-4xl font-semibold leading-tight tracking-tight max-w-4xl">{result.paper.title || result.trial.title}</h1>
        <p className="text-sm text-muted max-w-3xl">Pre-specified outcomes from: {result.source}.</p>
        {result.trial.warnings.map((w) => (
          <p key={w} className="text-sm rounded-lg px-3 py-2 max-w-3xl" style={{ background: "var(--v-incorrect-bg)", color: "var(--v-incorrect)" }}>⚠ {w}</p>
        ))}
        <Timeline registered={result.trial.firstPosted} start={result.trial.startDate} lastUpdate={result.trial.lastUpdatePosted} published={result.paper.published} />
      </header>

      {/* Pipeline */}
      <section aria-labelledby="pipeline-h">
        <div className="flex items-baseline gap-3 mb-3">
          <h2 id="pipeline-h" className="font-serif text-xl font-semibold">The agents{replay && !done ? ": replaying the recorded run" : ""}</h2>
          {replay && !done && <button type="button" onClick={skip} className="text-sm text-accent">Skip ▸</button>}
          {showResults && (
            <span className="text-xs text-muted">
              {result.seconds} s · {result.usage.calls} model calls · {(result.usage.inputTokens / 1000).toFixed(1)}K in / {(result.usage.outputTokens / 1000).toFixed(1)}K out tokens{live ? "" : " · recorded run"}
            </span>
          )}
        </div>
        <Pipeline events={events} selected={step} onSelect={(a) => setStep(step === a ? null : a)} />
        {step && <StepDetail agent={step} state={{ ...states[step], data: states[step].data ?? data[step] }} onClose={() => setStep(null)} />}
      </section>

      {showResults && (
        <>
          <div className="grid lg:grid-cols-[1fr_auto] gap-4 items-start rise">
            <Scorecard counts={counts} active={filter} onPick={setFilter} />
            {agreement && (
              <aside className="rounded-2xl border border-line bg-card p-5 lg:w-64" aria-label="Agreement with COMPare">
                <div className="text-xs uppercase tracking-wider text-muted">Agreement with COMPare</div>
                <div className="font-serif text-4xl font-semibold tabular-nums mt-1">{agreement.agree}<span className="text-muted text-2xl">/{agreement.total}</span></div>
                <p className="text-xs text-muted mt-2">Verdicts in this replay matching the human COMPare assessors on outcomes they labelled.{Object.keys(overrides).length ? " Includes your edits." : ""}</p>
                {frozen && (
                  <p className="text-xs mt-3 pt-3 border-t border-line">
                    <span className="font-medium">Scored test result: {frozen.agree}/{frozen.total}.</span>{" "}
                    <span className="text-muted">This held-out trial was scored once with frozen code ({frozen.commit}). The replay uses later code, so it may differ; only the scored number counts.</span>
                  </p>
                )}
              </aside>
            )}
          </div>

          {filter !== "added" && (
            <section aria-labelledby="map-h">
              <div className="flex items-baseline gap-3 mb-3">
                <h2 id="map-h" className="font-serif text-xl font-semibold">Promised vs reported</h2>
                <span className="text-xs text-muted">Click any outcome to see the evidence and review the verdict.</span>
                {filter && <button type="button" className="text-sm text-accent ml-auto" onClick={() => setFilter(null)}>Show all</button>}
              </div>
              <OutcomeMap rows={shownRows} onOpen={setOpen} />
            </section>
          )}

          {(filter === null || filter === "added") && (
            <section aria-labelledby="added-h">
              <h2 id="added-h" className="font-serif text-xl font-semibold mb-1">Outcomes the paper added</h2>
              <p className="text-xs text-muted mb-3 max-w-3xl">Reported with results but matching no pre-specified outcome. This count is the least reliable part of ClinicLove: it over-counts compared with COMPare (see Evaluation).</p>
              <AddedOutcomes items={added} onOpen={setOpen} />
            </section>
          )}

          <Letter key={result.paper.pmcid} result={result} rows={rows} overrides={overrides} onCite={setOpen} />

          <ReviewLog overrides={overrides} rows={rows} result={result} onReset={() => saveOverrides({})} />
        </>
      )}

      <Drawer open={!!open} onClose={() => setOpen(null)} title={openRow ? `${openRow.id} · ${openRow.kind} outcome` : openReported ? `${openReported.id} · reported outcome` : ""}>
        {openRow && <RowDetail key={openRow.id} row={openRow} result={result} override={overrides[openRow.id]} onOverride={(o) => {
          const next = { ...overrides };
          if (o) next[openRow.id] = o; else delete next[openRow.id];
          saveOverrides(next);
        }} />}
        {openReported && (
          <>
            <p className="font-serif text-lg">{openReported.measure} <span className="text-muted">· {openReported.timepoint}</span></p>
            <p className="text-sm text-muted">The paper labels it: {openReported.role.replace("_", " ")}.</p>
            {added.find((a) => a.r.id === openReported.id) && <Pill verdict={added.find((a) => a.r.id === openReported.id)!.verdict} />}
            <Evidence list={result.evidence[openReported.id]} />
          </>
        )}
      </Drawer>
    </div>
  );
}

function Evidence({ list }: { list?: RunResult["evidence"][string] }) {
  if (!list?.length) return <p className="text-sm text-muted">No verified quote for this outcome.</p>;
  return <div className="space-y-3">{list.map((ex, i) => <ExcerptView key={i} ex={ex} />)}</div>;
}

function RowDetail({ row, result, override, onOverride }: { row: Row; result: RunResult; override?: Override; onOverride: (o: Override | null) => void }) {
  const [note, setNote] = useState(override?.note ?? "");
  const v = verdictOf(row.verdict);
  return (
    <>
      <section>
        <h3 className="text-xs uppercase tracking-wider text-muted mb-1">Pre-specified</h3>
        <p className="font-serif text-lg leading-snug">{row.text}</p>
      </section>
      <section className="rounded-xl p-4" style={{ background: v.bg }}>
        <div className="flex items-center gap-2 flex-wrap">
          <Pill verdict={row.verdict} />
          {row.overridden && <span className="text-xs text-muted">reviewer&apos;s verdict (model said: {verdictOf(row.modelVerdict).label})</span>}
          {row.difference && row.difference !== "none" && <span className="text-xs" style={{ color: v.color }}>{DIFFERENCE_LABEL[row.difference] ?? row.difference}</span>}
        </div>
        <p className="text-sm mt-2">{v.help}</p>
        {row.reason && <p className="text-sm mt-2"><span className="font-medium">Comparer&apos;s reasoning: </span>{row.reason}</p>}
        {row.compare !== undefined && (
          <p className="text-sm mt-2"><span className="font-medium">COMPare&apos;s human assessors: </span>{row.compare ? verdictOf(row.compare).label : "no label"}</p>
        )}
      </section>

      {result.rulings?.filter((g) => g.id === row.id).map((g) => (
        <section key={g.id} className="rounded-xl border border-line bg-card p-4 text-sm">
          <h3 className="text-xs uppercase tracking-wider text-muted mb-1">Referee re-check</h3>
          <p>
            {g.kind === "switched" ? "The comparer called this outcome switched." : "The locator found it in a results table, but no reported outcome matched."}{" "}
            {g.applied
              ? (g.before === g.after ? <>The referee kept the verdict <b>{verdictOf(g.after).label}</b>.</> : <>The referee changed the verdict from <b>{verdictOf(g.before).label}</b> to <b>{verdictOf(g.after).label}</b>.</>)
              : <>The ruling was not applied, so the verdict stands.</>}
          </p>
          <p className="text-muted mt-1">{g.reason}{g.evidenceUsed.length ? ` (evidence ${g.evidenceUsed.join(", ")})` : ""}</p>
        </section>
      ))}

      {row.location && (
        <section>
          <h3 className="text-xs uppercase tracking-wider text-muted mb-2">Found in the main results ({locLabel(row.location)})</h3>
          <Evidence list={result.evidence[row.id]} />
        </section>
      )}

      <section>
        <h3 className="text-xs uppercase tracking-wider text-muted mb-2">Matched reported outcomes</h3>
        {row.matched.length === 0 ? <p className="text-sm text-muted">None. The comparer found nothing in the paper that measures this outcome at this timepoint.</p> : (
          <div className="space-y-4">
            {row.matched.map((m) => (
              <div key={m.id}>
                <p className="text-sm font-medium mb-2"><span className="font-mono text-muted mr-1.5">{m.id}</span>{m.measure} <span className="text-muted font-normal">· {m.timepoint} · paper calls it {m.role.replace("_", " ")}</span></p>
                <Evidence list={result.evidence[m.id]} />
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="rounded-xl border border-line bg-card p-4">
        <h3 className="font-medium text-sm">Your review</h3>
        <p className="text-xs text-muted mt-1">Agree, or change the verdict. Your changes update the counts and can be used to redraft the letter; they are kept in this browser.</p>
        <div className="flex flex-wrap gap-2 mt-3" role="radiogroup" aria-label="Verdict">
          {PRESPEC_VERDICTS.map((vv) => (
            <button key={vv} type="button" role="radio" aria-checked={row.verdict === vv}
              onClick={() => onOverride(vv === row.modelVerdict ? null : { verdict: vv, note, at: new Date().toISOString() })}
              className="rounded-full border px-3 py-1 text-xs transition"
              style={row.verdict === vv ? { borderColor: VERDICT[vv].color, background: VERDICT[vv].bg, color: VERDICT[vv].color } : { borderColor: "var(--line)" }}>
              {VERDICT[vv].label}{vv === row.modelVerdict ? " (model)" : ""}
            </button>
          ))}
        </div>
        <label className="block mt-3 text-xs text-muted" htmlFor="review-note">Note (optional)</label>
        <textarea id="review-note" value={note} onChange={(e) => setNote(e.target.value)} rows={2}
          onBlur={() => override && onOverride({ ...override, note })}
          className="mt-1 w-full rounded-lg border border-line bg-paper p-2 text-sm" placeholder="Why you changed it" />
        {override && <button type="button" className="text-xs text-accent mt-1" onClick={() => onOverride(null)}>Reset to the model&apos;s verdict</button>}
      </section>
    </>
  );
}

function download(name: string, text: string, type = "text/plain") {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name;
  a.click();
  URL.revokeObjectURL(a.href);
}

export function toMarkdown(result: RunResult, rows: Row[], letter: string): string {
  const lines = [
    `# ${result.paper.title}`, "",
    `- Paper: ${result.paper.pmcid} (${result.paper.url})`,
    result.trial.nctId ? `- Registry: ${result.trial.nctId} (${result.trial.sourceUrl})` : "",
    `- Pre-specified outcomes from: ${result.source}`,
    `- Generated by ClinicLove; machine findings, check before use.`, "",
    "| Id | Pre-specified outcome | Verdict | Reported as | Reviewer |", "|---|---|---|---|---|",
    ...rows.map((r) => `| ${r.id} | ${r.text.replace(/\|/g, "/")} | ${verdictOf(r.verdict).label} | ${r.matched.map((m) => `${m.measure} (${m.timepoint})`).join("; ").replace(/\|/g, "/") || "—"} | ${r.overridden ? `changed from ${verdictOf(r.modelVerdict).label}` : ""} |`),
    "", "## Letter", "", letter,
  ];
  return lines.filter((l) => l !== "").join("\n").replace(/\n## /g, "\n\n## ").replace(/\n\| Id/, "\n\n| Id");
}

function ReviewLog({ overrides, rows, result, onReset }: { overrides: Record<string, Override>; rows: Row[]; result: RunResult; onReset: () => void }) {
  const entries = Object.entries(overrides);
  return (
    <section aria-labelledby="export-h" className="flex flex-wrap items-start gap-6 print:hidden">
      <div className="flex-1 min-w-[260px]">
        <h2 id="export-h" className="font-serif text-xl font-semibold mb-2">Review log</h2>
        {entries.length === 0 ? <p className="text-sm text-muted">No changes yet. Open any outcome to agree with or change its verdict.</p> : (
          <ul className="text-sm space-y-1">
            {entries.map(([id, o]) => {
              const r = rows.find((x) => x.id === id);
              return <li key={id}><span className="font-mono">{id}</span>: {r ? verdictOf(r.modelVerdict).label : "?"} → <b>{verdictOf(o.verdict).label}</b>{o.note ? ` — “${o.note}”` : ""} <span className="text-muted text-xs">{new Date(o.at).toLocaleString()}</span></li>;
            })}
            <li><button type="button" className="text-xs text-accent" onClick={onReset}>Clear all changes</button></li>
          </ul>
        )}
      </div>
      <div className="flex flex-wrap gap-2">
        <button type="button" className="rounded-lg border border-line px-3 py-2 text-sm hover:border-muted"
          onClick={() => download(`cliniclove-${result.paper.pmcid}.md`, toMarkdown(result, rows, (document.getElementById("letter-text") as HTMLTextAreaElement | null)?.value ?? result.letter.letter), "text/markdown")}>Download report (.md)</button>
        <button type="button" className="rounded-lg border border-line px-3 py-2 text-sm hover:border-muted"
          onClick={() => download(`cliniclove-${result.paper.pmcid}.json`, JSON.stringify({ result, review: overrides }, null, 2), "application/json")}>Download data (.json)</button>
        <button type="button" className="rounded-lg border border-line px-3 py-2 text-sm hover:border-muted" onClick={() => window.print()}>Print / PDF</button>
      </div>
    </section>
  );
}
