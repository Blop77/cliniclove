// Registry agent: turns registered outcome entries (or outcomes pasted from a
// protocol) into single pre-specified outcomes: one measure at one timepoint.
// Every item must point back to a source entry; that link is checked in code.

import type { LanguageModel } from "ai";
import { z } from "zod";
import { generateStructured } from "../lib/structured";
import type { RegisteredOutcome } from "../lib/registry";
import type { PrespecifiedOutcome } from "./comparer";

const Schema = z.object({
  items: z.array(z.object({
    sourceId: z.string().describe('Id of the entry this item comes from, e.g. "P1" or "S3" or "L4"'),
    kind: z.enum(["primary", "secondary"]),
    text: z.string().describe("One measure at one timepoint, with its definition, in the source's own words where possible"),
  })),
});

const SYSTEM = `You split a clinical trial's pre-specified outcomes into single items.
An item is one measure at one timepoint (e.g. "HbA1c at 12 months"). If an entry lists several measures
or several timepoints, make one item per measure per timepoint. Keep each item's definition, threshold and timepoint.
Do not merge entries, do not add outcomes that are not written down, and do not drop any entry.
Outcomes registered as "other" count as secondary. Give every item the id of the entry it comes from.`;

export interface RegistryAgentResult {
  outcomes: PrespecifiedOutcome[];
  sourceIds: Record<string, string>; // item id -> source entry id
  problems: string[];
}

// Pasted text: one outcome per non-empty line; a "Primary" / "Secondary" heading line sets the kind.
export function parsePasted(text: string): RegisteredOutcome[] {
  let kind: "primary" | "secondary" = "primary";
  const out: RegisteredOutcome[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/^\s*([-*•]|\d+[.)])\s*/, "").trim();
    if (!line) continue;
    const heading = line.match(/^(primary|secondary)(\s+outcomes?)?\s*:?\s*(.*)$/i);
    if (heading) {
      kind = heading[1].toLowerCase() as typeof kind;
      if (!heading[3]) continue;
      out.push({ id: `L${out.length + 1}`, kind, measure: heading[3] });
      continue;
    }
    out.push({ id: `L${out.length + 1}`, kind, measure: line });
  }
  return out;
}

export async function runRegistryAgent(entries: RegisteredOutcome[], model: LanguageModel): Promise<RegistryAgentResult> {
  const prompt = entries.map((e) =>
    `${e.id} (${e.kind}): ${e.measure}${e.description ? `. ${e.description}` : ""}${e.timeFrame ? ` [time frame: ${e.timeFrame}]` : ""}`,
  ).join("\n");
  const out = await generateStructured({ model, system: SYSTEM, prompt, schema: Schema, maxOutputTokens: 6000, agent: "Registry agent" });
  return checkSplit(entries, out.items);
}

// Code checks: every item points to a real entry, and every entry yields at least one item.
export function checkSplit(entries: RegisteredOutcome[], items: z.infer<typeof Schema>["items"]): RegistryAgentResult {
  const problems: string[] = [];
  const known = new Map(entries.map((e) => [e.id, e]));
  const counters = { primary: 0, secondary: 0 };
  const outcomes: PrespecifiedOutcome[] = [];
  const sourceIds: Record<string, string> = {};
  for (const it of items) {
    const src = known.get(it.sourceId.replace(/[[\]\s]/g, ""));
    if (!src) { problems.push(`item "${it.text.slice(0, 40)}" names unknown entry ${it.sourceId}; dropped`); continue; }
    const kind = src.kind === "primary" ? "primary" : "secondary"; // the registry decides the kind, not the model
    const id = `${kind === "primary" ? "P" : "S"}${++counters[kind]}`;
    outcomes.push({ id, kind, text: it.text });
    sourceIds[id] = src.id;
  }
  const used = new Set(Object.values(sourceIds));
  for (const e of entries) {
    if (used.has(e.id)) continue;
    problems.push(`entry ${e.id} produced no item; kept as written`);
    const kind = e.kind === "primary" ? "primary" : "secondary";
    const id = `${kind === "primary" ? "P" : "S"}${++counters[kind]}`;
    outcomes.push({ id, kind, text: [e.measure, e.timeFrame].filter(Boolean).join(" at ") });
    sourceIds[id] = e.id;
  }
  outcomes.sort((a, b) => (a.kind === b.kind ? 0 : a.kind === "primary" ? -1 : 1));
  return { outcomes, sourceIds, problems };
}
