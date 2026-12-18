"use client";

import { verdictOf, VERDICT, PRESPEC_VERDICTS, type Verdict } from "./verdicts";

export function Pill({ verdict, size = "sm", title }: { verdict: string; size?: "xs" | "sm"; title?: string }) {
  const v = verdictOf(verdict);
  return (
    <span
      title={title ?? v.help}
      className={`inline-flex items-center gap-1.5 rounded-full font-medium whitespace-nowrap ${size === "xs" ? "text-[11px] px-2 py-0.5" : "text-xs px-2.5 py-1"}`}
      style={{ color: v.color, background: v.bg }}
    >
      <span className="inline-block w-1.5 h-1.5 rounded-full" style={{ background: v.color }} aria-hidden="true" />
      {v.short}
    </span>
  );
}

export interface Counts { correct: number; incorrect: number; elsewhere: number; not_reported: number; undecided: number; added: number; addedUndeclared: number; total: number }

export function Scorecard({ counts, active, onPick }: { counts: Counts; active: Verdict | "added" | null; onPick: (v: Verdict | "added" | null) => void }) {
  const segs = [...PRESPEC_VERDICTS, "undecided" as Verdict].filter((v) => counts[v as keyof Counts] > 0);
  const share = counts.total ? Math.round((100 * counts.correct) / counts.total) : 0;
  return (
    <section aria-label="Summary" className="rounded-2xl border border-line bg-card p-5 sm:p-6">
      <div className="flex flex-wrap items-end gap-x-8 gap-y-3">
        <div>
          <div className="font-serif text-5xl font-semibold tabular-nums leading-none">
            {counts.correct}<span className="text-muted text-3xl">/{counts.total}</span>
          </div>
          <div className="text-sm text-muted mt-2">pre-specified outcomes reported as pre-specified ({share}%)</div>
        </div>
        <div className="flex-1 min-w-[220px]">
          <div className="flex h-3 rounded-full overflow-hidden bg-line" role="img"
            aria-label={segs.map((v) => `${counts[v as keyof Counts]} ${VERDICT[v].label}`).join(", ")}>
            {segs.map((v) => (
              <div key={v} style={{ width: `${(100 * counts[v as keyof Counts]) / counts.total}%`, background: VERDICT[v].color }}
                className={`transition-opacity ${active && active !== v ? "opacity-30" : ""}`} />
            ))}
          </div>
        </div>
      </div>
      <div className="mt-5 flex flex-wrap gap-2" role="group" aria-label="Filter outcomes by verdict">
        {[...PRESPEC_VERDICTS, "undecided" as Verdict].map((v) => {
          const n = counts[v as keyof Counts];
          if (v === "undecided" && n === 0) return null;
          return (
            <button key={v} type="button" onClick={() => onPick(active === v ? null : v)} aria-pressed={active === v}
              className={`rounded-xl border px-3 py-2 text-left transition ${active === v ? "border-ink" : "border-line hover:border-muted"}`}>
              <div className="text-xl font-semibold tabular-nums" style={{ color: VERDICT[v].color }}>{n}</div>
              <div className="text-xs text-muted">{VERDICT[v].label}</div>
            </button>
          );
        })}
        <button type="button" onClick={() => onPick(active === "added" ? null : "added")} aria-pressed={active === "added"}
          className={`rounded-xl border px-3 py-2 text-left transition ${active === "added" ? "border-ink" : "border-line hover:border-muted"}`}>
          <div className="text-xl font-semibold tabular-nums" style={{ color: "var(--v-added)" }}>{counts.added}</div>
          <div className="text-xs text-muted">Added outcomes ({counts.addedUndeclared} not declared)</div>
        </button>
      </div>
    </section>
  );
}

function fmt(d?: string) {
  if (!d) return "";
  const [y, m, day] = d.split("-");
  const month = m ? new Date(2000, +m - 1).toLocaleString("en", { month: "short" }) : "";
  return [day ? +day : "", month, y].filter(Boolean).join(" ");
}

export function Timeline({ registered, start, lastUpdate, published }: { registered?: string; start?: string; lastUpdate?: string; published?: string }) {
  const pts = [
    { key: "Registered", d: registered },
    { key: "Trial started", d: start },
    { key: "Paper published", d: published },
    { key: "Registry last edited", d: lastUpdate, warn: !!(lastUpdate && start && lastUpdate > start) },
  ].filter((p) => p.d) as { key: string; d: string; warn?: boolean }[];
  if (pts.length < 2) return null;
  pts.sort((a, b) => (a.d < b.d ? -1 : 1));
  const t = (d: string) => new Date(d.length === 4 ? `${d}-06` : d.length === 7 ? `${d}-15` : d).getTime();
  const lo = t(pts[0].d), hi = t(pts[pts.length - 1].d), span = Math.max(hi - lo, 1);
  // labels alternate above and below the line so close dates do not collide
  return (
    <figure aria-label="Trial timeline" className="pt-1">
      <div className="relative h-24 mx-14">
        <div className="absolute left-0 right-0 top-1/2 h-px bg-line" />
        {pts.map((p, i) => {
          const x = (100 * (t(p.d) - lo)) / span;
          const up = i % 2 === 1;
          const col = p.warn ? "var(--v-incorrect)" : "var(--ink)";
          return (
            <div key={p.key} className="absolute top-1/2" style={{ left: `${x}%` }}>
              <div className="w-2.5 h-2.5 rounded-full -translate-x-1/2 -translate-y-1/2" style={{ background: col }} />
              <div className={`absolute -translate-x-1/2 text-[11px] text-center whitespace-nowrap leading-tight ${up ? "bottom-3" : "top-3"}`}>
                <div className="font-medium" style={{ color: col }}>{p.key}</div>
                <div className="text-muted">{fmt(p.d)}</div>
              </div>
            </div>
          );
        })}
      </div>
    </figure>
  );
}
