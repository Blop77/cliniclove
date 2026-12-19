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
import { runReferee, type Ruling } from "../agents/referee";
import { runWriter, tally } from "../agents/writer";
import { usageTotals } from "./structured";
import { makeExcerpt, type Excerpt } from "./evidence";
import type { Located } from "../agents/locator";

export type TraceEvent =
  | { type: "step"; agent: string; status: "start" | "done" | "error" | "skipped"; message: string; t: number; ms?: number; data?: unknown }
  | { type: "result"; data: RunResult }
  | { type: "error"; message: string };

export interface RunInput {
  nctId?: string;
  paper?: string; // PMCID, PMID or DOI; if empty, the registry's linked RESULT publication is used
  pastedOutcomes?: string; // outcomes copied from a protocol; replaces the registry's outcomes
  prespecified?: { outcomes: PrespecifiedOutcome[]; source: string }; // an already-split list (used for the COMPare replays)
}

export interface RunResult {
  trial: {
    title: string; nctId?: string; sourceUrl?: string; warnings: string[];
    startDate?: string; firstPosted?: string; lastUpdatePosted?: string;
  };
  source: string;
  paper: { pmcid: string; title: string; journal?: string; published?: string; url: string };
  located: Located[];
  rulings: Ruling[]; // the referee's re-checks of disputed outcomes
  evidence: Record<string, Excerpt[]>; // "R3" -> excerpts for a reported outcome; "P1" -> the locator's table/figure
  trace: TraceEvent[];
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
  const trace: TraceEvent[] = [];
  const outer = emit;
  emit = (e) => { if (e.type === "step") trace.push(e); outer(e); };
  async function step<T>(agent: string, message: string, fn: () => Promise<T>, summary: (r: T) => string, data?: (r: T) => unknown): Promise<T> {
    const s = Date.now();
    emit({ type: "step", agent, status: "start", message, t: s - t0 });
    try {
      const r = await fn();
      emit({ type: "step", agent, status: "done", message: summary(r), t: Date.now() - t0, ms: Date.now() - s, data: data?.(r) });
      return r;
    } catch (e) {
      emit({ type: "step", agent, status: "error", message: (e as Error).message, t: Date.now() - t0, ms: Date.now() - s });
      throw e;
    }
  }

  let record: RegistryRecord | undefined;
  if (input.nctId) {
    record = await step("Registry reader", `Fetching ${input.nctId} from ClinicalTrials.gov`, () => fetchRegistry(input.nctId!),
      (r) => `${r.outcomes.length} registered outcome entries, ${r.references.length} linked publications`, (r) => r);
  }

  let entries: RegisteredOutcome[] = [];
  let source: string;
  if (input.prespecified) {
    source = input.prespecified.source;
  } else if (input.pastedOutcomes?.trim()) {
    entries = parsePasted(input.pastedOutcomes);
    source = "outcomes pasted from the protocol";
  } else if (record) {
    entries = record.outcomes;
    source = `ClinicalTrials.gov ${record.nctId} (current record)`;
  } else throw new Error("Give a ClinicalTrials.gov ID or paste the pre-specified outcomes.");
  if (!input.prespecified && entries.length === 0) throw new Error("No pre-specified outcomes to check.");

  let split: { outcomes: PrespecifiedOutcome[]; problems: string[] };
  if (input.prespecified) {
    split = { outcomes: input.prespecified.outcomes, problems: [] };
    emit({ type: "step", agent: "Registry agent", status: "skipped", message: `Using ${split.outcomes.length} outcomes already split: ${source}`, t: Date.now() - t0, data: split });
  } else split = await step("Registry agent", `Splitting ${entries.length} entries into single outcomes`, () => runRegistryAgent(entries, model),
    (r) => `${r.outcomes.length} outcomes (${r.outcomes.filter((o) => o.kind === "primary").length} primary)` + (r.problems.length ? `; ${r.problems.length} fixed in code` : ""), (r) => r);

