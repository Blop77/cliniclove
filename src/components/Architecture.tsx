"use client";

import { useState } from "react";
import { STEPS } from "./Pipeline";

// Layout of the diagram: sources on the left, agents in two lanes, outputs on the right.
const NODES: { id: string; x: number; y: number; label: string; type: "source" | "tool" | "agent" | "code" | "output" }[] = [
  { id: "ctgov", x: 20, y: 40, label: "ClinicalTrials.gov API", type: "source" },
  { id: "pmc", x: 20, y: 200, label: "PubMed Central", type: "source" },
  { id: "Registry reader", x: 200, y: 40, label: "Registry reader", type: "tool" },
  { id: "Registry agent", x: 380, y: 40, label: "Registry agent", type: "agent" },
  { id: "Paper reader", x: 200, y: 200, label: "Paper reader", type: "tool" },
  { id: "Paper agent", x: 380, y: 200, label: "Paper agent", type: "agent" },
  { id: "quote", x: 380, y: 290, label: "Quote checker", type: "code" },
  { id: "Comparer", x: 560, y: 120, label: "Comparer", type: "agent" },
  { id: "Locator", x: 560, y: 220, label: "Locator", type: "agent" },
  { id: "verdict", x: 740, y: 120, label: "Verdict rules", type: "code" },
  { id: "Referee", x: 740, y: 20, label: "Referee", type: "agent" },
  { id: "Writer", x: 740, y: 220, label: "Writer", type: "agent" },
  { id: "review", x: 920, y: 120, label: "Your review", type: "output" },
  { id: "letter", x: 920, y: 220, label: "Letter + report", type: "output" },
];
const EDGES: [string, string][] = [
  ["ctgov", "Registry reader"], ["Registry reader", "Registry agent"], ["pmc", "Paper reader"], ["Paper reader", "Paper agent"],
  ["Paper agent", "quote"], ["Registry agent", "Comparer"], ["Paper agent", "Comparer"], ["Paper reader", "Locator"], ["Registry agent", "Locator"],
  ["Comparer", "verdict"], ["Locator", "verdict"], ["verdict", "Referee"], ["Referee", "review"], ["verdict", "Writer"], ["verdict", "review"], ["Writer", "letter"], ["review", "Writer"],
];
const W = 150, H = 50;

const EXTRA: Record<string, { does: string; checks: string }> = {
  ctgov: { does: "Public API v2 of ClinicalTrials.gov. Serves the current version of a record only.", checks: "Records edited after the trial started are flagged." },
  pmc: { does: "NCBI E-utilities: the open full text of the paper as JATS XML.", checks: "Papers without free full text are refused rather than guessed." },
  quote: { does: "Plain code. Finds each quoted phrase in the section, table or figure it cites (fragments joined by '…' must appear in order).", checks: "Unverified quotes are dropped and do not count as evidence." },
  verdict: { does: "Plain code. Turns the comparer's match and difference type, and the locator's verified location, into COMPare's four verdicts.", checks: "The model never writes a verdict directly, so every verdict can be traced to its inputs." },
  review: { does: "You can agree with or change any verdict. The counts update and the letter can be redrafted from your verdicts.", checks: "Changes are logged with the time and your note, and exported with the report." },
  letter: { does: "A letter to the editor, a Markdown report and the full JSON of the run.", checks: "Letters that fail a check are shown with the failed check." },
};

const COLOR = { source: "var(--muted)", tool: "var(--muted)", agent: "var(--accent)", code: "var(--v-correct)", output: "var(--v-added)" };

export function Architecture() {
  const [sel, setSel] = useState("Comparer");
  const node = NODES.find((n) => n.id === sel)!;
  const info = STEPS.find((s) => s.agent === sel) ?? EXTRA[sel];
  const pos = (id: string) => NODES.find((n) => n.id === id)!;
  return (
    <div className="space-y-4">
      <div className="overflow-x-auto rounded-2xl border border-line bg-card p-4">
        <svg viewBox="0 0 1090 360" className="min-w-[860px] w-full" role="group" aria-label="Architecture diagram">
          <defs>
            <marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
              <path d="M0 0L10 5L0 10z" fill="var(--muted)" />
            </marker>
          </defs>
          {EDGES.map(([a, b]) => {
            const p = pos(a), q = pos(b);
            const back = q.x < p.x;
            const x1 = p.x + (q.x > p.x ? W : W / 2), y1 = p.y + (q.x > p.x ? H / 2 : q.y > p.y ? H : 0);
            const x2 = q.x + (q.x > p.x ? 0 : W / 2), y2 = q.y + (q.x > p.x ? H / 2 : q.y > p.y ? 0 : H);
            const mx = (x1 + x2) / 2;
            const hot = a === sel || b === sel;
            return (
              <path key={a + b} d={q.x === p.x ? `M${x1} ${y1} L${x2} ${y2}` : `M${x1} ${y1} C${mx} ${y1}, ${mx} ${y2}, ${x2} ${y2}`} fill="none"
                stroke={hot ? "var(--ink)" : "var(--line)"} strokeWidth={hot ? 1.8 : 1.4} strokeDasharray={back ? "4 4" : undefined} markerEnd="url(#arrow)" />
            );
          })}
          {NODES.map((n) => (
            <g key={n.id} role="button" tabIndex={0} aria-pressed={sel === n.id} aria-label={n.label} className="cursor-pointer outline-none"
              onClick={() => setSel(n.id)} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setSel(n.id); } }}>
              <rect x={n.x} y={n.y} width={W} height={H} rx={12} fill={sel === n.id ? `color-mix(in srgb, ${COLOR[n.type]} 16%, var(--card))` : "var(--card)"}
                stroke={sel === n.id ? COLOR[n.type] : "var(--line)"} strokeWidth={sel === n.id ? 2 : 1.2} strokeDasharray={n.type === "source" ? "4 3" : undefined} />
              <text x={n.x + 14} y={n.y + 20} fontSize="10" fill={COLOR[n.type]} style={{ textTransform: "uppercase", letterSpacing: 1 }}>
                {n.type === "agent" ? "AI agent" : n.type === "code" ? "code check" : n.type}
              </text>
              <text x={n.x + 14} y={n.y + 38} fontSize="14" fill="var(--ink)" fontWeight={500}>{n.label}</text>
            </g>
          ))}
        </svg>
      </div>
      <div className="rounded-2xl border border-line bg-card p-5 grid md:grid-cols-2 gap-5 text-sm" aria-live="polite">
        <div><div className="text-xs uppercase tracking-wider" style={{ color: COLOR[node.type] }}>{node.type === "agent" ? "AI agent" : node.type === "code" ? "Code check" : node.type}</div>
          <h3 className="font-serif text-xl font-semibold mt-1">{node.label}</h3><p className="mt-2 leading-relaxed">{info.does}</p></div>
        <div><div className="text-xs uppercase tracking-wider text-muted">What code checks</div><p className="mt-2 leading-relaxed">{info.checks}</p></div>
      </div>
    </div>
  );
}
