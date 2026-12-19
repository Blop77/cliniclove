// Writes one labelling sheet per fresh trial: eval/fresh/labels/<n>-<pmcid>.csv
// Pre-filled only with the registry's CURRENT outcome entries (source data, no ClinicLove output).
import { readFileSync, writeFileSync } from "node:fs";
import { fetchRegistry } from "../src/lib/registry";
const sel = JSON.parse(readFileSync("eval/fresh/selected.json", "utf8")) as { pmcid: string; nct: string; title: string }[];
const q = (s: string) => `"${s.replace(/"/g, '""')}"`;
let n = 0;
for (const t of sel) {
  n += 1;
  const rec = await fetchRegistry(t.nct);
  const rows = [
    ["id", "kind", "outcome (as pre-specified, one measure at one timepoint)", "verdict", "where in the paper", "note"],
    ...rec.outcomes.map((o) => [o.id, o.kind === "primary" ? "primary" : "secondary", [o.measure, o.description, o.timeFrame ? `[time frame: ${o.timeFrame}]` : ""].filter(Boolean).join(". "), "", "", ""]),
    ["N1", "new", "(added outcome: one row per outcome reported in a results table or figure that was not pre-specified)", "", "", ""],
  ];
  writeFileSync(`eval/fresh/labels/${String(n).padStart(2, "0")}-${t.pmcid}.csv`, rows.map((r) => r.map((c) => q(String(c))).join(",")).join("\n") + "\n");
  console.log(n, t.pmcid, t.nct, rec.outcomes.length, "entries");
}
