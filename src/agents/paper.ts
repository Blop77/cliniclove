// Paper agent: lists the outcomes a trial report presents, each with evidence
// (a location id and a verbatim quote). Quotes are then checked in code.

import type { LanguageModel } from "ai";
import { generateStructured } from "../lib/structured";
import { z } from "zod";
import type { Paper } from "../lib/paper";

const SKIP = /^(introduction|background|discussion|conclusions?|acknowledg|references|funding|contributors|competing|declaration|role of the funding|data sharing|supplementary)/i;

const Evidence = z.object({
  location: z.string().describe('A section or table id from the paper, e.g. "sec-5" or "tbl-2"'),
  quote: z.string().describe("Exact words copied from that location, at most 25 words"),
});

const ReportedOutcome = z.object({
  measure: z.string().describe("What was measured, e.g. 'HIV RNA < 50 copies/ml'"),
  timepoint: z.string().describe("When it was measured, or 'not stated'"),
  role: z.enum(["primary", "secondary", "other", "post_hoc", "not_stated"])
    .describe("How the paper itself labels this outcome"),
  evidence: z.array(Evidence).min(1),
});

const Schema = z.object({ outcomes: z.array(ReportedOutcome) });

export type ReportedOutcome = z.infer<typeof ReportedOutcome> & {
  id: string;
  verifiedEvidence: number; // how many evidence items passed the quote check
  inResultsTable: boolean; // set in code: a verified quote comes from a results table or figure (COMPare's "main results table or figure")
  hasResult: boolean; // set in code: a verified quote from a results table, Results section or the abstract
};

export interface PaperAgentResult {
  outcomes: ReportedOutcome[];
  quotesChecked: number;
  quotesVerified: number;
}

export function renderPaper(paper: Paper): string {
  const parts = [`TITLE: ${paper.title}`, `[abstract]\n${paper.abstract}`];
  for (const s of paper.sections) {
    if (SKIP.test(s.path)) continue;
    parts.push(`[${s.id}] ${s.path}\n${s.text}`);
  }
  for (const t of paper.tables) {
    parts.push(`[${t.id}] ${t.label}: ${t.caption}\n${t.rows.map((r) => r.join(" | ")).join("\n")}`);
  }
  for (const f of paper.figures) parts.push(`[${f.id}] ${f.label}: ${f.caption}`);
  return parts.join("\n\n");
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9<>=%.]+/g, " ").trim();

// Models write ids as "sec-5", "[sec-5]", "Sec-5" or "[sec-5] Methods > Endpoints": take the first id.
export function cleanLocation(location: string): string {
  const m = location.toLowerCase().match(/\b(sec-\d+|tbl-\d+|fig-\d+|abstract)\b/);
  return m ? m[1] : location.trim().toLowerCase();
}

// Results tables and figures. Participant-characteristics tables and flow diagrams
// are not results (COMPare counts only results).
export function isResultsTable(paper: Paper, location: string): boolean {
  const f = paper.figures.find((x) => x.id === location);
  if (f) return !/flow|consort|enrol?ment|screened/i.test(`${f.label} ${f.caption}`);
  const t = paper.tables.find((x) => x.id === location);
  return !!t && !/characteristic|demographic/i.test(t.caption);
}

export function isResultLocation(paper: Paper, location: string): boolean {
  if (location === "abstract") return true;
  if (location.startsWith("tbl-") || location.startsWith("fig-")) return isResultsTable(paper, location);
  return /^results?\b/i.test(paper.sections.find((x) => x.id === location)?.path ?? "");
}

// The quote must appear in the location it cites (abstract allowed as "abstract").
// Quotes elided with "..." are accepted when every fragment appears, in order.
export function quoteFound(paper: Paper, rawLocation: string, quote: string): boolean {
  const location = cleanLocation(rawLocation);
  const fragments = quote.split(/\.{3}|…/).map(norm).filter((f) => f.length > 0);
  if (fragments.length === 0 || fragments.join(" ").length < 3) return false;
  let text: string | undefined;
  if (location === "abstract") text = paper.abstract;
  else if (location.startsWith("tbl-")) {
    const t = paper.tables.find((x) => x.id === location);
    text = t && [t.label, t.caption, ...t.rows.map((r) => r.join(" "))].join(" ");
  } else if (location.startsWith("fig-")) {
    const f = paper.figures.find((x) => x.id === location);
    text = f && `${f.label} ${f.caption}`;
  } else text = paper.sections.find((x) => x.id === location)?.text;
  if (text === undefined) return false;
  const haystack = norm(text);
  let from = 0;
  for (const f of fragments) {
    const at = haystack.indexOf(f, from);
    if (at < 0) return false;
    from = at + f.length;
  }
  return true;
}

const SYSTEM = `You read a published clinical trial report and list every outcome it reports.
An outcome is a measured variable at a timepoint (e.g. "CD4 percentage at 48 weeks"). List each timepoint separately.
Include outcomes reported in tables, in the text, and those only mentioned as measured.
For each outcome give evidence: the id of the section, table or figure (shown in [brackets], e.g. "sec-5") and an exact quote copied from it.
Where the paper gives the outcome's result (a results table or figure, the Results text or the abstract), cite that place; also cite Methods if it defines the outcome.
Do not paraphrase quotes. Do not invent outcomes.`;

export async function runPaperAgent(paper: Paper, model: LanguageModel): Promise<PaperAgentResult> {
  const output = await generateStructured({
    model, system: SYSTEM, prompt: renderPaper(paper), schema: Schema,
    maxOutputTokens: 12000, // stops runaway repetition
    agent: "Paper agent",
  });
  let quotesChecked = 0;
  let quotesVerified = 0;
  const outcomes = output.outcomes.map((o, i) => {
    let verifiedEvidence = 0;
    let inResultsTable = false;
    let hasResult = false;
    for (const e of o.evidence) {
      quotesChecked += 1;
      if (!quoteFound(paper, e.location, e.quote)) continue;
      verifiedEvidence += 1;
      quotesVerified += 1;
      const loc = cleanLocation(e.location);
      if (isResultsTable(paper, loc)) inResultsTable = true;
      if (isResultLocation(paper, loc)) hasResult = true;
    }
    return { ...o, id: `R${i + 1}`, verifiedEvidence, inResultsTable, hasResult };
  });
  return { outcomes, quotesChecked, quotesVerified };
}
