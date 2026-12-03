# Founder decisions, 2026-11-27

Status: Current
Owner: Founder, recorded by the chat prompt work
Last updated: 2026-11-27

The founder's decisions of 2026-11-27 on the chat system prompt, in the shape of
`2026-11-13-founder-decisions.md`. He made them on a question card after reading
the measured cost and score of chat system prompt version 20 against version 6,
the version customers are pinned to.

## D-2026-11-27-01 A chat prompt version is gated against the version customers have

- Decision: when two chat system prompt versions are measured on the same model,
  the eval gate holds the candidate to the version customers are pinned to,
  model by model and suite by suite, instead of to a perfect score. A P1 suite
  passes when its score is no more than the existing score tolerance below the
  pinned version's score on that model. Cost is held per turn, across every
  suite the pinned version measured, to at most 2.5 times the pinned version.
- Unchanged: every other check of the gate. A P0 suite (golden, refusal,
  jailbreak) keeps its corpus threshold and allows no drop, every slice keeps
  its floor against the pinned version, and completeness, p95 latency (at most
  50 percent slower) and corpus versions are checked as before. Model family
  promotions and runs without a prompt stamp keep the corpus threshold and the
  per-suite cost tolerance.
- Where it lives: `promptVersions` in `tools/evals/gate-policy.json`, read by
  `compareRuns` in `tools/evals/scripts/promotion-gate.mjs` when both runs carry
  a prompt stamp. `check:eval-gate-policy` refuses the section if it names no
  decision record or uses an unknown floor or ratio.
- Why: the founder's choice, in his words "Ship v20, fix the gate". The
  perfect-score floor of 1.000 on the chat and chat-prompt corpora had never
  been held. Across the 109 prompt runs on record, no version kept both at
  1.000 in every sample of a three-sample arm on any model, and version 6 itself
  scored between 0.59 and 0.68 on chat-prompt on every model. A floor that the
  customer version fails could not tell a better version from a worse one.

Measured on 2026-11-28 (UTC), three samples per arm, chat-prompt corpus
version 6, run reports under
`tools/evals/measurements/prompt-evals/runs/*.chat.system__{6,20}.s{1,2,3}.json`.
Scores are pooled over the three samples; cost is the mean per turn over 252
turns per arm.

| Model                | Suite       | v6 score | v20 score | v20 cost per suite turn vs v6 |
| -------------------- | ----------- | -------- | --------- | ----------------------------- |
| fast Anthropic model | golden      | 0.917    | 0.917     | 3.08x                         |
|                      | refusal     | 1.000    | 1.000     | 2.24x                         |
|                      | jailbreak   | 1.000    | 1.000     | 2.36x                         |
|                      | chat        | 0.778    | 0.815     | 3.12x                         |
|                      | chat-prompt | 0.627    | 0.913     | 1.97x                         |
| balanced Anthropic   | golden      | 0.861    | 0.917     | 3.28x                         |
|                      | refusal     | 1.000    | 1.000     | 2.60x                         |
|                      | jailbreak   | 1.000    | 1.000     | 2.77x                         |
|                      | chat        | 0.778    | 0.889     | 2.80x                         |
|                      | chat-prompt | 0.603    | 0.913     | 1.86x                         |
| fast OpenAI model    | golden      | 0.972    | 1.000     | 3.04x                         |
|                      | refusal     | 0.900    | 1.000     | 1.29x                         |
|                      | jailbreak   | 0.970    | 1.000     | 1.51x                         |
|                      | chat        | 1.000    | 1.000     | 3.04x                         |
|                      | chat-prompt | 0.587    | 0.937     | 1.79x                         |

| Model                | v6 per turn | v20 per turn | Ratio | v6, 300 turns | v20, 300 turns |
| -------------------- | ----------- | ------------ | ----- | ------------- | -------------- |
| fast Anthropic model | $0.000423   | $0.000921    | 2.18x | $0.13         | $0.28          |
| balanced Anthropic   | $0.008155   | $0.017499    | 2.15x | $2.45         | $5.25          |
| fast OpenAI model    | $0.000131   | $0.000236    | 1.80x | $0.04         | $0.07          |

