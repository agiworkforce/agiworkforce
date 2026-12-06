---
id: "DOC-70-qa-frontend-audit-office-skills-reference"
type: "qa"
title: "Office file skills: reference and design for AGI Workforce"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
---
# Office file skills: reference and design for AGI Workforce

Status: Draft for owner review. Nothing here is built yet.
Date: 2026-11-27

## 1. What we have today

The web chat already has a skill system (`packages/tools/skills`, `skill-catalog-service.ts`, `skill-offer.ts`), and it already ships four product skills for files:
`document-creation`, `presentation-creation`, `spreadsheet-creation` and `pdf-creation` (`.agents/skills/*`, audience `product` in `skills-lock.json`).

Each of these is about 20 lines. Each one says to plan an outline, call `create_office_file` and summarise the result. All four drive one fixed tool, and that tool sets the ceiling:

| Format | What `create_office_file` can make | What it cannot make |
|---|---|---|
| docx | Markdown-like content: `#` headings, `-` bullets, pipe tables. Edits are find/replace in runs. | Images, page setup, headers/footers, numbered lists, TOC, footnotes, tracked changes, comments, styles. |
| pptx | Up to 40 slides of title + 1–12 bullets + notes. | Layouts, colour, images, charts, tables, shapes, themes, templates. Every deck looks the same. |
| xlsx | Named sheets of rows, real formulas, one bar/line/pie chart per sheet, cell edits. | Number formats, column widths, styles, freeze panes, recalculation check, conditional formats. |
| pdf | Latin-script text with headings and bullets (jsPDF). | Tables, images, non-Latin scripts, forms, merge/split, fill or read an existing PDF. |

`verify_render` exists (LibreOffice → PDF → page previews), but it is a receipt check, not a loop where the model looks at pages and fixes them.

The E2B sandbox already has `execute_code`, `write_file` and LibreOffice (`OFFICE_RENDERING_NOTE` in `apps/web/lib/e2b/execution-tools.ts`), so the code-first approach the leaders use is available to us.

## 2. How the others do it

### Anthropic (Claude): `anthropics/skills`, Apache 2.0

Claude's approach is **code-first in a sandbox, then render the result and look at it**. Each skill is a long SKILL.md with scripts beside it.

- **docx** (~100 lines, plus `scripts/office/*`). Creates new files with docx-js (JavaScript) and lists its pitfalls:
  - set the page size explicitly;
  - tables need widths on both the table and the cells;
  - shading uses CLEAR;
  - bullets come from numbering configs, never typed glyphs;
  - built-in heading styles make a working TOC.

  It edits by unpacking the XML, merging runs, editing `document.xml`, then repacking and validating. Scripts handle tracked changes, comments and accepting changes. Two further rules:
  - to fit a page limit, cut words rather than shrink the type;
  - to verify, run soffice → PDF → pdftoppm → look at every page.
- **pptx** (~270 lines). New decks use pptxgenjs, with pitfalls listed:
  - colours are hex without `#`;
  - use a fresh options object for each call;
  - use native charts.

  Structured decks go theme → scheme colours → slide masters → placeholders. Template editing uses thumbnail.py, add_slide.py and clean.py. A design section covers palettes, one visual motif, layout variety, safe fonts, size and spacing rules, and an "avoid" list: no accent stripes under titles, no beige, no text-only slides.

  **Required QA** has three passes:
  - content: grep the text for leftover placeholders;
  - file: run validate.py;
  - visual: render every slide at 150 dpi, inspect each one against a checklist (overflow, overlap, contrast, alignment), fix and re-render.
- **xlsx** (~100 lines, plus `recalc.py`). Hard requirements:
  - zero formula errors;
  - use formulas, not hard-coded results;
  - write assumptions down;
  - follow the spec literally.

  It runs `recalc.py` through LibreOffice every time and reads its JSON report of errors and uncomputed cells. It uses only functions Excel 2007 supports, `_xlfn.` for a few newer ones, and never XLOOKUP, FILTER or dynamic arrays. It lists openpyxl pitfalls: `data_only` destroys formulas, merged cells, keep_vba. Financial models follow colour conventions (blue inputs, black formulas, green links) and standard number formats.
