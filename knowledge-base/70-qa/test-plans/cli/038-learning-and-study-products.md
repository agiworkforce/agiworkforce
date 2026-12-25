---
id: "PLAN-cli-038"
type: "test-plan"
title: "CLI · 38. Learning and study products"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "cli"
area: "38"
---
# CLI · 38. Learning and study products

1 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/cli/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S38.01 Study-mode entry.

- **Expected:** A Study entry point starts a tutoring session that changes how the model teaches.
- **Code:** done. Evidence present: apps/cli/src/output_styles.rs:55
- **Where to find it:** Type /output-style in the CLI, then /output-style study (labels found in the code)
- **Needs:** A configured model provider so the CLI can answer the question
