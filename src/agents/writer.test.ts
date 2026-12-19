import { describe, expect, it } from "vitest";
import { checkLetter, tally } from "./writer";
import type { ComparerResult } from "./comparer";

const c: ComparerResult = {
  prespecified: [
    { id: "P1", verdict: "correct", reportedIds: ["R1"], changed: false, reason: "" },
    { id: "S1", verdict: "not_reported", reportedIds: [], changed: false, reason: "" },
  ],
  newOutcomes: [{ reportedId: "R2", verdict: "new_undisclosed" }],
  problems: [],
};
const reported = [{ id: "R1" }, { id: "R2" }] as never;

describe("writer checks", () => {
  it("passes a faithful letter", () => {
    const t = tally(c);
    expect(checkLetter("Of 2 pre-specified outcomes, [P1] was reported as pre-specified. [S1] was not reported. [R2] was added.", c, reported, t)).toEqual([]);
  });
  it("flags invented ids, mismatched wording and a missing count", () => {
    const p = checkLetter("[P1] was not reported. [S9] was switched.", c, reported, tally(c));
    expect(p).toHaveLength(3);
  });
});

describe("writer checks on lists", () => {
  it("reads a semicolon list as one sentence", () => {
    const c2: ComparerResult = { ...c, prespecified: [...c.prespecified, { id: "S2", verdict: "not_reported", reportedIds: [], changed: false, reason: "" }] };
    const letter = "Of 3 pre-specified outcomes, [P1] was reported as pre-specified. The following were not reported: [S1] HbA1c; [S2] weight.";
    expect(checkLetter(letter, c2, reported, tally(c2))).toEqual([]);
  });
});

describe("writer checks on line lists", () => {
  it("uses the heading line of a list", () => {
    const c2: ComparerResult = { ...c, prespecified: [...c.prespecified, { id: "S2", verdict: "not_reported", reportedIds: [], changed: false, reason: "" }] };
    const letter = "Of 3 pre-specified outcomes, [P1] was reported as pre-specified.\n\nThe outcomes that were not reported were:\n[S1] HbA1c at 6 months.\n[S2] Weight at 12 months.";
    expect(checkLetter(letter, c2, reported, tally(c2))).toEqual([]);
  });
});
