import Link from "next/link";
import { listRuns } from "@/lib/runs";
import { RunForm } from "@/components/RunForm";

const SEG = [
  ["correct", "var(--v-correct)"],
  ["incorrect", "var(--v-incorrect)"],
  ["elsewhere", "var(--v-elsewhere)"],
  ["notReported", "var(--v-missing)"],
] as const;

export default function Home() {
  const runs = listRuns();
  return (
    <div>
      <section className="mx-auto max-w-6xl px-5 pt-14 pb-10 grid lg:grid-cols-[1.1fr_1fr] gap-10 items-start">
        <div className="rise">
          <p className="text-xs uppercase tracking-[0.18em] text-muted">Outcome switching detector</p>
          <h1 className="font-serif text-4xl sm:text-5xl font-semibold leading-[1.08] tracking-tight mt-3">
            Did the trial report what it promised?
          </h1>
          <p className="mt-5 text-lg text-muted leading-relaxed max-w-xl">
            Before a clinical trial starts, it registers the outcomes it will measure. When the paper comes out, some of
            those outcomes can quietly go missing, change, or be joined by new ones. Checking this by hand takes an expert
            hours per trial.
          </p>
          <p className="mt-4 text-lg leading-relaxed max-w-xl">
            ClinicLove&apos;s agents read the registry entry and the full paper, match every promised outcome to what was
            reported, and draft a letter to the editor. <span className="text-muted">Every finding links to a quote that code has checked against the paper.</span>
          </p>
          <div className="mt-6 flex flex-wrap gap-3 text-sm">
            <Link href="/trial/24" className="rounded-lg bg-ink text-paper px-4 py-2.5 font-medium hover:opacity-90">Watch a replay (5 s) →</Link>
            <Link href="/how-it-works" className="rounded-lg border border-line px-4 py-2.5 hover:border-muted">How it works</Link>
          </div>
        </div>
        <div className="rise" style={{ animationDelay: "120ms" }}>
          <RunForm />
        </div>
      </section>

      <section className="border-y border-line bg-card/50">
        <div className="mx-auto max-w-6xl px-5 py-8 grid sm:grid-cols-3 gap-6 text-sm">
          {[
            ["1 · Read", "A registry reader and a paper reader fetch the trial record and the open full text. Agents list the promised outcomes and every reported one, with quotes."],
            ["2 · Compare", "A comparer matches outcomes and names each difference; a locator checks the results tables. Verdicts are derived in code, not left to the model."],
            ["3 · Check and write", "Unverifiable quotes are thrown out. A writer drafts a letter whose every claim is checked. You review, change verdicts and redraft."],
          ].map(([h, t]) => (
            <div key={h}><div className="font-serif text-lg font-semibold">{h}</div><p className="text-muted mt-1 leading-relaxed">{t}</p></div>
          ))}
        </div>
      </section>

      <section id="examples" className="mx-auto max-w-6xl px-5 py-12">
        <div className="flex flex-wrap items-baseline gap-3 mb-2">
          <h2 className="font-serif text-2xl font-semibold">Twelve trials COMPare checked by hand</h2>
          <Link href="/evaluation" className="text-sm text-accent">How well do we agree? →</Link>
        </div>
        <p className="text-sm text-muted max-w-3xl mb-6">
          In 2015–16 the COMPare team at Oxford assessed trials in top journals outcome by outcome. These are the twelve with free full text.
          Each opens a recorded ClinicLove run, replayed step by step, next to COMPare&apos;s human verdicts.
        </p>
        <ul className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {runs.map((r) => {
            const total = r.tally.prespecified || 1;
            return (
              <li key={r.id}>
                <Link href={`/trial/${r.id}`} className="group block h-full rounded-2xl border border-line bg-card p-5 hover:border-muted hover:shadow-sm transition">
                  <div className="flex items-center gap-2 text-[11px] uppercase tracking-wider text-muted">
                    <span>{r.journal}{r.published ? ` ${r.published.slice(0, 4)}` : ""}</span>
                    <span className="ml-auto rounded px-1.5 py-0.5" style={{ background: r.set === "test" ? "var(--v-elsewhere-bg)" : "var(--v-undecided-bg)", color: r.set === "test" ? "var(--v-elsewhere)" : "var(--muted)" }}>
                      {r.set === "test" ? "held-out" : "tuning"}
                    </span>
                  </div>
                  <h3 className="font-serif text-[17px] font-semibold leading-snug mt-2 line-clamp-3 group-hover:underline underline-offset-2">{r.title}</h3>
                  <div className="flex h-1.5 rounded-full overflow-hidden bg-line mt-4" aria-hidden="true">
                    {SEG.map(([k, c]) => <div key={k} style={{ width: `${(100 * r.tally[k]) / total}%`, background: c }} />)}
                  </div>
                  <p className="text-xs text-muted mt-2">
                    {r.tally.correct}/{r.tally.prespecified} reported as pre-specified · {r.tally.notReported} missing · {r.tally.newDisclosed + r.tally.newUndisclosed} added
                  </p>
                </Link>
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}
