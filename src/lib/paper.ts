// Paper reader tool: fetches a trial report's full text from PubMed Central
// (NCBI E-utilities, JATS XML) and splits it into sections and tables that
// the agents can cite by id.

import { XMLParser } from "fast-xml-parser";

const EFETCH = "https://eutils.ncbi.nlm.nih.gov/entrez/eutils/efetch.fcgi";
const IDCONV = "https://www.ncbi.nlm.nih.gov/pmc/utils/idconv/v1.0/";
const TOOL = "cliniclove";

export interface PaperSection {
  id: string; // "sec-3", stable within one paper
  path: string; // "Methods > Outcomes"
  text: string;
}

export interface PaperTable {
  id: string; // "tbl-2"
  label: string;
  caption: string;
  rows: string[][];
}

export interface PaperFigure {
  id: string; // "fig-1"
  label: string;
  caption: string;
}

export interface Paper {
  pmcid: string;
  title: string;
  journal?: string;
  published?: string; // "2015-11" (first publication date found in the record)
  abstract: string;
  sections: PaperSection[];
  tables: PaperTable[];
  figures: PaperFigure[];
  sourceUrl: string;
}

export class PaperError extends Error {}

type Node = Record<string, unknown>;

const parser = new XMLParser({
  preserveOrder: true,
  ignoreAttributes: false,
  attributeNamePrefix: "@",
  trimValues: false,
});

function tagOf(n: Node): string | undefined {
  return Object.keys(n).find((k) => k !== ":@");
}

function children(n: Node): Node[] {
  const t = tagOf(n);
  return t && Array.isArray(n[t]) ? (n[t] as Node[]) : [];
}

const SKIP_IN_TEXT = new Set(["table-wrap", "fig", "sec", "title", "label", "xref-group"]);

// Flatten mixed content to plain text. Nested sections, tables and figures
// are skipped here because they are emitted separately.
function textOf(n: Node, skip = SKIP_IN_TEXT): string {
  const t = tagOf(n);
  if (t === "#text") return String(n["#text"]);
  if (!t || skip.has(t)) return "";
  const inner = children(n).map((c) => textOf(c, skip)).join("");
  return t === "p" || t === "list-item" ? `${inner}\n` : inner;
}

function plain(n: Node): string {
  return textOf(n, new Set()).replace(/\s+/g, " ").trim();
}

function find(nodes: Node[], tag: string): Node | undefined {
  for (const n of nodes) {
    if (tagOf(n) === tag) return n;
    const hit = find(children(n), tag);
    if (hit) return hit;
  }
  return undefined;
}

function findAll(nodes: Node[], tag: string, out: Node[] = []): Node[] {
  for (const n of nodes) {
    if (tagOf(n) === tag) out.push(n);
    else findAll(children(n), tag, out);
  }
  return out;
}

function clean(s: string): string {
  return s.replace(/[ \t ]+/g, " ").replace(/\n\s*\n+/g, "\n").trim();
}

