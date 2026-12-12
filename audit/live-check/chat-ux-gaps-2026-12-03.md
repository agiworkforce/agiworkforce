# Chat UX gaps against ChatGPT, Claude and Gemini

Status: Waves 1 and 2 fixed and seen working on a local build (UX-02 held back); the items under Open remain
Owner: Web chat + shared rendering maintainers
Last verified: 2026-12-12 (code read against origin/main 241fadb64b; the running product was not rechecked)
Purpose: The open items from the 2026-12-03 responsive UX study of the chat product at 320 to 1920 px.
Retention: Delete when every item under Open is fixed or moved to its owner.

## Method

The leaders' current web apps were measured read-only (DOM probes, hit tests and screenshots; no
prompt was sent). AGI Workforce was measured on a compiled local build, signed in as a seeded
account and using Claude models, on desktop, phone and tablet viewports in both themes. Ten common
prompt types were replayed on a Claude model to compare answers. Raw captures, the leaders'
pages and the owner's private conversations stay outside the repository.

## Fixed in wave 1

Measured on the local build before and after the change, on desktop, phone and tablet viewports.

- **UX-01, Regenerate menu.** Before: on a 320x568 phone its top sat at -56 px, so "Try again" was
  off screen, and it ran 1 px past the bottom at 1024x560 and 1440x600. After: it stays 8 px inside
  the viewport at 320x568, 390x844, 1024x560 and 1440x600. The callers no longer override the menu
  primitive's available-height cap (`MessageBubble`, `ActionBar`, `ChatsAndTasksList`).
- **UX-04, Settings > General.** Before: the Video model select was 741 to 842 px in a 515 to 638 px
  pane, so the pane scrolled sideways. After: no sideways scroll at 768, 1024 and 1440 or on either
  tablet; a long value ends in an ellipsis.
- **UX-05, Settings > Account sessions.** Before: Log out and Revoke sat 50 to 175 px past the dialog
  edge at every width. After: inside the dialog at 768, 1024, 1440 and on both tablets. The detail
  columns follow the table's own width (a container query), and the action cell stays pinned at the
  inline end.
- **UX-06, usage banner.** Before: 12 px and cut mid-phrase at 320 and 390. After: one line at the
  14 px body-small size, leading with the share ("81% used this week"), whole at 390, 600 and wider in
  both themes; at 320 the number stays visible and the full text shows on hover. Plan usage stays a
  percentage; the Free headlines are unchanged (UX-28).
- **UX-11, scroll cues.** Code and display math that scroll sideways now show an edge cue on the
  overflowing side only, in both themes, on the page and inside user messages.
- **UX-21, code blocks.** Before: a nested `<pre>` and two vertical scrollers. After: one `<pre>` and
  one vertical scroller at every width, with the header and Copy kept in view.
- **UX-20, code size.** Not reproduced: code was already 13 px at 320 and 360; the 12 px reading came
  from the nested wrapper of UX-21. The unused 375 px rule was removed.

## Fixed in wave 2

- **UX-08, length-cut answers.** Before: an answer stopped at the output-token ceiling ended with no
  notice, and its last line could show a raw "\*\*". After, seen on the local build: a real 8,192-token
  design brief ends with one line, "Length limit reached.", whose action is Continue, inside the
  message column at 1440 and on one line at 320 with a 44 px target; Continue appended to the same
  message and the notice went away when it finished. The shared list the Tauri build uses shows the
  same line, and mobile shows it above Continue generating (unit-tested). A length-cut answer closes
  the markup left open in its last block only, so a stray "\*\*" earlier is not paired with the end and
  a cut inside a code fence stays code; a stopped answer uses the same repair (unit-tested on the
  stored "\*\*Notification" ending). The ceiling itself stays an owner decision.

