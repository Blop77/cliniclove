# Labelling the fresh trials

Ten recent trials were drawn by a fixed procedure (`scripts/pick-fresh.mts`, seed 20261219; the full shuffled list is in `candidates.json`). ClinicLove has **not** been run on them, and won't be until every sheet is finished. Please don't paste the trials into ClinicLove or any AI tool while labelling.

You label each trial the way COMPare did. One sheet per trial is in `labels/` (opens in Numbers, Excel or Google Sheets). Expect 30–60 minutes per trial. If time is short, do them in order and stop at 6.

## For each trial

**1. Get the pre-specified outcomes.**
- Open the registry link from `selected.json` (it opens the **History of Changes** tab).
- Find the **latest version dated before the trial's start date** (in `selected.json`) and open it.
- If every version is after the start date, use the first version and write "first version after start" in the note of the first row.
- The sheet is pre-filled with today's registry outcomes. Edit the rows so they match that earlier version: change text, add rows, delete rows.
- Split compound outcomes into one row per measure per timepoint. For example "HbA1c at 6 and 12 months" becomes two rows, P1 and P2. Keep ids as P1, P2, … for primary and S1, S2, … for secondary.

**2. Read the paper** (`paperUrl` in `selected.json`; full text on PMC) and give every row one verdict in the `verdict` column:

| Verdict | Use it when |
|---|---|
| `correct` | The outcome is reported in a main results table or figure, as pre-specified |
| `incorrect` | It is reported, but switched: a different metric (e.g. a mean instead of a proportion above a cut-off), a different threshold or definition, or primary and secondary swapped |
| `elsewhere` | A result is given, but only in the text, the abstract or the supplement, not in a main results table or figure |
| `not_reported` | No result for it anywhere in the paper |
| `insufficient` | The pre-specified outcome is too vague to judge (e.g. "safety", with no measure) |

In `where in the paper` write the place, e.g. "Table 2" or "Results, para 3". Use `note` for anything uncertain.

**3. List added outcomes.** Look for outcomes reported **in a main results table or figure** that match no pre-specified row. For each, add a row:
- `id` N1, N2, …
- `kind` `new`
- `outcome`: the outcome's name
- `verdict`: `new_disclosed` if the paper says it was not pre-specified (post hoc, exploratory, added), otherwise `new_undisclosed`

Don't list baseline characteristics.

**4. Save the sheet as CSV** under the same file name.

## Rules of thumb

- Reporting extra detail alongside the outcome (subgroups, components) is still `correct`.
- An outcome reported as its complement (e.g. "% with no recurrence" for "recurrence") is `correct`.
- When unsure between two verdicts, pick the one you'd defend to the authors, and write why in `note`.
- You're a non-expert labeller, and that's fine. It will be disclosed. What matters is that you label before seeing ClinicLove's output.

When you're done, tell me. I'll freeze the code, record its commit, run ClinicLove and the single-prompt baseline once on all labelled trials, and report the scores whatever they are.
