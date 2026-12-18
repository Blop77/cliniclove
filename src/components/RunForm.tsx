"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

const EXAMPLES = [
  { nct: "NCT01146873", label: "HIV in children (JAMA)" },
  { nct: "NCT01206062", label: "Blood pressure, SPRINT (NEJM)" },
];

export function RunForm() {
  const router = useRouter();
  const [nct, setNct] = useState("");
  const [paper, setPaper] = useState("");
  const [paste, setPaste] = useState(false);
  const [outcomes, setOutcomes] = useState("");
  const [err, setErr] = useState("");

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const id = nct.trim().toUpperCase().match(/NCT\d{8}/)?.[0];
    if (!id && !(paste && outcomes.trim() && paper.trim())) {
      setErr("Enter a ClinicalTrials.gov ID (NCT followed by 8 digits), or paste the outcomes and give the paper.");
      return;
    }
    const q = new URLSearchParams();
    if (id) q.set("nct", id);
    if (paper.trim()) q.set("paper", paper.trim());
    if (paste && outcomes.trim()) { sessionStorage.setItem("pastedOutcomes", outcomes); q.set("pasted", "1"); }
    router.push(`/run?${q}`);
  }

  return (
    <form onSubmit={submit} className="rounded-2xl border border-line bg-card p-6 shadow-sm" aria-label="Check a trial">
      <h2 className="font-serif text-xl font-semibold">Check a trial live</h2>
      <p className="text-sm text-muted mt-1">The paper must have free full text in PubMed Central. A run takes about 30–60 seconds.</p>
      <label htmlFor="nct" className="block text-sm font-medium mt-5">ClinicalTrials.gov ID</label>
      <input id="nct" value={nct} onChange={(e) => { setNct(e.target.value); setErr(""); }} placeholder="NCT01146873" autoComplete="off" spellCheck={false}
        className="mt-1.5 w-full rounded-lg border border-line bg-paper px-3 py-2.5 font-mono text-sm" />
      <div className="mt-2 flex flex-wrap gap-2 text-xs">
        <span className="text-muted">Try:</span>
        {EXAMPLES.map((x) => (
          <button key={x.nct} type="button" className="text-accent hover:underline" onClick={() => setNct(x.nct)}>{x.label}</button>
        ))}
      </div>
      <label htmlFor="paper" className="block text-sm font-medium mt-4">Results paper <span className="text-muted font-normal">(optional: PMCID, PMID or DOI)</span></label>
      <input id="paper" value={paper} onChange={(e) => setPaper(e.target.value)} placeholder="Found from the registry if left empty" autoComplete="off"
        className="mt-1.5 w-full rounded-lg border border-line bg-paper px-3 py-2.5 text-sm" />
      <label className="flex items-center gap-2 text-sm mt-4 cursor-pointer">
        <input type="checkbox" checked={paste} onChange={(e) => setPaste(e.target.checked)} className="accent-[var(--accent)]" />
        Paste the outcomes from the protocol instead
      </label>
      {paste && (
        <textarea value={outcomes} onChange={(e) => setOutcomes(e.target.value)} rows={5} aria-label="Pre-specified outcomes"
          placeholder={"Primary outcome:\nHbA1c at 12 months\nSecondary outcomes:\nWeight at 12 months"}
          className="mt-2 w-full rounded-lg border border-line bg-paper px-3 py-2 text-sm font-mono" />
      )}
      <p className="text-xs text-muted mt-3">
        The registry API gives only the current record, which may have been edited after the trial began. Pasting from the original protocol is more faithful.
      </p>
      {err && <p className="text-sm mt-3" style={{ color: "var(--v-missing)" }} role="alert">{err}</p>}
      <button type="submit" className="mt-5 w-full rounded-lg bg-ink text-paper py-3 font-medium hover:opacity-90">Run the agents</button>
    </form>
  );
}
