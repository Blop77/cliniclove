// Manual check of the two data tools against live APIs.
// Usage: npx tsx scripts/probe.ts NCT01146873 PMC4655876
import { fetchRegistry } from "../src/lib/registry";
import { fetchPaper } from "../src/lib/paper";

const [nct, pmc] = process.argv.slice(2);
const reg = await fetchRegistry(nct);
console.log(`${reg.nctId}: ${reg.title}`);
console.log(`start ${reg.startDate}, last update ${reg.lastUpdatePosted}`);
for (const o of reg.outcomes) console.log(`  ${o.id} ${o.measure} [${o.timeFrame ?? "-"}]`);
reg.warnings.forEach((w) => console.log(`  ! ${w}`));

const paper = await fetchPaper(pmc);
console.log(`\n${paper.pmcid}: ${paper.title}`);
console.log(`abstract ${paper.abstract.length} chars, ${paper.sections.length} sections, ${paper.tables.length} tables`);
for (const s of paper.sections) console.log(`  ${s.id} ${s.path} (${s.text.length})`);
for (const t of paper.tables) console.log(`  ${t.id} ${t.label}: ${t.caption.slice(0, 70)} [${t.rows.length} rows]`);
