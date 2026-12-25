---
id: "PLAN-cli-032"
type: "test-plan"
title: "CLI · 32. Design workspace"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "cli"
area: "32"
---
# CLI · 32. Design workspace

1 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/cli/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S32.31 Export to HTML.

- **Expected:** The user can export the design as a standalone HTML file.
- **Code:** done. Evidence present: apps/cli/src/lib.rs:1371; apps/cli/src/cloud/artifacts.rs:238; apps/cli/src/lib.rs:3958
- **Where to find it:** agi artifacts list, then agi artifacts show <id> --out <path> (labels found in the code)
- **Needs:** a signed-in account that has an html artifact
