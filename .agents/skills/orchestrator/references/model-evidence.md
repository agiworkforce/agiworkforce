# Model evidence

The figures behind the routing defaults. Everything here changes: prices, benchmark scores and model generations. Check the date on a table before leaning on it, and refresh this file rather than editing numbers into `SKILL.md` or `routing.md`.

**Read on 2026-12-22**, the day after the current Opus and Sonnet were released. The index has a new version (v5.1) with harder tasks, so its scores and costs cannot be compared with the October figures this file held before. The October crossovers reversed: see the first two points below. The source's own model labels are kept in the tables so each row can be traced; the rest of the skill uses family names only.

## Contents

- What the evidence changed in the defaults
- Artificial Analysis: intelligence, cost per task and speed by effort
- Anthropic: list prices and stated purpose
- Billing modifiers and cache rules
- Anthropic: effort guidance
- Coding and agent benchmarks
- What is not established
- This installation
- How to refresh

## What the evidence changed in the defaults

1. **When Haiku falls short, change family.** Sonnet at low scores 46 at $0.56 per task; Haiku at high scores 26 at $0.84, and at medium 22 at $0.46. In October the two overlapped. Haiku is still one twentieth of Sonnet per token on short prompts, so it stays first for bounded reading and checks; the index tasks are long, which costs Haiku its price advantage.
2. **When Sonnet at medium falls short, go to Opus at low.** Opus at low scores 59 at $1.44 in about 4 minutes; Sonnet at high scores 54 at $1.43 in about 6, and Sonnet at xhigh 57 at $2.83.
3. **Effort matters less on Opus than it did.** Low and medium are level on the index (58.7 and 58.9), high adds about 2 points for a third more cost, and max adds 3 to 4 more for five times the cost of high. Anthropic still says to start at medium and to use low "where quality holds", so medium stays the default and low is the step for many similar tasks. Sonnet gains 8 points from low to high, Haiku 9.
4. **Opus leads at every effort level and is Anthropic's stated starting point** ("Most workloads start with" Opus). At low it scores above Fable at high.
5. **Fable is the most expensive per task, by more than before.** At high it costs $11.00 against $2.20 for Opus, and scores 58 against 61. Anthropic calls it its most capable model and points to it for sessions that run for hours and when evaluations on Opus at xhigh or max "still fall short". That supports this skill's rule: choose Fable for a reason you can state, never by default. Using it as an independent assessor rests on a different argument (a different model is less likely to share the first one's blind spots), which is reasoning, not a benchmark result.
6. **Very high effort is slow to start.** Time to first output at max is 2 to 4 minutes for every family; at xhigh it is 24 seconds on Opus and up to 67 on Fable. Use xhigh and max where waiting is acceptable.
7. **Delegation pays on work larger than one context window, and little elsewhere.** In Anthropic's measured examples, both on the previous Opus and Sonnet, Opus with Sonnet sub-agents cost about a third less than Opus alone and scored about the same on a corpus too large for one window. On 134 repository coding tasks, adding Haiku sub-agents to Opus at medium cut cost per attempt by 32 percent and the pass rate by about 4 points, "about what a mix of low and medium without subagents would give at that cost". So on ordinary coding, try lower effort before adding workers.

## Artificial Analysis: intelligence, cost per task and speed by effort

Source: artificialanalysis.ai/leaderboards/models, Intelligence Index v5.1, read 2026-12-22. The visible table lists only the max rows; the other levels come from the data embedded in the same page. Columns: index; cost per task in USD; minutes per task; median output tokens per second; seconds to first answer token; Terminal-Bench 4.1 as that site measured it. Opus, Sonnet and Fable rows are labelled "default fallback". The best non-Claude row scored 61.

