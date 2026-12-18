// Comparer agent: matches pre-specified outcomes to the outcomes the paper
// reports. The model only decides matches and changes; the COMPare verdict
// is derived from those decisions in code, so every verdict is traceable.

import type { LanguageModel } from "ai";
import { generateStructured } from "../lib/structured";
import { z } from "zod";
import type { ReportedOutcome } from "./paper";
import type { PrespecVerdict, NewVerdict } from "../lib/compareKey";

export interface PrespecifiedOutcome {
  id: string; // "P1", "S3"
  kind: "primary" | "secondary";
  text: string;
}

const Match = z.object({
  prespecifiedId: z.string(),
  reportedIds: z.array(z.string()).describe("Ids of reported outcomes that are the same measure at the same timepoint; empty if none"),
  difference: z.enum([
    "none",
    "complement",            // e.g. suppression <50 reported as rebound >50
    "schedule",              // nearby visit, e.g. 40 vs 48 weeks
    "more_detail",           // subscales, components or extra statistics of the same outcome
    "different_metric",      // e.g. mean score reported instead of proportion above a cut-off
    "different_threshold",   // a different cut-off or definition
    "primary_secondary_swap",
  ]).describe("The main way the reported version differs from the pre-specified one; 'none' if it does not"),
  reason: z.string().describe("One sentence"),
});

const Unmatched = z.object({
  reportedId: z.string(),
  declaredNew: z.boolean().describe("True if the paper says this outcome was not pre-specified (post hoc, exploratory, added later)"),
});

const Schema = z.object({ matches: z.array(Match), unmatched: z.array(Unmatched) });

export interface PrespecResult {
  id: string;
  // "undecided": the model gave no decision even after re-asking; always scored as a disagreement
  verdict: Exclude<PrespecVerdict, "insufficient"> | "undecided";
  reportedIds: string[];
  changed: boolean;
  difference?: string;
  reason: string;
  location?: string; // verified results table/figure id from the locator
}

export interface NewResult {
  reportedId: string;
  verdict: NewVerdict;
}

export interface ComparerResult {
  prespecified: PrespecResult[];
  newOutcomes: NewResult[];
  problems: string[]; // ids the model returned that do not exist, or items it skipped
}

const SYSTEM = `You compare a trial's pre-specified outcomes with the outcomes its paper reports.
For each pre-specified outcome, list the reported outcomes that measure the same thing at the same timepoint.
Match on meaning, not wording: compare definitions and thresholds. An outcome and its complement are the same measure
(e.g. "maintained viral suppression <50 copies" and "viral rebound >50 copies"). A pre-specified definition can match a
reported outcome with a different name but the same definition.
Never match a component of a composite, a related outcome, or a broader or narrower outcome (e.g. "TIA" is not
"stroke"; "CVD-free survival" is not its component events). If unsure, do not match.
For each match, classify the main difference between the pre-specified and reported versions using the
"difference" field; use "none" when they agree.
Then list every reported outcome WITH RESULTS that matches no pre-specified outcome, and say whether the paper declares
it as not pre-specified (post hoc, exploratory, additional).`;

// COMPare's "incorrectly reported": the outcome is switched, not merely reworded or detailed.
export const COUNTS_AS_CHANGE = new Set(["different_metric", "different_threshold", "primary_secondary_swap"]);

export function deriveVerdict(matched: ReportedOutcome[], changed: boolean): Exclude<PrespecResult["verdict"], "undecided"> {
  if (!matched.some((r) => r.hasResult)) return "not_reported"; // measured but no result given
  if (!matched.some((r) => r.inResultsTable)) return "elsewhere";
  return changed ? "incorrect" : "correct";
}

// Baseline characteristics are descriptions of the sample, not outcomes, so they are never "added outcomes".
export function isBaseline(timepoint: string): boolean {
  return /^(at )?(baseline|enrol?ment|screening|randomi[sz]ation|pre-?treatment)\b/i.test(timepoint.trim());
}

const MAX_ROUNDS = 3; // first pass + up to 2 re-asks for outcomes the model skipped

export async function runComparer(
  prespecified: PrespecifiedOutcome[],
  reported: ReportedOutcome[],
  model: LanguageModel,
): Promise<ComparerResult> {
  const reportedBlock = [
    "REPORTED OUTCOMES",
    ...reported.map((r) => `${r.id} (paper calls it ${r.role}; ${r.inResultsTable ? "result in a table" : r.hasResult ? "result in text" : "measured, no result given"}): ${r.measure} at ${r.timepoint}`),
  ].join("\n");
  const byId = new Map(reported.map((r) => [r.id, r]));
  const problems: string[] = [];
  const decided = new Map<string, z.infer<typeof Match>>();
  let unmatched: z.infer<typeof Unmatched>[] = [];

  for (let round = 1; round <= MAX_ROUNDS; round++) {
    const todo = prespecified.filter((p) => !decided.has(p.id));
    if (todo.length === 0) break;
    const prompt = [
      round === 1 ? "PRE-SPECIFIED OUTCOMES" : `PRE-SPECIFIED OUTCOMES (you skipped these; give a decision for every one)`,
      ...todo.map((p) => `${p.id} (${p.kind}): ${p.text}`),
      "",
      reportedBlock,
    ].join("\n");
    const out = await generateStructured({
      model, system: SYSTEM, prompt, schema: Schema, maxOutputTokens: 8000, agent: "Comparer",
    });
    for (const m of out.matches) if (todo.some((p) => p.id === m.prespecifiedId)) decided.set(m.prespecifiedId, m);
    if (round === 1) unmatched = out.unmatched;
    if (round > 1) problems.push(`round ${round}: re-asked about ${todo.length} skipped outcome(s)`);
  }

  const prespecResults: PrespecResult[] = prespecified.map((p) => {
    const m = decided.get(p.id);
    if (!m) {
      problems.push(`no decision for ${p.id} after ${MAX_ROUNDS} rounds`);
      return { id: p.id, verdict: "undecided", reportedIds: [], changed: false, reason: "The comparer gave no decision." };
    }
    const ids = m.reportedIds.filter((id) => {
      if (byId.has(id)) return true;
      problems.push(`unknown reported id ${id} for ${p.id}`);
      return false;
    });
    const changed = COUNTS_AS_CHANGE.has(m.difference);
    return { id: p.id, verdict: deriveVerdict(ids.map((id) => byId.get(id)!), changed), reportedIds: ids, changed, difference: m.difference, reason: m.reason };
  });

  const matchedIds = new Set(prespecResults.flatMap((p) => p.reportedIds));
  const newOutcomes = unmatched
    .filter((u) => byId.get(u.reportedId)?.hasResult && !matchedIds.has(u.reportedId) && !isBaseline(byId.get(u.reportedId)!.timepoint))
    .map((u) => ({ reportedId: u.reportedId, verdict: (u.declaredNew ? "new_disclosed" : "new_undisclosed") as NewVerdict }));

  return { prespecified: prespecResults, newOutcomes, problems };
}

// A verified results table/figure location from the locator means the outcome is in
// the main results, whatever the comparer found in the text.
export function applyLocation(r: PrespecResult, location: string | null): PrespecResult {
  if (!location) return r;
  return { ...r, location, verdict: r.changed ? "incorrect" : "correct" };
}
