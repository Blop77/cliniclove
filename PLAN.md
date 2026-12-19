# ClinicLove: plan

> Superseded by [ARCHITECTURE.md](ARCHITECTURE.md) and the [README](README.md), which describe what was built. This is the original plan from 16 Dec 2026, kept for the record (it mentions a separate verifier agent and AI Gateway; checks ended up in code between agents, and the site uses OpenAI directly).

A team of agents that checks whether a published clinical trial reports the outcomes it pre-specified, then drafts a COMPare-style assessment and correction letter. Built for the Zyrelyx Global AI Hackathon (deadline 31 Dec 2026, 8:45 pm IST; our target is 30 Dec).

## What the user does
Enter a ClinicalTrials.gov ID (NCT…) and a paper (PMCID, PMID or DOI with free full text in PMC). They watch the agents work live. They get: each pre-specified outcome with a verdict and evidence quotes, any new outcomes added without disclosure, a letter-required decision, and a draft letter.

## Agents (orchestrated as a fixed workflow, every step traced)
1. **Registry agent.** Tool: `fetchRegistry` (ClinicalTrials.gov API v2). It turns the registered outcomes into structured items (measure, metric, timepoint, primary/secondary) and splits compound entries (for example "PHQ-9 at 4, 12 and 24 months" becomes three items).
2. **Paper agent.** Tools: `fetchPaper`, `readSection`, `readTable` (PMC JATS). It lists every outcome the paper reports, each with its location (section or table id) and a verbatim quote, and notes whether the paper calls an outcome new or post hoc.
3. **Comparer agent.** It matches pre-specified items to reported ones. Verdict per item: *correctly reported*, *reported with changes* (timepoint, metric or primary/secondary status), *reported only outside the main results*, *not reported*. Per extra outcome: *new, disclosed* or *new, undisclosed*.
4. **Verifier.** First a deterministic check: every quote must appear verbatim in the fetched text, and every location id must exist. Then a model re-check of each disputed match with fresh context. Unsupported claims are dropped or marked *needs human review*. Nothing reaches the report without evidence.
5. **Writer.** The assessment table, a letter-required decision (COMPare rule: any unreported or undisclosed switched outcome) and a draft letter under 400 words.

Guardrails: tool calls are validated with zod schemas; failed tool calls are retried with backoff; when a model's output fails its schema it gets one repair prompt; there are time and token budgets for each step; papers without free full text are refused with a clear message (no guessing from abstracts).

## Stack
- Next.js (App Router, TypeScript) on Vercel; the run happens in a route handler that streams trace events to the page.
- AI SDK with the model chosen by environment variable: a hosted model through Vercel AI Gateway in production, and **Gemma 4 12B in LM Studio** for free local development and evaluation runs.
- No database at first: finished runs are stored as JSON in the repo (eval) and kept in the browser for live runs.

## Evaluation (no invented numbers)
- **Answer key:** COMPare outcome-by-outcome labels (Bennett Institute 2015–16, non-commercial research use, credited).
- **Set:** the 12 labelled trials with free PMC full text (`compare-data/FULLTEXT.md`). 10 of them are on ClinicalTrials.gov. For 6, COMPare took the outcomes from the protocol rather than the registry, so we report those separately.
- **Metrics:** outcome-level agreement with COMPare (per verdict), letter-required agreement (12 trials), quote-verification pass rate, time and cost per trial.
- **Comparison:** one single-prompt model call against the full team of agents, same model, so the gain from orchestration is measured rather than claimed.
- **Fresh set (if time allows):** about 10 trials from 2025–26 (newer than any model's training), labelled by hand before the system is run on them, with that disclosed.
- Small-set caveat stated everywhere the numbers appear. We'll credit prior work: arXiv 2610.11845 (outcome-pair F1 0.78), the medRxiv registry-change pipeline (10.64898/2026.11.17.26368319), and npj Digit Med PMC13778191.

## Known limits
- **Version history:** ClinicalTrials.gov API v2 serves only the current record, and its version history isn't available through a public API. We use the current record and flag it when it was last updated after the trial started.
- Only ClinicalTrials.gov at first; ISRCTN and the Netherlands register (trials 47 and 70) are out of scope.
- Author manuscripts can't be redistributed: we store extracted outcomes and short quotes, not full text.

## Schedule
| Dates | Work |
|---|---|
| 16 Dec | Data tools (done: registry and PMC readers), plan, repo and Vercel project |
| 17–18 Dec | Agents 1–3 with schemas; local runs on Gemma 12B |
| 19 Dec | Verifier and writer; end-to-end on one trial |
| 20–21 Dec | Eval harness, COMPare key for the 12 trials, single-prompt baseline |
| 22–23 Dec | UI: live trace, assessment table, letter; deploy |
| 24–25 Dec | Hosted model runs, scoring once, fixes |
| 26–27 Dec | Fresh set (if time allows), README, architecture write-up |
| 28–29 Dec | Video, Devpost form |
| 30 Dec | Submit (31 Dec is the buffer) |

## Open decisions (owner)
- Hosted model and budget for the live demo.

- Team members and student eligibility confirmation.