  // Paper: the one given, or the registry's linked results papers. Main reports usually come first,
  // so linked RESULT papers are tried oldest PMID first, up to 5, until one has free full text.
  const given = input.paper?.trim();
  let candidates: string[] = given ? [given] : [];
  if (!given && record) {
    const results = record.references.filter((r) => r.type === "RESULT").sort((a, b) => Number(a.pmid) - Number(b.pmid));
    candidates = (results.length ? results : record.references).slice(0, 5).map((r) => r.pmid);
  }
  if (!candidates.length) throw new Error("No results paper given, and the registry record links none. Paste a PMCID, PMID or DOI.");
  const paper: Paper = await step("Paper reader",
    given ? `Fetching full text for ${given} from PubMed Central` : `Trying ${candidates.length} results paper(s) linked in the registry, oldest first`,
    async () => {
      let last: unknown;
      for (const c of candidates) {
        try { return await fetchPaper(c); } catch (e) { last = e; }
      }
      throw last instanceof Error ? new Error(`${last.message}${candidates.length > 1 ? ` (tried ${candidates.length} linked papers)` : ""}`) : last;
    },
    (p) => `${p.pmcid}: ${p.sections.length} sections, ${p.tables.length} tables, ${p.figures.length} figures${given ? "" : ` (picked from the registry's links: ${p.title.slice(0, 80)})`}`,
    (p) => ({ pmcid: p.pmcid, title: p.title }));

  // The locator needs only the paper and the pre-specified list, so it runs alongside the
  // paper agent and the comparer instead of after them.
  const locatedP = step("Locator", "Checking the results tables and figures for each pre-specified outcome",
    () => runLocator(paper, split.outcomes, model),
    (r) => `${r.filter((l) => l.location).length} outcomes found in a results table or figure (quotes verified)`, (r) => r);
  locatedP.catch(() => {}); // awaited below; this stops an unhandled rejection if an earlier step fails first

  const reported = await step("Paper agent", "Listing every outcome the paper reports, with quotes", () => runPaperAgent(paper, model),
    (r) => `${r.outcomes.length} reported outcomes; quotes verified ${r.quotesVerified}/${r.quotesChecked}`, (r) => r);

  const comparison = await step("Comparer", "Matching pre-specified outcomes to reported ones", () => runComparer(split.outcomes, reported.outcomes, model),
    (r) => `${r.prespecified.filter((p) => p.reportedIds.length).length}/${r.prespecified.length} matched; ${r.newOutcomes.length} added outcomes`, (r) => r);

  const located = await locatedP;
  comparison.prespecified = comparison.prespecified.map((p) => applyLocation(p, located.find((l) => l.prespecifiedId === p.id)?.location ?? null));

  const refereed = await step("Referee", "Re-checking disputed outcomes with only the verified evidence",
    () => runReferee(paper, split.outcomes, reported.outcomes, comparison, located, model),
    (r) => r.rulings.length === 0 ? "no disputed outcomes"
      : `${r.rulings.length} disputed; ${r.rulings.filter((x) => x.applied && x.before !== x.after).length} verdict(s) changed, ${r.rulings.filter((x) => !x.applied).length} left as they were`,
    (r) => r.rulings);
  comparison.prespecified = refereed.comparison.prespecified;

  const letter = await step("Writer", "Drafting a letter to the editor", () => runWriter({
    title: paper.title || record?.title || "", source, paper: paper.pmcid, prespecified: split.outcomes, reported: reported.outcomes, comparison,
  }, model), (r) => (r.problems.length ? `draft with ${r.problems.length} failed check(s)` : r.repaired ? "first draft failed checks; repaired draft passes all" : "draft passed all checks"), (r) => r);

  const evidence: RunResult["evidence"] = {};
  for (const o of reported.outcomes) {
    const ex = o.evidence.map((e) => makeExcerpt(paper, e.location, e.quote)).filter((x): x is Excerpt => !!x);
    if (ex.length) evidence[o.id] = ex;
  }
  for (const l of located) {
    const ex = l.location ? makeExcerpt(paper, l.location, l.quote) : null;
    if (ex) evidence[l.prespecifiedId] = [ex];
  }

  const result: RunResult = {
    trial: {
      title: record?.title || paper.title, nctId: record?.nctId, sourceUrl: record?.sourceUrl, warnings: record?.warnings ?? [],
      startDate: record?.startDate, firstPosted: record?.firstPosted, lastUpdatePosted: record?.lastUpdatePosted,
    },
    source,
    paper: { pmcid: paper.pmcid, title: paper.title, journal: paper.journal, published: paper.published, url: paper.sourceUrl },
    located,
    rulings: refereed.rulings,
    evidence,
    trace,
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
