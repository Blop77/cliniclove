// Builds public/eval.json for the Evaluation page from the scored runs.
// Test set: the one-time run with frozen code 088c7bd (eval/runs/openai_gpt-5.4-mini/<id>.json for test ids).
// Tuning set: agreement at freeze is taken from eval/results/tuning-r2-088c7bd-gpt-5.4-mini.log.
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { parseAssessment } from "../src/lib/compareKey";

const TEST = [3, 23, 35, 40, 47, 57, 59, 70];
const TUNING = [10, 22, 24, 37];
const V = ["correct", "incorrect", "elsewhere", "not_reported"];

function fromLog(file: string) {
  const out: Record<number, { agree: number; total: number; newOurs: number; newCompare: number; seconds: number; quotes: [number, number] }> = {};
  for (const m of readFileSync(file, "utf8").matchAll(/trial (\d+): agree (\d+)\/(\d+), quotes (\d+)\/(\d+), new ours (\d+) vs COMPare (\d+), (\d+) s/g)) {
    out[+m[1]] = { agree: +m[2], total: +m[3], quotes: [+m[4], +m[5]], newOurs: +m[6], newCompare: +m[7], seconds: +m[8] };
  }
  return out;
}

const testLog = fromLog("eval/results/test-once-088c7bd-gpt-5.4-mini.log");
const tuneLog = fromLog("eval/results/tuning-r2-088c7bd-gpt-5.4-mini.log");
const confusion: Record<string, Record<string, number>> = Object.fromEntries(V.map((o) => [o, Object.fromEntries([...V, "undecided"].map((c) => [c, 0]))]));
for (const id of TEST) {
  const f = `eval/runs/openai_gpt-5.4-mini/${id}.json`;
  const rows = JSON.parse(readFileSync(f, "utf8")).rows as { ours: string; compare: string; scored: boolean }[];
  for (const r of rows) if (r.scored) confusion[r.compare][V.includes(r.ours) ? r.ours : "undecided"] += 1;
}
const meta = JSON.parse(readFileSync("eval/compare/trials.json", "utf8")) as { id: number; pmcid: string }[];
const titles: Record<number, string> = {};
for (const t of meta) {
  const f = `public/runs/${t.id}.json`;
  if (existsSync(f)) titles[t.id] = JSON.parse(readFileSync(f, "utf8")).result.paper.title;
}
const keyCounts = (id: number) => {
  const k = parseAssessment(readFileSync(`eval/compare/${id}.csv`, "utf8"));
  return { prespecified: k.filter((x) => x.kind !== "new").length, scored: k.filter((x) => V.includes(String(x.verdict))).length };
};
const sum = (o: Record<number, { agree: number; total: number }>, ids: number[]) =>
  ids.reduce((a, id) => ({ agree: a.agree + (o[id]?.agree ?? 0), total: a.total + (o[id]?.total ?? 0) }), { agree: 0, total: 0 });
const baseline = existsSync("eval/results/baseline.json") ? JSON.parse(readFileSync("eval/results/baseline.json", "utf8")) : null;

writeFileSync("public/eval.json", JSON.stringify({
  model: "gpt-5.4-mini",
  frozenCommit: "088c7bd",
  test: { ...sum(testLog, TEST), trials: TEST.map((id) => ({ id, title: titles[id], ...testLog[id], key: keyCounts(id) })), confusion },
  tuning: { ...sum(tuneLog, TUNING), trials: TUNING.map((id) => ({ id, title: titles[id], ...tuneLog[id], key: keyCounts(id) })) },
  cost: { testCalls: 28, testInputTokens: 92673, testOutputTokens: 32370 },
  baseline,
}, null, 1));
console.log(readFileSync("public/eval.json", "utf8").slice(0, 400));
