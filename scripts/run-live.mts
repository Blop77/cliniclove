// Runs the full pipeline once, as the web app does, and prints the trace.
// Usage: npx tsx scripts/run-live.mts NCT01146873 [paper] 
import { writeFileSync, mkdirSync } from "node:fs";
import { existsSync } from "node:fs";
import { runPipeline } from "../src/lib/pipeline";
import { getModel } from "../src/lib/model";
if (existsSync(".env.local")) process.loadEnvFile(".env.local");
const [nctId, paper] = process.argv.slice(2);
const r = await runPipeline({ nctId, paper }, getModel(), (e) => {
  if (e.type === "step") console.log(`${e.status.padEnd(5)} ${e.agent}: ${e.message}${e.ms ? ` (${(e.ms / 1000).toFixed(1)} s)` : ""}`);
});
mkdirSync("eval/runs/live", { recursive: true });
writeFileSync(`eval/runs/live/${nctId}.json`, JSON.stringify(r, null, 2));
console.log("\nTALLY", r.tally, "\nUSAGE", r.usage, r.seconds, "s\n");
for (const p of r.comparison.prespecified) console.log(p.id, p.verdict, "-", r.prespecified.find((x) => x.id === p.id)?.text);
console.log("\nLETTER\n" + r.letter.letter + "\nCHECKS", r.letter.problems);
