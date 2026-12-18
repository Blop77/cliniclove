// Re-runs the letter checks (code only, no model calls) on the recorded replays.
import { readFileSync, writeFileSync, readdirSync } from "node:fs";
import { checkLetter, tally } from "../src/agents/writer";
for (const f of readdirSync("public/runs").filter((x) => /^\d+\.json$/.test(x))) {
  const d = JSON.parse(readFileSync(`public/runs/${f}`, "utf8"));
  const r = d.result;
  r.letter.problems = checkLetter(r.letter.letter, r.comparison, r.reported.outcomes, tally(r.comparison));
  writeFileSync(`public/runs/${f}`, JSON.stringify(d));
  console.log(f, r.letter.problems);
}
