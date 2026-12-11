# Document skill runtime

Status: Current
Owner: Repository maintainers
Last updated: 2026-11-27

What a web chat turn gives a product skill that builds files (`document-creation`,
`presentation-creation`, `spreadsheet-creation`, `pdf-creation`), and what such a
skill must do with it. The code is the authority: `skill-offer.ts`,
`apps/web/lib/e2b/skill-staging.ts`, `apps/web/lib/e2b/skill-preflight.ts`,
`apps/web/lib/e2b/page-render.ts`.

## The contract

1. **Discovery.** Every tool-capable web turn lists every skill in one index line:
   `- <name>: <first sentence of description>`, cut at 140 characters. Write that
   sentence as the request it serves ("Create a Word document when the person asks
   for…"). The model loads the skill with the skill tool; nothing matches keywords.
2. **Working directory.** `/home/user`. A file saved there (outside dot folders) is
   attached to the reply as a file card when the turn ends and opens in the panel.
   Do not re-create it with `create_office_file`; name it in the reply. Revise in
   place: every fix overwrites the same file name, because each distinct name in
   `/home/user` becomes its own card. Drafts and variants live in `.work/<skill>/`.
3. **Skill folder.** On load, the files beside `SKILL.md` are copied read-only to
   `/home/user/.skills/<skill-name>/`, once per turn. Refer to that exact path. Run
   scripts as `python3 <path>` or `node <path>`; no file is executable.
4. **Copy limits.** At most 100 files and 4 MB per folder, 512 KB per file; a larger
   folder is not copied at all. Hidden files, key and credential files, and any file
   whose text holds a secret are left out. Symlinks are never followed.
5. **Render and look.** `render_pages(path, first_page?, last_page?)` converts a
   workspace file with LibreOffice to PDF, then to PNG pages (longest side 1200 px),
   and puts the pages in front of the model as images right after the tool result.
   `path` is relative to `/home/user` (`Report.docx`, or a draft at
   `.work/<skill>/draft.docx`); files under `/tmp` cannot be rendered. Never show
   page images from `execute_code` (a displayed PNG becomes a chart in the reply).
6. **Render limits.** 6 pages a call, 18 a turn, 800 KB an image, 90 s a conversion.
   Only the latest round keeps its images. On a model without vision the tool
   returns text only and says so; the skill then relies on its machine checks and
   tells the person the layout was not looked at.
7. **Workbooks.** The harness does not recalculate. `spreadsheet-creation` ships its
   own `.agents/skills/spreadsheet-creation/scripts/recalc.py`: recalculate in LibreOffice headless, save, reopen with
   formula values, and print one JSON line
   `{"errors":[{"sheet","cell","value"}],"formulas":n}`. Deliver only at zero errors.
8. **Two paths.** `create_office_file` stays the fast path for plain files. Take the
   sandbox path only when the turn offers `execute_code` and `render_pages`; if it
   does not, use the fast path and do not mention the sandbox. When both are offered
   with the skill tool, `create_office_file` is not shown to the model; it stays
   granted, so `requires.tools` is met, and a call to it is refused. The harness
   shows it again from the next step when the preflight reports something missing or
   the sandbox cannot start. After any run that saves a .docx, .pptx, .xlsx or .pdf
   in `/home/user` it tells the model to call `render_pages` on it before answering.
   Every `execute_code` call carries `description`, a short phrase shown as the step.
9. **Preflight.** Each skill ships `.agents/skills/<skill>/scripts/preflight.py`, which prints `READY ...` or
   `MISSING ...` (a tool or an import), then the signatures of the kit the build
   calls, and writes nothing. When a bundled skill that declares `formats:` loads on
   a turn with the sandbox, the harness copies its folder, runs that script through
   the `execute_code` path (the same cutover and account checks, in the turn's one
   metered sandbox) and appends the output to the load result as
   `<skill_preflight>`, so the model's first code cell builds the file. Without that
   block, as when the body was put in the prompt, the build checks its tools itself.
10. **Frontmatter.** Keep `formats:` and `requires.tools: [create_office_file]`, so
    the skill loads only on turns that create files. Fallback: on a model that does
    not chain tool calls the body is put in the prompt before the first call, and a
    later load of it returns a short "already loaded" reply.

11. **Delivery previews.** When the turn ends, each delivered .pdf, .docx or .pptx
    (three files a turn at most) gets page previews for the file panel: the pages
    `render_pages` already rendered for the model are reused when they cover every
    page of the exact bytes delivered, otherwise the harness renders the file once
    (25 s conversion, 40 s a turn). Pages are scaled to 1400 px, stored as WebP in
    one object beside the file (`<file key>.pages`, at most 30 pages, 400 KB a page,
    8 MB a file) and listed in the file's `pagePreviews` metadata. Deleting the file
    deletes them; their bytes count with the file. A render that fails or runs out of
    time delivers the file without previews. The panel reads them through
    `/api/files/{id}/pages`. Limits: `lib/server/page-preview-limits.ts`.

## What the sandbox template has

From `apps/web/scripts/build-e2b-office-template.mjs` (the live template in
`AGI_E2B_CHAT_TEMPLATE` was not inspected; the preflight in rule 9 covers drift):
the code-interpreter base image, `libreoffice-writer`, `libreoffice-calc`,
`libreoffice-impress`, `poppler-utils` (`pdftoppm`, `pdfinfo`), and the DejaVu,
Liberation and Noto core fonts. Anything else a skill needs is a template change
the owner approves first.