- **UX-03, side panels.** Before: with the artifact or Sources panel open at 700 to 1023 px the reading
  column was 288 to 332 px and the model name read "Claude…". After, seen on the local build: a panel
  docks only when the chat keeps a 400 px column plus its gutters, measured as if the sidebar were at
  the rail. At 1024 an expanded sidebar folds to the 52 px rail while the panel is open (column 540, the
  full model name shows) and comes back when it closes; the saved sidebar choice is never written, and a
  sidebar the person collapsed stays collapsed through a reload. Pressing the sidebar toggle while a
  panel holds it gives the sidebar back and narrows the panel to keep 400. 1152 and 1280 keep the
  sidebar (460 and 588); 768 and both tablets dock at 284 with a 400 column; 700 overlays with a scrim;
  320 opens a full-screen sheet; no sideways scroll anywhere. Sources now uses the same room rule as
  the artifact panel. At 768 the 400 column still cuts "Claude Haiku 5.5" by about 7 px.

## Open

Defects with a known-flaws row are listed there and only named here.

| ID    | Priority | Gap                                                                                                                                                                                                                             | Where                                                                                                         | Change                                                                                                                                                                                                                                                                      |
| ----- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| UX-02 | P0       | Citation chips can open a different source than the one cited; markers past the stored list show as plain "[n]". `WEB-CITATION-CHIP-SOURCE-01`.                                                                                 | `openai-wire-compat.ts`, `assistant-turn-sources.ts`, `message-sources.ts`                                    | Resolve each marker from the provider's cited spans, numbering only as fallback; see "UX-02 trial" below. The held-back branch `wip/ux02-citation-numbering` was not found in this repository on 2026-12-12, so treat the work as unstarted; the trial below is the record. |
| UX-07 | P1       | A failed upload is reported only after Send. `WEB-UPLOAD-FAILURE-AFTER-SEND-01`.                                                                                                                                                | `ChatComposerNew.tsx`, `AttachmentPreview.tsx`                                                                | Upload on attach, show the failure on the chip with Retry, keep Send disabled while a chip failed, restore the whole draft on a failed send.                                                                                                                                |
| UX-09 | P2       | Short windows keep 269 to 331 px of transcript with the usage banner showing; Claude keeps 431 to 471.                                                                                                                          | `UsageWarningBanner.tsx`, `ComposerNoticeBar.tsx`, `ChatComposerNew.tsx`                                      | Under 640 px of height: banner joins the composer top as one line, the mistakes notice moves to the footer row, an empty composer shares one row with its controls.                                                                                                         |
| UX-10 | P2       | Wide tables and Mermaid scroll at 1440 although the main area has room.                                                                                                                                                         | `MarkdownTable.tsx`, `chat.css`                                                                               | From a 900 px transcript, let tables and diagrams extend into the inline-end gutter with the first column on the prose edge. Conflicts with the design skill's single column; ChatGPT and Gemini break out.                                                                 |
| UX-12 | P2       | Touch tablets get 36 px composer buttons; footer row and memory Pin/Delete are under target.                                                                                                                                    | `touchHitArea.ts`, `ChatComposerNew.tsx`, `MemoryEditor.tsx`                                                  | Apply the touch inset on every coarse pointer, not only below `md`; 44 px rows on touch.                                                                                                                                                                                    |
| UX-13 | P2       | A stopped answer keeps its text but offers no Resume. `WEB-CHAT-STOPPED-ANSWER-NO-RESUME-01`.                                                                                                                                   | `ChatMessageList.tsx`                                                                                         | Resume in the stopped notice when text was kept, through the Continue path; confirm that path accepts a stopped turn first.                                                                                                                                                 |
| UX-14 | P2       | On phones Cmd/Ctrl+K opens a small centred palette with a 14 px input and title-only results.                                                                                                                                   | `CommandPaletteProvider.tsx`, `CommandPalette.tsx`                                                            | Full-screen sheet below 768 px, 16 px input, the same full-text search with snippets as desktop.                                                                                                                                                                            |
| UX-15 | P2       | The Regenerate model list stays an anchored dropdown on phones.                                                                                                                                                                 | `MessageBubble.tsx`, `ActionBar.tsx`                                                                          | Bottom sheet below 640 px on touch, as the model picker does.                                                                                                                                                                                                               |
| UX-16 | P2       | The settings tab strip below 768 px shows 3 to 4 of 22 sections with no overflow cue; the active tab is already scrolled into view, the start and end fades are not there (the fades in `SettingsModal.tsx` are vertical only). | `packages/ui/ui/src/settings-modal/SettingsModal.tsx`                                                         | Start and end fades from scroll position on the horizontal strip.                                                                                                                                                                                                           |
| UX-17 | P2       | Native web search stops at 3 searches per answer and the model says its "search limit ran out".                                                                                                                                 | `request-processor.ts`, `tool-loop.ts`                                                                        | Budget-exhausted message lists unverified items without naming a limit. The allowance is an owner cost decision.                                                                                                                                                            |
| UX-18 | P2       | Reasoning effort "medium" sent no thinking budget and no thinking row appears.                                                                                                                                                  | `request-processor.ts`, `ThinkingBlock.tsx`                                                                   | Trace the effort-to-thinking mapping; any effort other than Off sets the provider thinking parameter.                                                                                                                                                                       |
| UX-19 | P2       | Answers open with process preambles, end with offers and question vague terms.                                                                                                                                                  | `request-processor.ts`, `chat-system-prompt.ts`                                                               | Adaptive response budget for picked models too; next prompt version on answer-first, likeliest meaning first, no invented times; gate promotion on the replay set.                                                                                                          |
| UX-22 | P3       | Between 768 and 1023 px the sidebar follows orientation, not the remaining column (predicted from code).                                                                                                                        | `app-shell-layout.ts`                                                                                         | Persistent sidebar only when the column keeps 560 px.                                                                                                                                                                                                                       |
| UX-23 | P3       | Column gutters are 16 px at 768 px and wider.                                                                                                                                                                                   | `globals.css`                                                                                                 | 24 px gutters from a 768 px transcript; the 1440 text column becomes 720.                                                                                                                                                                                                   |
| UX-24 | P3       | Mermaid controls are 17 px on mouse; a cylinder node renders solid black. See `WEB-MERMAID-STYLES-REMOVED-01`.                                                                                                                  | `MermaidDiagram.tsx`, `chat.css`                                                                              | 24 px controls on mouse, 44 on touch; node fill rule covers `path.label-container`.                                                                                                                                                                                         |
| UX-25 | P3       | Number columns render left-aligned because the model writes `---`.                                                                                                                                                              | prompt `format_and_length`                                                                                    | Ask for `---:` on number columns; renderer fallback only if the replay still fails.                                                                                                                                                                                         |
| UX-26 | P3       | The email card shows the subject twice and the body as plain text.                                                                                                                                                              | `EmailBlock.tsx`                                                                                              | Card titled "Email"; bullets and bold rendered in read mode; Copy gives plain text.                                                                                                                                                                                         |
| UX-27 | P3       | Settings > Reflect logs a 409 on every open while Memory is off.                                                                                                                                                                | `api/reflect/route.ts`, `ReflectSection.tsx`                                                                  | Read the memory setting first, or answer the expected memory-off state without an error status.                                                                                                                                                                             |
| UX-28 | P3       | The two Free usage headlines are 241 px against 236 px of room beside Upgrade at 390, so they lose their last word at the 14 px size.                                                                                           | `usage-vocabulary.ts`                                                                                         | Shorter Free headlines, updating the extension, mobile and knowledge-base references in the same change.                                                                                                                                                                    |
| UX-29 | P2       | The Chrome extension and VS Code end a length-cut answer with no notice and no Continue.                                                                                                                                        | `apps/extension/src/features/side-panel/chat-state.ts`, `apps/extension-vscode/src/webview/render.ts`         | Read the finish reason, show the shared one-line notice and offer Continue through each surface's own send path.                                                                                                                                                            |
| UX-30 | P2       | Continue after a cut inside a table row writes the rest as prose into the cut cell (seen on the design brief's rollout table).                                                                                                  | `continuation-seam.ts`, `CONTINUE_GENERATION_INSTRUCTION`                                                     | Detect a cut inside a table row and either restart that row or ask the model to resume inside the row; replay the design brief.                                                                                                                                             |
| UX-31 | P3       | The work, agent and project-sources panels do not use the 400 px room rule, so they can still squeeze the chat column. `WEB-CHAT-SIDE-PANELS-NO-ROOM-RULE-01`.                                                                  | `WebChatPage.tsx`, `web-chat-layout.ts`                                                                       | Route every right-slot panel through `useRoomToDock` and the sidebar latch.                                                                                                                                                                                                 |
| UX-32 | P3       | In the Tauri build, opening an artifact saves the sidebar as collapsed and never restores it.                                                                                                                                   | `packages/ui/unified-chat/src/stores/uiStore.ts`, `apps/desktop/src/features/artifacts/openArtifactInChat.ts` | `openArtifactPanel` still writes `sidebarCollapsed: true`. Collapse for the panel's lifetime without writing the saved choice, as web now does.                                                                                                                             |

## UX-02 trial

Tried on 2026-12-03 and held back from wave 2. What the trial established:

- The model writes every `[n]` itself; nothing on the provider-native search route shows it a number.
  Most answers count results turn-globally in arrival order over each search's full list (about 10
  per search), while the app keeps 5 per search (`WEB_SEARCH_RESULT_RENDER_CAP`), so later numbers
  open the wrong page or none. Numbering results before that cap made every chip right in three
  live replays.
