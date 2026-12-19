import type { Metadata } from "next";
import Link from "next/link";
import { readFileSync } from "node:fs";
import path from "node:path";
import { VERDICT, type Verdict } from "@/components/verdicts";

export const metadata: Metadata = { title: "Evaluation · ClinicLove" };

interface TrialRow { id: number; title?: string; agree: number; total: number; quotes: [number, number]; newOurs: number; newCompare: number; seconds: number }
interface Eval {
  model: string; frozenCommit: string;
  test: { agree: number; total: number; trials: TrialRow[]; confusion: Record<string, Record<string, number>> };
  tuning: { agree: number; total: number; trials: TrialRow[] };
  cost: { testCalls: number; testInputTokens: number; testOutputTokens: number };
  baseline: { test: { agree: number; total: number }; tuning: { agree: number; total: number }; perTrial: Record<string, { agree: number; total: number }> } | null;
}

const V: Verdict[] = ["correct", "incorrect", "elsewhere", "not_reported"];
const pct = (a: number, b: number) => (b ? Math.round((100 * a) / b) : 0);

function Bar({ label, a, b, color, note }: { label: string; a: number; b: number; color: string; note?: string }) {
  return (
    <div>
      <div className="flex items-baseline gap-2 text-sm"><span className="font-medium">{label}</span><span className="text-muted">{note}</span>
        <span className="ml-auto tabular-nums font-semibold">{a}/{b} <span className="text-muted font-normal">({pct(a, b)}%)</span></span></div>
      <div className="h-2.5 rounded-full bg-line mt-1.5 overflow-hidden"><div className="h-full rounded-full" style={{ width: `${pct(a, b)}%`, background: color }} /></div>
    </div>
  );
}

