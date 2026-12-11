---
id: "DOC-70-qa-defects-root-causes-xlsx"
type: "root-cause"
title: "XLSX: an Excel file with a formula cannot be created"
last_reviewed: "2026-12-09"
revision: "67a88ff4ad"
---
# XLSX: an Excel file with a formula cannot be created

Status on 2026-12-09: cause 1 and the delivery path are fixed in code on branch `fix/prod-qa-1209` (tested, not yet seen working in a running app or in production). Causes 2 and 3 are partly open, and two related gaps remain (section 4). Paths are under `apps/web/` unless noted; code is named by function or constant, not line number, because the lines move.

## 1. What the person saw / what they should see

Seen (testers, basic W-9, Free and Ultra, 2026-11-24; production, Enterprise test account, 2026-12-09):

- Word and PowerPoint files arrive. The Excel file does not. The chat says "The tool failed" and repeats the tool's error, "Workbook recalculation failed or is unavailable in the current execution environment."
- The 2026-12-09 production prompt was "Create an Excel workbook named QA-1209-fruit with a table of apple 1.20, banana 0.50 and cherry 3.00, and a total row that uses a SUM formula." It ended "Agent activity failed · The tool failed" with no file.
- A follow-up with no create verb ("Please try the Excel spreadsheet (.xlsx) again") got "the spreadsheet file-generation tool isn't available".
- To get any file, the model dropped the formula and typed the total as a number.

Should see: ask for an Excel budget with a Total row and get a download card for an .xlsx in one normal turn. Opened, Total shows the right number and is a live `=SUM(...)`. The card shows in the chat and the Library and after reload. No "tool failed". A formula the server cannot calculate is still delivered as a formula, and the spreadsheet program calculates it on open.

## 2. Causes

1. **Any .xlsx with a formula failed (product defect, fixed 2026-12-09).** The builder already wrote each simple formula with its cached value (`managed-workbook-cells.ts` `writtenCells`) and set `fullCalcOnLoad` (`managed-workbook-builder.ts`). The xlsx branch of `generateManagedOfficeFile` still sent every workbook containing `<f` to LibreOffice in the E2B sandbox and turned any failure there into a tool failure, discarding the file it had built. With no executor it threw "Workbook formulas require an available recalculation environment"; with an executor whose command returned non-ok it threw the message the person saw. Reproduced with the production prompt's sheet against the old code and a failing executor (`managed-office-workbook-delivery.test.ts`).
2. **Why LibreOffice fails in production is unknown.** Production recalculation was not observed. The error string shows only that a sandbox started, the file was staged, and the recalculation command returned non-ok. A missing LibreOffice in the sandbox image, an Office crash and the 60 second command time-out look the same, because the old code dropped stderr. Whether production sets `AGI_E2B_CHAT_TEMPLATE` (the Office template built by `apps/web/scripts/build-e2b-office-template.mjs`) was not checked. A failed command now logs its exit code and the last line of stderr (`lastStderrLine` in `managed-office-preservation.ts`), so the next production failure names the cause. Since the fix, simple formulas no longer depend on it.
3. **The file tool was missing on some follow-ups (partly open).** The server adds `create_office_file` when the message pairs a create verb with an Office noun (`RE_OFFICE_CREATION_ACTION` and `RE_OFFICE_CREATION_ARTIFACT` in `request-processor.ts`). The verb list is now wider than on 2026-11-24 and includes "give", so "Give me the download link" for an Excel file matches. "Try ... again" still has no listed verb. The sticky "thread already did Office work" offer designed earlier was not built. Not re-checked in a running app.
4. **Typed Total instead of a formula (tester behavior, not a defect).** It followed from cause 1 and should disappear with it.

## 3. What changed on 2026-12-09

Code, all in the web server:

