// Short excerpts around verified quotes, for the "show me in the paper" view.
// Only a sentence or a few table rows are kept (author manuscripts may not be
// redistributed in full), plus a link to the place in PMC.

import type { Paper } from "./paper";
import { cleanLocation, quoteFound } from "../agents/paper";

export interface Excerpt {
  location: string; // "sec-5", "tbl-2", "fig-1", "abstract"
  label: string; // "Results > Primary outcome", "Table 2: Virological outcomes"
  quote: string;
  kind: "text" | "table" | "figure";
  text?: string; // the sentence(s) containing the quote
  header?: string[]; // table header row
  matchRows?: number[]; // indices into rows of the rows the quote names
  rows?: string[][]; // matching table rows and the rows just below them (at most 6)
  url: string;
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9<>=%.]+/g, " ").trim();

function fragmentsOf(quote: string): string[] {
  return quote.split(/\.{3}|…/).map(norm).filter((f) => f.length > 2);
}

function sentenceWindow(text: string, quote: string): string {
  const sentences = text.replace(/\n/g, " ").split(/(?<=[.!?])\s+(?=[A-Z(])/);
  const frags = fragmentsOf(quote);
  const hits = sentences.map((s, i) => (frags.some((f) => norm(s).includes(f.slice(0, 40))) ? i : -1)).filter((i) => i >= 0);
  if (hits.length === 0) return text.slice(0, 300);
  const from = hits[0], to = Math.min(hits[hits.length - 1], from + 2);
  return sentences.slice(from, to + 1).join(" ");
}

export function makeExcerpt(paper: Paper, rawLocation: string, quote: string): Excerpt | null {
  if (!quoteFound(paper, rawLocation, quote)) return null; // only verified quotes get an excerpt
  const location = cleanLocation(rawLocation);
  const url = paper.sourceUrl;
  if (location === "abstract") return { location, label: "Abstract", quote, kind: "text", text: sentenceWindow(paper.abstract, quote), url };
  if (location.startsWith("tbl-")) {
    const t = paper.tables.find((x) => x.id === location)!;
    const frags = fragmentsOf(quote);
    const body = t.rows.slice(1);
    const hit = body.map((r, i) => (frags.some((f) => norm(r.join(" ")).includes(f) || (norm(r[0] ?? "").length > 3 && f.includes(norm(r[0])))) ? i : -1)).filter((i) => i >= 0);
    // a matched label row is often followed by rows holding its numbers: keep up to 2 more
    const keep = new Set<number>();
    for (const i of hit) for (let j = i; j < Math.min(i + 3, body.length); j++) if (j === i || body[j].some((c) => /\d/.test(c))) keep.add(j);
    const order = [...keep].sort((a, b) => a - b).slice(0, 6);
    const rows = order.map((i) => body[i]);
    const matchRows = order.map((i, k) => (hit.includes(i) ? k : -1)).filter((k) => k >= 0);
    return { location, label: `${t.label}${t.caption ? `: ${t.caption}` : ""}`, quote, kind: "table", header: t.rows[0], rows, matchRows, url };
  }
  if (location.startsWith("fig-")) {
    const f = paper.figures.find((x) => x.id === location)!;
    return { location, label: f.label, quote, kind: "figure", text: f.caption, url };
  }
  const s = paper.sections.find((x) => x.id === location)!;
  return { location, label: s.path, quote, kind: "text", text: sentenceWindow(s.text, quote), url };
}
