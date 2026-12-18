// One vocabulary for verdicts, used by every view.
export type Verdict =
  | "correct" | "incorrect" | "elsewhere" | "not_reported" | "undecided"
  | "new_disclosed" | "new_undisclosed" | "insufficient";

export const VERDICT: Record<Verdict, { label: string; short: string; color: string; bg: string; help: string }> = {
  correct: { label: "Reported as pre-specified", short: "Correct", color: "var(--v-correct)", bg: "var(--v-correct-bg)",
    help: "The outcome appears in the main results, measured as it was pre-specified." },
  incorrect: { label: "Switched", short: "Switched", color: "var(--v-incorrect)", bg: "var(--v-incorrect-bg)",
    help: "Reported, but with a different metric, threshold or primary/secondary status than pre-specified." },
  elsewhere: { label: "Only outside the main results", short: "Elsewhere", color: "var(--v-elsewhere)", bg: "var(--v-elsewhere-bg)",
    help: "A result is given, but only in the text or abstract, not in a results table or figure." },
  not_reported: { label: "Not reported", short: "Missing", color: "var(--v-missing)", bg: "var(--v-missing-bg)",
    help: "No result for this pre-specified outcome was found in the paper." },
  undecided: { label: "Not assessed", short: "Undecided", color: "var(--v-undecided)", bg: "var(--v-undecided-bg)",
    help: "The comparer gave no decision for this outcome." },
  new_disclosed: { label: "Added, declared as new", short: "Added (declared)", color: "var(--v-added)", bg: "var(--v-added-bg)",
    help: "Not pre-specified; the paper says so (post hoc, exploratory or additional)." },
  new_undisclosed: { label: "Added, not declared", short: "Added", color: "var(--v-added)", bg: "var(--v-added-bg)",
    help: "Not pre-specified, and the paper does not say it was added." },
  insufficient: { label: "Too vague to assess", short: "Vague", color: "var(--v-undecided)", bg: "var(--v-undecided-bg)",
    help: "COMPare judged the pre-specified outcome too vague to assess." },
};

export const PRESPEC_VERDICTS: Verdict[] = ["correct", "incorrect", "elsewhere", "not_reported"];

export const DIFFERENCE_LABEL: Record<string, string> = {
  none: "No difference",
  complement: "Reported as its complement",
  schedule: "Nearby timepoint",
  more_detail: "More detail than pre-specified",
  different_metric: "Different metric",
  different_threshold: "Different threshold or definition",
  primary_secondary_swap: "Primary/secondary swapped",
};

export function verdictOf(v: string | null | undefined): (typeof VERDICT)[Verdict] {
  return VERDICT[(v ?? "undecided") as Verdict] ?? VERDICT.undecided;
}
