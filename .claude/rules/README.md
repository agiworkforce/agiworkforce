---
paths:
  - '.claude/rules/**'
---

# .claude/rules

Path-scoped pointers for Claude Code, tracked and shared with every clone.

Other coding agents do not read this folder, so a rule's content lives in `docs/standards/` (or
`AGENTS.md` when it holds repository-wide) and the file here only points Claude Code at it when
it touches the governed paths. A rule worth never violating belongs in a guard rather than in
prose.

Name each file for the subtree or subject it governs, and start it with a `paths:` frontmatter
list of the globs it applies to. A rule without `paths:` loads into every session, so it must earn
that cost.