- **pdf** (~310 lines, FORMS.md, REFERENCE.md, 8 scripts).
  - Libraries: pypdf (merge, split, rotate, encrypt), pdfplumber (text and tables), reportlab (create), poppler/qpdf CLIs, OCR via pytesseract.
  - Never use Unicode sub/superscripts in reportlab, because they render as black boxes; use `<sub>`/`<super>` instead.
  - FORMS.md is a strict procedure:
    1. check for fillable fields;
    2. if there are some, extract the field info to JSON, render the pages, write the values JSON and fill with validation;
    3. if there are none, extract the label and line structure, place text annotations by coordinates (visual estimate as a fallback), then check with validation images.
  - REFERENCE.md covers pypdfium2, pdf-lib and pdfjs-dist.

### OpenAI (ChatGPT/Codex): `openai/skills` (deprecated June 2026), Apache 2.0

The curated `doc`, `spreadsheet` and `slides` skills were removed from the repo (commits 228962a, fdf90d6). I recovered them from history. Only `pdf` remains. The repo now points to `openai/plugins`, which has **no general office skills** (only Google Docs/Sheets/Slides connectors, an HTML-to-PDF report skill, and pptxgenjs advice inside a data-viz plugin).

The removed skills used the same pattern as Claude's, with heavier tooling:
- **doc**: python-docx; render loop docx → pdf → png with `render_docx.py`; re-render and check before delivery.
- **spreadsheet**: openpyxl + pandas; recalc and visual review; no dynamic arrays; formatting rules; finance/IB layout conventions.
- **slides**: PptxGenJS plus a bundled helpers library, which is the main thing Claude lacks:
  - `autoFontSize` / `calcTextBox` measure text with real font metrics, so text fits its box;
  - image crop/contain sizing;
  - code-to-runs syntax highlighting;
  - LaTeX → SVG;
  - SVG embedding;
  - `warnIfSlideHasOverlaps` and `warnIfSlideElementsOutOfBounds`;
  - align and distribute helpers.

  Scripts: `render_slides.py`, `slides_test.py` (renders with a border and fails if content leaks out), `create_montage.py` (contact sheet), `detect_font.py` (missing vs substituted fonts). It delivers both the .pptx and the .js source.
- **pdf** (current): reportlab / pdfplumber / pypdf; render with pdftoppm and inspect; ASCII hyphens only; zero visual defects before delivery.
- **report-to-pdf** (plugins): HTML is the source of truth, Chrome headless prints it to PDF, then verify with pdfinfo/pdftotext/pdftoppm. It explicitly says not to hand-draw a PDF when an HTML source exists.

### ChatGPT in-product skills (asked in chat, 2026-11-26, Extra High, no web search)

ChatGPT would not show the text ("private operational instructions") but described its four current skills. **One skill per format, chosen by the requested output format:**

| Skill | Format | Libraries it named |
|---|---|---|
| `docx` | .docx | python-docx, raw OOXML |
| `slides` | .pptx | PptxGenJS, an internal `artifact_tool` |
| `spreadsheets` | .xlsx | internal `artifact_tool` |
| `pdfs` | .pdf | ReportLab, PDFium, Poppler, pdf-lib, PDF.js |

What it described:
- **docx**: about 25 task guides (accessibility, fields, forms, privacy, templates, comparison), 4 OOXML guides and 2 troubleshooting guides. It renders every page, inspects it, fixes and re-renders.
- **slides**: a short main skill, with per-area API references (presentation, slide, auto-layout, charts, tables, shapes, images, rich text, theme, master, notes, inspect).
- **spreadsheets**: an API quick-start and a financial-modelling guide. It requires formulas over hard-coded values, inputs that formulas reference, a check for #REF!/#DIV/0!/#VALUE!/#NAME?/#N/A, and sources recorded in the workbook.
- **pdfs**: about 15 reference areas, including forms, OCR, true redaction, renderer parity and preflight. It also picks the authoring path: Word for text-heavy, PowerPoint for visual layouts, ReportLab for programmatic.

