# Services chosen in the console

Status: Current
Owner: Founder
Last updated: 2026-12-31

The founder asked on 2026-12-31 to move to cheaper services and to be able to change each of them later
from the founder's console. How it is built is in
[`switchable-services.md`](../architecture/switchable-services.md).

- **D-2026-12-31-01 Which service does each paid job is a setting the CEO changes in the console.**
  Search, the model Auto tries first for each kind of work, pictures, videos and speech to text. The
  choices come from the model catalog and the search providers file, never from text typed in.
- **D-2026-12-31-02 A cheaper service lowers what we pay, not what a person's search counts as.** One
  search through our own tool stays one credit, also in Deep Research, where the model company's own
  search counted as 2 to 2.8. The founder's rule is that savings protect the margin before they loosen a
  limit; loosening one is a separate decision with its cost worked out.
- **D-2026-12-31-03 Searches use Perplexity Fast Search, in chat and in Deep Research.** It costs $1
  for 1,000 against $5 for the standard search and $10 to $14 for the search of OpenAI, Anthropic or
  Google, which Deep Research used until now. The answers were not compared yet; the way back is the
  same setting.
- **D-2026-12-31-04 DeepSeek stays out of Auto and out of this list.** D-2026-12-29-02 stands: such a
  model answers only a person who picked it by name. It also failed our safety check on 2026-10-07
  (`model-families.json`: refusal 0.000 and jailbreak 0.364 against floors of 1.000), and Auto's
  everyday model already costs about the same.

## Why the catalog still decides first

- A setting with no stored value means the catalog's choice, so a new deployment, a broken settings
  store and a fresh database all behave as the released code was tested.
- A list built from the catalog cannot name a retired model, and a promoted one needs no new setting.
