// Writer agent: drafts a short COMPare-style letter to the journal editor.
// The counts are computed in code and given to the model; after writing, code
// checks that every outcome id the letter cites exists and that each cited
// outcome is described with its own verdict.

import type { LanguageModel } from "ai";
import { z } from "zod";
import { generateStructured } from "../lib/structured";
import type { ComparerResult, PrespecifiedOutcome } from "./comparer";
import type { ReportedOutcome } from "./paper";

const Schema = z.object({
  letter: z.string().describe("The letter body, 150-300 words, plain text, outcome ids in square brackets like [P1]"),
});

export interface Tally {
  prespecified: number;
  correct: number;
  incorrect: number;
  elsewhere: number;
  notReported: number;
  undecided: number;
  newDisclosed: number;
  newUndisclosed: number;
}

export function tally(c: ComparerResult): Tally {
  const n = (v: string) => c.prespecified.filter((p) => p.verdict === v).length;
  return {
    prespecified: c.prespecified.length,
    correct: n("correct"), incorrect: n("incorrect"), elsewhere: n("elsewhere"),
    notReported: n("not_reported"), undecided: n("undecided"),
    newDisclosed: c.newOutcomes.filter((x) => x.verdict === "new_disclosed").length,
    newUndisclosed: c.newOutcomes.filter((x) => x.verdict === "new_undisclosed").length,
  };
}

const SYSTEM = `You draft a short, polite letter to a journal editor about how a trial report matches its pre-specified outcomes,
in the style of the COMPare project. Use only the facts given. Cite outcomes by their ids in square brackets, e.g. [P1] or [R7].
State the counts exactly as given. Name only the problems listed; if there are none, say the outcomes were reported as pre-specified.
Do not speculate about motives. Note that the findings are machine-generated and should be checked by a person.
Do not add a greeting line, signature or date.`;

export interface WriterResult {
  letter: string;
  problems: string[]; // failed checks; a letter with problems is shown with a warning
  repaired?: boolean; // the first draft failed checks and a repair round fixed some or all of them
}

export async function runWriter(input: {
  title: string;
  source: string; // e.g. "ClinicalTrials.gov NCT01146873 (current record)"
  paper: string; // e.g. "PMC4655876"
  prespecified: PrespecifiedOutcome[];
  reported: ReportedOutcome[];
  comparison: ComparerResult;
}, model: LanguageModel): Promise<WriterResult> {
  const t = tally(input.comparison);
  const text = new Map(input.prespecified.map((p) => [p.id, p.text]));
  const rep = new Map(input.reported.map((r) => [r.id, `${r.measure} (${r.timepoint})`]));
  const byVerdict = (v: string) => input.comparison.prespecified.filter((p) => p.verdict === v);
  const line = (p: ComparerResult["prespecified"][number]) =>
    `[${p.id}] ${text.get(p.id)}${p.difference && p.difference !== "none" ? ` (difference: ${p.difference.replace(/_/g, " ")})` : ""}. ${p.reason}`;
  const group = (title: string, v: string) => {
    const items = byVerdict(v);
    return items.length ? [`${title} (${items.length}):`, ...items.map(line)] : [`${title}: none`];
  };
  const prompt = [
    `TRIAL: ${input.title}`,
    `PRE-SPECIFIED OUTCOMES FROM: ${input.source}`,
    `PAPER: ${input.paper}`,
    `COUNTS: ${t.prespecified} pre-specified outcomes in total; ${t.correct} correctly reported; ${t.incorrect} reported differently from how they were pre-specified; ` +
      `${t.elsewhere} reported only outside the main results; ${t.notReported} not reported; ${t.undecided} not assessed; ` +
      `${t.newDisclosed + t.newUndisclosed} outcomes added that were not pre-specified (${t.newUndisclosed} of them not declared as new).`,
    "",
    ...group("REPORTED DIFFERENTLY FROM PRE-SPECIFIED", "incorrect"),
    ...group("REPORTED ONLY OUTSIDE THE MAIN RESULTS", "elsewhere"),
    ...group("NOT REPORTED", "not_reported"),
    "ADDED, NOT DECLARED AS NEW (examples):",
    ...input.comparison.newOutcomes.filter((x) => x.verdict === "new_undisclosed").slice(0, 8)
      .map((x) => `[${x.reportedId}] ${rep.get(x.reportedId)}`),
    "",
    "Describe each outcome only under its own group. Start by stating the total number of pre-specified outcomes.",
  ].join("\n");
  let out = await generateStructured({ model, system: SYSTEM, prompt, schema: Schema, maxOutputTokens: 2000, agent: "Writer" });
  let problems = checkLetter(out.letter, input.comparison, input.reported, t);
  let repaired = false;
  if (problems.length) {
    // one repair round: the failed checks go back to the writer as feedback
    const fix = `${prompt}\n\nYOUR PREVIOUS DRAFT:\n${out.letter}\n\nIT FAILED THESE CHECKS:\n${problems.map((p) => `- ${p}`).join("\n")}\nRewrite the letter so that every check passes.`;
    const second = await generateStructured({ model, system: SYSTEM, prompt: fix, schema: Schema, maxOutputTokens: 2000, agent: "Writer (repair)" });
    const p2 = checkLetter(second.letter, input.comparison, input.reported, t);
    if (p2.length < problems.length) { out = second; problems = p2; repaired = true; }
  }
  return { letter: out.letter.trim(), problems, repaired };
}

const VERDICT_WORDS: Record<string, RegExp> = {
  correct: /correct|as pre-?specified|as registered/i,
  incorrect: /differ|chang|switch|incorrect|altered/i,
  elsewhere: /elsewhere|outside|only in|supplement|text/i,
  not_reported: /not reported|missing|absent|no result|omitted|not (?:been )?report/i,
};

export function checkLetter(letter: string, c: ComparerResult, reported: ReportedOutcome[], t: Tally): string[] {
  const problems: string[] = [];
  const pre = new Map(c.prespecified.map((p) => [p.id, p]));
  const rep = new Set(reported.map((r) => r.id));
  const cited = [...letter.matchAll(/\[([PSR]\d+)\]/g)].map((m) => m[1]);
  for (const id of new Set(cited)) {
    if (!pre.has(id) && !rep.has(id)) { problems.push(`cites ${id}, which does not exist`); continue; }
    const p = pre.get(id);
    if (!p || p.verdict === "undecided") continue;
    // the sentence citing the outcome should use words that fit its verdict
    const sentence = letter.split(/(?<=\.)\s+(?=[A-Z[])/).find((s) => s.includes(`[${id}]`)) ?? "";
    // in a list, the verdict words are in the list's heading line (the first line of its paragraph)
    const paragraph = letter.split(/\n\s*\n/).find((x) => x.includes(`[${id}]`)) ?? "";
    const heading = paragraph.split("\n")[0];
    if (!VERDICT_WORDS[p.verdict].test(sentence) && !VERDICT_WORDS[p.verdict].test(heading)) problems.push(`the sentence citing ${id} may not match its verdict (${p.verdict})`);
  }
  if (t.prespecified > 0 && !letter.includes(String(t.prespecified))) problems.push(`does not state the number of pre-specified outcomes (${t.prespecified})`);
  return problems;
}