| Source label      | Index | $ per task | Min per task | tok/s | First token (s) | Terminal-Bench 4.1 |
| ----------------- | ----- | ---------- | ------------ | ----- | --------------- | ------------------ |
| Opus 5.6 max      | 65    | 11.56      | 25.9         | 129   | 126.8           | 73%                |
| Opus 5.6 xhigh    | 62    | 3.48       | 8.8          | 130   | 23.9            | 69%                |
| Opus 5.6 high     | 61    | 2.20       | 5.8          | 129   | 14.8            | 68%                |
| Opus 5.6 medium   | 59    | 1.62       | 4.6          | 125   | 9.4             | 66%                |
| Opus 5.6 low      | 59    | 1.44       | 4.2          | 122   | 8.2             | 65%                |
| Sonnet 5.6 max    | 59    | 7.89       | 21.8         | 169   | 132.1           | 63%                |
| Sonnet 5.6 xhigh  | 57    | 2.83       | 10.3         | 162   | 39.1            | 62%                |
| Sonnet 5.6 high   | 54    | 1.43       | 5.9          | 161   | 16.5            | 57%                |
| Sonnet 5.6 medium | 49    | 0.74       | 3.5          | 152   | 8.7             | 52%                |
| Sonnet 5.6 low    | 46    | 0.56       | 2.7          | 152   | 6.4             | 46%                |
| Fable 5.2 max     | 62    | 32.63      | 51.5         | 108   | 246.1           | 62%                |
| Fable 5.2 xhigh   | 59    | 18.26      | 30.3         | 109   | 66.8            | 62%                |
| Fable 5.2 high    | 58    | 11.00      | 18.8         | 108   | 23.9            | 60%                |
| Fable 5.2 medium  | 54    | 4.61       | 8.6          | 107   | 11.8            | 55%                |
| Fable 5.2 low     | 51    | 3.74       | 7.0          | 109   | 10.4            | 55%                |
| Haiku 5.5 max     | 34    | 2.28       | 18.4         | 256   | 172.4           | 33%                |
| Haiku 5.5 xhigh   | 31    | 1.33       | 11.4         | 240   | 43.7            | 29%                |
| Haiku 5.5 high    | 26    | 0.84       | 8.1          | 225   | 17.8            | 23%                |
| Haiku 5.5 medium  | 22    | 0.46       | 5.2          | 227   | 9.4             | 15%                |
| Haiku 5.5 low     | 17    | 0.18       | 2.9          | 225   | 4.8             | 13%                |

The index is one general measure made of long, hard tasks. It says little about short lookups, where Haiku is used here, and does not test judgment, synthesis or writing quality directly.

## Anthropic: list prices and stated purpose

Source: platform.claude.com/docs/en/about-claude/models/overview, .../choosing-a-model and .../about-claude/pricing, read 2026-12-22. USD per million tokens. Context 1M and maximum output 128K for all four.

| Family (source label)                        | Input | Output | Cache write 5m / 1h | Cache read | Batch in / out | Speed (their word) | Stated purpose                                                                             |
| -------------------------------------------- | ----- | ------ | ------------------- | ---------- | -------------- | ------------------ | ------------------------------------------------------------------------------------------ |
| Fable (Fable 5.2)                            | 8     | 40     | 10 / 16             | 0.20       | 4 / 20         | Slower             | "For demanding reasoning and long-horizon agentic work"                                    |
| Opus (Opus 5.6)                              | 4     | 20     | 5 / 8               | 0.20       | 2 / 10         | Moderate           | "For long-running agentic coding and knowledge work"                                       |
| Sonnet (Sonnet 5.6)                          | 2     | 10     | 2.50 / 4            | 0.10       | 1 / 5          | Fast               | "The best combination of speed and intelligence"                                           |
| Haiku (Haiku 5.5), prompts up to 100K tokens | 0.10  | 0.50   | 0.125 / 0.20        | 0.01       | 0.05 / 0.25    | Fastest            | "For high-volume, latency-sensitive tasks such as classification, extraction, and routing" |
| Haiku, prompts over 100K tokens              | 0.50  | 2.50   | 0.625 / 1           | 0.05       | 0.25 / 1.25    |                    |                                                                                            |

Per token, Opus is twice Sonnet, Fable is twice Opus, and Haiku on short prompts is one twentieth of Sonnet. Haiku costs five times more per token once a prompt passes 100K tokens, so keep scout assignments narrow. The pricing page: "A request's prompt length counts all of its input tokens, including cache reads and cache writes. Each request is priced on its own: a request over the threshold pays the higher prices even when part of its prompt is a cache hit". Every other current family bills the full 1M window at its standard rate, so Haiku over 100K ($0.50/$2.50) is still a quarter of Sonnet and an eighth of Opus per token. A cache read costs about a twentieth to a tenth of fresh input, which is why continuing an existing agent is cheaper than starting a new one that rereads the same material.

