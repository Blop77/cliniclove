// Referee agent: re-checks disputed outcomes with a fresh context and only verified evidence.
// A dispute is (1) an outcome the comparer called switched, or (2) an outcome the locator found
// in a results table or figure while the comparer matched no reported result to it.
// The referee must cite the evidence it used; code re-derives the verdict from its ruling.

import type { LanguageModel } from "ai";
import { z } from "zod";
import { generateStructured } from "../lib/structured";
import type { Paper } from "../lib/paper";
import { makeExcerpt, type Excerpt } from "../lib/evidence";
import type { ReportedOutcome } from "./paper";
import type { Located } from "./locator";
import { COUNTS_AS_CHANGE, deriveVerdict, type ComparerResult, type PrespecifiedOutcome, type PrespecResult } from "./comparer";

export type DisputeKind = "switched" | "locator_only";

export interface Dispute {
  id: string; // pre-specified outcome id
  kind: DisputeKind;
  evidence: { key: string; source: string; excerpt: Excerpt }[]; // key: "E1", ...
}

export interface Ruling {
  id: string;
  kind: DisputeKind;
  before: PrespecResult["verdict"];
  after: PrespecResult["verdict"];
  difference?: string; // for "switched": the referee's difference type
  sameOutcome?: boolean; // for "locator_only": does the table/figure report this outcome?
  reason: string;
  evidenceUsed: string[];
  applied: boolean; // false when the referee cited no valid evidence, so the original verdict stands
}

const DIFFERENCES = ["none", "complement", "schedule", "more_detail", "different_metric", "different_threshold", "primary_secondary_swap"] as const;

const Schema = z.object({
  rulings: z.array(z.object({
    id: z.string(),
    sameOutcome: z.boolean().describe("True if the evidence reports this pre-specified outcome (same measure and definition), whatever its form"),
    difference: z.enum(DIFFERENCES).describe("The main way the reported version differs from the pre-specified one; 'none' if it does not"),
    reason: z.string().describe("One or two sentences citing the evidence keys"),
    evidenceUsed: z.array(z.string()).describe('Keys of the evidence items that support the ruling, e.g. ["E2"]'),
  })),
});

const SYSTEM = `You are a referee re-checking disputed calls about whether a trial paper reported a pre-specified outcome as planned.
You see one pre-specified outcome at a time, with numbered evidence copied from the paper (verified to exist there).
Decide from the evidence only:
- sameOutcome: does the evidence report this pre-specified outcome (same measure, same definition), not a component, a related or a broader outcome?
- difference: how the reported version differs from the pre-specified one.
  A switch is only: a different metric (e.g. a mean score instead of the proportion above a cut-off), a different threshold or definition,
  or primary and secondary status swapped. These are NOT switches: reporting extra detail (subgroups, components, extra statistics)
  alongside the outcome; reporting it as its complement; reporting the pre-specified timepoint together with others, or a nearby
  scheduled visit; wording differences.
Cite the evidence keys you relied on. If the evidence is not enough to tell, say sameOutcome false and difference none, and explain.`;

export function findDisputes(paper: Paper, comparison: ComparerResult, located: Located[], reported: ReportedOutcome[]): Dispute[] {
  const byId = new Map(reported.map((r) => [r.id, r]));
  const disputes: Dispute[] = [];
  for (const p of comparison.prespecified) {
    const loc = located.find((l) => l.prespecifiedId === p.id);
    const matchedWithResult = p.reportedIds.some((id) => byId.get(id)?.hasResult);
    let kind: DisputeKind | null = null;
    if (p.verdict === "incorrect") kind = "switched";
    else if (loc?.location && !matchedWithResult) kind = "locator_only";
    if (!kind) continue;
    const evidence: Dispute["evidence"] = [];
    const add = (source: string, location: string, quote: string) => {
      const ex = makeExcerpt(paper, location, quote);
      if (ex && !evidence.some((e) => e.excerpt.location === ex.location && e.excerpt.quote === ex.quote)) {
        evidence.push({ key: `E${evidence.length + 1}`, source, excerpt: ex });
      }
    };
    if (loc?.location) add("results table or figure found by the locator", loc.location, loc.quote);
    for (const rid of p.reportedIds) {
      const r = byId.get(rid);
      for (const e of r?.evidence ?? []) add(`reported outcome ${rid}: ${r!.measure} (${r!.timepoint})`, e.location, e.quote);
    }
    if (evidence.length) disputes.push({ id: p.id, kind, evidence: evidence.slice(0, 6) });
  }
  return disputes;
}

