import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseAssessment, parseCsv } from "./compareKey";

describe("COMPare key", () => {
  it("parses quoted CSV cells", () => {
    expect(parseCsv('a,"b, ""c""",d\n1,2,3')).toEqual([["a", 'b, "c"', "d"], ["1", "2", "3"]]);
  });

  it("reads trial 24 as COMPare labelled it", () => {
    const k = parseAssessment(readFileSync("eval/compare/24.csv", "utf8"));
    const v = Object.fromEntries(k.map((o) => [o.id, o.verdict]));
    expect(k.filter((o) => o.kind === "primary")).toHaveLength(4);
    expect(k.filter((o) => o.kind === "secondary")).toHaveLength(9);
    expect([v.P1, v.P3, v.S1, v.S6, v.N1]).toEqual(["not_reported", "correct", "elsewhere", "correct", "new_undisclosed"]);
  });

  it("uses the insufficient label only when no other label is set", () => {
    const k = parseAssessment(readFileSync("eval/compare/70.csv", "utf8"));
    expect(k.find((o) => o.id === "P1")?.verdict).toBe("insufficient");
  });
});
