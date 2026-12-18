// Records full pipeline runs on the 12 COMPare trials for the site's replay mode.
// Input: COMPare's own pre-specified list (as in the evaluation); the registry is read for dates only.
// Output: public/runs/<id>.json and public/runs/index.json.
// Usage: CLINICLOVE_MODEL=openai:gpt-5.4-mini npx tsx scripts/record-replays.mts [id ...]
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { execSync } from "node:child_process";
import { runPipeline } from "../src/lib/pipeline";
import { getModel } from "../src/lib/model";
import { parseAssessment } from "../src/lib/compareKey";
import type { PrespecifiedOutcome } from "../src/agents/comparer";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");
const modelId = process.env.CLINICLOVE_MODEL ?? "openai:gpt-5.4-mini";
const commit = execSync("git rev-parse --short HEAD").toString().trim();
const trials = JSON.parse(readFileSync("eval/compare/trials.json", "utf8")) as { id: number; pmcid: string; source: string; registryId?: string }[];
const split = readFileSync("eval/SPLIT.md", "utf8");
const wanted = process.argv.slice(2).map(Number);
mkdirSync("public/runs", { recursive: true });

for (const t of trials.filter((x) => !wanted.length || wanted.includes(x.id))) {
  const key = parseAssessment(readFileSync(`eval/compare/${t.id}.csv`, "utf8"));
  const outcomes: PrespecifiedOutcome[] = key.filter((k) => k.kind !== "new").map((k) => ({ id: k.id, kind: k.kind as "primary" | "secondary", text: k.text }));
  try {
    const result = await runPipeline({
      nctId: t.registryId?.startsWith("NCT") ? t.registryId : undefined,
      paper: t.pmcid,
      prespecified: { outcomes, source: `COMPare's list of pre-specified outcomes (taken from the trial ${t.source === "unknown" ? "protocol or registry entry" : t.source === "protocol" ? "protocol" : "registry entry"} before results were published)` },
    }, getModel(modelId), (e) => { if (e.type === "step" && e.status !== "start") console.log(`  ${t.id} ${e.agent}: ${e.message}`); });
    result.trace = result.trace.map((e) => (e.type === "step" ? { ...e, data: undefined } : e)); // details live in the result
    const set = /Tuning set[^\n]*\b/.test(split) && split.match(/Tuning set.*?:\*\* ([\d, ]+)/)?.[1].split(",").map((x) => +x.trim()).includes(t.id) ? "tuning" : "test";
    // the one-time scored test result for this trial (frozen commit 088c7bd), shown next to the replay
    let frozen: { agree: number; total: number; commit: string } | undefined;
    if (set === "test" && existsSync(`eval/runs/openai_gpt-5.4-mini/${t.id}.json`)) {
      const rows = JSON.parse(readFileSync(`eval/runs/openai_gpt-5.4-mini/${t.id}.json`, "utf8")).rows as { ours: string; compare: string; scored: boolean }[];
      frozen = { agree: rows.filter((r) => r.scored && r.ours === r.compare).length, total: rows.filter((r) => r.scored).length, commit: "088c7bd" };
    }
    writeFileSync(`public/runs/${t.id}.json`, JSON.stringify({
      compareId: t.id, frozen, registryId: t.registryId, set, modelId, commit, recordedAt: new Date().toISOString(),
      compareKey: key.map((k) => ({ id: k.id, kind: k.kind, verdict: k.verdict })),
      result,
    }));
    console.log(`trial ${t.id}: ${result.seconds} s, tally ${JSON.stringify(result.tally)}`);
  } catch (e) {
    console.log(`trial ${t.id}: FAILED ${(e as Error).message}`);
  }
}

// index for the gallery
const index = trials.flatMap((t) => {
  const f = `public/runs/${t.id}.json`;
  if (!existsSync(f)) return [];
  const r = JSON.parse(readFileSync(f, "utf8"));
  return [{ id: t.id, registryId: t.registryId, set: r.set, title: r.result.paper.title, journal: r.result.paper.journal, published: r.result.paper.published, tally: r.result.tally }];
});
writeFileSync("public/runs/index.json", JSON.stringify(index, null, 1));
