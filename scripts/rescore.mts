// Re-applies the code-side checks (quote check, table/result flags, verdicts) to saved
// runs without calling the model again. Usage: npx tsx scripts/rescore.mts 24 37
import { readFileSync } from "node:fs";
import { fetchPaper } from "../src/lib/paper";
import { cleanLocation, isResultLocation, isResultsTable, quoteFound } from "../src/agents/paper";
import { deriveVerdict } from "../src/agents/comparer";
const dir = "eval/runs/lmstudio_google_gemma-4-12b-qat";
for (const id of process.argv.slice(2)) {
  const run = JSON.parse(readFileSync(`${dir}/${id}.json`, "utf8"));
  const paper = await fetchPaper(run.trial.pmcid);
  let ok = 0, n = 0;
  for (const o of run.paperResult.outcomes) {
    o.inResultsTable = false; o.hasResult = false;
    for (const e of o.evidence) {
      n++; if (!quoteFound(paper, e.location, e.quote)) continue; ok++;
      const loc = cleanLocation(e.location);
      if (isResultsTable(paper, loc)) o.inResultsTable = true;
      if (isResultLocation(paper, loc)) o.hasResult = true;
    }
  }
  const byId = new Map(run.paperResult.outcomes.map((o: { id: string }) => [o.id, o]));
  let agree = 0, scored = 0;
  for (const p of run.comparison.prespecified) {
    const row = run.rows.find((r: { id: string }) => r.id === p.id);
    if (!row.scored) continue;
    const v = p.verdict === "undecided" ? "undecided" : deriveVerdict(p.reportedIds.map((x: string) => byId.get(x)), false);
    scored++; if (v === row.compare) agree++;
  }
  console.log(`trial ${id}: quotes ${ok}/${n}, agree ~${agree}/${scored} (changed flag ignored)`);
}