function renderExcerpt(e: Excerpt): string {
  if (e.kind === "table" && e.rows?.length) {
    return `${e.label}\n${e.header ? e.header.join(" | ") + "\n" : ""}${e.rows.map((r) => r.join(" | ")).join("\n")}`;
  }
  return `${e.label}: ${e.text ?? e.quote}`;
}

export async function runReferee(
  paper: Paper, prespecified: PrespecifiedOutcome[], reported: ReportedOutcome[],
  comparison: ComparerResult, located: Located[], model: LanguageModel,
): Promise<{ comparison: ComparerResult; rulings: Ruling[] }> {
  const disputes = findDisputes(paper, comparison, located, reported);
  if (disputes.length === 0) return { comparison, rulings: [] };
  const text = new Map(prespecified.map((p) => [p.id, `${p.text} (${p.kind})`]));
  const prompt = disputes.map((d) => [
    `OUTCOME ${d.id}: ${text.get(d.id)}`,
    `DISPUTE: ${d.kind === "switched" ? "an earlier reviewer called this outcome switched" : "a results table or figure seems to report it, but no reported outcome was matched to it"}`,
    ...d.evidence.map((e) => `[${e.key}] (${e.source})\n${renderExcerpt(e.excerpt)}`),
  ].join("\n")).join("\n\n---\n\n");
  const out = await generateStructured({ model, system: SYSTEM, prompt, schema: Schema, maxOutputTokens: 4000, agent: "Referee" });
  return applyRulings(comparison, disputes, out.rulings, reported);
}

// Code turns the referee's rulings into verdicts with the same rules as everywhere else.
export function applyRulings(
  comparison: ComparerResult, disputes: Dispute[], raw: z.infer<typeof Schema>["rulings"], reported: ReportedOutcome[],
): { comparison: ComparerResult; rulings: Ruling[] } {
  const byId = new Map(reported.map((r) => [r.id, r]));
  const rulings: Ruling[] = [];
  const prespecified = comparison.prespecified.map((p) => {
    const d = disputes.find((x) => x.id === p.id);
    if (!d) return p;
    const r = raw.find((x) => x.id.replace(/[[\]\s]/g, "") === p.id);
    const valid = (r?.evidenceUsed ?? []).filter((k) => d.evidence.some((e) => e.key === k.replace(/[[\]\s]/g, "")));
    const base = { id: p.id, kind: d.kind, before: p.verdict, reason: r?.reason ?? "The referee gave no ruling.", evidenceUsed: valid };
    // conservative: no valid evidence cited, or a switched call where the referee doubts the match itself,
    // leaves the original verdict in place (a missing match is not evidence that the outcome is missing)
    if (!r || valid.length === 0 || (d.kind === "switched" && !r.sameOutcome)) {
      rulings.push({ ...base, after: p.verdict, applied: false, difference: r?.difference, sameOutcome: r?.sameOutcome });
      return p;
    }
    let next: PrespecResult;
    if (d.kind === "switched") {
      const changed = COUNTS_AS_CHANGE.has(r.difference);
      const matched = p.reportedIds.map((id) => byId.get(id)!).filter(Boolean);
      let verdict: PrespecResult["verdict"] = deriveVerdict(matched, changed);
      if (p.location) verdict = changed ? "incorrect" : "correct";
      next = { ...p, changed, difference: r.difference, verdict };
    } else {
      // locator_only: keep the location only if the referee agrees the table or figure reports this outcome
      if (r.sameOutcome) {
        const changed = COUNTS_AS_CHANGE.has(r.difference);
        next = { ...p, changed, difference: r.difference, verdict: changed ? "incorrect" : "correct" };
      } else {
        const matched = p.reportedIds.map((id) => byId.get(id)!).filter(Boolean);
        next = { ...p, location: undefined, verdict: deriveVerdict(matched, p.changed) };
      }
    }
    rulings.push({ ...base, after: next.verdict, applied: true, difference: r.difference, sameOutcome: r.sameOutcome });
    return { ...next, reason: next.verdict === p.verdict ? p.reason : `${p.reason} Referee: ${r.reason}` };
  });
  return { comparison: { ...comparison, prespecified }, rulings };
}
