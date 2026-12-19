import { describe, expect, it } from "vitest";
import { applyRulings, type Dispute } from "./referee";
import type { ComparerResult } from "./comparer";
import type { ReportedOutcome } from "./paper";

const rep = [{ id: "R1", hasResult: true, inResultsTable: true }] as ReportedOutcome[];
const ex = { location: "tbl-2", label: "Table 2", quote: "q", kind: "table" as const, url: "" };
const base: ComparerResult = {
  prespecified: [
    { id: "P1", verdict: "incorrect", reportedIds: ["R1"], changed: true, difference: "different_metric", reason: "r", location: "tbl-2" },
    { id: "S1", verdict: "correct", reportedIds: [], changed: false, difference: "none", reason: "r", location: "tbl-2" },
  ],
  newOutcomes: [], problems: [],
};
const disputes: Dispute[] = [
  { id: "P1", kind: "switched", evidence: [{ key: "E1", source: "s", excerpt: ex }] },
  { id: "S1", kind: "locator_only", evidence: [{ key: "E1", source: "s", excerpt: ex }] },
];

describe("referee rulings", () => {
  it("a switch ruled 'more detail' becomes correct; a locator hit ruled not the same outcome loses its location", () => {
    const out = applyRulings(base, disputes, [
      { id: "P1", sameOutcome: true, difference: "more_detail", reason: "x", evidenceUsed: ["E1"] },
      { id: "S1", sameOutcome: false, difference: "none", reason: "x", evidenceUsed: ["[E1]"] },
    ], rep);
    expect(out.comparison.prespecified.map((p) => p.verdict)).toEqual(["correct", "not_reported"]);
    expect(out.comparison.prespecified[1].location).toBeUndefined();
    expect(out.rulings.every((r) => r.applied)).toBe(true);
  });
  it("leaves the verdict when no valid evidence is cited, or a switch is doubted as a match", () => {
    const out = applyRulings(base, disputes, [
      { id: "P1", sameOutcome: false, difference: "none", reason: "x", evidenceUsed: ["E1"] },
      { id: "S1", sameOutcome: true, difference: "none", reason: "x", evidenceUsed: ["E9"] },
    ], rep);
    expect(out.comparison.prespecified.map((p) => p.verdict)).toEqual(["incorrect", "correct"]);
    expect(out.rulings.map((r) => r.applied)).toEqual([false, false]);
  });
  it("keeps a real switch", () => {
    const out = applyRulings(base, disputes.slice(0, 1), [{ id: "P1", sameOutcome: true, difference: "different_threshold", reason: "x", evidenceUsed: ["E1"] }], rep);
    expect(out.comparison.prespecified[0].verdict).toBe("incorrect");
  });
});
