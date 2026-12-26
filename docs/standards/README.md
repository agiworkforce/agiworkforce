# docs/standards

Rules the code and the documents follow: naming, service-layer boundaries, API conventions, limits,
deprecation, product copy, visual rules, test governance and documentation.

A standard worth never violating should also exist as a guard in `scripts/`.
Prose alone does not hold.

| Standard                                                       | Read it before                                                       |
| -------------------------------------------------------------- | -------------------------------------------------------------------- |
| [`working-method.md`](working-method.md)                       | Any task: how to assume, change, verify and report                   |
| [`documentation.md`](documentation.md)                         | Writing, changing, superseding or deleting a document                |
| [`naming-conventions.md`](naming-conventions.md)               | Adding a folder, package, file, branch, release tag or product name  |
| [`service-layer.md`](service-layer.md)                         | Moving repeated mechanics out of routes, actions or command handlers |
| [`http-api-surface.md`](http-api-surface.md)                   | Adding or changing an HTTP route or a public contract                |
| [`api-rate-limits.md`](api-rate-limits.md)                     | Changing a limit, or telling an API user what it is                  |
| [`deprecation-policy.md`](deprecation-policy.md)               | Removing or changing something a caller can see                      |
| [`domain-events.md`](domain-events.md)                         | Emitting or renaming a domain event                                  |
| [`qa-governance.md`](qa-governance.md)                         | Deciding which test a change needs and where its result is kept      |
| [`product-copy.md`](product-copy.md)                           | Writing words a user reads in the product                            |
| [`public-site-design.md`](public-site-design.md)               | Building or changing a public web page                               |
| [`ui-colour-and-interaction.md`](ui-colour-and-interaction.md) | Changing colours, tokens or interaction primitives                   |
| [`cli-command-surface.md`](cli-command-surface.md)             | Adding or renaming a CLI command                                     |
| [`document-skill-runtime.md`](document-skill-runtime.md)       | Changing how the Word, Excel, PowerPoint and PDF skills run          |

Path-scoped rules live here too, named for the subject they govern, so every coding agent can read
them. `.claude/rules/` only points Claude Code at them.
