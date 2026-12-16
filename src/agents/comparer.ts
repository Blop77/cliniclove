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
  changed: z.boolean().describe("True if the paper reports it with a different metric, timepoint, or primary/secondary status"),
  reason: z.string().describe("One sentence"),
});

const Unmatched = z.object({
  reportedId: z.string(),
  declaredNew: z.boolean().describe("True if the paper says this outcome was not pre-specified (post hoc, exploratory, added later)"),
});

const Schema = z.object({ matches: z.array(Match), unmatched: z.array(Unmatched) });

export interface PrespecResult {
  id: string;
  verdict: Exclude<PrespecVerdict, "insufficient">;
  reportedIds: string[];
  reason: string;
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
For each pre-specified outcome, list the reported outcomes that are the same measure at the same timepoint.
A different timepoint or a different metric is a change, not a match, unless no better match exists; then match it and set changed=true.
Then list every reported outcome that matches no pre-specified outcome, and say whether the paper declares it as not pre-specified.`;

export function deriveVerdict(matched: ReportedOutcome[], changed: boolean): PrespecResult["verdict"] {
  if (matched.length === 0) return "not_reported";
  if (!matched.some((r) => r.inResultsTable)) return "elsewhere";
  return changed ? "incorrect" : "correct";
}

export async function runComparer(
  prespecified: PrespecifiedOutcome[],
  reported: ReportedOutcome[],
  model: LanguageModel,
): Promise<ComparerResult> {
  const prompt = [
    "PRE-SPECIFIED OUTCOMES",
    ...prespecified.map((p) => `${p.id} (${p.kind}): ${p.text}`),
    "",
    "REPORTED OUTCOMES",
    ...reported.map((r) => `${r.id} (paper calls it ${r.role}${r.inResultsTable ? ", in a results table" : ", text only"}): ${r.measure} at ${r.timepoint}`),
  ].join("\n");

  const { matches, unmatched } = await generateStructured({
    model, system: SYSTEM, prompt, schema: Schema, maxOutputTokens: 8000, agent: "Comparer",
  });

  const byId = new Map(reported.map((r) => [r.id, r]));
  const problems: string[] = [];
  const prespecResults = prespecified.map((p) => {
    const m = matches.find((x) => x.prespecifiedId === p.id);
    if (!m) problems.push(`no decision for ${p.id}`);
    const ids = (m?.reportedIds ?? []).filter((id) => {
      if (byId.has(id)) return true;
      problems.push(`unknown reported id ${id} for ${p.id}`);
      return false;
    });
    const verdict = deriveVerdict(ids.map((id) => byId.get(id)!), m?.changed ?? false);
    return { id: p.id, verdict, reportedIds: ids, reason: m?.reason ?? "" };
  });

  const matchedIds = new Set(prespecResults.flatMap((p) => p.reportedIds));
  const newOutcomes = unmatched
    .filter((u) => byId.has(u.reportedId) && !matchedIds.has(u.reportedId))
    .map((u) => ({ reportedId: u.reportedId, verdict: (u.declaredNew ? "new_disclosed" : "new_undisclosed") as NewVerdict }));

  return { prespecified: prespecResults, newOutcomes, problems };
}