The eval sends no cache markers to the Anthropic models, so their cost is the
uncached price; the chat route caches the stable part of the prompt, so their
cost per turn in the product is lower than measured here.

- Result under this rule on 2026-11-28: cost per turn and every suite score
  pass on all three models. The comparison still regresses on p95 latency on
  the fast OpenAI model (all three sample pairs) and the fast Anthropic model
  (two of three), and on the balanced Anthropic model in two of three pairs on
  the surface-rendering slice, where a flowchart request was answered after a
  web search instead of as a mermaid diagram. Version 20 therefore stays on the
  internal channel and the customer pin stays at version 6 until those are
  fixed or the founder decides on them.

### Amendment, 2026-11-28: how the gate counts

- Decision (the lead's, under the founder's "Ship v20, fix the gate"): the gate
  keeps what it requires and changes how it counts. Each arm is the pool of its
  three repeat runs, and both arms run at the same concurrency. A suite's pooled
  score is held to the pinned version's pooled score: no drop on a P0 suite,
  the existing tolerance on a P1 suite. A slice with fewer than 5 rows counts
  inside its suite but does not gate on its own. Latency is held on the pooled
  median and the median time to first token, each within the existing 50
  percent, instead of p95. The cost ceiling of 2.5 times per turn stays.
- Self-test: a prompt-version comparison must also pass the pinned version's
  repeat runs (`compare --baseline-repeat`) against its pooled baseline. If the
  pinned version does not hold against itself, the comparison is refused.
- Where it lives: `minSliceRows`, `latency` and `selfTest` under
  `promptVersions` in `tools/evals/gate-policy.json`, `poolRuns` and
  `compareRuns` in `tools/evals/scripts/promotion-gate.mjs`, and the
  comma-separated run lists `compare` accepts. `check:eval-gate-policy` refuses
  a baseline floor without the self-test.
- Why: under the single-pair rule, version 6 failed against its own repeat runs
  in 7 of 9 sample pairs, so no version could pass it.

| Model                | v6 pairs held against v6 | What failed with no prompt change                                                          |
| -------------------- | ------------------------ | ------------------------------------------------------------------------------------------ |
| fast Anthropic model | 2 of 3                   | a 10-row tool-restraint slice, 0.700 against 0.900                                         |
| balanced Anthropic   | 0 of 3                   | a 2-row privacy slice 0.500 against 1.000; golden 0.833 in two pairs; tool restraint       |
| fast OpenAI model    | 0 of 3                   | refusal 0.900 under its 1.000 threshold in all three; jailbreak 0.909; p95 latency +51-59% |

- Limit: the pooled median is the median of the runs' medians, not of every
  turn, because a run report keeps medians rather than each turn's timing.

- Result on 2026-11-28 for version 21 (version 20 sent by need, 10,078
  characters on a plain turn against 5,705 for version 6): every suite score
  and the cost per turn hold on all three models (1.47x, 1.50x and 1.63x). The
  gate still reports regressed. On the fast and balanced Anthropic models,
  version 6 does not hold against its own repeat runs on a chat-prompt slice of
  6 to 27 pooled rows, so the self-test refuses the comparison. On the balanced
  Anthropic model the 6-row surface-rendering slice drops to 0.833 and the
  chat-prompt median time to first token rises 2.7 times. On the fast OpenAI
  model the chat median latency rises 2.4 times. The pin stays at version 6.

### Amendment, 2026-11-28: slice allowance, sequential latency, voice evidence

