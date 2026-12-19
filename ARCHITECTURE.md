# ClinicLove: architecture and setup

This document covers the design, the model and tool integrations, error and edge-case handling, and how to test the system. For a quick start see the [README](README.md).

## 1. Design in one paragraph

ClinicLove is a fixed workflow of small agents. Each agent does one narrow job and returns structured output validated against a Zod schema. Between agents, plain code checks what came back: quotes must exist where they are cited, ids must exist, and verdicts follow fixed rules. **A model never writes a verdict directly.** It decides matches and names the type of difference, and code turns those decisions into COMPare's verdicts. Every step emits trace events that the page streams live, so a user (or a judge) can open any step and see its exact output.

## 2. Pipeline

```mermaid
flowchart LR
  CT[(ClinicalTrials.gov API v2)] --> RR[Registry reader<br/>tool]
  RR --> RA[Registry agent<br/>AI]
  PMC[(PubMed Central<br/>E-utilities)] --> PR[Paper reader<br/>tool]
  PR --> PA[Paper agent<br/>AI]
  PA --> QC{{Quote checker<br/>code}}
  RA --> CO[Comparer<br/>AI]
  QC --> CO
  RA --> LO[Locator<br/>AI]
  PR --> LO
  CO --> VR{{Verdict rules<br/>code}}
  LO --> VR
  VR -- disputed outcomes --> RF[Referee<br/>AI]
  RF -- ruling + cited evidence --> VR
  VR --> WR[Writer<br/>AI]
  WR --> LC{{Letter checks<br/>code}}
  LC -- failed checks, once --> WR
  VR --> RV[Human review]
  RV -- redraft --> WR
```

