// Runs the agents in order and reports each step as a trace event.
// Registry (or pasted outcomes) -> registry agent -> paper agent -> comparer
// -> locator -> writer. Every step's checks are reported with its output.

import type { LanguageModel } from "ai";
import { fetchRegistry, type RegisteredOutcome, type RegistryRecord } from "./registry";
import { fetchPaper, type Paper } from "./paper";
import { runRegistryAgent, parsePasted } from "../agents/registry";
import { runPaperAgent } from "../agents/paper";
import { applyLocation, runComparer, type PrespecifiedOutcome } from "../agents/comparer";
import { runLocator } from "../agents/locator";
import { runWriter, tally } from "../agents/writer";
import { usageTotals } from "./structured";

export type TraceEvent =
  | { type: "step"; agent: string; status: "start" | "done" | "error"; message: string; ms?: number; data?: unknown }
  | { type: "result"; data: RunResult }
  | { type: "error"; message: string };

export interface RunInput {
  nctId?: string;
  paper?: string; // PMCID, PMID or DOI; if empty, the registry's linked RESULT publication is used
  pastedOutcomes?: string; // outcomes copied from a protocol; replaces the registry's outcomes
}

export interface RunResult {
  trial: { title: string; nctId?: string; sourceUrl?: string; warnings: string[] };
  source: string;
  paper: { pmcid: string; title: string };
  prespecified: PrespecifiedOutcome[];
  reported: Awaited<ReturnType<typeof runPaperAgent>>;
  comparison: Awaited<ReturnType<typeof runComparer>>;
  tally: ReturnType<typeof tally>;
  letter: Awaited<ReturnType<typeof runWriter>>;
  usage: { calls: number; inputTokens: number; outputTokens: number };
  seconds: number;
}

export async function runPipeline(input: RunInput, model: LanguageModel, emit: (e: TraceEvent) => void): Promise<RunResult> {
  const t0 = Date.now();
  const startUsage = { ...usageTotals };
  async function step<T>(agent: string, message: string, fn: () => Promise<T>, summary: (r: T) => string, data?: (r: T) => unknown): Promise<T> {
    const s = Date.now();
    emit({ type: "step", agent, status: "start", message });
    try {
      const r = await fn();
      emit({ type: "step", agent, status: "done", message: summary(r), ms: Date.now() - s, data: data?.(r) });
      return r;
    } catch (e) {
      emit({ type: "step", agent, status: "error", message: (e as Error).message, ms: Date.now() - s });
      throw e;
    }
  }

  let record: RegistryRecord | undefined;
  if (input.nctId) {
    record = await step("Registry reader", `Fetching ${input.nctId} from ClinicalTrials.gov`, () => fetchRegistry(input.nctId!),
      (r) => `${r.outcomes.length} registered outcome entries, ${r.references.length} linked publications`, (r) => r);
  }

  let entries: RegisteredOutcome[];
  let source: string;
  if (input.pastedOutcomes?.trim()) {
    entries = parsePasted(input.pastedOutcomes);
    source = "outcomes pasted from the protocol";
  } else if (record) {
    entries = record.outcomes;
    source = `ClinicalTrials.gov ${record.nctId} (current record)`;
  } else throw new Error("Give a ClinicalTrials.gov ID or paste the pre-specified outcomes.");
  if (entries.length === 0) throw new Error("No pre-specified outcomes to check.");

  const split = await step("Registry agent", `Splitting ${entries.length} entries into single outcomes`, () => runRegistryAgent(entries, model),
    (r) => `${r.outcomes.length} outcomes (${r.outcomes.filter((o) => o.kind === "primary").length} primary)` + (r.problems.length ? `; ${r.problems.length} fixed in code` : ""), (r) => r);

  let paperRef = input.paper?.trim();
  if (!paperRef && record) {
    const linked = record.references.find((r) => r.type === "RESULT") ?? record.references[0];
    if (linked) paperRef = linked.pmid;
  }
  if (!paperRef) throw new Error("No results paper given, and the registry record links none. Paste a PMCID, PMID or DOI.");
  const paper: Paper = await step("Paper reader", `Fetching full text for ${paperRef} from PubMed Central`, () => fetchPaper(paperRef!),
    (p) => `${p.pmcid}: ${p.sections.length} sections, ${p.tables.length} tables, ${p.figures.length} figures`,
    (p) => ({ pmcid: p.pmcid, title: p.title }));

  const reported = await step("Paper agent", "Listing every outcome the paper reports, with quotes", () => runPaperAgent(paper, model),
    (r) => `${r.outcomes.length} reported outcomes; quotes verified ${r.quotesVerified}/${r.quotesChecked}`, (r) => r);

  const comparison = await step("Comparer", "Matching pre-specified outcomes to reported ones", () => runComparer(split.outcomes, reported.outcomes, model),
    (r) => `${r.prespecified.filter((p) => p.reportedIds.length).length}/${r.prespecified.length} matched; ${r.newOutcomes.length} added outcomes`, (r) => r);

  await step("Locator", "Checking the results tables and figures for each pre-specified outcome", async () => {
    const located = await runLocator(paper, split.outcomes, model);
    comparison.prespecified = comparison.prespecified.map((p) => applyLocation(p, located.find((l) => l.prespecifiedId === p.id)?.location ?? null));
    return located;
  }, (r) => `${r.filter((l) => l.location).length} outcomes found in a results table or figure (quotes verified)`, (r) => r);

  const letter = await step("Writer", "Drafting a letter to the editor", () => runWriter({
    title: record?.title || paper.title, source, paper: paper.pmcid, prespecified: split.outcomes, reported: reported.outcomes, comparison,
  }, model), (r) => (r.problems.length ? `draft with ${r.problems.length} failed check(s)` : "draft passed all checks"), (r) => r);

  const result: RunResult = {
    trial: { title: record?.title || paper.title, nctId: record?.nctId, sourceUrl: record?.sourceUrl, warnings: record?.warnings ?? [] },
    source,
    paper: { pmcid: paper.pmcid, title: paper.title },
    prespecified: split.outcomes,
    reported,
    comparison,
    tally: tally(comparison),
    letter,
    usage: {
      calls: usageTotals.calls - startUsage.calls,
      inputTokens: usageTotals.inputTokens - startUsage.inputTokens,
      outputTokens: usageTotals.outputTokens - startUsage.outputTokens,
    },
    seconds: Math.round((Date.now() - t0) / 1000),
  };
  emit({ type: "result", data: result });
  return result;
}
