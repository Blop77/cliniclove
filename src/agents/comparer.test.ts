import { describe, expect, it } from "vitest";
import { applyLocation, COUNTS_AS_CHANGE, deriveVerdict, type PrespecResult } from "./comparer";
import type { ReportedOutcome } from "./paper";

const r = (inResultsTable: boolean, hasResult: boolean): ReportedOutcome => ({
  id: "R1", measure: "m", timepoint: "t", role: "primary", evidence: [], verifiedEvidence: 1, inResultsTable, hasResult,
});

describe("deriveVerdict", () => {
  it("maps matches to COMPare verdicts", () => {
    expect(deriveVerdict([], false)).toBe("not_reported");
    expect(deriveVerdict([r(false, false)], false)).toBe("not_reported"); // measured, no result
    expect(deriveVerdict([r(false, true)], false)).toBe("elsewhere");
    expect(deriveVerdict([r(true, true)], false)).toBe("correct");
    expect(deriveVerdict([r(true, true)], true)).toBe("incorrect");
  });
});

describe("applyLocation", () => {
  const base: PrespecResult = { id: "P1", verdict: "not_reported", reportedIds: [], changed: false, reason: "" };
  it("upgrades to correct or incorrect only with a verified location", () => {
    expect(applyLocation(base, null).verdict).toBe("not_reported");
    expect(applyLocation(base, "tbl-2")).toMatchObject({ verdict: "correct", location: "tbl-2" });
    expect(applyLocation({ ...base, changed: true }, "fig-3").verdict).toBe("incorrect");
  });
});

describe("difference types", () => {
  it("counts only switches as changes", () => {
    expect(["complement", "schedule", "more_detail", "none"].some((d) => COUNTS_AS_CHANGE.has(d))).toBe(false);
    expect(["different_metric", "different_threshold", "primary_secondary_swap"].every((d) => COUNTS_AS_CHANGE.has(d))).toBe(true);
  });
});

import { isBaseline } from "./comparer";
describe("isBaseline", () => {
  it("excludes baseline timepoints only", () => {
    expect(["baseline", "At baseline", "randomisation", "Screening visit"].every(isBaseline)).toBe(true);
    expect(["48 weeks", "after randomization", "change from baseline to 12 months"].some(isBaseline)).toBe(false);
  });
});
