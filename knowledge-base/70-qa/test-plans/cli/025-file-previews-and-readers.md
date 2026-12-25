---
id: "PLAN-cli-025"
type: "test-plan"
title: "CLI · 25. File previews and readers"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "cli"
area: "25"
---
# CLI · 25. File previews and readers

5 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/cli/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S25.02 Text-file reader.

- **Expected:** Plain-text files open in a readable in-product view.
- **Code:** done. Evidence present: apps/cli/src/cloud/library.rs:99; apps/cli/src/lib.rs:7318
- **Where to find it:** Terminal: agi library show <id> (get the id from agi library) (labels found in the code)
- **Needs:** a signed-in account with a plain text file in the Library, and a terminal

## S25.03 Markdown reader.

- **Expected:** Markdown files render formatted in the product.
- **Code:** done. Evidence moved: apps/cli/src/cloud/library.rs:40; apps/cli/src/tui/markdown_renderer.rs:107 (quoted code not found in the file now)
- **Where to find it:** Terminal: agi library show <id> (get the id from agi library), for a .md item (labels found in the code)
- **Needs:** a signed-in account with a Markdown file in the Library, and a terminal

## S25.04 Source-code reader.

- **Expected:** Source-code files open with syntax-aware display.
- **Code:** done. Evidence moved: apps/cli/src/cloud/library.rs:40; apps/cli/src/tui/markdown_renderer.rs:107 (quoted code not found in the file now)
- **Where to find it:** Terminal: agi library show <id> (get the id from agi library), for a source-code item such as .rs or .py (labels found in the code)
- **Needs:** a signed-in account with a source-code file in the Library, and a terminal

## S25.26 Download original.

- **Expected:** Users can download the original file.
- **Code:** done. Evidence present: apps/cli/src/cloud/library.rs:103; apps/cli/src/cloud/client.rs:999
- **Where to find it:** Terminal: agi library download <id> (optional --out <folder>; get the id from agi library) (labels found in the code)
- **Needs:** a signed-in account with an item in the Library, and a writable folder

## S25.29 Open in native application.

- **Expected:** Users can open a file in its native application.
- **Code:** done. Evidence present: apps/cli/src/lib.rs:3959
- **Where to find it:** Terminal: agi artifacts show <id> --out <folder> --open (get the id from agi artifacts list) (labels found in the code)
- **Needs:** a signed-in account with an artifact, and a Mac
