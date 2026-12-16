import { describe, expect, it } from "vitest";
import { cleanLocation, isResultsTable, quoteFound } from "./paper";
import type { Paper } from "../lib/paper";

const paper: Paper = {
  pmcid: "PMC1", title: "T", abstract: "Viral rebound by 48 weeks was 0.176.", sourceUrl: "",
  sections: [{ id: "sec-5", path: "Methods > Endpoints", text: "CD4 percentage was measured at 24 and 48 weeks." }],
  tables: [
    { id: "tbl-1", label: "Table 1", caption: "Characteristics at baseline", rows: [["Age", "5"]] },
    { id: "tbl-2", label: "Table 2", caption: "Primary endpoints", rows: [["Viral rebound", "0.176"]] },
  ],
  figures: [
    { id: "fig-1", label: "Figure 1", caption: "CONSORT flow diagram" },
    { id: "fig-2", label: "Figure 2", caption: "Kaplan-Meier estimates of progression-free survival" },
  ],
};

describe("quote check", () => {
  it("accepts bracketed or capitalised ids", () => {
    expect(cleanLocation(" [Sec-5] ")).toBe("sec-5");
    expect(cleanLocation("[tbl-4] Table 4")).toBe("tbl-4");
    expect(cleanLocation("[sec-10] Results > Secondary outcomes")).toBe("sec-10");
    expect(quoteFound(paper, "[sec-5]", "CD4 percentage was measured")).toBe(true);
    expect(quoteFound(paper, "[abstract]", "viral rebound by 48 weeks")).toBe(true);
  });

  it("rejects quotes from the wrong place or invented text", () => {
    expect(quoteFound(paper, "tbl-2", "CD4 percentage was measured")).toBe(false);
    expect(quoteFound(paper, "sec-9", "CD4")).toBe(false);
    expect(quoteFound(paper, "sec-5", "CD4 count fell sharply")).toBe(false);
    expect(quoteFound(paper, "tbl-2", "Viral rebound ... 0.176")).toBe(true);
    expect(quoteFound(paper, "tbl-2", "0.176 ... Viral rebound")).toBe(false); // wrong order
    expect(quoteFound(paper, "tbl-2", "Viral rebound ... 0.999")).toBe(false);
  });

  it("does not count baseline tables as results tables", () => {
    expect(isResultsTable(paper, "tbl-1")).toBe(false);
    expect(isResultsTable(paper, "tbl-2")).toBe(true);
    expect(isResultsTable(paper, "fig-1")).toBe(false);
    expect(isResultsTable(paper, "fig-2")).toBe(true);
    expect(quoteFound(paper, "[fig-2] Figure 2", "estimates of progression-free survival")).toBe(true);
  });
});

describe("result locations", () => {
  it("counts the abstract, results tables and Results sections", async () => {
    const { isResultLocation } = await import("./paper");
    const p: Paper = { ...paper, sections: [...paper.sections, { id: "sec-9", path: "Results > Primary endpoints", text: "x" }] };
    expect(isResultLocation(p, "abstract")).toBe(true);
    expect(isResultLocation(p, "tbl-2")).toBe(true);
    expect(isResultLocation(p, "sec-9")).toBe(true);
    expect(isResultLocation(p, "sec-5")).toBe(false);
    expect(isResultLocation(p, "tbl-1")).toBe(false);
  });
});
