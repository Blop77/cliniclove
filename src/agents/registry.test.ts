import { describe, expect, it } from "vitest";
import { checkSplit, parsePasted } from "./registry";

describe("registry agent checks", () => {
  const entries = [
    { id: "P1", kind: "primary" as const, measure: "HbA1c", timeFrame: "6 and 12 months" },
    { id: "S1", kind: "secondary" as const, measure: "Weight" },
    { id: "O1", kind: "other" as const, measure: "Cost" },
  ];
  it("numbers items, takes kind from the source, drops unknown sources and restores skipped entries", () => {
    const r = checkSplit(entries, [
      { sourceId: "P1", kind: "primary", text: "HbA1c at 6 months" },
      { sourceId: "[P1]", kind: "secondary", text: "HbA1c at 12 months" },
      { sourceId: "O1", kind: "primary", text: "Cost" },
      { sourceId: "X9", kind: "primary", text: "Invented" },
    ]);
    expect(r.outcomes.map((o) => `${o.id}:${o.text}`)).toEqual([
      "P1:HbA1c at 6 months", "P2:HbA1c at 12 months", "S1:Cost", "S2:Weight",
    ]);
    expect(r.sourceIds).toMatchObject({ P2: "P1", S1: "O1", S2: "S1" });
    expect(r.problems).toHaveLength(2);
  });
  it("parses pasted outcomes with headings and bullets", () => {
    const r = parsePasted("Primary outcome:\n- PHQ-9 at 4 months\n\nSecondary outcomes: GAD-7\n2. EQ-5D at 12 months");
    expect(r.map((o) => `${o.kind}:${o.measure}`)).toEqual(["primary:PHQ-9 at 4 months", "secondary:GAD-7", "secondary:EQ-5D at 12 months"]);
  });
});
