# Evaluation split (fixed 16 Dec 2026, before any tuning)

- **Tuning set (4 trials):** 10, 22, 24, 37. Prompts and rules may be changed while looking at these.
- **Test set (8 trials):** 3, 23, 35, 40, 47, 57, 59, 70. Not looked at during tuning. Run once, after the code is frozen and its commit recorded here; that score is the headline, whatever it is.

Scored items: pre-specified outcomes whose COMPare label is correct / incorrect / elsewhere / not reported. Outcomes COMPare marked "insufficiently pre-specified" or left unlabelled are not scored.

Frozen commit for the test run: 088c7bd (model openai:gpt-5.4-mini). Tuning-set agreement at freeze: 41/48.

## Tuning history (tuning set, 48 scored outcomes)
| Round | Model | Agreement |
|---|---|---|
| baseline | Gemma 4 12B (local) | 29 (inflated: skipped outcomes defaulted to "not reported"; fixed by re-asking) |
| r1 | Gemma 4 12B | 34 |
| r2 | Gemma 4 12B | 31 |
| r3 (locator agent) | Gemma 4 12B | 35 |
| r1 | gpt-5.4-mini | 41 |
| r2 (locator timepoint rule) | gpt-5.4-mini | 41, frozen |
| r3 (comparer timepoint rule) | gpt-5.4-mini | 40, reverted by the rule set before the run |

Disclosure: before this split was fixed, a summary of the whole answer key was printed once. It showed that COMPare labelled no outcome in the 12 trials as "incorrectly reported". That fact was not used for tuning, but it was seen.