Worked comparison from the table above (list prices, 1-hour cache, rounded; Claude Code subscription usage is metered differently and was not checked). A Haiku worker holding 120K tokens of context needs about ten more turns producing 5K tokens of output in all:

- Keep the same Haiku worker past the line: reads 10 x 125K x $0.05/M = $0.06, output 5K x $2.50/M = $0.01; about $0.08.
- Hand the material to Sonnet: write 120K x $4/M = $0.48, reads 10 x 125K x $0.10/M = $0.13, output 5K x $10/M = $0.05; about $0.65.
- Start a fresh Haiku batch from a 20K summary instead of the material: about $0.01 to $0.02, if the summary is enough.

The 5x tier mostly matters when a Haiku worker is planned too large; once it holds the material, a family switch costs more than the tier.

## Billing modifiers and cache rules

Source: platform.claude.com/docs/en/about-claude/pricing, build-with-claude/effort and fast-mode, and code.claude.com/docs/en/prompt-caching, read 2026-12-22; the tokenizer, minimum prompt and rebuild lines are from the caching and token-counting pages, read 2026-10-21.

- Thinking tokens bill as output, including thinking that is not shown ("reduces latency, not cost"); thinking cannot be turned off on the current four families. Effort changes the number of tokens, not the price per token.
- The current models use a newer tokenizer that counts about 30 percent more tokens for the same text than the previous generation.
- Fast mode is not offered for the current Opus on the Claude API, only on Google Cloud; Fable has it at $16 / $80 and the previous Opus at $8 / $40. Fast and standard requests do not share a cache. US-only inference is 1.1 times every rate.
- Cache reads cost 0.05 times input on Opus and Sonnet, 0.1 times on Haiku and 0.025 times on Fable. A 5-minute write is 1.25 times input and pays back after one read; a 1-hour write is 2 times and pays back after two. Every read refreshes the timer at no cost. Minimum cacheable prompt is 512 tokens; up to 4 breakpoints; caches are isolated per workspace and need a byte-identical prefix.
- Rebuilds: changing tool definitions invalidates everything after them; web search, citations or speed toggles invalidate system and messages; images and `tool_choice` invalidate messages. On an API key or a Claude subscription, Claude Code keeps the cache when effort changes on the current four families. Sharing across models is not documented.
- Reasoning does not follow a model switch: thinking blocks from the current Opus are dropped by every other model, and those from the current Sonnet are read only by the current Opus. The request still succeeds, without that reasoning.
- Claude Code's cache lifetimes: the main conversation gets 1 hour on a subscription within plan usage, otherwise 5 minutes; sub-agents, workflow agents and compaction get 5 minutes. Settings: `promptCacheTtl`, `subagentPromptCacheTtl`, the `CLAUDE_CODE_*PROMPT_CACHE_TTL` variables, and `experimental.cacheTtl` in an agent file.
- Subscription limits: five-hour and weekly limits are shared across Claude and Claude Code and every model; Max adds a separate weekly limit for Fable ("up to 50% of your weekly usage limits"). No per-model weights are published. Over the limit, usage credits bill at API rates and the main cache drops to 5 minutes. Anthropic's average: about $13 per developer per active day.

Other statements from the same pages: batch processing is half price; "Most workloads start with" Opus; move to Fable if "evals at xhigh or max effort still fall short"; Haiku is listed for "sub-agent tasks".

## Anthropic: effort guidance

Source: platform.claude.com/docs/en/build-with-claude/effort, read 2026-12-22 (the level descriptions 2026-10-08). All four current families support low, medium, high, xhigh and max.

| Level  | Anthropic's description                                                                      |
| ------ | -------------------------------------------------------------------------------------------- |
| low    | "Simpler tasks that need the best speed and lowest costs, such as subagents"                 |
| medium | "Agentic tasks that require a balance of speed, cost, and performance"                       |
| high   | "Complex reasoning, difficult coding problems, agentic tasks"                                |
| xhigh  | "Long-running agentic and coding tasks (over 30 minutes) with token budgets in the millions" |
| max    | "Tasks requiring the deepest possible reasoning"                                             |