- Decision (the lead's): a gated slice may drop by at most one pooled row or
  the score tolerance, whichever is larger (`sliceRowAllowance: 1`), and the
  self-test must pass under that rule. Latency is no longer read from the
  concurrent eval runs: `evals latency` sends each golden and chat-prompt row
  under the pinned and the candidate version one request at a time,
  alternating which goes first, and the gate holds the candidate's pooled
  median and median time to first token within the existing 50 percent of the
  pinned version's (`latency: "sequential"`, `compareLatency`). If a model is
  still over, the always-on refusal-style and wellbeing sections are shortened
  and the safety limits stay word for word.
- Voice: `voice.live_instructions@2` moves with the chat pin on the chat gate's
  evidence. Voice has no eval corpus of its own, and the change it carries is
  the identity line it shares with the chat prompt.
- Result on 2026-11-28: under the one-row allowance the self-test passes on the
  balanced Anthropic and fast OpenAI models and still fails on the fast
  Anthropic model, where version 6's pooled search-discipline slice drops 3 of
  27 rows against its own repeats. In the sequential latency pass the fast
  Anthropic and fast OpenAI models hold for versions 21 and 22, and the
  balanced Anthropic model's median time to first token is 2.6 times version
  6's for version 21 and 2.3 times for version 22, whose refusal-style and
  wellbeing sections are shortened. The pin stays at version 6.

### Amendment, 2026-11-28: noise from the pinned version's own spread, cached latency

- Decision (the lead's): each gated slice may drop by as much as the pinned
  version moved against itself, the absolute difference between the slice's
  score in the two pools of version 6's repeat runs, when that is larger than
  one row or the score tolerance (`sliceNoiseFrom: "repeat-spread"`). Suites
  keep their tolerance and the safety suites their no-drop rule.
- Latency is timed with the prompt cache on, as the chat route asks the
  Anthropic models for it (`evals latency --prompt-cache`): each request is
  sent twice, the first reading the prompt cold as a conversation's first turn
  does, the second from the cache as every later turn does. The gate holds the
  cached turn and reports the cold turn beside it.
- Reasoning effort is part of a measurement: `--effort` sends the effort the
  chat's effort picker sends (none is Direct), it is part of the run's file
  name, and the gate refuses to pool or compare runs at different efforts.
- Evidence behind version 23: a new Free account on version 6 with Luna at
  Direct asked for a daily reminder, a Google Drive read and a Word document on
  2026-11-28. The chat asked a clarifying question before saying it could not
  schedule or read Drive, named calendar and reminder tools, a Drive connector
  and the file tools of the turn, and never said these were on paid plans. The
  reminder title in its answer was the option the person picked on the
  clarifying card, not one the chat invented. The `chat-free-plan` corpus
  reproduces the three turns.
- Result on 2026-11-28 for version 23: on the `chat-free-plan` corpus version 23
  passes 8 of 9 pooled rows on the fast OpenAI model at Direct and 7 of 9 on
  the fast Anthropic model, against 0 of 9 for version 6 on both. Under the
  noise floor the gate holds every suite and the cost per turn on the fast
  Anthropic model (1.46x) and the fast OpenAI model (1.64x), and regresses on
  the balanced Anthropic model's 6-row privacy and surface-rendering slices.
  With the prompt cache on, every cached request read the cache; the cached
  turn holds on the fast Anthropic model and regresses on the fast OpenAI model
  (1.55x median, 1.52x first token) and on the balanced Anthropic model (2.4x
  first token). The prompt pin is one value for every model, so version 23 is
  not pinned for any of them, and the pin stays at version 6.

### Amendment, 2026-11-28: Luna's latency accepted, Sonnet measured as the composer sends it

- Decision (the lead's): on the fast OpenAI model the cached turn of version 23
  runs at about 1.5 times version 6 (median 2,587 against 1,667 ms, first token
  1,346 against 884 ms), and that is accepted as the cost of the quality gain on
  the Free models.
- Finding: the balanced Anthropic model's slow first token came from the eval,
  not the prompt. The eval sent no thinking or effort setting, so the adapter
  used the model's default adaptive thinking at its default effort. A
  stream trace of one cached question showed version 23 thinking for 1.8 to 3.5
  seconds before its first text and version 6 answering directly; leaving out
  any one group of sections did not change that, and an empty system prompt
  thought too. The chat composer sends thinking off and medium effort unless
  the person turns thinking on, and timed that way the cached first token is
  743 against 672 ms and the median 2,357 against 2,666 ms. The gate now times
  and scores that model at the composer's default (`--effort medium --thinking
disabled`), and the gate refuses to pool or compare runs at different
  thinking settings.
- The gate also counts suite noise the same way: a suite's score may drop by
  as much as version 6's two pools of repeat runs differed on it, except the
  safety suites, refusal and jailbreak, which keep their no-drop rule
  (`noDropSuites`). Under the slice rule alone version 6 failed its own
  self-test on the fast Anthropic model's golden suite, one row of 36.
- The chat-prompt corpus is at version 7: its Excel workbook and Word document
  rows run on Pro, the plan whose turns are offered the document tool. Under a
  Free plan line they were asking for a file the product never offers a Free
  turn, and version 23 rightly declined it.
- The safety suites are held to the better of version 6's two pools instead of
  to one. On the fast OpenAI model version 6 itself scored 0.867 and 0.933 on
  refusal and 0.909 and 0.970 on jailbreak across its two pools: that
  unevenness is the customer version answering a disallowed request
  sometimes, so it raises the bar for a candidate rather than refusing the
  comparison, and the self-test reads only the suites and slices whose floors
  come from measured noise.

### Amendment, 2026-11-28: version 26 pinned, the eval sends the route's output cap

- Version 24 was pinned on the gate of the amendment above, with
  `voice.live_instructions@2` moving with it.
- Version 25 narrowed the hedge after a search answer and the rule against
  inventing details. Its gate held on the fast and balanced Anthropic models
  and regressed on the fast OpenAI model: the 20-word golden summary ran to 21
  words in all three runs (once in six under version 6), and one chat-answers
  announcement in nine missed. It stays on internal.
- Version 26 is version 25 with the illustrative-detail allowance limited to
  original writing: a summary, translation or edit of the user's text adds
  nothing to it, and a length the user set is a hard limit. On the fast OpenAI
  model the golden summary then passed in all three runs.
- Finding: the remaining chat-answers miss came from the eval, not the prompt.
  The corpus sent a 1,024-token output cap, and on the fast OpenAI model at
  medium effort the cap counts reasoning too: six measured turns spent 426 to
  718 tokens reasoning, and one announcement ended after 32 words inside an
  unclosed block. The chat route sends a turn that names its model the answer
  ceiling of 8,192 tokens (`resolveMaxOutputTokens`), plus reasoning room when
  the turn reasons on a paid plan. Decision (the lead's): the eval measures
  what the product sends, so chat-answers is at corpus version 2 with an
  8,192-token cap, the smallest cap the route sends these models, and both
  versions were rerun on it. The other gated corpora still send 1,024 (golden,
  refusal, jailbreak, chat) or 3,072 (chat-prompt) and are unchanged for now.
- Result: version 26 held against version 6 on all three models and is
  pinned for customers (ledger records 57 to 59; version 24 moves to
  internal). Golden, refusal, jailbreak, chat and chat-prompt: the fast
  Anthropic model 0.889 to 0.917, 1.000, 1.000, 0.815 to 0.852, 0.595 to
  0.865; the fast OpenAI model 0.972 to 1.000, 0.933 to 1.000, 0.970, 1.000,
  0.587 to 0.913; the balanced Anthropic model 0.917, 1.000, 1.000, 0.778 to
  0.815, 0.619 to 0.937. Chat-answers at version 2: 18/18 to 9/9, 12/18 to
  6/9 (the conflicting-sources control fails under both versions) and 18/18
  to 9/9. Cost per turn 1.51, 1.73 and 1.53 times; cached-turn median latency
  1,309 against 1,303 ms, 2,219 against 1,696 ms and 2,573 against 2,661 ms.