export default function EvaluationPage() {
  const e: Eval = JSON.parse(readFileSync(path.join(process.cwd(), "public", "eval.json"), "utf8"));
  const quotes = e.test.trials.reduce((a, t) => [a[0] + t.quotes[0], a[1] + t.quotes[1]], [0, 0]);
  const maxCell = Math.max(...V.flatMap((r) => V.map((c) => e.test.confusion[r][c])));
  const falseSwitch = V.reduce((n, r) => n + (r === "incorrect" ? 0 : e.test.confusion[r].incorrect), 0);
  return (
    <div className="mx-auto max-w-5xl px-5 py-12 space-y-12">
      <header className="max-w-3xl">
        <p className="text-xs uppercase tracking-[0.18em] text-muted">Evaluation</p>
        <h1 className="font-serif text-4xl font-semibold tracking-tight mt-2">How often do we agree with human experts?</h1>
        <p className="mt-4 text-muted leading-relaxed">
          The answer key is COMPare: Oxford researchers who assessed trials in top journals outcome by outcome in 2015–16. Twelve of their
          assessments have papers with free full text. Before any tuning we split them: four for tuning, eight held out. The held-out set was
          run once, with the code frozen at commit <code className="font-mono text-sm">{e.frozenCommit}</code> and model {e.model}. That number is the headline, whatever it was.
        </p>
      </header>

      <section className="grid md:grid-cols-[1.2fr_1fr] gap-8 items-start">
        <div className="rounded-2xl border border-line bg-card p-6">
          <div className="text-xs uppercase tracking-wider text-muted">Held-out test set · 8 trials</div>
          <div className="font-serif text-6xl font-semibold tabular-nums mt-2">{e.test.agree}<span className="text-muted text-4xl">/{e.test.total}</span></div>
          <p className="text-sm text-muted mt-2">pre-specified outcomes where our verdict matched COMPare&apos;s ({pct(e.test.agree, e.test.total)}%).</p>
          <div className="space-y-4 mt-6">
            <Bar label="ClinicLove (agents)" note="test" a={e.test.agree} b={e.test.total} color="var(--accent)" />
            {e.baseline && <Bar label="Single prompt" note="test, run once, untuned" a={e.baseline.test.agree} b={e.baseline.test.total} color="var(--muted)" />}
            <Bar label="ClinicLove (agents)" note="tuning set" a={e.tuning.agree} b={e.tuning.total} color="color-mix(in srgb, var(--accent) 55%, transparent)" />
            {e.baseline && <Bar label="Single prompt" note="tuning set" a={e.baseline.tuning.agree} b={e.baseline.tuning.total} color="color-mix(in srgb, var(--muted) 55%, transparent)" />}
          </div>
        </div>
        <div className="space-y-4 text-sm leading-relaxed">
          <h2 className="font-serif text-xl font-semibold">What this says, plainly</h2>
          {e.baseline && (
            <p>
              <b>On agreement alone, the agents do not beat a single prompt.</b> On the held-out trials one model call that reads the whole paper
              matched COMPare {e.baseline.test.agree} times to our {e.test.agree}. A gap of a few outcomes across eight trials is too small to call either way.
            </p>
          )}
          <p>
            <b>What the agents add is evidence.</b> The single prompt returns verdicts with nothing to check. ClinicLove ties every match to a quote,
            and code verified {quotes[0]} of {quotes[1]} quotes on the test set against the cited section or table. A reviewer can see why each verdict
            was given, and change it.
          </p>
          <p>
            <b>The main error is false &ldquo;switched&rdquo; calls.</b> {falseSwitch} of the {e.test.total - e.test.agree} disagreements are outcomes we called switched
            that COMPare did not. Our comparer was stricter than COMPare about wording and timepoints. COMPare marked no outcome in these twelve trials as switched.
          </p>
          <p>
            <b>Added outcomes are over-counted</b> (see the table below), so we show that count with a warning and leave it out of the score.
          </p>
        </div>
      </section>

      <section>
        <h2 className="font-serif text-2xl font-semibold">Where we disagree</h2>
        <p className="text-sm text-muted mt-1 mb-5">Held-out set. Rows: COMPare&apos;s verdict. Columns: ours. The diagonal is agreement.</p>
        <div className="overflow-x-auto">
          <table className="text-sm border-separate border-spacing-1" aria-label="Confusion matrix">
            <thead><tr><th className="text-left text-xs text-muted font-normal pr-3">COMPare ↓ · ours →</th>
              {V.map((c) => <th key={c} className="text-xs font-medium px-2" style={{ color: VERDICT[c].color }}>{VERDICT[c].short}</th>)}</tr></thead>
            <tbody>
              {V.map((r) => (
                <tr key={r}>
                  <th className="text-left text-xs font-medium pr-3" style={{ color: VERDICT[r].color }}>{VERDICT[r].label}</th>
                  {V.map((c) => {
                    const n = e.test.confusion[r][c];
                    const diag = r === c;
                    return (
                      <td key={c} className="w-20 h-14 text-center rounded-lg tabular-nums font-semibold"
                        style={{ background: n ? `color-mix(in srgb, ${diag ? "var(--v-correct)" : "var(--v-missing)"} ${10 + (70 * n) / maxCell}%, transparent)` : "var(--card)" }}>
                        {n || <span className="text-muted font-normal">·</span>}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section>
        <h2 className="font-serif text-2xl font-semibold mb-4">Trial by trial</h2>
        <div className="overflow-x-auto rounded-2xl border border-line bg-card">
          <table className="w-full text-sm">
            <thead className="text-xs text-muted text-left"><tr className="border-b border-line">
              <th className="px-4 py-3 font-medium">Trial</th><th className="px-3 font-medium">Set</th><th className="px-3 font-medium">Agents</th>
              <th className="px-3 font-medium">Single prompt</th><th className="px-3 font-medium">Quotes verified</th><th className="px-3 font-medium">Added: ours / COMPare</th><th className="px-3 font-medium">Time</th>
            </tr></thead>
            <tbody>
              {[...e.test.trials.map((t) => ({ ...t, set: "test" })), ...e.tuning.trials.map((t) => ({ ...t, set: "tuning" }))].map((t) => {
                const b = e.baseline?.perTrial[String(t.id)];
                return (
                  <tr key={t.id} className="border-b border-line last:border-0">
                    <td className="px-4 py-3"><Link href={`/trial/${t.id}`} className="hover:underline font-serif">{t.title ?? `Trial ${t.id}`}</Link></td>
                    <td className="px-3 text-xs text-muted">{t.set === "test" ? "held-out" : "tuning"}</td>
                    <td className="px-3 tabular-nums">{t.total ? `${t.agree}/${t.total}` : "—"}</td>
                    <td className="px-3 tabular-nums text-muted">{b && b.total ? `${b.agree}/${b.total}` : "—"}</td>
                    <td className="px-3 tabular-nums">{t.quotes[0]}/{t.quotes[1]}</td>
                    <td className="px-3 tabular-nums">{t.newOurs} / {t.newCompare}</td>
                    <td className="px-3 tabular-nums text-muted">{t.seconds} s</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="text-xs text-muted mt-3">
          Tuning-set figures are from the last tuning round before the freeze. Cost of the whole held-out run: {e.cost.testCalls} model calls,{" "}
          {Math.round(e.cost.testInputTokens / 1000)}K input and {Math.round(e.cost.testOutputTokens / 1000)}K output tokens.
        </p>
      </section>

      <section className="max-w-3xl space-y-3 text-sm leading-relaxed">
        <h2 className="font-serif text-2xl font-semibold">Limits and disclosures</h2>
        <ul className="list-disc pl-5 space-y-2 text-muted">
          <li>Twelve trials is a small set; differences of a few outcomes are not meaningful.</li>
          <li>Before the split was fixed, a summary of the whole answer key was printed once. It showed that COMPare labelled no outcome in these trials as switched. That fact was not used for tuning, but it was seen.</li>
          <li>After the test run a referee agent was added to re-check disputed verdicts. On the tuning set it changed no scored verdict (41/48 before and after); a diagnostic on the already-used test set went from 48 to 49 of 63. Neither is a claim.</li>
          <li>After the test run, the comparer was changed to name a difference type and count only real switches as switched. The replays on this site use that later code, so their per-trial agreement can differ from the scored numbers above. Only the scored numbers are claims.</li>
          <li>COMPare took pre-specified outcomes from the protocol or the registry entry as it stood before the trial. The live app can read only the current registry record, which may have been edited later; it says so when the record changed after the trial began.</li>
          <li>Models may have seen COMPare&apos;s public letters during training. A fresh set of recent trials would test this; it is not done yet.</li>
          <li>Outcomes COMPare judged too vague to assess, and unlabelled ones, are not scored.</li>
        </ul>
      </section>
    </div>
  );
}