Per family: for Opus, "Start with medium", use low "where quality holds" and a higher level "where the gain in quality is worth the cost"; for Sonnet, start with medium, and "try high and xhigh before max, which can use many more tokens for no gain"; for Haiku, start with medium, "including agentic coding", and compare xhigh or max with Sonnet first. A level "doesn't produce the same amount of thinking" as on the previous version. API default effort: Fable high; Opus, Sonnet and Haiku medium. Claude Code uses each model's default unless a setting changes it.

## Coding and agent benchmarks

From Anthropic's launch post for the current Opus and Sonnet (anthropic.com/news, 2026-12-21, read 2026-12-22):

| Benchmark                  | Opus 5.6      | Sonnet 5.6    |
| -------------------------- | ------------- | ------------- |
| FrontierCode 2.0 Main      | 57.6% (xhigh) | 52.1% (xhigh) |
| Terminal-Bench 4.1         | 73.0%         | 67.9%         |
| Terminal-Bench-Science 0.1 | 79.3%         | 74.9%         |
| AutomationBench 1.5        | 63.0%         | 50.0%         |

The same post puts the previous Opus at 47.3% and Fable 5.2 at 50.2% (xhigh) on FrontierCode 2.0 Main. Where the post names no effort level, none is given here.

## What is not established

- No official coding benchmark for the current Haiku was found, and no SWE-bench Verified figure for any of the four.
- Both delegation measurements used the previous Opus and Sonnet. Nothing found repeats them on the current ones.
- The current Opus and Sonnet came out the day before this refresh, and `observed-outcomes.md` records no route on them yet, so treat the new crossovers as starting points and log what happens.
- Artificial Analysis ranks the current Opus above the current Fable on its index, while Anthropic's overview calls Fable its most capable; they measure different things.
- Nothing found tests "judgment" or "synthesis" as such. The preference for Opus on that work rests on the general index, Anthropic's positioning, and the user's own experience.
- The claim that Haiku suits _verifiable_ work is this skill's reading (cheap, fast, lower scoring, so pair it with evidence you can check), not a statement from a source.

## This installation

Checked on 2026-12-22; the machine and agent-file lines on 2026-10-21.

- The current Opus and Sonnet need Claude Code 2.1.354 or later. The desktop app runs 2.1.354; the `claude` command on this machine was 2.1.339, so run `claude update` before relying on the aliases in a terminal. Aliases `haiku`, `sonnet`, `opus`, `fable`, plus `best` (now the same model as `opus`) and `opusplan` (Opus in plan mode, Sonnet to execute; each switch rebuilds the cache). A top-level `effortLevel` in user settings is ignored for the current models, so per-model `modelSettings` entries apply.
- Agent files accept `model`, `effort`, `tools`, `maxTurns`, `autoCompactWindow`, `isolation`, `background`, `omitClaudeMd`, `memory` and `experimental.cacheTtl`. A `model` or `effort` passed on the Agent call wins over the file.
- Project settings: `CLAUDE_CODE_SUBAGENT_MODEL=sonnet`, so unconfigured sub-agents run on Sonnet; agent teams off by default; a project `Explore` agent runs searches on Haiku at medium. `orch-builder` and `orch-principal` keep a 1-hour cache because their tool calls often run longer than 5 minutes; scouts stay on 5 minutes.
- User settings: main model `opus`, with no per-model effort for the current Opus, so it starts at medium; the `haiku` alias is pinned through `ANTHROPIC_DEFAULT_HAIKU_MODEL`.
- Machine: a 16 GB laptop on a Max 20x plan, so memory, not plan usage, is the binding constraint. Heavy commands go through `scripts/dev/heavy-job.sh` (one at a time, waits for 3 GB free) and scoped tests through `scripts/dev/light-job.sh` (two slots); a PreToolUse hook denies unwrapped heavy commands.

## How to refresh

1. Reread the Artificial Analysis leaderboard and the Anthropic models, pricing, effort and "choosing a model" pages. Record the date and the source's labels.
2. Recompute the three comparisons the defaults rest on: Haiku high against Sonnet low; Sonnet high against Opus low; Fable against Opus at high. The leaderboard's visible table may show only the max rows; the page's embedded data has every level.
3. If a comparison flips, change the row in `routing.md` and the table in `SKILL.md`, and note the change at the top of this file.
4. Check `claude --help` for the model aliases and effort levels, and the sub-agents documentation for frontmatter fields.