- New workbooks: the formula contract (no external links, only allowlisted functions) runs first and still refuses on failure (`RECALCULABLE_FUNCTIONS` and `assertManagedWorkbookFormulas` in `managed-office-preservation.ts`; the xlsx case of `generateManagedOfficeFile`). If every formula has a cached value, no sandbox is used (`recalculation: 'calculated'`). Otherwise LibreOffice is tried; if no sandbox is available, it cannot start, or its command, output or cleanup fails (`ManagedWorkbookRecalculationUnavailableError` in `managed-office-preservation.ts`), the built file is delivered with those formulas intact (`recalculation: 'on_open'`), and the tool result carries a plain `notice` naming the cells (`calculatesOnOpenNotice` and `recalculateIfAvailable` in `managed-office-file-service.ts`; the `notice` field of the tool result in `app/api/llm/v1/chat/completions/lib/tool-loop.ts`). Verification allows a formula without a cached value only on that path (`verifyManagedOfficePackage` in `managed-office-preservation.ts`). A formula the server proves calculates to an error, such as a division by zero, is refused before any sandbox decision (`formulaErrorCells` in `managed-workbook-cells.ts`). An error value from an engine that ran, on a cell the server could not compute (for example `=ROUND((B2-A2)/A2,2)` with A2 = 0), is treated like a missing sandbox: the built file is delivered for calculation on open, so the same request never splits on sandbox health (`ManagedWorkbookFormulaErrorVerdict` in `managed-office-preservation.ts`; `recalculateIfAvailable` in `managed-office-file-service.ts`). A dropped formula or an abort still fails, also when cleanup failed (the end of `recalculateManagedWorkbook` in `managed-office-preservation.ts`).
- The server's formula evaluator is bounded: one budget of 1,000,000 cell reads per workbook, ranges read only written cells, chains stop after 24 formula cells and nesting after 16 levels, and MIN and MAX loop instead of spreading arguments (`MAX_WORKBOOK_CELL_VISITS`, `MAX_FORMULA_CHAIN`, `MAX_EXPRESSION_NESTING`, `extreme` and `forEachWritten` in `managed-workbook-cells.ts`; `workbookEvaluationBudget` in `managed-workbook-builder.ts`). Before this, `=SUM(A1:XFD1048576)` exhausted the server's memory and a deep chain or a MAX over 200,000 cells threw. A formula past a limit gets no cached value and is calculated on open.
- References outside the grid (`=ZZZ1+5`, `=XFE1+5`, `=A0+5`) get no cached value (`cellRange` in `managed-workbook-cells.ts`).
- CSV is written through the shared `toCsv` in `@agiworkforce/unified-chat/tabular` (`generateCsv` in `managed-office-file-service.ts`), the one owner of the formula rule. Text starting with `=`, `+`, `-`, `@`, a tab or a carriage return is written behind a single quote, also when another spreadsheet program's separator would split it into a formula. A signed number stays a number except in a row's first column, where it is written as text (`'-5`). Lines end in LF.

The earlier "Change" design on this page (a new calculator file, formula text written as plain text, a sticky tool offer) is superseded: the calculator already lived in `managed-workbook-cells.ts`, formulas are kept as formulas instead of being turned into text, and the sticky offer was not built.

Tests: `lib/services/managed-office-workbook-delivery.test.ts`, `lib/services/managed-workbook-cells.limits.test.ts`, `app/api/llm/v1/chat/completions/lib/tool-loop.office-workbook.test.ts`, and updated cases in `lib/services/managed-office-file-service.test.ts`. macOS Quick Look opened the generated QA-1209-fruit.xlsx and showed Total 4.70.

## 4. Still open

- **Editing a workbook that has formulas, or any `verify_render` request, fails with no file when LibreOffice is unavailable** (the edited-workbook and `verify_render` branches of `generateManagedOfficeFile`; `recalculateManagedWorkbook` and `renderManagedOfficeFile` in `managed-office-preservation.ts`). This holds for an attached workbook and equally for one the assistant made earlier in the chat, even though that earlier file was delivered without a sandbox (`recalculation: 'calculated'`): once a workbook is the source of an edit, it is written only after recalculation, because an edit keeps the old cached values, which the change may make stale. With no sandbox the tool answers that the formulas could not be recalculated here and writes no file.
- **Formulas outside the allowlist are refused instead of delivered for calculation on open.** A function that stays inside the workbook but is not on `RECALCULABLE_FUNCTIONS` (for example VLOOKUP) fails the whole file (`RECALCULABLE_FUNCTIONS` in `managed-office-preservation.ts`).
- Cause 3: a follow-up without a listed verb gets no file tool.
- Not seen working: no local app run, no E2B run and no production run since the fix.

## 5. Person-style check (rebuilt local app, seeded accounts)

1. New chat, send the 2026-12-09 prompt above. A QA-1209-fruit.xlsx card appears; opened, Total reads 4.70 and the cell is `=SUM(B2:B4)`. The in-app preview shows 4.70. After reload the card is still there and in the Library.
2. With `AGI_E2B_EXECUTION` unset, ask for a sheet with a MEDIAN column: the file arrives, the reply says calmly that those cells calculate when the file is opened, and no "tool failed" appears.
3. Ask for a sheet that uses VLOOKUP: today the tool refuses (section 4).
