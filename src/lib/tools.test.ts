import { describe, expect, it } from "vitest";
import { normaliseNctId, parseStudy, RegistryError } from "./registry";
import { parseJats, normalisePmcid } from "./paper";

describe("registry", () => {
  it("normalises IDs from text and URLs", () => {
    expect(normaliseNctId("https://clinicaltrials.gov/ct2/show/nct01146873?term=x")).toBe("NCT01146873");
    expect(() => normaliseNctId("ISRCTN91947481")).toThrow(RegistryError);
  });

  it("numbers outcomes by kind and flags late updates", () => {
    const rec = parseStudy(
      {
        protocolSection: {
          statusModule: { startDateStruct: { date: "2010-07" }, lastUpdatePostDateStruct: { date: "2017-03-13" } },
          outcomesModule: {
            primaryOutcomes: [{ measure: "Viral rebound", timeFrame: "48 weeks" }],
            secondaryOutcomes: [{ measure: " " }, { measure: "CD4 %" }],
          },
        },
      },
      "NCT01146873",
    );
    expect(rec.outcomes.map((o) => o.id)).toEqual(["P1", "S2"]);
    expect(rec.warnings[0]).toMatch(/after the study start/);
  });

  it("warns when no outcomes are registered", () => {
    expect(parseStudy({}, "NCT00000000").warnings).toContain("The registry record lists no outcomes.");
  });
});

describe("paper", () => {
  const xml = `<?xml version="1.0"?><pmc-articleset><article>
    <front><article-meta><title-group><article-title>A <italic>trial</italic></article-title></title-group>
    <abstract><p>Short abstract.</p></abstract></article-meta></front>
    <body>
      <sec><title>Methods</title><p>Intro to methods.</p>
        <sec><title>Outcomes</title><p>The primary outcome was PHQ-9 at 4 months.</p></sec>
      </sec>
      <sec><title>Results</title><p>See table.</p>
        <table-wrap><label>Table 2</label><caption><p>PHQ-9 scores</p></caption>
          <table><tr><th>Arm</th><th>Mean</th></tr><tr><td>A</td><td>10.1</td></tr></table></table-wrap>
      </sec>
    </body></article></pmc-articleset>`;

  it("splits nested sections with paths and keeps tables apart", () => {
    const p = parseJats(xml, "PMC1");
    expect(p.title).toBe("A trial");
    expect(p.abstract).toBe("Short abstract.");
    expect(p.sections.map((s) => s.path)).toEqual(["Methods", "Methods > Outcomes", "Results"]);
    expect(p.sections[1].text).toBe("The primary outcome was PHQ-9 at 4 months.");
    expect(p.sections[2].text).toBe("See table.");
    expect(p.tables[0]).toMatchObject({ id: "tbl-1", label: "Table 2", caption: "PHQ-9 scores" });
    expect(p.tables[0].rows).toEqual([["Arm", "Mean"], ["A", "10.1"]]);
  });

  it("extracts PMCIDs", () => {
    expect(normalisePmcid("https://pmc.ncbi.nlm.nih.gov/articles/pmc4655876/")).toBe("PMC4655876");
    expect(normalisePmcid("10.1001/jama.2015.1")).toBeUndefined();
  });
});
