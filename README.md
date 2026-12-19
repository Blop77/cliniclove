# ClinicLove

**Did the trial report what it promised?** ClinicLove is a team of AI agents that checks whether a published clinical trial reports the outcomes it pre-specified. It reads the trial's registry entry and the paper's full text, matches every promised outcome to what was reported, and drafts a letter to the editor. Every finding is tied to a quote that code has found in the paper.

**Live:** https://trialcheck.vercel.app · **Architecture:** [ARCHITECTURE.md](ARCHITECTURE.md) · Built for the Zyrelyx Global AI Hackathon, December 2026.

## The problem

Before a clinical trial starts, it registers the outcomes it will measure. When the paper comes out, some of those outcomes can go missing, change definition, or be joined by new ones that are presented as if they were planned. This is called *outcome switching*, and it can make a treatment look better than it is. The [COMPare project](https://compare-trials.org) at Oxford checked trials in top journals by hand in 2015–16 and wrote to the editors when it found discrepancies. Each check took an expert hours.

ClinicLove does the same check in about 30 seconds, and shows its evidence so a person can confirm or correct it.

## What you can do on the site

- **Check a trial live.** Enter a ClinicalTrials.gov ID (for example `NCT01146873`). The agents fetch the registry record, find the linked results paper in PubMed Central, and run while you watch each step. You can also give the paper yourself, or paste the outcomes from a protocol.
- **Replay a recorded run** on any of the 12 trials COMPare assessed (home page, "Twelve trials COMPare checked by hand"). Replays show COMPare's human verdicts next to ours.
- **Inspect the evidence.** Click any outcome to see the matching table rows or a highlighted quote, the comparer's reasoning, and a link to the paper.
- **Review.** Agree with or change any verdict. The counts update, your changes are logged, and the letter can be redrafted from your verdicts.
- **Export** the report as Markdown, the full run as JSON, or print it to PDF.
- **See how well it works** on the [Evaluation](https://trialcheck.vercel.app/evaluation) page, and how it is built on [How it works](https://trialcheck.vercel.app/how-it-works).

## How it works (short version)

Eight steps, streamed to the page as they run:

| Step | Kind | Job | Checked in code |
|---|---|---|---|
| Registry reader | tool | Fetch the record from ClinicalTrials.gov API v2 | Flags records edited after the trial started |
| Registry agent | AI | Split registered outcomes into single items (one measure, one timepoint) | Every item must come from a real entry; skipped entries are restored |
| Paper reader | tool | Fetch the full text from PubMed Central and split it into citable sections, tables and figures | Papers without free full text are refused |
| Paper agent | AI | List every reported outcome, each with a location and a verbatim quote | Every quote must be found at the cited location |
| Comparer | AI | Match pre-specified to reported outcomes and name the type of difference | The verdict is derived by fixed rules; skipped outcomes are asked again |
| Locator | AI | Look only at the results tables and figures for each outcome | A location counts only if its quote is found there |
| Referee | AI | Re-check disputed outcomes (called switched, or found only by the locator) with a fresh context and only verified evidence | Must cite evidence; code re-derives the verdict; a ruling without valid evidence changes nothing |
| Writer | AI | Draft the letter to the editor | Cited ids must exist, wording must fit each verdict, counts must be stated; one repair round |

The model never writes a verdict directly. Details, error handling and edge cases are in [ARCHITECTURE.md](ARCHITECTURE.md).

## Results (no invented numbers)

The answer key is COMPare's outcome-by-outcome assessments for the 12 trials whose papers have free full text. The trials were split before any tuning: 4 for tuning, 8 held out. The held-out set was run **once**, with the code frozen at commit `088c7bd` and the model gpt-5.4-mini.

| | Held-out (8 trials) | Tuning (4 trials) |
|---|---|---|
| ClinicLove agents | **38/63** (60%) | 41/48 (85%) |
| Single prompt, same model, run once, untuned | 41/63 (65%) | 38/48 (79%) |

What this means:
- **On agreement alone, the agents do not beat a single prompt.** The difference is a few outcomes on a small set, too small to call either way.
- **What the agents add is evidence.** On the held-out set, code verified 469 of 483 quotes against the cited place in the paper. A single prompt gives verdicts with nothing to check.
- **The main error is false "switched" calls:** 16 of the 25 disagreements. Our comparer was stricter than COMPare about wording and timepoints.
- **Added outcomes are over-counted** compared with COMPare, so that count is shown with a warning and left out of the score.
- **Since the test run** the comparer was changed and a referee agent was added to attack the false "switched" calls. On the tuning set the referee changed no scored verdict (41/48 before and after). A diagnostic on the already-used test set went from 48 to 49 of 63. Neither is a claim; a fresh set of trials is needed for that.

Full tables, the confusion matrix and all disclosures are on the [Evaluation page](https://trialcheck.vercel.app/evaluation). Raw outputs of the scored runs are in [`eval/runs/`](eval/runs) and the logs in [`eval/results/`](eval/results).

A held-out run of 8 trials cost 28 model calls (93K input and 32K output tokens). A typical live run takes 20–40 seconds and 5–8 model calls (more when an agent is asked again or the letter is repaired).

## Run it yourself

Requirements: Node.js 20.9 or later (we used 24), and either an OpenAI API key or a local model served through an OpenAI-compatible API (we used Gemma 4 12B in LM Studio).

```bash
git clone https://github.com/Blop77/cliniclove.git
cd cliniclove
npm install
cp .env.example .env.local      # then add your key
npm run dev                     # http://localhost:3000
```

Environment variables (see [`.env.example`](.env.example)):

| Variable | Meaning |
|---|---|
| `OPENAI_API_KEY` | Needed for `openai:` models |
| `CLINICLOVE_MODEL` | `openai:gpt-5.4-mini` (default on Vercel), `lmstudio:google/gemma-4-12b-qat` (default locally), or an AI Gateway model id |
| `LMSTUDIO_URL` | Local model server, default `http://localhost:1234/v1` |
| `CLINICLOVE_LIVE` | Set to `off` to pause the live endpoints |
| `CLINICLOVE_RUNS_PER_HOUR`, `CLINICLOVE_LETTERS_PER_HOUR`, `CLINICLOVE_DAILY_CAP` | Spending guard limits (defaults 6, 20, 300) |

Deploying: import the repo in Vercel, set `OPENAI_API_KEY`, and deploy. No database or other service is needed.

## How to test it

```bash
npm test                 # 25 unit tests: parsers, quote checker, verdict rules, registry split checks, referee rulings, letter checks
npm run lint
npm run build
```

Scripts (they call the model, so they cost a little):

```bash
npx tsx scripts/run-live.mts NCT01146873        # full pipeline from a registry ID, prints the trace
npx tsx scripts/eval.mts 24 37                  # score trials against COMPare (default: all 12)
npx tsx scripts/baseline.mts                    # the single-prompt baseline on all 12
npx tsx scripts/record-replays.mts              # re-record the site's replays
npx tsx scripts/rescore.mts 24                  # re-apply code checks to saved runs, no model calls
npx tsx scripts/recheck-letters.mts             # re-run letter checks on replays, no model calls
npx tsx scripts/export-eval.mts                 # rebuild public/eval.json from the scored runs
```

Good trials to try live: `NCT01146873` (HIV in children, JAMA 2015) and `NCT01206062` (SPRINT, NEJM 2015). A trial works when its results paper is in PubMed Central with free full text.

## Repository layout

```
src/agents/      registry, paper, comparer, locator, referee and writer agents (+ tests)
src/lib/         registry and PMC readers, pipeline, structured output, evidence excerpts, spending guard
src/app/         pages (home, /trial/[id], /run, /evaluation, /how-it-works) and API routes (/api/run, /api/letter)
src/components/  report UI: agent pipeline, outcome map, evidence drawer, letter, review
eval/compare/    COMPare answer key for the 12 trials
eval/runs/       raw outputs of scored runs; eval/results/ logs; eval/SPLIT.md the fixed split and tuning history
public/runs/     recorded runs shown as replays
scripts/         evaluation, baseline and recording scripts
```

## Limits

- **Registry history.** ClinicalTrials.gov's public API serves only the current record. If it was edited after the trial began, the outcomes may not be the original ones; the app says so. Pasting outcomes from the original protocol is more faithful.
- **Only open papers.** Papers must have free full text in PubMed Central. Others are refused rather than guessed from the abstract.
- **ClinicalTrials.gov only** for live registry lookups; other registries (ISRCTN and others) need pasted outcomes.
- **Small evaluation set.** Twelve trials; models may have seen COMPare's public letters during training. A fresh set of recent trials has not been run yet.
- **A research prototype.** Findings are machine-generated and must be checked by a person before anyone acts on them.

## Credits

- **COMPare** (Centre for Evidence-Based Medicine Outcome Monitoring Project, Bennett Institute / University of Oxford, 2015–16): the answer key, used under its terms for non-commercial research, https://compare-trials.org. Also the verdict categories ClinicLove follows.
- **Data sources:** [ClinicalTrials.gov API v2](https://clinicaltrials.gov/data-api/api) (U.S. National Library of Medicine) and [NCBI E-utilities / PubMed Central](https://www.ncbi.nlm.nih.gov/books/NBK25501/). Only short quotes and excerpts of papers are stored, with links to the full text.
- **Models:** OpenAI gpt-5.4-mini (live site and scored runs); Google Gemma 4 12B through LM Studio (local development and early tuning).
- **Open-source libraries:** [Next.js](https://nextjs.org), [React](https://react.dev), [AI SDK](https://ai-sdk.dev) (`ai`, `@ai-sdk/openai`, `@ai-sdk/openai-compatible`), [Zod](https://zod.dev), [fast-xml-parser](https://github.com/NaturalIntelligence/fast-xml-parser), [Tailwind CSS](https://tailwindcss.com), [Vitest](https://vitest.dev), [tsx](https://tsx.is). Fonts: Source Serif 4, Inter and JetBrains Mono (SIL Open Font License) via Google Fonts.
- **Related work** we build on and compare against: an LLM pipeline for matching registered and reported outcomes (arXiv 2610.11845), a registry-change detection pipeline (medRxiv 10.64898/2026.11.17.26368319), and npj Digital Medicine PMC13778191.
- The project started from `create-next-app`. All agent logic, prompts, checks, evaluation and UI were written in December 2026 for this hackathon.