- In a fourth replay the model numbered by first use and wrote its own "Sources: [1] Display Ninja;
  [2] Dell.com; ..." line; position numbering then opened the wrong page for 9 of 26 chips. The
  model's numbering scheme is not reliable enough to resolve markers by number alone.
- Any change to stored numbers must keep installed clients right: a mobile build or Chrome extension
  in the field reads `position` and places client-inserted markers by citation order, so new
  numbers need their own field, and rows written by new clients must still read correctly there.
- Four adversarial review rounds kept finding wrong-page cases where writers and readers disagree:
  stopped turns whose server copy is merged over a client's text, continued or resumed legs that
  restart numbering, failover attempts, mobile and extension caps, and the durable settle path.

Recommended next design: keep each provider citation's cited span (Anthropic
`web_search_result_location`, OpenAI `url_citation` offsets, Google grounding spans) with its URL
through the wire and storage, resolve a marker to the page cited in the span it closes, use turn
numbering only when no span covers the marker, honour a source list the model writes itself, and
give a number two pages could mean no chip. Specify the stored shape and installed-client behaviour
before building, then replay at least ten search prompts on Claude, including one that asks for a
source list.

## Owner decisions

- The answer token ceiling (`ANSWER_TOKEN_CEILING`) for long document answers (raised by UX-08; the notice and repair are fixed).
- The native search allowance for research-shaped prompts (UX-17).

## Rules that disagree with the leaders

The design skill (`.agents/skills/agiworkforce-design`) still states a one-row 52 px composer, a 768 px
column, no always-visible action row, a 260 px sidebar and 75 percent bubbles. The build follows the
founder decision of 2026-11-30 for the composer, and the three leaders keep the latest answer's action
row visible. Bring the skill in line with the founder decision and current leader measurements before
UX-09, UX-10 or UX-23 changes the layout.

## Open live checks added 2026-12-12

- UX-18: no row until a failing model is named. Run a medium-effort turn on each managed Claude and Gemini model, capture the outgoing provider request and read the thinking field. The mapping is per model (`canonical-request.ts:290-321`, `request-processor.ts:2515-2620`).
- Resume of an approved pending tool call after the route fails over to another provider (managed failover) on web and Slack is unobserved; no resume test names a provider change (`tool-loop.resume.test.ts:296`). Needs a live run; the generated verification queue is out of scope for hand edits, so it is tracked here.
