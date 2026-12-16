import { readFileSync } from "node:fs";
import { parseAssessment } from "../src/lib/compareKey";
const trials = JSON.parse(readFileSync("eval/compare/trials.json", "utf8")) as { id: number }[];
for (const t of trials) {
  const k = parseAssessment(readFileSync(`eval/compare/${t.id}.csv`, "utf8"));
  const count = (kind: string) => k.filter((o) => o.kind === kind).length;
  const tally: Record<string, number> = {};
  k.forEach((o) => (tally[String(o.verdict)] = (tally[String(o.verdict)] ?? 0) + 1));
  console.log(t.id, `P${count("primary")} S${count("secondary")} N${count("new")}`, JSON.stringify(tally));
  k.filter((o) => o.verdict === null).forEach((o) => console.log("   unlabelled:", o.id, o.text.slice(0, 80)));
}
