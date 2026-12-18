// Single-prompt baseline: one model call reads the whole paper and gives a COMPare verdict per
// pre-specified outcome. No splitting into agents, no quote checks, no re-asking. Not tuned; run once.
// Usage: CLINICLOVE_MODEL=openai:gpt-5.4-mini npx tsx scripts/baseline.mts
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { z } from "zod";
import { fetchPaper } from "../src/lib/paper";
import { renderPaper } from "../src/agents/paper";
import { parseAssessment } from "../src/lib/compareKey";
import { getModel } from "../src/lib/model";
import { generateStructured, usageTotals } from "../src/lib/structured";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");
const modelId = process.env.CLINICLOVE_MODEL ?? "openai:gpt-5.4-mini";
const TEST = [3, 23, 35, 40, 47, 57, 59, 70];
const V = ["correct", "incorrect", "elsewhere", "not_reported"];
const Schema = z.object({ verdicts: z.array(z.object({ id: z.string(), verdict: z.enum(["correct", "incorrect", "elsewhere", "not_reported"]) })) });
const SYSTEM = `You check whether a clinical trial report reports its pre-specified outcomes, like the COMPare project.
For each pre-specified outcome give one verdict:
- correct: reported in a main results table or figure, as pre-specified
- incorrect: reported, but switched (different metric, threshold or definition, or primary/secondary swapped)
- elsewhere: a result is given, but only in the text or abstract, not in a results table or figure
- not_reported: no result for it in the paper
Answer for every outcome id.`;

const trials = JSON.parse(readFileSync("eval/compare/trials.json", "utf8")) as { id: number; pmcid: string }[];
const per: Record<number, { agree: number; total: number }> = {};
for (const t of trials) {
  const key = parseAssessment(readFileSync(`eval/compare/${t.id}.csv`, "utf8"));
  const pre = key.filter((k) => k.kind !== "new");
  const paper = await fetchPaper(t.pmcid);
  const prompt = ["PRE-SPECIFIED OUTCOMES", ...pre.map((p) => `${p.id} (${p.kind}): ${p.text}`), "", "PAPER", renderPaper(paper)].join("\n");
  const out = await generateStructured({ model: getModel(modelId), system: SYSTEM, prompt, schema: Schema, maxOutputTokens: 4000, agent: "Baseline" });
  const got = new Map(out.verdicts.map((v) => [v.id, v.verdict]));
  const scored = pre.filter((p) => V.includes(String(p.verdict)));
  per[t.id] = { agree: scored.filter((p) => got.get(p.id) === p.verdict).length, total: scored.length };
  console.log(`trial ${t.id}: baseline ${per[t.id].agree}/${per[t.id].total}`);
}
const sum = (ids: number[]) => ids.reduce((a, id) => ({ agree: a.agree + per[id].agree, total: a.total + per[id].total }), { agree: 0, total: 0 });
const result = { model: modelId, test: sum(TEST), tuning: sum(trials.map((t) => t.id).filter((id) => !TEST.includes(id))), perTrial: per, usage: { ...usageTotals }, ranAt: new Date().toISOString() };
writeFileSync("eval/results/baseline.json", JSON.stringify(result, null, 1));
console.log(result);
