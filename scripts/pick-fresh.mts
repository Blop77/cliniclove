// Picks a fresh evaluation set by a fixed procedure (no hand-picking), BEFORE ClinicLove is run on it.
// 1. PMC search below (randomised trials, open access, published 2025-07 to 2026-12, general medical journals).
// 2. Titles of secondary analyses, protocols, follow-ups and economic studies are dropped.
// 3. The rest are shuffled with a fixed seed and taken in order while they qualify:
//    the paper has body text, names a ClinicalTrials.gov ID, and the record has 1-12 outcome entries.
// Output: eval/fresh/candidates.json (the shuffled list) and eval/fresh/selected.json (the first N that qualify).
import { writeFileSync } from "node:fs";
import { fetchPaper } from "../src/lib/paper";
import { fetchRegistry } from "../src/lib/registry";

const N = Number(process.argv[2] ?? 10);
const SEED = 20261219;
const TERM = '(randomized[title] OR randomised[title]) AND trial[title] AND open access[filter] AND 2025/07/01:2026/12/31[pdat] AND ("BMJ"[journal] OR "JAMA Netw Open"[journal] OR "PLoS Med"[journal] OR "BMC Med"[journal] OR "EClinicalMedicine"[journal] OR "Lancet Reg Health Eur"[journal])';
const EXCLUDE = /secondary|post[- ]hoc|protocol|follow[- ]up|long[- ]term|exploratory|economic|cost[- ]effective|pooled|meta[- ]analy|statistical analysis plan|rationale|design of|ancillary|sub[- ]?study|subgroup|extension|qualitative|process evaluation|cohort/i;
const E = "https://eutils.ncbi.nlm.nih.gov/entrez/eutils";
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function rng(seed: number) { // mulberry32
  return () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

const ids: string[] = (await (await fetch(`${E}/esearch.fcgi?db=pmc&tool=cliniclove&retmode=json&retmax=2000&sort=pub_date&term=${encodeURIComponent(TERM)}`)).json()).esearchresult.idlist;
ids.sort();
const titles: Record<string, { title: string; journal: string; date: string }> = {};
for (let i = 0; i < ids.length; i += 200) {
  const j = await (await fetch(`${E}/esummary.fcgi?db=pmc&tool=cliniclove&retmode=json&id=${ids.slice(i, i + 200).join(",")}`)).json();
  for (const id of ids.slice(i, i + 200)) if (j.result?.[id]) titles[id] = { title: j.result[id].title, journal: j.result[id].fulljournalname ?? j.result[id].source, date: j.result[id].pubdate };
  await sleep(400);
}
const kept = ids.filter((id) => titles[id] && !EXCLUDE.test(titles[id].title));
const r = rng(SEED);
const shuffled = [...kept];
for (let i = shuffled.length - 1; i > 0; i--) { const k = Math.floor(r() * (i + 1)); [shuffled[i], shuffled[k]] = [shuffled[k], shuffled[i]]; }
writeFileSync("eval/fresh/candidates.json", JSON.stringify({ term: TERM, seed: SEED, found: ids.length, afterTitleFilter: kept.length, order: shuffled.map((id) => ({ pmcid: `PMC${id}`, ...titles[id] })) }, null, 1));
console.log(`found ${ids.length}, after title filter ${kept.length}`);

const selected: unknown[] = [];
for (const id of shuffled) {
  if (selected.length >= N) break;
  const pmcid = `PMC${id}`;
  try {
    const paper = await fetchPaper(pmcid);
    const all = [paper.abstract, ...paper.sections.map((s) => s.text)].join(" ");
    const nct = all.match(/NCT\d{8}/)?.[0];
    if (!nct) { console.log(`skip ${pmcid}: no NCT id`); continue; }
    const rec = await fetchRegistry(nct);
    if (rec.outcomes.length < 1 || rec.outcomes.length > 12) { console.log(`skip ${pmcid}: ${rec.outcomes.length} outcome entries`); continue; }
    selected.push({ pmcid, nct, title: paper.title, journal: paper.journal, published: paper.published, registryUrl: `${rec.sourceUrl}?tab=history`, paperUrl: paper.sourceUrl, outcomeEntries: rec.outcomes.length, startDate: rec.startDate });
    console.log(`take ${pmcid} ${nct} (${rec.outcomes.length} entries): ${paper.title.slice(0, 80)}`);
  } catch (e) { console.log(`skip ${pmcid}: ${(e as Error).message}`); }
  await sleep(400);
}
writeFileSync("eval/fresh/selected.json", JSON.stringify(selected, null, 1));
