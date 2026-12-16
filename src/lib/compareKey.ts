// Loads COMPare outcome-by-outcome assessments (the evaluation answer key).
// Sheet layout: column 1 is the outcome text, columns 8-12 hold Yes/No labels.
// A label in columns 8-11 wins; column 12 (insufficiently pre-specified) applies only when 8-11 are empty.

// "insufficient": COMPare judged the outcome not specified enough to assess; it is not scored.
export type PrespecVerdict = "correct" | "incorrect" | "elsewhere" | "not_reported" | "insufficient";
export type NewVerdict = "new_disclosed" | "new_undisclosed";

export interface KeyOutcome {
  id: string; // "P1", "S4", "N2"
  kind: "primary" | "secondary" | "new";
  text: string;
  verdict: PrespecVerdict | NewVerdict | null; // null: the sheet has no label
}

export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(cell); rows.push(row); row = []; cell = "";
    } else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

const yes = (v: string | undefined) => v?.trim().toLowerCase() === "yes";

const PRESPEC: PrespecVerdict[] = ["correct", "incorrect", "elsewhere", "not_reported"];

export function parseAssessment(csv: string): KeyOutcome[] {
  const out: KeyOutcome[] = [];
  let kind: KeyOutcome["kind"] | null = null;
  for (const row of parseCsv(csv)) {
    const head = row[0]?.trim() ?? "";
    if (head.startsWith("Prespecified Primary")) { kind = "primary"; continue; }
    if (head.startsWith("Prespecified Secondary")) { kind = "secondary"; continue; }
    if (head.startsWith("Non-pre")) { kind = "new"; continue; }
    if (!kind || !/^\d+$/.test(head)) { if (head === "Total") kind = null; continue; }
    const text = row[1]?.trim() ?? "";
    if (!text) continue;
    let verdict: KeyOutcome["verdict"] = null;
    if (kind === "new") {
      if (yes(row[8])) verdict = "new_disclosed";
      else if (yes(row[11])) verdict = "new_undisclosed";
    } else {
      const i = [8, 9, 10, 11].findIndex((c) => yes(row[c]));
      if (i >= 0) verdict = PRESPEC[i];
      else if (yes(row[12])) verdict = "insufficient";
    }
    const prefix = kind === "primary" ? "P" : kind === "secondary" ? "S" : "N";
    out.push({ id: `${prefix}${head}`, kind, text, verdict });
  }
  return out;
}
