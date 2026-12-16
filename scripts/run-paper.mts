// Usage: npx tsx scripts/run-paper.mts PMC4655876
import { fetchPaper } from "../src/lib/paper";
import { renderPaper, runPaperAgent } from "../src/agents/paper";
import { getModel } from "../src/lib/model";

const paper = await fetchPaper(process.argv[2]);
console.log(`input ~${Math.round(renderPaper(paper).length / 4)} tokens`);
const t0 = Date.now();
const r = await runPaperAgent(paper, getModel());
console.log(`${r.outcomes.length} outcomes, quotes verified ${r.quotesVerified}/${r.quotesChecked}, ${((Date.now() - t0) / 1000).toFixed(0)} s`);
for (const o of r.outcomes)
  console.log(`${o.id} [${o.role}${o.inResultsTable ? ", table" : ""}] ${o.measure} @ ${o.timepoint}  ev ${o.verifiedEvidence}/${o.evidence.length} ${o.evidence.map((e) => e.location).join(",")}`);