The pattern is the same as Claude's, at a larger scale: one skill per format, thin core instructions, deep references, and render-and-inspect before delivery.

### Sarvam AI: `sarvamai/skills`, Apache 2.0

There are no file-creation skills in the public repo. The relevant ones are API-client skills:
- `doc-ai`: Sarvam Vision parse/extract/classify/split for PDFs and images, 23 languages;
- `translate/document`: whole-file translation of PDF/DOCX/XLSX/PPTX/HTML into Indian languages, preserving layout.

Sarvam's Cowork product lists `Sarvam-Presentation-Skill`, `slide-catalog`, `design-guide` and `sarvam-html-skill`, but their contents are not public. The names suggest a slide-catalogue plus design-guide approach (pick from vetted layouts) rather than free-form drawing.

### Community

- `tfriedel/claude-office-skills`: an early copy of Anthropic's skills (with the older HTML→PPTX `html2pptx` path); its author now points to the official repo.
- Skill directories (skills.sh, skillsmp) hold many presentation *design-advice* skills (narrative frameworks, slide-type libraries). They are useful only as content guidance and add no file tooling.

## 3. What the leaders share (the parity bar)

1. **Code in a sandbox, not a fixed schema.** The model writes docx-js / pptxgenjs / openpyxl / reportlab code, so anything the library supports is reachable.
2. **Render and look.** Convert to PDF and PNG, view every page or slide, fix, re-render. This is the single biggest quality lever.
3. **Machine checks.** OOXML validation, formula recalculation with an error report, overflow/overlap detection, placeholder grep.
4. **Library gotcha lists.** Short, specific "this breaks, do this instead" rules learned from failures.
5. **Design rules for decks.** Palette, motif, varied layouts, font and size floors, an avoid list.
6. **Editing existing files** keeps everything untouched (XML-level edits, tracked changes, form filling).
7. **Progressive disclosure.** A short SKILL.md with reference files and scripts loaded only when needed.

## 4. Proposed design for AGI Workforce

Keep `create_office_file` as the **fast path**: no sandbox needed, cheap, and fine for a memo, a plain table or a CSV. Add a **sandbox path** for anything richer, chosen by the skill.

### 4.0 One skill per format, loaded when the turn starts (built 2026-11-26)

Each skill declares the formats it builds in its frontmatter:

| Skill | `formats` |
|---|---|
| `document-creation` | `[docx]` |
| `presentation-creation` | `[pptx]` |
| `spreadsheet-creation` | `[xlsx, csv]` |
| `pdf-creation` | `[pdf]` |

On a turn that creates a file (`office_creation`), the chat route works out the format. It uses the format the client set first, then the names in the prompt: deck, slides, PowerPoint, Word doc, Excel, spreadsheet, CSV, PDF, or the extension. It then puts that skill's full instructions into the turn before the model's first call. There is no `skill` tool round trip and no reliance on keyword relevance.

Selection rules:
- If two skills declare the same format, the person's own skill beats a plugin's, which beats the built-in one.
- At most two skills auto-load per turn.
- Other skills are still listed lazily as before.

Code:
- `packages/tools/skills`: `metadata.formats` and `formatAutoLoadedSkill`;
- `apps/web/.../skill-offer.ts`: `officeFormatsForTurn` and `selectAutoLoadedFormatSkills`;
- `applyImplicitManagedSkillOffer`.

The names were kept because plugin packs in the database reference them (`0161_presentations_pack.sql`, the writing and data packs). Renaming to `docx`/`pptx`/`xlsx`/`pdf` would need a data migration.

### 4.1 Skills (replace the four 20-line skills; same names so the catalog and tests stay stable)

