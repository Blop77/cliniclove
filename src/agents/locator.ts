// Locator agent: for each pre-specified outcome, looks only at the paper's
// results tables and figures and says where its result is shown. Quotes are
// checked in code; only verified locations count.

import type { LanguageModel } from "ai";
import { z } from "zod";
import { generateStructured } from "../lib/structured";
import type { Paper } from "../lib/paper";
import { cleanLocation, isResultsTable, quoteFound } from "./paper";
import type { PrespecifiedOutcome } from "./comparer";

const Schema = z.object({
  located: z.array(z.object({
    prespecifiedId: z.string(),
    location: z.string().describe('Table or figure id, e.g. "tbl-2" or "fig-3", or "none"'),
    quote: z.string().describe("Exact words from that table row or figure caption naming this outcome; empty if none"),
  })),
});

export interface Located {
  prespecifiedId: string;
  location: string | null; // verified table/figure id, or null
  quote: string;
}

const SYSTEM = `You are given a trial's pre-specified outcomes and the paper's results tables and figures.
For each outcome, say which table or figure reports its result, quoting the row label or caption words that name it.
It must be the same outcome (same measure, same definition), not a component or a related outcome,
and at the same timepoint: if the table or figure shows it only at a clearly different timepoint
(e.g. 48 weeks when 24 weeks was pre-specified), answer "none".
If no table or figure reports it, give location "none". Answer for every outcome.`;

export function renderDisplays(paper: Paper): string {
  const parts: string[] = [];
  for (const t of paper.tables) {
    if (!isResultsTable(paper, t.id)) continue;
    parts.push(`[${t.id}] ${t.label}: ${t.caption}\n${t.rows.map((r) => r.join(" | ")).join("\n")}`);
  }
  for (const f of paper.figures) if (isResultsTable(paper, f.id)) parts.push(`[${f.id}] ${f.label}: ${f.caption}`);
  return parts.join("\n\n");
}

export async function runLocator(paper: Paper, prespecified: PrespecifiedOutcome[], model: LanguageModel): Promise<Located[]> {
  const displays = renderDisplays(paper);
  if (!displays) return prespecified.map((p) => ({ prespecifiedId: p.id, location: null, quote: "" }));
  const prompt = [
    "PRE-SPECIFIED OUTCOMES",
    ...prespecified.map((p) => `${p.id}: ${p.text}`),
    "",
    "RESULTS TABLES AND FIGURES",
    displays,
  ].join("\n");
  const out = await generateStructured({ model, system: SYSTEM, prompt, schema: Schema, maxOutputTokens: 6000, agent: "Locator" });
  return prespecified.map((p) => {
    const hit = out.located.find((l) => l.prespecifiedId === p.id);
    const loc = hit ? cleanLocation(hit.location) : "none";
    const ok = !!hit && loc !== "none" && isResultsTable(paper, loc) && quoteFound(paper, loc, hit.quote);
    return { prespecifiedId: p.id, location: ok ? loc : null, quote: ok ? hit!.quote : "" };
  });
}
