// Runs paper agent + comparer on COMPare trials and scores verdicts.
// Usage: npx tsx scripts/eval.mts [trialId ...]   (default: all 12)
// Each run is saved to eval/runs/<model>/<trialId>.json.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fetchPaper } from "../src/lib/paper";
import { runPaperAgent } from "../src/agents/paper";
import { applyLocation, runComparer, type PrespecifiedOutcome } from "../src/agents/comparer";
import { runLocator } from "../src/agents/locator";
import { runReferee } from "../src/agents/referee";
import { parseAssessment } from "../src/lib/compareKey";
import { getModel } from "../src/lib/model";
import { usageTotals } from "../src/lib/structured";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");
const modelId = process.env.CLINICLOVE_MODEL ?? "lmstudio:google/gemma-4-12b-qat";
const outDir = process.env.EVAL_OUT ?? `eval/runs/${modelId.replace(/[^a-z0-9.-]+/gi, "_")}`;
mkdirSync(outDir, { recursive: true });

const trials = JSON.parse(readFileSync("eval/compare/trials.json", "utf8")) as { id: number; pmcid: string }[];
const wanted = process.argv.slice(2).map(Number);
const SCORED = new Set(["correct", "incorrect", "elsewhere", "not_reported"]);

let agree = 0, total = 0, agreeBefore = 0;
for (const t of trials.filter((x) => wanted.length === 0 || wanted.includes(x.id))) {
  const key = parseAssessment(readFileSync(`eval/compare/${t.id}.csv`, "utf8"));
  const prespec: PrespecifiedOutcome[] = key
    .filter((k) => k.kind !== "new")
    .map((k) => ({ id: k.id, kind: k.kind as "primary" | "secondary", text: k.text }));
  const t0 = Date.now();
  try {
    const paper = await fetchPaper(t.pmcid);
    const paperResult = await runPaperAgent(paper, getModel(modelId));
    const comparison = await runComparer(prespec, paperResult.outcomes, getModel(modelId));
    const located = await runLocator(paper, prespec, getModel(modelId));
    comparison.prespecified = comparison.prespecified.map((p) =>
      applyLocation(p, located.find((l) => l.prespecifiedId === p.id)?.location ?? null));
    const beforeReferee = new Map(comparison.prespecified.map((p) => [p.id, p.verdict]));
    const refereed = process.env.NO_REFEREE ? { comparison, rulings: [] } : await runReferee(paper, prespec, paperResult.outcomes, comparison, located, getModel(modelId));
    comparison.prespecified = refereed.comparison.prespecified;
    const rows = comparison.prespecified.map((p) => {
      const k = key.find((x) => x.id === p.id)!;
      return { id: p.id, ours: p.verdict, beforeReferee: beforeReferee.get(p.id), compare: k.verdict, scored: SCORED.has(String(k.verdict)) };
    });
    const scored = rows.filter((r) => r.scored);
    const a = scored.filter((r) => r.ours === r.compare).length;
    agree += a; total += scored.length;
    const seconds = Math.round((Date.now() - t0) / 1000);
    writeFileSync(`${outDir}/${t.id}.json`, JSON.stringify({ trial: t, modelId, seconds, paperResult, comparison, located, rulings: refereed.rulings, rows }, null, 2));
    console.log(`trial ${t.id}: agree ${a}/${scored.length}, quotes ${paperResult.quotesVerified}/${paperResult.quotesChecked}, ` +
      `new ours ${comparison.newOutcomes.length} vs COMPare ${key.filter((k) => k.kind === "new").length}, ${seconds} s` +
      (comparison.problems.length ? `, problems: ${comparison.problems.join("; ")}` : ""));
    for (const r of rows) if (r.scored && r.ours !== r.compare) console.log(`   ${r.id}: ours ${r.ours}, COMPare ${r.compare}`);
    for (const g of refereed.rulings) {
      const k = key.find((x) => x.id === g.id)?.verdict;
      console.log(`   referee ${g.id} (${g.kind}): ${g.before} -> ${g.after}${g.applied ? "" : " (not applied)"}; COMPare ${k}; ${g.reason.slice(0, 140)}`);
    }
    const before = scored.filter((r) => r.beforeReferee === r.compare).length;
    agreeBefore += before;
  } catch (e) {
    console.log(`trial ${t.id}: FAILED ${(e as Error).message}`);
  }
}
console.log(`\nTOTAL verdict agreement ${agree}/${total} (before referee: ${agreeBefore}/${total})`);
console.log(`model calls ${usageTotals.calls}, input tokens ${usageTotals.inputTokens}, output tokens ${usageTotals.outputTokens}`);