| # | Step | Kind | Input | Output | Code (`src/`) |
|---|---|---|---|---|---|
| 1 | Registry reader | tool | NCT id | current record: outcomes, dates, linked papers | `lib/registry.ts` |
| 2 | Registry agent | AI | registered outcome entries, or outcomes pasted from a protocol | single items: one measure at one timepoint, each linked to its source entry | `agents/registry.ts` |
| 3 | Paper reader | tool | PMCID, PMID or DOI (or the registry's linked papers) | the paper as citable sections `sec-n`, tables `tbl-n` (rows and cells) and figures `fig-n` | `lib/paper.ts` |
| 4 | Paper agent | AI | the rendered paper | every reported outcome: measure, timepoint, the paper's own label, evidence (location + verbatim quote) | `agents/paper.ts` |
| 5 | Comparer | AI | pre-specified items + reported outcomes | per pre-specified item: matched reported ids and a difference type; unmatched reported outcomes and whether the paper declares them new | `agents/comparer.ts` |
| 6 | Locator | AI | pre-specified items + only the results tables and figures | per item: the table or figure that reports it, with a quote | `agents/locator.ts` |
| 7 | Referee | AI | each disputed outcome with numbered, verified excerpts (E1, E2, …) | a ruling: same outcome or not, difference type, reason, evidence keys used | `agents/referee.ts` |
| 8 | Writer | AI | counts and the outcomes grouped by verdict | a letter to the editor | `agents/writer.ts` |

The orchestration is in `lib/pipeline.ts`. Steps run in order, except the locator, which needs only the paper and the pre-specified list. It starts as soon as the paper is fetched and runs alongside the paper agent and the comparer.

### Why a fixed workflow and not a free-roaming agent

The task has a known shape (read, list, match, locate, write), and each output has to be checked against a source. A fixed graph makes every step's input and output inspectable, keeps prompts short and focused (a whole paper never goes into the comparer), and makes failures local: when one step fails, the trace shows which. Self-correction happens where it is cheap and checkable: re-asking about skipped items, a referee for disputed verdicts, and one repair round for the letter.

### The referee (dispute check)

Most disagreements with the experts on the test set were false "switched" calls. So a dispute triggers a second opinion from an agent with a fresh context. A dispute is (1) an outcome the comparer called switched, or (2) an outcome the locator found in a results table or figure while the comparer matched no reported result to it. The referee sees only that outcome and the verified excerpts behind it (table rows or sentences, numbered E1, E2, …). It rules whether they report this outcome and what kind of difference there is, and cites the evidence keys it used. Code then re-derives the verdict with the same rules. Three safeguards keep it conservative:
- a ruling that cites no valid evidence key changes nothing;
- for a switched call, a ruling that doubts the match itself changes nothing (a doubtful match is not evidence that the outcome is missing);
- for a locator-only hit, a ruling that the table does not show this outcome removes the location.

Every ruling, applied or not, is shown in the trace and in the outcome's details. With no disputes, the referee makes no model call.

## 3. How verdicts are made (code, not model)

COMPare's four verdicts for a pre-specified outcome are derived in `deriveVerdict` and `applyLocation` (`agents/comparer.ts`):

1. Look at the reported outcomes the comparer matched to this item. If none has a **verified** result (a quote found in a results table, the Results section or the abstract), the verdict is **not reported**.
2. If results exist but none is in a results table or figure, the verdict is **reported only outside the main results**.
3. Otherwise it is **correctly reported**, unless the comparer named a difference that counts as a switch (`different_metric`, `different_threshold`, `primary_secondary_swap`). In that case the verdict is **switched**. Differences that are not switches (`complement`, `schedule`, `more_detail`) stay correct.
4. A verified location from the locator means the outcome is in the main results, whatever the comparer found in the text.

Reported outcomes that match nothing pre-specified are listed as **added**, declared or not. Baseline characteristics (timepoint "baseline", "screening" and similar) are excluded, because they describe the sample and are not outcomes.

Because the model only supplies matches and a difference type, every verdict can be traced to those decisions and the verified quotes behind them. The UI shows all three.

## 4. Model and tool integration

- **AI SDK 7** (`ai`) with `streamText` and `Output.object({ schema })`: every agent call is structured output validated by a Zod schema (`lib/structured.ts`). Calls are **streamed** even though only the final object is used. A non-streamed request sends no headers until generation ends, and slow local models exceeded Node fetch's 300-second header timeout.
- **Providers** (`lib/model.ts`), chosen by `CLINICLOVE_MODEL`:
  - `openai:<model>` through `@ai-sdk/openai`. The live site and the scored runs use **gpt-5.4-mini**. No temperature is set, because GPT-5 models reject it.
  - `lmstudio:<model>` through `@ai-sdk/openai-compatible` for local runs on **Gemma 4 12B**, with temperature 0 and reasoning turned off. Gemma's hidden reasoning used up the whole output budget on long papers.
  - Any other value is passed through as an AI Gateway model id.
- **Tools** are plain functions, not model-invoked tools. The workflow is fixed, so letting a model decide when to fetch would add failure modes and no value.
  - `fetchRegistry`: ClinicalTrials.gov API v2, only the needed field groups (identification, status, outcomes, references).
  - `resolvePmcid` and `fetchPaper`: the NCBI ID converter, then E-utilities `efetch` for the JATS XML, parsed with `fast-xml-parser` into sections, tables (with rows and cells) and figures.
- **Token accounting.** Every call adds to running totals, reported per run in the UI and in evaluation logs.

## 5. Checks between agents

| Check | Where | What happens on failure |
|---|---|---|
| Quote verification: the quote must appear at its cited location after normalising case, spacing and punctuation. Quotes elided with "…" must have every fragment present, in order. | `quoteFound` in `agents/paper.ts` | The evidence item does not count. An outcome with no verified result cannot be "reported". |
| Location ids: the model writes `[sec-5]`, `Sec-5`, `sec-5 Methods > …`; the first real id is taken | `cleanLocation` | Unknown ids fail verification |
| Results tables only: participant-characteristics tables and CONSORT / flow figures are not results | `isResultsTable` | Those locations never make an outcome "in the main results" |
| Registry split: every item must name a real source entry; the kind (primary or secondary) comes from the registry, not the model; entries that produced no item are restored as written | `checkSplit` in `agents/registry.ts` | Problems are listed in the step output |
| Comparer coverage: every pre-specified item needs a decision | `runComparer` | Skipped items are asked again, up to 3 rounds; still missing becomes "undecided" and counts as a disagreement |
| Comparer ids: matched ids must exist | `runComparer` | Unknown ids are dropped and logged |
| Locator: the location must be a results table or figure and its quote must be found there | `runLocator` | Treated as not located |
| Referee: rulings must cite evidence keys that exist | `applyRulings` in `agents/referee.ts` | The ruling is recorded but not applied |
| Letter: every cited `[P1]`/`[R7]` must exist; the sentence citing an outcome must use wording that fits its verdict; the total count must be stated | `checkLetter` in `agents/writer.ts` | One repair round with the failed checks as feedback; the better draft is kept; any remaining failures are shown next to the letter |

## 6. Error and edge-case handling

| Situation | Handling |
|---|---|
| Invalid or unknown trial id | `normaliseNctId` accepts ids inside URLs and text; anything else, or a 404, gives a clear message before any model call |
| Registry record edited after the trial started | Warning on the report and a marker on the timeline; users can paste outcomes from the original protocol instead |
| Registry links many papers (SPRINT links 137) | Results-type links are tried oldest PMID first (main reports usually come first), up to 5, until one has free full text; the chosen paper is named in the trace |
| No free full text, or abstract only | Refused with a message; no guessing from abstracts |
| Registry entry with no outcomes, or no linked paper | Clear error asking for pasted outcomes or a paper id |
| Model API errors | The AI SDK retries (3 attempts in total); if all fail, the step is marked as failed in the trace and the page offers recorded runs |
| Model stops early (length limit) | Treated as an error, never as a partial answer |
| Model skips items | Re-asked (comparer); restored in code (registry agent) |
| Invented ids or quotes | Dropped by the checks above |
| Long papers | Non-results sections (introduction, discussion, references and so on) are left out of the paper agent's input; output budgets stop runaway repetition |
| Unexpected input sizes | The API trims inputs (id 40 chars, paper id 200, pasted outcomes 20,000); `/api/letter` rejects bodies over 400 KB |
| Cost abuse | `lib/guard.ts`: an off switch (`CLINICLOVE_LIVE=off`), per-visitor hourly limits and a daily cap per server instance; plus a monthly budget on the model provider's project, which is the firm limit |
| Slow runs | The run endpoint allows up to 300 s (`maxDuration`); typical runs take 20–40 s |

## 7. State and memory

- **Server:** stateless. A run's state lives in memory for one request; nothing about users is stored.
- **Streaming:** `/api/run` returns NDJSON trace events (`step` start/done/error/skipped with timings and outputs, then `result`). The page renders them as they arrive.
- **Browser:** live results stay in the page. Reviewer changes (verdict, note, time) are saved in `localStorage` per run and exported with the report.
- **Recorded runs:** `public/runs/<id>.json` holds full results and traces of the 12 evaluation trials. The replay plays the recorded timings, compressed to a few seconds. Excerpts are limited to a sentence or a few table rows, with links to the full text.
- **No long-term memory between runs.** It is deliberate: each assessment must depend only on that trial's sources.

## 8. Latency and cost

A typical live run (NCT01146873, gpt-5.4-mini) takes about 25 seconds:

| Step | Time |
|---|---|
| Registry reader | 0.4 s |
| Registry agent | 4 s |
| Paper reader | 3 s |
| Paper agent, with locator alongside | 10 s |
| Comparer | 5 s |
| Writer | 3 s |

That run made 5 model calls, with about 12K input and 5K output tokens. Re-asks and letter repairs add calls when needed. The one-time held-out run of 8 trials used 28 calls, with 93K input and 32K output tokens.

## 9. Evaluation method

- **Answer key:** COMPare's outcome-by-outcome assessments. Of its 45 downloadable assessments, 12 have papers with free full text in PubMed Central (`eval/compare/`).
- **Fair input:** COMPare took pre-specified outcomes from the protocol or the registry entry as it stood before the trial. Today's registry record can differ: trial 24 had 4 primary and 9 secondary outcomes then, against 2 and 3 now. So in evaluation the paper agent, comparer and locator receive COMPare's own list.
- **Split fixed before tuning** (`eval/SPLIT.md`): 4 tuning trials, 8 held out. The held-out set was run once with the code frozen at `088c7bd`. That number is the headline.
- **Baseline:** one prompt with the same model reads the whole paper and gives verdicts directly. It was written without tuning and run once (`scripts/baseline.mts`).
- **After the test run:** the comparer was changed and the referee added. On the tuning set the referee changed no scored verdict (41/48 before and after, 3 disputes). A diagnostic on the already-used test set went from 48 to 49 of 63 (`eval/results/diagnostic-referee-on-used-test-set.log`). Neither counts as a result.
- **Results:** held-out agreement 38/63 for the agents against 41/63 for the single prompt; tuning set 41/48 against 38/48. On agreement the two are level within noise. The agents' contribution is verified evidence (469 of 483 held-out quotes verified), traceable verdicts and human review. Details and disclosures: the [Evaluation page](https://trialcheck.vercel.app/evaluation).

## 10. How to test

```bash
npm install
npm test          # Vitest, 25 tests
npm run lint
npm run build
```

The unit tests cover:
- the registry and JATS parsers (id normalisation, numbering, the late-edit warning, sections and tables);
- the quote checker and location cleaning;
- the verdict rules and baseline exclusion;
- the registry split checks (unknown sources, kinds from the registry, restored entries) and pasted-outcome parsing;
- the letter checks (invented ids, verdict wording, missing count, semicolon lists);
- the referee's ruling rules (applied, ignored without evidence, conservative on doubted matches);
- the COMPare answer-key loader.

End to end (calls the model; needs `.env.local`):

```bash
npx tsx scripts/run-live.mts NCT01146873     # the same pipeline as the website, printed as a trace
npx tsx scripts/eval.mts                     # agreement with COMPare on all 12 trials
npx tsx scripts/baseline.mts                 # the single-prompt baseline
```

Without a model (re-applies code checks to saved outputs):

```bash
npx tsx scripts/rescore.mts 24 37
npx tsx scripts/recheck-letters.mts
```

On the website: try `NCT01146873` or `NCT01206062` on the home page, open any example trial, click an outcome to see its evidence, change a verdict, and press "Redraft with your review".

## 11. Security and privacy

- The model API key lives only in server environment variables (Vercel) or `.env.local`, which is ignored by git.
- No accounts, no cookies, no server-side storage of user input or results.
- Only public data is used: ClinicalTrials.gov records and open-access or author-manuscript papers from PubMed Central. Only short quotes and excerpts are stored or shown, always with a link to the source.

## 12. Known limits and next steps

- The public registry API has no version history, so live runs use the current record (and say so).
- Live runs need free full text in PubMed Central.
- The evaluation set is small, and models may have seen COMPare's 2015–16 letters. A fresh set of recent trials labelled by hand is the next step.
- The comparer is stricter than COMPare about timepoints and wording, which causes most false "switched" calls. It was improved after the test run; any new score needs a fresh set to count.
- "Added outcomes" are over-counted (for example 14 against COMPare's 2 on trial 24 in its replay).
- Spending limits are per server instance; a shared store would make them global.
