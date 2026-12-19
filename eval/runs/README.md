# Evaluation runs

Raw outputs of the scored runs, kept so the numbers on the Evaluation page can be checked.

- `openai_gpt-5.4-mini/<id>.json` for the **test trials** (3, 23, 35, 40, 47, 57, 59, 70): the one-time held-out run with code frozen at commit 088c7bd. Log: `../results/test-once-088c7bd-gpt-5.4-mini.log` (38/63).
- `openai_gpt-5.4-mini/<id>.json` for the **tuning trials** (10, 22, 24, 37): the last tuning round, run after the test (`../results/tuning-r4-difference-type-gpt-5.4-mini.log`). The tuning score at freeze (41/48) is in `../results/tuning-r2-088c7bd-gpt-5.4-mini.log`.
- `lmstudio_google_gemma-4-12b-qat/`: early tuning rounds on the local Gemma 4 12B model.
- `live/`: a full pipeline run from a registry ID (NCT01146873).
- `*.log`: tuning-round logs.

Each file holds the paper agent's reported outcomes with short verbatim quotes (at most 25 words each), the comparer's decisions, the locator's results and the per-outcome comparison with COMPare. No full text is stored.
- `referee-dev/`: the tuning trials with the referee added (log: `../results/tuning-r5-referee-gpt-5.4-mini.log`).
- `referee-diag/`: a diagnostic run of the referee on the already-used test trials (log: `../results/diagnostic-referee-on-used-test-set.log`). Not a claimable score.
