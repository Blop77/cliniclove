// Re-runs the letter checks (code only, no model calls) on the recorded replays.
import { readFileSync, writeFileSync, readdirSync } from "node:fs";
import { checkLetter, tally } from "../src/agents/writer";
for (const f of readdirSync("public/runs").filter((x) => /^\d+\.json$/.test(x))) {
  const d = JSON.parse(readFileSync(`public/runs/${f}`, "utf8"));
  const r = d.result;
  r.letter.problems = checkLetter(r.letter.letter, r.comparison, r.reported.outcomes, tally(r.comparison));
  for (const e of r.trace) if (e.type === "step" && e.agent === "Writer" && e.status === "done") {
    e.message = r.letter.problems.length ? `draft with ${r.letter.problems.length} failed check(s)` : r.letter.repaired ? "first draft failed checks; repaired draft passes all" : "draft passed all checks";
  }
  writeFileSync(`public/runs/${f}`, JSON.stringify(d));
  console.log(f, r.letter.problems);
}