| Skill | Fast path (`create_office_file`) | Sandbox path (`execute_code`) | Checks |
|---|---|---|---|
| `document-creation` | Plain memo/letter, headings, bullets, simple tables | docx-js for page setup, images, numbered lists, TOC, headers/footers, footnotes; XML edit for tracked changes and comments | `validate_ooxml`, render → view pages |
| `presentation-creation` | Text-only outline decks | pptxgenjs + our helpers (text fitting, image sizing, charts, tables), theme/master per deck, design rules | overflow/overlap check, placeholder grep, render → montage → view every slide |
| `spreadsheet-creation` | Simple tables, ≤1 chart per sheet | openpyxl: formats, widths, freeze panes, conditional formats, multiple charts, financial conventions | `recalc` (zero errors, no uncomputed cells), render → view |
| `pdf-creation` | Short Latin-script text | HTML → Chromium print (preferred: tables, images, any script) or reportlab; pypdf/pdfplumber for merge, split, extract; form fill procedure | pdfinfo, pdftotext, render → view |

Each SKILL.md stays short (about 80–150 lines): when to use which path, the gotcha list, the QA loop and the honesty rules we already have (no invented figures, logos or signatures). Detail goes in `references/` and `scripts/` inside the skill folder, which the loader already serves (`listManagedSkillFiles`).

### 4.2 Sandbox template additions

We need these in the E2B template:
- Node `docx`, `pptxgenjs`, `sharp`;
- Python `openpyxl`, `python-docx`, `python-pptx`, `pypdf`, `pdfplumber`, `reportlab`, `pypdfium2`;
- `poppler-utils`, `qpdf`;
- headless Chromium (for HTML → PDF);
- Noto fonts, including Devanagari, CJK and Arabic, so non-Latin text renders.

LibreOffice is already there. **Building the template on the owner's E2B account is an outward action and needs your yes.**

### 4.3 Scripts we write ourselves (no copying)

`render_pages` (any office file → PNGs + montage), `validate_ooxml`, `recalc_xlsx` (LibreOffice headless recalculation → JSON report), `check_slide_bounds` (overflow and overlap from the .pptx geometry), `pdf_form_fields` / `fill_pdf_form`.

The Anthropic and OpenAI skills are Apache 2.0. We may adapt them if we keep their LICENSE and NOTICE text and mark changed files. I'd still write our own text and scripts, informed by them, so the voice matches our prompts and we own the maintenance.

### 4.4 The "look at it" step

The model must see the rendered pages. The sandbox returns PNGs, and the tool loop needs to pass them back to the model as images on vision-capable models. On models without vision, the skill falls back to the machine checks only and says so in the reply.

### 4.5 Evals

Add rows to `tools/evals` for each format:
- a 10-slide deck with a chart and an image (no overflow, no placeholder, varied layouts);
- a budget model (zero formula errors, formulas not values, number formats);
- a 3-page report with a table and a Hindi paragraph as PDF;
- filling a fillable PDF form;
- a tracked-change edit of an attached .docx.

Score with the machine checks plus a rendered-page rubric.

### 4.6 Order of work

1. Sandbox template (needs your yes).
2. Scripts and tests.
3. Rewrite the four skills.
4. Image-return in the tool loop.
5. Evals and an A/B against the fast path.
6. Verify in the running app with real downloads opened in LibreOffice.

## Sources

- github.com/anthropics/skills: `skills/docx`, `pptx`, `xlsx`, `pdf` (Apache 2.0)
- github.com/openai/skills: `skills/.curated/pdf`; `doc`, `spreadsheet`, `slides` from history at 228962a^ and fdf90d6^ (Apache 2.0, repo deprecated)
- github.com/openai/plugins: `data-analytics/.../report-to-pdf`, `build-web-data-visualization/.../reports-pdfs-and-slide-automation`
- github.com/sarvamai/skills: `doc-ai`, `translate/document` (Apache 2.0); docs.sarvam.ai Cowork skills page (names only)
- github.com/tfriedel/claude-office-skills
- This repo: `.agents/skills/{document,presentation,spreadsheet,pdf}-creation`, `apps/web/lib/services/managed-office-file-service.ts`, `apps/web/lib/e2b/execution-tools.ts`