export function parseJats(xml: string, pmcid: string): Paper {
  const doc = parser.parse(xml) as Node[];
  const article = find(doc, "article");
  if (!article) throw new PaperError(`No article found in PMC response for ${pmcid}`);
  const front = find([article], "front");
  const body = find([article], "body");
  const titleNode = front && find([front], "article-title");
  const abstractNode = front && find([front], "abstract");

  const sections: PaperSection[] = [];
  let secCount = 0;
  const walk = (nodes: Node[], trail: string[]) => {
    for (const n of nodes) {
      if (tagOf(n) !== "sec") continue;
      const kids = children(n);
      const title = kids.find((k) => tagOf(k) === "title");
      const name = title ? plain(title) : "Untitled";
      const path = [...trail, name];
      const text = clean(kids.map((k) => textOf(k)).join(""));
      secCount += 1;
      if (text) sections.push({ id: `sec-${secCount}`, path: path.join(" > "), text });
      walk(kids, path);
    }
  };
  if (body) {
    // Paragraphs directly under <body> (no <sec>) are kept as one section.
    const loose = clean(children(body).filter((k) => tagOf(k) === "p").map((k) => textOf(k)).join(""));
    if (loose) sections.push({ id: "sec-0", path: "Body", text: loose });
    walk(children(body), []);
  }

  const tables: PaperTable[] = findAll([article], "table-wrap").map((tw, i) => {
    const kids = children(tw);
    const label = kids.find((k) => tagOf(k) === "label");
    const caption = kids.find((k) => tagOf(k) === "caption");
    const rows = findAll([tw], "tr").map((tr) =>
      children(tr)
        .filter((c) => tagOf(c) === "td" || tagOf(c) === "th")
        .map((c) => plain(c)),
    );
    return {
      id: `tbl-${i + 1}`,
      label: label ? plain(label) : `Table ${i + 1}`,
      caption: caption ? plain(caption) : "",
      rows,
    };
  });

  const journalNode = front && find([front], "journal-title");
  const pubDate = front && findAll([front], "pub-date")[0];
  const part = (tag: string) => { const n = pubDate && find([pubDate], tag); return n ? plain(n) : ""; };
  const year = part("year"), month = part("month");
  return {
    pmcid,
    title: titleNode ? plain(titleNode) : "",
    journal: journalNode ? plain(journalNode).replace(/\s*\(.*\)\s*$/, "").replace(/^The /, "").replace(/^new england journal of medicine$/i, "NEJM") : undefined,
    published: year ? (month ? `${year}-${month.padStart(2, "0")}` : year) : undefined,
    abstract: abstractNode ? clean(textOf(abstractNode, new Set(["title", "label"]))) : "",
    sections,
    tables,
    figures: findAll([article], "fig").map((f, i) => {
      const kids = children(f);
      const label = kids.find((k) => tagOf(k) === "label");
      const caption = kids.find((k) => tagOf(k) === "caption");
      return { id: `fig-${i + 1}`, label: label ? plain(label) : `Figure ${i + 1}`, caption: caption ? plain(caption) : "" };
    }),
    sourceUrl: `https://pmc.ncbi.nlm.nih.gov/articles/${pmcid}/`,
  };
}

export function normalisePmcid(input: string): string | undefined {
  const m = input.toUpperCase().match(/PMC\d+/);
  return m?.[0];
}

// Resolve a PMID or DOI to a PMCID (only papers in PMC have free full text).
export async function resolvePmcid(input: string, fetchImpl: typeof fetch = fetch): Promise<string> {
  const direct = normalisePmcid(input);
  if (direct) return direct;
  const id = input.trim().replace(/^https?:\/\/(dx\.)?doi\.org\//i, "");
  const res = await fetchImpl(`${IDCONV}?ids=${encodeURIComponent(id)}&format=json&tool=${TOOL}`);
  if (!res.ok) throw new PaperError(`PMC ID converter returned HTTP ${res.status}`);
  const data = (await res.json()) as { records?: { pmcid?: string }[] };
  const pmcid = data.records?.[0]?.pmcid;
  if (!pmcid) throw new PaperError(`No free full text in PubMed Central for ${input}`);
  return pmcid;
}

export async function fetchPaper(input: string, fetchImpl: typeof fetch = fetch): Promise<Paper> {
  const pmcid = await resolvePmcid(input, fetchImpl);
  const res = await fetchImpl(`${EFETCH}?db=pmc&id=${pmcid}&retmode=xml&tool=${TOOL}`);
  if (!res.ok) throw new PaperError(`PMC returned HTTP ${res.status} for ${pmcid}`);
  const paper = parseJats(await res.text(), pmcid);
  if (paper.sections.length === 0) throw new PaperError(`${pmcid} has no body text in PMC (abstract only)`);
  return paper;
}
