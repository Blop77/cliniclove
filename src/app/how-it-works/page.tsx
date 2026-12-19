import type { Metadata } from "next";
import Link from "next/link";
import { Architecture } from "@/components/Architecture";
import { VERDICT, PRESPEC_VERDICTS } from "@/components/verdicts";

export const metadata: Metadata = { title: "How it works · ClinicLove" };

export default function HowItWorks() {
  return (
    <div className="mx-auto max-w-6xl px-5 py-12 space-y-14">
      <header className="max-w-3xl">
        <p className="text-xs uppercase tracking-[0.18em] text-muted">How it works</p>
        <h1 className="font-serif text-4xl font-semibold tracking-tight mt-2">Small agents, checked by plain code</h1>
        <p className="mt-4 text-muted leading-relaxed">
          Each agent does one narrow job and returns structured output. Between agents, ordinary code checks what came back: quotes must exist
          in the paper, ids must exist in the registry, verdicts follow fixed rules. A model never decides a verdict on its own, and a letter that fails a check is shown with the failure.
          Click any box to see what it does.
        </p>
      </header>

      <Architecture />

      <section className="grid md:grid-cols-3 gap-6 text-sm leading-relaxed">
        <div>
          <h2 className="font-serif text-xl font-semibold">Why several agents?</h2>
          <p className="mt-2 text-muted">Each step is small enough to check. A single prompt gives verdicts with nothing to verify; here every verdict
            comes with matched outcomes, a difference type and quotes that code has found in the paper. It also keeps each prompt short, so
            nothing gets lost in a 40-page paper.</p>
        </div>
        <div>
          <h2 className="font-serif text-xl font-semibold">Self-correction</h2>
          <p className="mt-2 text-muted">If the comparer skips outcomes, it is asked again about just those. Disputed verdicts go to a referee
            with a fresh context and only verified evidence; it must cite what it used. If the letter fails a check (an outcome
            described with the wrong verdict, a missing count), the writer gets the failed checks back and rewrites once.</p>
        </div>
        <div>
          <h2 className="font-serif text-xl font-semibold">Built on</h2>
          <p className="mt-2 text-muted">Next.js on Vercel, the AI SDK with structured output (Zod schemas) streamed from the model, the
            ClinicalTrials.gov API v2 and NCBI E-utilities. Locally the same agents run on Gemma 4 12B; the site uses gpt-5.4-mini.</p>
        </div>
      </section>

      <section>
        <h2 className="font-serif text-2xl font-semibold">The four verdicts (COMPare&apos;s)</h2>
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3 mt-4">
          {PRESPEC_VERDICTS.map((v) => (
            <div key={v} className="rounded-xl p-4" style={{ background: VERDICT[v].bg }}>
              <div className="font-medium" style={{ color: VERDICT[v].color }}>{VERDICT[v].label}</div>
              <p className="text-sm mt-1">{VERDICT[v].help}</p>
            </div>
          ))}
        </div>
        <p className="text-sm text-muted mt-4 max-w-3xl">
          Outcomes in the paper that match nothing pre-specified are listed as added, and marked by whether the paper says they were added.
          The rules follow the <a className="underline" href="https://compare-trials.org" target="_blank" rel="noreferrer">COMPare project</a>, whose
          assessments are our answer key (<Link href="/evaluation" className="underline">see the evaluation</Link>).
        </p>
      </section>
    </div>
  );
}
