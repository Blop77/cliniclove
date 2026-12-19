"use client";

import type { RunResult } from "@/lib/pipeline";
import { Pill } from "./bits";
import { verdictOf, DIFFERENCE_LABEL, type Verdict } from "./verdicts";

type Reported = RunResult["reported"]["outcomes"][number];

export interface Row {
  id: string;
  kind: "primary" | "secondary";
  text: string;
  verdict: Verdict; // after any human override
  modelVerdict: Verdict;
  overridden: boolean;
  difference?: string;
  reason: string;
  matched: Reported[];
  location?: string;
  refereed?: boolean; // the referee changed this verdict
  compare?: string | null; // COMPare's verdict, in replays of the evaluation trials
}

function locLabel(loc: string) {
  return loc.replace(/^tbl-/, "Table ").replace(/^fig-/, "Figure ").replace(/^sec-\d+/, "Text").replace(/^abstract$/, "Abstract");
}

function Connector({ verdict }: { verdict: Verdict }) {
  const v = verdictOf(verdict);
  const dashed = verdict === "not_reported" || verdict === "undecided";
  return (
    <svg className="hidden md:block absolute inset-x-0 top-1/2 -translate-y-1/2 w-full h-6 pointer-events-none" viewBox="0 0 100 24" preserveAspectRatio="none" aria-hidden="true">
      <path d="M-14 12 L 114 12" fill="none" stroke={v.color} strokeWidth="2" vectorEffect="non-scaling-stroke"
        strokeDasharray={dashed ? "4 4" : undefined} />
    </svg>
  );
}

export function OutcomeMap({ rows, onOpen }: { rows: Row[]; onOpen: (id: string) => void }) {
  return (
    <div role="list" aria-label="Pre-specified outcomes and what the paper reported" className="space-y-2">
      <div className="hidden md:grid grid-cols-[minmax(0,1fr)_150px_minmax(0,1fr)] gap-3 text-[11px] uppercase tracking-wider text-muted px-1">
        <div>Pre-specified (promised)</div>
        <div className="text-center">Verdict</div>
        <div>Reported in the paper</div>
      </div>
      {rows.map((r, i) => {
        const v = verdictOf(r.verdict);
        return (
          <div role="listitem" key={r.id} className="rise" style={{ animationDelay: `${Math.min(i * 40, 600)}ms` }}>
            <button type="button" onClick={() => onOpen(r.id)}
              className="group w-full text-left grid md:grid-cols-[minmax(0,1fr)_150px_minmax(0,1fr)] gap-3 items-center md:min-h-[5.5rem] rounded-xl p-1 hover:bg-card focus-visible:bg-card transition"
              aria-label={`${r.id}: ${r.text}. Verdict: ${v.label}. Open details.`}>
              <div className="rounded-xl border border-line bg-card p-3 group-hover:border-muted transition">
                <div className="flex items-center gap-2 text-[11px] text-muted">
                  <span className="font-mono font-medium text-ink">{r.id}</span>
                  <span>{r.kind}</span>
                  {r.compare !== undefined && (
                    <span className="ml-auto flex items-center gap-1" title={`COMPare's verdict: ${r.compare ? verdictOf(r.compare).label : "not labelled"}`}>
                      COMPare {r.compare ? <Pill verdict={r.compare} size="xs" /> : "—"}
                      {r.compare && r.compare !== "insufficient" && (r.compare === r.verdict
                        ? <span style={{ color: "var(--v-correct)" }} aria-label="agrees">✓</span>
                        : <span style={{ color: "var(--v-missing)" }} aria-label="disagrees">≠</span>)}
                    </span>
                  )}
                </div>
                <p className="text-sm mt-1 line-clamp-3">{r.text}</p>
              </div>
              <div className="relative flex md:flex-col items-center md:justify-center gap-1 md:self-stretch">
                <Connector verdict={r.verdict} />
                <span className="relative flex items-center gap-1 rounded-full bg-paper">
                  <Pill verdict={r.verdict} />
                  {r.refereed && !r.overridden && <span className="text-[10px] text-muted" title="Verdict changed by the referee after re-checking the evidence">refereed</span>}
                  {r.overridden && <span className="text-[10px] text-muted" title={`Changed by a reviewer from "${verdictOf(r.modelVerdict).label}"`}>edited</span>}
                </span>
                {r.difference && r.difference !== "none" && (
                  <span className="md:absolute md:top-[calc(50%+16px)] md:inset-x-0 text-[11px] text-muted text-center leading-tight">{DIFFERENCE_LABEL[r.difference] ?? r.difference}</span>
                )}
              </div>
              <div className={`rounded-xl p-3 min-h-[3.5rem] transition ${r.matched.length || r.location ? "border border-line bg-card group-hover:border-muted" : "border border-dashed"}`}
                style={r.matched.length || r.location ? undefined : { borderColor: v.color, color: v.color }}>
                {r.matched.length === 0 ? (
                  <p className="text-sm" style={r.location ? { color: "var(--ink)" } : undefined}>
                    {r.location ? "Found only by the results-table check" : "No result found in the paper"}
                  </p>
                ) : (
                  <ul className="space-y-1">
                    {r.matched.slice(0, 3).map((m) => (
                      <li key={m.id} className="text-sm">
                        <span className="font-mono text-[11px] text-muted mr-1.5">{m.id}</span>
                        {m.measure} <span className="text-muted">· {m.timepoint}</span>
                        {!m.hasResult && <span className="block text-[11px]" style={{ color: "var(--v-missing)" }}>measured, but no result given</span>}
                        {m.hasResult && !m.inResultsTable && !r.location && <span className="block text-[11px]" style={{ color: "var(--v-elsewhere)" }}>result in the text only</span>}
                      </li>
                    ))}
                    {r.matched.length > 3 && <li className="text-xs text-muted">+{r.matched.length - 3} more</li>}
                  </ul>
                )}
                {r.location && (
                  <span className="inline-flex items-center gap-1 mt-1.5 text-[11px] rounded px-1.5 py-0.5" style={{ background: "var(--v-correct-bg)", color: "var(--v-correct)" }}>
                    ✓ {locLabel(r.location)}, quote verified
                  </span>
                )}
              </div>
            </button>
          </div>
        );
      })}
    </div>
  );
}

export function AddedOutcomes({ items, onOpen }: { items: { r: Reported; verdict: Verdict }[]; onOpen: (id: string) => void }) {
  if (!items.length) return <p className="text-sm text-muted">The paper reports no outcomes beyond the pre-specified ones.</p>;
  return (
    <ul className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2">
      {items.map(({ r, verdict }) => (
        <li key={r.id}>
          <button type="button" onClick={() => onOpen(r.id)} className="w-full h-full text-left rounded-xl border border-line bg-card p-3 hover:border-muted transition">
            <div className="flex items-center gap-2 text-[11px] text-muted">
              <span className="font-mono font-medium text-ink">{r.id}</span>
              <span>paper calls it {r.role.replace("_", " ")}</span>
              <span className="ml-auto"><Pill verdict={verdict} size="xs" /></span>
            </div>
            <p className="text-sm mt-1">{r.measure} <span className="text-muted">· {r.timepoint}</span></p>
          </button>
        </li>
      ))}
    </ul>
  );
}

export { locLabel };
