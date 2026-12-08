# Chat home: a first step under the greeting

Status: Decided by the product designer; sections 1.1 to 1.4 built and tested, not yet seen in a running app; section 1.5 waits for its decision record
Owner: Web platform (chat home and composer)
Last updated: 2026-12-07

A signed-in user's first screen at `/chat` shows a greeting and the composer and nothing to start
from. ChatGPT Free shows three starter rows above the composer and an Upgrade entry at the top;
claude.ai shows recent work under the greeting. This spec closes five findings from the
2026-12-07 answer benchmark (visual run at 375 x 812, ledger rows 12, 26 and 30, held privately by
the coordinator). Each finding was rechecked against this branch: none of the files involved
changed between the benchmark build's merge base and `ea8fa8fb1f`.

One `README.md` holds the decisions, layout, states, files and acceptance until the work merges;
then the folder is deleted and git keeps it.

## 1. Decisions

### 1.1 Starters under the greeting (finding 1)

**Decision.** Every empty home shows exactly three starters, chosen from one ordered registry by
what the account can actually do. On a phone they are bare icon-and-text rows directly above the
composer; from the tablet tier up they are pills directly below the composer. Accounts with and
without history see the same starters. No recent-work row in this change.

- **Registry (owner).** New `packages/ui/unified-chat/src/lib/homeStarterDefinitions.ts`, beside
  `slashCommands.ts` and exported from `packages/ui/unified-chat/src/index.ts` like
  `BUILT_IN_SLASH_COMMANDS`. It holds identifiers only, never display text:

  | Order | `id`        | Icon (lucide)                  | `action`  | Eligible when                                                                                                                                                                                  |
  | ----- | ----------- | ------------------------------ | --------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
  | 1     | `image`     | `Image`                        | `image`   | the image row of the + menu would be live (no Upgrade badge): `canUseImageGeneration` and `hostCanGenerateImage` as computed in `ChatComposerNew.tsx:1115-1144`                                |
  | 2     | `write`     | `PenLine`                      | `prefill` | always                                                                                                                                                                                         |
  | 3     | `connect`   | the + menu's `ConnectorsGlyph` | `connect` | the conditions `NewChatConnectorSuggestions.tsx:42-55` already apply except its `show` prop (see One slot), and `canUseConnectors` is not `requires_upgrade` (`ChatComposerNew.tsx:1121-1123`) |
  | 4     | `summarize` | `FileText`                     | `attach`  | always                                                                                                                                                                                         |
  | 5     | `explain`   | `Lightbulb`                    | `prefill` | always                                                                                                                                                                                         |

  `selectHomeStarters(isEligible)` returns the first three eligible entries in this order
  (`HOME_STARTER_LIMIT = 3`). Three of the five are unconditional, so the list always has three rows.
  Free today gets Write, Connect (or Summarize when no app is connectable), Summarize (or Explain).
  A paid plan gets Image, Write, then Connect or Summarize. The order is the product's priority, not
  a per-user guess: onboarding's use-case answer is never saved (`completeOnboarding` in
  `OnboardingWizard.tsx:85-90` sends only name and work description), so personalisation would need
  a backend change and is out of scope.

- **Text (owner).** `packages/ui/i18n/locales/<locale>/chat.json`, a new `homeStarters` object in
  all 12 locales (`check:i18n-parity` fails otherwise):

  | Key                             | English              | Use                                                          |
  | ------------------------------- | -------------------- | ------------------------------------------------------------ |
  | `homeStarters.label`            | Suggestions          | accessible name of the list                                  |
  | `homeStarters.image.label`      | Create image         | same words as the + menu row (`ComposerPlusMenu.tsx:164`)    |
  | `homeStarters.write.label`      | Help me write        | row text                                                     |
  | `homeStarters.write.prompt`     | `Help me write `     | inserted text, trailing space kept                           |
  | `homeStarters.connect.label`    | Connect your apps    | row text (replaces `common:newChat.connectors.optionalLink`) |
  | `homeStarters.summarize.label`  | Summarize a file     | row text                                                     |
  | `homeStarters.summarize.prompt` | Summarize this file. | inserted after a file is attached                            |
  | `homeStarters.explain.label`    | Explain a topic      | row text                                                     |
  | `homeStarters.explain.prompt`   | `Explain `           | inserted text, trailing space kept                           |

  Each locale's `prompt` value is the exact text to insert, including the trailing space only where
  the language separates words with spaces. The space survives: with an empty draft,
  `composerTextWithIncoming` (`packages/platform/utils/src/composerIncoming.ts:1-6`) returns the
  incoming text unchanged, and starters only show while the draft is empty.

- **What a starter does.** A starter never sends.
  - `prefill`: puts the prompt in the empty composer through the existing `setComposerPrefill`
    channel (`WebChatPage.tsx:1422-1423`), focuses the text box and puts the caret at the end.
  - `image`: enters image mode through the same handler as the + menu's Create image row, then
    focuses the text box.
  - `attach`: opens the composer's file chooser (the `fileInputRef.current?.click()` path at
    `ChatComposerNew.tsx:4802`). When at least one file is attached from that chooser and the draft
    is still empty, the composer inserts `homeStarters.summarize.prompt`. Cancelling the chooser
    changes nothing. When attachments are unavailable for the selected model
    (`attachmentsUnavailable`, `ChatComposerNew.tsx:1734-1737`), the composer shows the same reason
    the + menu's attach row shows instead of opening the chooser.
  - `connect`: opens Settings at Connectors exactly as `NewChatConnectorSuggestions.tsx:57-60` does.
  - `image` and `attach` reach the composer through one new prop,
    `starterRequest?: { id: number; kind: 'image' | 'attach' }`, handled once per new `id`, the same
    signal pattern as `clearSignal` (`ChatComposerNew.tsx:2361-2365`).
  - The prefill channel ignores a value equal to the last one it consumed
    (`consumedPrefillRef`, `ChatComposerNew.tsx:4370-4374`), so choosing Help me write, clearing the
    box and choosing it again does nothing today. The page passes a fresh request each time (reset
    the ref after a consumed prefill is cleared, or carry a request id); this is an acceptance item.
- **One slot.** The starters replace `NewChatConnectorSuggestions` (its job becomes the `connect`
  starter) and render first inside `emptyStateExtras` (`WebChatPage.tsx:7052-7061`), before
  `HomeActiveTasks`. The old component's `show` gate (no conversations yet,
  `WebChatPage.tsx:7056-7060`) is dropped: an account with history can see the `connect` starter
  too, as ChatGPT shows its connector row to long-time users. A user who dismissed the old connector
  link (localStorage key `agi-new-chat-connector-suggestions-dismissed`) never sees the `connect`
  starter; there is no new dismiss control, as in ChatGPT.
- **Why not recent work (Claude's pattern).** The owner's stated reference for look and feel is
  ChatGPT, which keeps the same starters for accounts with history. The sidebar's Recents already
  carries history at desktop widths and one tap away on a phone. `useArtifactIndex`
  (`apps/web/features/chat/hooks/use-artifact-index.ts`) returns metadata with no content, so
  Claude's thumbnail cards could not be matched honestly. Revisit when artifact thumbnails exist.

### 1.2 Upgrade at phone width (finding 2)

**Decision.** On the empty home at phone width, a Free account sees the same Upgrade pill the
desktop header shows, at the right of the header before the Panels control. It opens the same
upgrade dialog (`handleOpenUpgradeDialog`). Inside a conversation at phone width it stays in the
sidebar footer only, because the title needs the width (`WebChatPage.tsx:7940-7946`).

- Extract the pill at `WebChatPage.tsx:8049-8059` into `HeaderUpgradeButton` and render it in both
  header clusters: the wide one (`@min-[40rem]:flex`, unchanged condition `isWebsiteFreeTrial`) and
  the narrow one (`@min-[40rem]:hidden`, condition `isWebsiteFreeTrial && !hasMessages &&
!voiceModeActive`).
- Label from `common:navUpgrade` ("Upgrade") instead of the literal. The dialog keeps E45's
  waitlist wording; the entry itself says Upgrade.
- Paid plans and an unresolved plan (`billingPolicyReady` false) show nothing, as today.
- Usage stays out of it: Free shows Upgrade only, never a meter (D-2026-12-02-06).

### 1.3 The row under the composer (finding 3)

**Decision.** The row under the composer holds two controls at every width, Project on the left
and the approvals control on the right, and both keep a visible word at phone width. Style moves
into the + menu. This is the owner's 2026-11-26 brief (`knowledge-base/70-qa/design-revision-3.md`,
R3-3 and the verbatim appendix "Below the composer": other actions belong in menus, not in a
permanent row beside Project). It supersedes the 2026-09-05 code comment at
`ChatComposerNew.tsx:5033-5035` that kept Style on the composer face and the 2026-11-29 layout
commit `8f81235dea` that put Style beside Project.

- **Project.** Keep the label at every width: drop `@max-md/composer:hidden` from the label span at
  `ChatComposerNew.tsx:6676`. A selected project keeps its name, truncated by the existing
  `max-w-[180px] truncate`.
- **Approvals.** Keep the label down to a 320 composer width: replace `@max-md/composer:hidden` at
  `ComposerPlusMenu.tsx:2088` with `@max-xs/composer:hidden` (Tailwind's 20rem container size).
  Its words and glyph are owned by E44 and WEB-COMPOSER-AUTO-COLLISION-01 in
  `packages/contracts/types/src/tool-approval-policy.ts`, outside this spec: the warning triangle
  and the second "Auto" go there, not here. The row is sized for the longest label in that contract
  (today "Ask for changes", line 63).
- **Fit and collapse order.** The row is one line that never wraps (`flex-nowrap`,
  `ChatComposerNew.tsx:6635`). Its content box is the composer width less the two
  `--chat-composer-inset-x` insets: about 317 at a 375 viewport and 262 at 320. Estimated at today's
  phone type (`text-xs`): Project with its word about 82, approvals with "Ask for changes" and the
  chevron about 146, the status pill as a symbol about 32, the memory-off marker 16, gaps 12; 288 in
  all, so it fits at 375 and does not at 320. When room runs out, things give way in this order:
  1. a selected project's name truncates first: the leading group
     (`chat-composer-leading-end`, `ChatComposerNew.tsx:6639-6644`) becomes `min-w-0 shrink`
     instead of `shrink-0` outside video mode, so the existing `truncate` acts;
  2. the status pill stays a symbol with its count below `sm`, as today
     (`ChatComposerNew.tsx:7049`), including when it carries "Style: <name>";
  3. the approvals word drops to its symbol below a 20rem composer (step above), keeping its
     accessible name and tooltip;
  4. "Project" keeps its word at every width.

  In image and video mode the row also carries the media chips, which already collapse to symbols
  below `@2xl/composer`; there Project and the approvals control keep today's behaviour and show
  symbols only below `@md/composer`. These widths are estimates from the class names and must be
  confirmed in the browser (acceptance 10).

- **Style.** Remove `StyleSelector` from the row (`ChatComposerNew.tsx:6784-6788`). Add a Style row
  to the + menu's More group (`ComposerPlusMenu.tsx:1553-1590`), between Study and the output rows,
  with the `Palette` glyph and `chat:composer.style`; it opens the same preset and custom list
  `StyleSelector` shows. An active style other than Default joins `overflowActiveOptions`
  (`ChatComposerNew.tsx:5020-5039`) as "Style: <name>", so it stays visible in the existing status
  pill. Update the stale comment at lines 5033-5035 in the same change.
- **Memory-off marker** (`ChatComposerNew.tsx:7025-7037`) is unchanged.

### 1.4 Slash menu (finding 4)

**Decision.** With nothing typed after `/`, the menu shows Commands, Your skills, installed plugin
groups, then at most five Suggested skills and one last row, All skills, which expands the full
list in place. Typing searches every skill, as now. A Free account sees the same structure without
skills its plan cannot run. No categories: no skill carries one (`ManagedSkillSummarySchema` in
`packages/contracts/cloud-contracts/src/skills.ts` and `skills-lock.json` have no such field, and
the directory's `categories` cover connectors only).

- **Order today** (`apps/web/features/chat/components/Composer/SlashCommandMenu.tsx:256-266`):
  Commands, Your skills, plugin groups, then one alphabetical Skills group of every bundled skill.
  Only that last group changes.
- **Suggested (owner).** `SUGGESTED_SLASH_SKILL_NAMES` in
  `packages/ui/unified-chat/src/lib/slashCommands.ts`, an ordered list of skill names:
  `document-creation`, `presentation-creation`, `spreadsheet-creation`, `data-analysis`,
  `research-and-citations`, `copy-editing`, `code-review`, `draft-response`. The menu shows the first
  five that are in the loaded catalog and eligible. A unit test asserts every name is a skill with
  `audience: product` in `skills-lock.json`, so removing a skill fails CI instead of emptying a row.
- **Eligible.** A skill is left out of Suggested when the account's turns cannot run a tool it
  requires. The only required tool among the product skills today is `create_office_file`
  (`MANAGED_OFFICE_FILE_TOOL_NAME`, required by `document-creation`, `presentation-creation`,
  `spreadsheet-creation` and `pdf-creation`). The server restricts that tool to text files on Free:
  `textFilesOnlyTurn` in `apps/web/app/api/llm/v1/chat/completions/lib/request-processor.ts:6070-6071`
  feeds `generateManagedOfficeFile`'s `textFilesOnly`, which returns
  `office_format_needs_paid_plan` (`apps/web/lib/services/managed-office-file-service.ts:1158-1165`)
  with `OFFICE_FILE_FORMATS_NEED_PAID_PLAN_MESSAGE` (`apps/web/lib/chat-output-format.ts:61`). Put
  the plan part of that rule in one exported predicate beside the message,
  `officeFormatsNeedPaidPlan(tier)` in `apps/web/lib/chat-output-format.ts` (already imported by the
  composer and the + menu), use it in `textFilesOnlyTurn` (no behaviour change) and in the slash
  filter, so the menu and the server cannot drift. A skill with any other unmet `requiredTools`
  follows the same rule once that tool has a predicate; until then it stays eligible. Excluded skills
  stay findable by typing, with their existing note.
- **Group label.** Suggested uses the existing `chat:composer.suggestedSkills` ("Suggested skills").
  All skills is a new key `chat:composer.allSkills` ("All skills"). After it is chosen, the
  Suggested group is replaced by the full alphabetical Skills group, focus stays in the text box and
  the active row moves to the first skill; closing the menu resets it.
- **Typed query.** Unchanged ranking (`matchRank`, lines 108-114); Suggested dissolves and its
  matches appear in the Skills group.

### 1.5 Model picker first screen on Free (finding 5)

**Decision.** Yes, the order and two words should change, but not in this change: the picker's
shape has no decision record (E53 in `docs/decisions/2026-12-04-engineering-decisions.md`, "Not
decided here"), and two recorded lines conflict. R3-7 of the 2026-11-26 brief says automatic choices
follow the models; the owner's 2026-12-02 direction (two choices per plan, Auto and Fast, then More
models) is later and puts Auto first. Within that later rule the first screen would be:

1. Auto, selected by default, guidance "Picks a model for each message" (`ComposerFooter.tsx:208`).
2. Fast, the `speed` routing choice (today labelled "Instant" in
   `packages/contracts/types/src/routing-profile-choice.ts:19-23`), shown on Free too.
3. More models, the pinned row at `ComposerFooter.tsx:1823-1845`, renamed from "All models" and
   without the count.

The promoted model row (`ComposerFooter.tsx:1702`), the expanded Free models group (1703-1718) and
the "Automatic" heading (1756-1758) leave the first screen. More models opens with the models the
plan can use as one flat group first, so the smallest Claude model on Free is one level down instead of two.
This waits for the decision record; see section 9. Separately, and not waiting for it: choosing a
model must close the picker. It stayed open once in the benchmark until Escape; that is a defect,
proposed as a register row in section 8.

## 2. Layout

The width switch is the shell's sidebar mode, not a CSS breakpoint: `isNarrowViewport` is
`chatSidebarMode === 'drawer'` (`WebChatPage.tsx:1338`), which `resolveShellLayout`
(`apps/web/shared/components/layout/app-shell-layout.ts:26-46`) sets below 768 wide, or below 1024
wide when 500 high or less. The header uses its own `@min-[40rem]` container query and the row
under the composer uses `@max-md/composer` (448 of composer width).

Type and spacing use existing tokens and Tailwind scale utilities only: `text-base` is
`--type-body-size` (16), `text-sm` is `--type-body-small-size` and `--type-label-size` (14),
`text-display` is `--type-display-size` (28); `gap-2` is `--space-2` (8), `px-3`, `gap-3` and
`mb-3` are `--space-3` (12), `mt-4` and `px-gutter-compact` are `--space-4` (16). Colours:
`--chat-text-secondary` for labels, `--chat-text-muted` for icons, `--chat-surface-hover` for hover
and pressed fills, `--chat-border` for pill borders, `--chat-focus-ring` for focus. No new token.

### 375 x 812 (drawer)

- Header 48: menu at the start; at the end, for Free on the empty home, the Upgrade pill then
  Panels. Targets 44 on coarse pointers (the cluster's existing `pointer-coarse:` rule).
- Greeting centred in the free space (unchanged, `BrandedGreeting`, `text-display`).
- Starters: a `ul` of three rows directly above the composer, inside the existing
  `mb-3 empty:hidden` wrapper (`WebChatPage.tsx:8265-8267`), so 12 between the last row and the
  composer card. Each row is a full-width `button`, `min-h-11` (44), `px-3`, `gap-3`, icon `h-4 w-4`
  in `--chat-text-muted`, label `text-base` in `--chat-text-secondary`, start-aligned, no border,
  no fill at rest, `rounded-lg` fill `--chat-surface-hover` on hover and press. Rows touch (no gap):
  132 tall in all.
- Composer card unchanged. Row under it: Project (glyph and word) at the start, approvals (glyph,
  word, chevron) at the end.

### 768 x 1024 (tablet portrait, rail)

`isNarrowViewport` is false (rail mode), so this is the wide layout: rail of icons, header with the
wide cluster and its Upgrade pill for Free, greeting, composer, then the starters as pills below it.
Same pills as 1440.

### 1440 x 900 (persistent sidebar)

- Sidebar 260, header 48, column `max-w-3xl` (768) with `px-gutter-compact`.
- Greeting, composer, then the starters: a `ul` with `mt-4 flex flex-wrap justify-center gap-2`;
  each pill is a `button` with `rounded-full border border-[var(--chat-border)] px-3 h-9 gap-2`,
  icon `h-4 w-4`, label `text-sm` in `--chat-text-secondary`, hover fill `--chat-surface-hover`,
  `pointer-coarse:min-h-11`. The same pill family as the agent starters in `AgentThreadIntro.tsx:37`.
- `HomeActiveTasks` (Work only) follows with its own `mt-6`.
- Row under the composer as today, Style gone.

## 3. States

| State                            | Starters                                                                                                 | Upgrade (phone)     |
| -------------------------------- | -------------------------------------------------------------------------------------------------------- | ------------------- |
| New Free account, no history     | Write, Connect or Summarize, Summarize or Explain                                                        | shown               |
| Free with history                | same set                                                                                                 | shown               |
| Paid                             | Image, Write, Connect or Summarize                                                                       | none                |
| Plan or connectors still loading | the list's height is reserved, rows hidden; they appear together once both settle (no skeleton, no swap) | none until resolved |
| Billing read failed              | Image counts as ineligible; the rest render                                                              | none                |
| Connectors read failed           | Connect counts as ineligible                                                                             | unchanged           |
| Draft present, typed or restored | hidden while the draft is non-empty (`isUserTyping`, `WebChatPage.tsx:1650`), back when cleared          | unchanged           |
| AGI Work mode on the home        | hidden (Work has its headline and active tasks)                                                          | unchanged           |
| Agent thread (`threadAgent`)     | hidden; the agent's own starters show (`AgentThreadIntro`)                                               | unchanged           |
| Temporary chat                   | hidden                                                                                                   | unchanged           |
| Voice mode                       | hidden (`emptyStateExtras` is already null)                                                              | hidden              |
| Usage block on the composer      | hidden                                                                                                   | shown               |
| Project selected in the picker   | shown; a starter's chat lands in that project like a typed one                                           | unchanged           |
| Compact host (`compact`)         | hidden, as `emptyStateExtras` already is                                                                 | n/a                 |
| Right to left                    | rows start-aligned with logical padding; icons are not mirrored; pills stay centred                      | at the end (left)   |
| Reduced motion                   | no fade; with motion, rows fade in by opacity only, `duration-150`                                       | no motion           |

## 4. Accessibility

- The starters are a `ul` with `aria-label` from `chat:homeStarters.label`; each item is a native
  `button` whose name is its visible label; icons are `aria-hidden`.
- Focus order on the home: header (menu, Upgrade, Panels), then on a phone the starters and then
  the composer, and on wider screens the composer then the starters. DOM order matches visual order.
- After a starter acts, focus moves to the composer text box (prefill, image) or the file chooser
  (attach); after Connect, Settings takes focus as today.
- Targets: 44 high on coarse pointers for rows, pills, Upgrade, Project and approvals; 36 high pills
  on fine pointers, above the 24 minimum of WCAG 2.5.8.
- Contrast: labels use `--chat-text-secondary`, already covered by
  `apps/web/shared/components/__tests__/theme-contrast.test.ts`; focus rings use
  `--chat-focus-ring` (WCAG 1.4.11).
- Project and approvals keep their accessible names (`ChatComposerNew.tsx:6665-6667`,
  `ComposerPlusMenu.tsx:2073-2075`) now that their words are visible too.
- The slash menu's All skills row is an `option` in the existing listbox, reachable by arrow keys.

## 5. Files to change

| File                                                                                     | Change                                                                                                                                                                       |
| ---------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `packages/ui/unified-chat/src/lib/homeStarterDefinitions.ts` (new)                       | registry, `HOME_STARTER_LIMIT`, `selectHomeStarters`; unit test beside it                                                                                                    |
| `packages/ui/unified-chat/src/lib/slashCommands.ts`                                      | `SUGGESTED_SLASH_SKILL_NAMES`; test against `skills-lock.json`                                                                                                               |
| `packages/ui/unified-chat/src/index.ts`                                                  | export both                                                                                                                                                                  |
| `packages/ui/i18n/locales/*/chat.json` (12)                                              | `homeStarters.*`, `composer.allSkills`                                                                                                                                       |
| `apps/web/features/chat/components/HomeStarters/HomeStarters.tsx` (new)                  | renders list (phone) or pills (wide) from `layout` prop; tests                                                                                                               |
| `apps/web/features/chat/hooks/use-home-starter-eligibility.ts` (new)                     | image eligibility extracted from `ChatComposerNew.tsx:1115-1144`, connector eligibility from `NewChatConnectorSuggestions.tsx:38-55`; the composer uses the same image hook  |
| `apps/web/features/chat/components/NewChat/NewChatConnectorSuggestions.tsx` and its test | deleted; behaviour moves into the `connect` starter                                                                                                                          |
| `apps/web/features/chat/components/HeaderUpgradeButton.tsx` (new)                        | the extracted pill                                                                                                                                                           |
| `apps/web/features/chat/pages/WebChatPage.tsx`                                           | `emptyStateExtras` order and hide rules; `starterRequest` state; Upgrade in the narrow cluster                                                                               |
| `apps/web/features/chat/components/Composer/ChatComposerNew.tsx`                         | `starterRequest` prop; prefill re-use fix; focus after prefill; Project label at every width; Style out of the row; active style in `overflowActiveOptions`; comment at 5033 |
| `apps/web/features/chat/components/Composer/ComposerPlusMenu.tsx`                        | Style row in More; approvals label at every width                                                                                                                            |
| `apps/web/features/chat/components/Composer/SlashCommandMenu.tsx`                        | Suggested group, All skills row, Free eligibility                                                                                                                            |
| `apps/web/e2e/chat-layout.spec.ts`, `composer-resting-geometry.spec.ts`                  | starters at 375 and 1440, footer row fit at 320 and 375                                                                                                                      |
| `docs/specs/README.md`                                                                   | add under Current specs: ``- `chat-home-starters/`: starters, Upgrade and the composer row on the chat home; one `README.md` until it merges``                               |
| `audit/ledger/feature-surface-map.json`                                                  | record that mobile does not yet show home starters (section 7)                                                                                                               |

Tests that pin the old footer will need their expectations moved, not weakened:
`apps/web/e2e/composer-resting-geometry.spec.ts:175-180` (today it expects Project and approvals as
symbols only at 375 or less; it becomes words at 375 and the approvals symbol at 320),
`ChatComposerNew.mobileFooter.test.tsx`, `StyleSelector.test.tsx`, `ComposerPlusMenu.test.tsx`,
`SlashCommandMenu.test.tsx` and the `NewChatConnectorSuggestions` tests under `NewChat/__tests__`.
`apps/web/lib/chat-output-format.ts` and `request-processor.ts` change only to share
`officeFormatsNeedPaidPlan` (section 1.4).

## 6. Acceptance (seeded Free and paid accounts, local build)

1. Free, 375 x 812, empty home: three rows above the composer, none of them Create image; Upgrade
   at the top right opens the upgrade dialog. Paid, same width: first row Create image; no Upgrade.
2. 1440 x 900: three pills under the composer, centred; Free shows Upgrade in the header as before.
3. 768 x 1024: pills under the composer, not rows above it.
4. Help me write inserts its text, focuses the box with the caret at the end and sends nothing.
   Clear the box, choose it again: the text comes back.
5. Summarize a file opens the file chooser; attach one file and the draft reads
   "Summarize this file."; cancel the chooser and nothing changes.
6. Create image (paid) enters image mode with the box focused. On Free no starter opens the upgrade
   dialog.
7. Connect your apps opens Settings at Connectors. (OAuth connectors cannot connect on an http
   localhost origin, so "three apps connected replaces the row" and "a dismissed link hides it" are
   component tests in `HomeStarters` with `useConnectors` mocked, not running-app checks.)
8. Type a letter: the starters disappear; delete it: they return. Reload with a saved draft: no
   starters until it is cleared.
9. Starters are absent in AGI Work mode, temporary chat, voice mode and an agent thread.
10. Both themes, the row under the composer is one line with no overlap and no Style control:
    - 375: "Project" and the approvals word both show, with "Ask for changes" selected, with a style
      active (status pill), with memory off, and with a project whose name is 40 characters (the name
      truncates, the approvals word stays);
    - 320: "Project" shows its word, the approvals control shows its symbol and chevron;
    - 375 in image mode (paid): the media chips and both controls fit on one line, Project and
      approvals as symbols.
11. - menu, More, Style lists the presets; choosing Concise shows "Style: Concise" in the status pill.
12. Type `/`: Commands, then Suggested skills with at most five rows, then All skills; on Free no
    suggested row names an office file skill. Choose All skills: the full list appears and arrow keys
    reach it. Type `/cold`: cold-email is found.
13. Keyboard only: Tab reaches Upgrade, each starter, the composer, Project and approvals in visual
    order, each with a visible focus ring.
14. Arabic locale: rows start at the right, text is translated, nothing overflows at 320.
15. Reduced motion on: starters appear without a fade; nothing reflows when they appear.

## 7. Other surfaces

- **Public Desktop (Electron)** shows the hosted web app, so it gets everything above with no desktop
  change.
- **Retained Tauri desktop** (`apps/desktop/src/features/v3/DesktopShellV3.tsx`) uses
  `ChatInterface` and its own `EmptyState`; not changed. The registry and keys are ready if it is
  brought along later.
- **Mobile** (Expo) has no home starters and its own composer. Not changed here; record the
  difference in `audit/ledger/feature-surface-map.json` and propose the follow-up row in section 8.
  The registry is plain TypeScript and the keys live in the shared catalog, so mobile can reuse both.
- **Chrome and VS Code** have their own side-panel homes; not changed.
- **Shared contract.** `ROUTING_PROFILE_CHOICE_OPTIONS` and `tool-approval-policy.ts` are read by
  all six apps; this spec changes neither (sections 1.3 and 1.5).

## 8. Proposed register rows (for the wave's register writer)

- `WEB-HOME-NO-FIRST-STEP-01`, Medium, Web chat: the empty home offers no starter, no phone-width
  Upgrade, and icon-only Project, Style and approvals controls under the composer at phone width;
  closed by this spec.
- `WEB-SLASH-SKILLS-UNRANKED-01`, Low, Web chat: with nothing typed, the slash menu lists every
  bundled skill alphabetically after the commands; closed by section 1.4.
- `MOBILE-HOME-NO-STARTERS-01`, Low, Mobile: the mobile empty chat has no starters; follow-up.
- `WEB-MODEL-PICKER-STAYS-OPEN-01`, Low, Web chat: after a model is chosen on Free the picker
  stayed open until Escape (seen once, 2026-12-07 benchmark, first-use run); reproduce before
  recording. `apps/web/features/chat/components/Composer/ComposerFooter.tsx`.

## 9. Open points

- **Picker record.** The Auto and Fast rule needs its decision record (the next D number in
  `docs/decisions/2026-12-02-founder-decisions.md`) before section 1.5 is built; that record also
  settles R3-7 and whether "Instant" becomes "Fast" in the shared contract.
- **Promoted free model.** If the promoted model's first-screen row exists for a provider
  arrangement, moving it under More models is a business call for the owner.
- **Approval words.** E44's words for the non-asking modes are still to be chosen in the contract.
- **Style placement.** No line in the 2026-11-26 brief names Style; moving it into the + menu is an
  inference from "other actions should be reached through appropriate menus", set against the
  2026-09-05 founder-attributed comment. If the owner keeps Style on the face, the fallback is Style
  as a symbol-only control in the card's own row, after the +, never a third control in the row
  under the card.
- **Raw tool names.** Slash rows show "Needs create_office_file" (`SlashCommandMenu.tsx:96-97`); a
  user-facing name is a separate copy fix.
- **Onboarding text.** `apps/web/features/onboarding/lib/use-cases.ts` and `StarterPrompts.tsx` hold
  English literals outside the catalog; separate i18n fix.

## 10. As built

Sections 1.1 to 1.4 are built; section 1.5 is not. Where the code differs from the text above, the
code wins:

- **Icons.** `@agiworkforce/icons` has no `PenLine`; Write uses `Pencil`. The Connect icon is
  `ConnectorsGlyph` from the plus menu, now exported from `ComposerPlusMenu.tsx`.
- **Registry.** `HOME_STARTERS` carries a `requires` input (`imageGeneration` or `connectableApps`)
  instead of a free-form eligibility rule, and `selectHomeStarters` takes a function from that
  input to a boolean. The caller answers from the same entitlement hooks the + menu reads
  (`use-home-starter-eligibility.ts`).
- **Image starter.** It follows the plan answer the Create image row of the plus menu reads
  (`billingPolicyReady`, not Free, `canUseImages`) and the host. A Free account that has a limited
  image offer shows that row with a Limited badge but gets no Create image starter.
- **Fade.** The fade uses the `duration-quick` token (160 ms) rather than a literal 150.
- **Attach.** The chooser is opened from the composer's `starterRequest` effect; the file input's
  click paths are the + menu's Add photos & files row, the add-files shortcut and the starter, and
  each of the first two clears the Summarize marker.
- **Office skills on Free.** Decision D-2026-12-07-04 removed the rule that limited Free to text
  files, so the plan predicate and the slash-menu filter described in section 1.4 were built and
  then removed. Suggested skills are the same on every plan, office file skills included.
- **Style.** Remove `StyleSelector` from the row (`ChatComposerNew.tsx:6784-6788`). Add a Style row
  to the + menu's More group (`ComposerPlusMenu.tsx:1553-1590`), between Study and the output rows,
  with the `Palette` glyph and `chat:composer.style`; it opens the same preset and custom list
  `StyleSelector` shows. An active style other than Default joins `overflowActiveOptions`
  (`ChatComposerNew.tsx:5020-5039`) as "Style: <name>", so it stays visible in the existing status
  pill. Update the stale comment at lines 5033-5035 in the same change.
- **Memory-off marker** (`ChatComposerNew.tsx:7025-7037`) is unchanged.

### 1.4 Slash menu (finding 4)

**Decision.** With nothing typed after `/`, the menu shows Commands, Your skills, installed plugin
groups, then at most five Suggested skills and one last row, All skills, which expands the full
list in place. Typing searches every skill, as now. A Free account sees the same structure without
skills its plan cannot run. No categories: no skill carries one (`ManagedSkillSummarySchema` in
`packages/contracts/cloud-contracts/src/skills.ts` and `skills-lock.json` have no such field, and
the directory's `categories` cover connectors only).

- **Order today** (`apps/web/features/chat/components/Composer/SlashCommandMenu.tsx:256-266`):
  Commands, Your skills, plugin groups, then one alphabetical Skills group of every bundled skill.
  Only that last group changes.
- **Suggested (owner).** `SUGGESTED_SLASH_SKILL_NAMES` in
  `packages/ui/unified-chat/src/lib/slashCommands.ts`, an ordered list of skill names:
  `document-creation`, `presentation-creation`, `spreadsheet-creation`, `data-analysis`,
  `research-and-citations`, `copy-editing`, `code-review`, `draft-response`. The menu shows the first
  five that are in the loaded catalog and eligible. A unit test asserts every name is a skill with
  `audience: product` in `skills-lock.json`, so removing a skill fails CI instead of emptying a row.
- **Eligible.** A skill is left out of Suggested when the account's turns cannot run a tool it
  requires. The only required tool among the product skills today is `create_office_file`
  (`MANAGED_OFFICE_FILE_TOOL_NAME`, required by `document-creation`, `presentation-creation`,
  `spreadsheet-creation` and `pdf-creation`). The server restricts that tool to text files on Free:
  `textFilesOnlyTurn` in `apps/web/app/api/llm/v1/chat/completions/lib/request-processor.ts:6070-6071`
  feeds `generateManagedOfficeFile`'s `textFilesOnly`, which returns
  `office_format_needs_paid_plan` (`apps/web/lib/services/managed-office-file-service.ts:1158-1165`)
  with `OFFICE_FILE_FORMATS_NEED_PAID_PLAN_MESSAGE` (`apps/web/lib/chat-output-format.ts:61`). Put
  the plan part of that rule in one exported predicate beside the message,
  `officeFormatsNeedPaidPlan(tier)` in `apps/web/lib/chat-output-format.ts` (already imported by the
  composer and the + menu), use it in `textFilesOnlyTurn` (no behaviour change) and in the slash
  filter, so the menu and the server cannot drift. A skill with any other unmet `requiredTools`
  follows the same rule once that tool has a predicate; until then it stays eligible. Excluded skills
  stay findable by typing, with their existing note.
- **Group label.** Suggested uses the existing `chat:composer.suggestedSkills` ("Suggested skills").
  All skills is a new key `chat:composer.allSkills` ("All skills"). After it is chosen, the
  Suggested group is replaced by the full alphabetical Skills group, focus stays in the text box and
  the active row moves to the first skill; closing the menu resets it.
- **Typed query.** Unchanged ranking (`matchRank`, lines 108-114); Suggested dissolves and its
  matches appear in the Skills group.

### 1.5 Model picker first screen on Free (finding 5)

**Decision.** Yes, the order and two words should change, but not in this change: the picker's
shape has no decision record (E53 in `docs/decisions/2026-12-04-engineering-decisions.md`, "Not
decided here"), and two recorded lines conflict. R3-7 of the 2026-11-26 brief says automatic choices
follow the models; the owner's 2026-12-02 direction (two choices per plan, Auto and Fast, then More
models) is later and puts Auto first. Within that later rule the first screen would be:

1. Auto, selected by default, guidance "Picks a model for each message" (`ComposerFooter.tsx:208`).
2. Fast, the `speed` routing choice (today labelled "Instant" in
   `packages/contracts/types/src/routing-profile-choice.ts:19-23`), shown on Free too.
3. More models, the pinned row at `ComposerFooter.tsx:1823-1845`, renamed from "All models" and
   without the count.

The promoted model row (`ComposerFooter.tsx:1702`), the expanded Free models group (1703-1718) and
the "Automatic" heading (1756-1758) leave the first screen. More models opens with the models the
plan can use as one flat group first, so the smallest Claude model on Free is one level down instead of two.
This waits for the decision record; see section 9. Separately, and not waiting for it: choosing a
model must close the picker. It stayed open once in the benchmark until Escape; that is a defect,
proposed as a register row in section 8.

## 2. Layout

The width switch is the shell's sidebar mode, not a CSS breakpoint: `isNarrowViewport` is
`chatSidebarMode === 'drawer'` (`WebChatPage.tsx:1338`), which `resolveShellLayout`
(`apps/web/shared/components/layout/app-shell-layout.ts:26-46`) sets below 768 wide, or below 1024
wide when 500 high or less. The header uses its own `@min-[40rem]` container query and the row
under the composer uses `@max-md/composer` (448 of composer width).

Type and spacing use existing tokens and Tailwind scale utilities only: `text-base` is
`--type-body-size` (16), `text-sm` is `--type-body-small-size` and `--type-label-size` (14),
`text-display` is `--type-display-size` (28); `gap-2` is `--space-2` (8), `px-3`, `gap-3` and
`mb-3` are `--space-3` (12), `mt-4` and `px-gutter-compact` are `--space-4` (16). Colours:
`--chat-text-secondary` for labels, `--chat-text-muted` for icons, `--chat-surface-hover` for hover
and pressed fills, `--chat-border` for pill borders, `--chat-focus-ring` for focus. No new token.

### 375 x 812 (drawer)

- Header 48: menu at the start; at the end, for Free on the empty home, the Upgrade pill then
  Panels. Targets 44 on coarse pointers (the cluster's existing `pointer-coarse:` rule).
- Greeting centred in the free space (unchanged, `BrandedGreeting`, `text-display`).
- Starters: a `ul` of three rows directly above the composer, inside the existing
  `mb-3 empty:hidden` wrapper (`WebChatPage.tsx:8265-8267`), so 12 between the last row and the
  composer card. Each row is a full-width `button`, `min-h-11` (44), `px-3`, `gap-3`, icon `h-4 w-4`
  in `--chat-text-muted`, label `text-base` in `--chat-text-secondary`, start-aligned, no border,
  no fill at rest, `rounded-lg` fill `--chat-surface-hover` on hover and press. Rows touch (no gap):
  132 tall in all.
- Composer card unchanged. Row under it: Project (glyph and word) at the start, approvals (glyph,
  word, chevron) at the end.

### 768 x 1024 (tablet portrait, rail)

`isNarrowViewport` is false (rail mode), so this is the wide layout: rail of icons, header with the
wide cluster and its Upgrade pill for Free, greeting, composer, then the starters as pills below it.
Same pills as 1440.

### 1440 x 900 (persistent sidebar)

- Sidebar 260, header 48, column `max-w-3xl` (768) with `px-gutter-compact`.
- Greeting, composer, then the starters: a `ul` with `mt-4 flex flex-wrap justify-center gap-2`;
  each pill is a `button` with `rounded-full border border-[var(--chat-border)] px-3 h-9 gap-2`,
  icon `h-4 w-4`, label `text-sm` in `--chat-text-secondary`, hover fill `--chat-surface-hover`,
  `pointer-coarse:min-h-11`. The same pill family as the agent starters in `AgentThreadIntro.tsx:37`.
- `HomeActiveTasks` (Work only) follows with its own `mt-6`.
- Row under the composer as today, Style gone.

## 3. States

| State                            | Starters                                                                                                 | Upgrade (phone)     |
| -------------------------------- | -------------------------------------------------------------------------------------------------------- | ------------------- |
| New Free account, no history     | Write, Connect or Summarize, Summarize or Explain                                                        | shown               |
| Free with history                | same set                                                                                                 | shown               |
| Paid                             | Image, Write, Connect or Summarize                                                                       | none                |
| Plan or connectors still loading | the list's height is reserved, rows hidden; they appear together once both settle (no skeleton, no swap) | none until resolved |
| Billing read failed              | Image counts as ineligible; the rest render                                                              | none                |
| Connectors read failed           | Connect counts as ineligible                                                                             | unchanged           |
| Draft present, typed or restored | hidden while the draft is non-empty (`isUserTyping`, `WebChatPage.tsx:1650`), back when cleared          | unchanged           |
| AGI Work mode on the home        | hidden (Work has its headline and active tasks)                                                          | unchanged           |
| Agent thread (`threadAgent`)     | hidden; the agent's own starters show (`AgentThreadIntro`)                                               | unchanged           |
| Temporary chat                   | hidden                                                                                                   | unchanged           |
| Voice mode                       | hidden (`emptyStateExtras` is already null)                                                              | hidden              |
| Usage block on the composer      | hidden                                                                                                   | shown               |
| Project selected in the picker   | shown; a starter's chat lands in that project like a typed one                                           | unchanged           |
| Compact host (`compact`)         | hidden, as `emptyStateExtras` already is                                                                 | n/a                 |
| Right to left                    | rows start-aligned with logical padding; icons are not mirrored; pills stay centred                      | at the end (left)   |
| Reduced motion                   | no fade; with motion, rows fade in by opacity only, `duration-150`                                       | no motion           |

## 4. Accessibility

- The starters are a `ul` with `aria-label` from `chat:homeStarters.label`; each item is a native
  `button` whose name is its visible label; icons are `aria-hidden`.
- Focus order on the home: header (menu, Upgrade, Panels), then on a phone the starters and then
  the composer, and on wider screens the composer then the starters. DOM order matches visual order.
- After a starter acts, focus moves to the composer text box (prefill, image) or the file chooser
  (attach); after Connect, Settings takes focus as today.
- Targets: 44 high on coarse pointers for rows, pills, Upgrade, Project and approvals; 36 high pills
  on fine pointers, above the 24 minimum of WCAG 2.5.8.
- Contrast: labels use `--chat-text-secondary`, already covered by
  `apps/web/shared/components/__tests__/theme-contrast.test.ts`; focus rings use
  `--chat-focus-ring` (WCAG 1.4.11).
- Project and approvals keep their accessible names (`ChatComposerNew.tsx:6665-6667`,
  `ComposerPlusMenu.tsx:2073-2075`) now that their words are visible too.
- The slash menu's All skills row is an `option` in the existing listbox, reachable by arrow keys.

## 5. Files to change

| File                                                                                     | Change                                                                                                                                                                       |
| ---------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `packages/ui/unified-chat/src/lib/homeStarterDefinitions.ts` (new)                       | registry, `HOME_STARTER_LIMIT`, `selectHomeStarters`; unit test beside it                                                                                                    |
| `packages/ui/unified-chat/src/lib/slashCommands.ts`                                      | `SUGGESTED_SLASH_SKILL_NAMES`; test against `skills-lock.json`                                                                                                               |
| `packages/ui/unified-chat/src/index.ts`                                                  | export both                                                                                                                                                                  |
| `packages/ui/i18n/locales/*/chat.json` (12)                                              | `homeStarters.*`, `composer.allSkills`                                                                                                                                       |
| `apps/web/features/chat/components/HomeStarters/HomeStarters.tsx` (new)                  | renders list (phone) or pills (wide) from `layout` prop; tests                                                                                                               |
| `apps/web/features/chat/hooks/use-home-starter-eligibility.ts` (new)                     | image eligibility extracted from `ChatComposerNew.tsx:1115-1144`, connector eligibility from `NewChatConnectorSuggestions.tsx:38-55`; the composer uses the same image hook  |
| `apps/web/features/chat/components/NewChat/NewChatConnectorSuggestions.tsx` and its test | deleted; behaviour moves into the `connect` starter                                                                                                                          |
| `apps/web/features/chat/components/HeaderUpgradeButton.tsx` (new)                        | the extracted pill                                                                                                                                                           |
| `apps/web/features/chat/pages/WebChatPage.tsx`                                           | `emptyStateExtras` order and hide rules; `starterRequest` state; Upgrade in the narrow cluster                                                                               |
| `apps/web/features/chat/components/Composer/ChatComposerNew.tsx`                         | `starterRequest` prop; prefill re-use fix; focus after prefill; Project label at every width; Style out of the row; active style in `overflowActiveOptions`; comment at 5033 |
| `apps/web/features/chat/components/Composer/ComposerPlusMenu.tsx`                        | Style row in More; approvals label at every width                                                                                                                            |
| `apps/web/features/chat/components/Composer/SlashCommandMenu.tsx`                        | Suggested group, All skills row, Free eligibility                                                                                                                            |
| `apps/web/e2e/chat-layout.spec.ts`, `composer-resting-geometry.spec.ts`                  | starters at 375 and 1440, footer row fit at 320 and 375                                                                                                                      |
| `docs/specs/README.md`                                                                   | add under Current specs: ``- `chat-home-starters/`: starters, Upgrade and the composer row on the chat home; one `README.md` until it merges``                               |
| `audit/ledger/feature-surface-map.json`                                                  | record that mobile does not yet show home starters (section 7)                                                                                                               |

Tests that pin the old footer will need their expectations moved, not weakened:
`apps/web/e2e/composer-resting-geometry.spec.ts:175-180` (today it expects Project and approvals as
symbols only at 375 or less; it becomes words at 375 and the approvals symbol at 320),
`ChatComposerNew.mobileFooter.test.tsx`, `StyleSelector.test.tsx`, `ComposerPlusMenu.test.tsx`,
`SlashCommandMenu.test.tsx` and the `NewChatConnectorSuggestions` tests under `NewChat/__tests__`.
`apps/web/lib/chat-output-format.ts` and `request-processor.ts` change only to share
`officeFormatsNeedPaidPlan` (section 1.4).

## 6. Acceptance (seeded Free and paid accounts, local build)

1. Free, 375 x 812, empty home: three rows above the composer, none of them Create image; Upgrade
   at the top right opens the upgrade dialog. Paid, same width: first row Create image; no Upgrade.
2. 1440 x 900: three pills under the composer, centred; Free shows Upgrade in the header as before.
3. 768 x 1024: pills under the composer, not rows above it.
4. Help me write inserts its text, focuses the box with the caret at the end and sends nothing.
   Clear the box, choose it again: the text comes back.
5. Summarize a file opens the file chooser; attach one file and the draft reads
   "Summarize this file."; cancel the chooser and nothing changes.
6. Create image (paid) enters image mode with the box focused. On Free no starter opens the upgrade
   dialog.
7. Connect your apps opens Settings at Connectors. (OAuth connectors cannot connect on an http
   localhost origin, so "three apps connected replaces the row" and "a dismissed link hides it" are
   component tests in `HomeStarters` with `useConnectors` mocked, not running-app checks.)
8. Type a letter: the starters disappear; delete it: they return. Reload with a saved draft: no
   starters until it is cleared.
9. Starters are absent in AGI Work mode, temporary chat, voice mode and an agent thread.
10. Both themes, the row under the composer is one line with no overlap and no Style control:
    - 375: "Project" and the approvals word both show, with "Ask for changes" selected, with a style
      active (status pill), with memory off, and with a project whose name is 40 characters (the name
      truncates, the approvals word stays);
    - 320: "Project" shows its word, the approvals control shows its symbol and chevron;
    - 375 in image mode (paid): the media chips and both controls fit on one line, Project and
      approvals as symbols.
11. - menu, More, Style lists the presets; choosing Concise shows "Style: Concise" in the status pill.
12. Type `/`: Commands, then Suggested skills with at most five rows, then All skills; on Free no
    suggested row names an office file skill. Choose All skills: the full list appears and arrow keys
    reach it. Type `/cold`: cold-email is found.
13. Keyboard only: Tab reaches Upgrade, each starter, the composer, Project and approvals in visual
    order, each with a visible focus ring.
14. Arabic locale: rows start at the right, text is translated, nothing overflows at 320.
15. Reduced motion on: starters appear without a fade; nothing reflows when they appear.

## 7. Other surfaces

- **Public Desktop (Electron)** shows the hosted web app, so it gets everything above with no desktop
  change.
- **Retained Tauri desktop** (`apps/desktop/src/features/v3/DesktopShellV3.tsx`) uses
  `ChatInterface` and its own `EmptyState`; not changed. The registry and keys are ready if it is
  brought along later.
- **Mobile** (Expo) has no home starters and its own composer. Not changed here; record the
  difference in `audit/ledger/feature-surface-map.json` and propose the follow-up row in section 8.
  The registry is plain TypeScript and the keys live in the shared catalog, so mobile can reuse both.
- **Chrome and VS Code** have their own side-panel homes; not changed.
- **Shared contract.** `ROUTING_PROFILE_CHOICE_OPTIONS` and `tool-approval-policy.ts` are read by
  all six apps; this spec changes neither (sections 1.3 and 1.5).

## 8. Proposed register rows (for the wave's register writer)

- `WEB-HOME-NO-FIRST-STEP-01`, Medium, Web chat: the empty home offers no starter, no phone-width
  Upgrade, and icon-only Project, Style and approvals controls under the composer at phone width;
  closed by this spec.
- `WEB-SLASH-SKILLS-UNRANKED-01`, Low, Web chat: with nothing typed, the slash menu lists every
  bundled skill alphabetically after the commands; closed by section 1.4.
- `MOBILE-HOME-NO-STARTERS-01`, Low, Mobile: the mobile empty chat has no starters; follow-up.
- `WEB-MODEL-PICKER-STAYS-OPEN-01`, Low, Web chat: after a model is chosen on Free the picker
  stayed open until Escape (seen once, 2026-12-07 benchmark, first-use run); reproduce before
  recording. `apps/web/features/chat/components/Composer/ComposerFooter.tsx`.

## 9. Open points

- **Picker record.** The Auto and Fast rule needs its decision record (the next D number in
  `docs/decisions/2026-12-02-founder-decisions.md`) before section 1.5 is built; that record also
  settles R3-7 and whether "Instant" becomes "Fast" in the shared contract.
- **Promoted free model.** If the promoted model's first-screen row exists for a provider
  arrangement, moving it under More models is a business call for the owner.
- **Approval words.** E44's words for the non-asking modes are still to be chosen in the contract.
- **Style placement.** No line in the 2026-11-26 brief names Style; moving it into the + menu is an
  inference from "other actions should be reached through appropriate menus", set against the
  2026-09-05 founder-attributed comment. If the owner keeps Style on the face, the fallback is Style
  as a symbol-only control in the card's own row, after the +, never a third control in the row
  under the card.
- **Raw tool names.** Slash rows show "Needs create_office_file" (`SlashCommandMenu.tsx:96-97`); a
  user-facing name is a separate copy fix.
- **Onboarding text.** `apps/web/features/onboarding/lib/use-cases.ts` and `StarterPrompts.tsx` hold
  English literals outside the catalog; separate i18n fix.

## 10. As built

Sections 1.1 to 1.4 are built; section 1.5 is not. Where the code differs from the text above, the
code wins:

- **Icons.** `@agiworkforce/icons` has no `PenLine`; Write uses `Pencil`. The Connect icon is
  `ConnectorsGlyph` from the plus menu, now exported from `ComposerPlusMenu.tsx`.
- **Registry.** `HOME_STARTERS` carries a `requires` input (`imageGeneration` or `connectableApps`)
  instead of a free-form eligibility rule, and `selectHomeStarters` takes a function from that
  input to a boolean. The caller answers from the same entitlement hooks the + menu reads
  (`use-home-starter-eligibility.ts`).
- **Image starter.** It follows the plan answer the Create image row of the plus menu reads
  (`billingPolicyReady`, not Free, `canUseImages`) and the host. A Free account that has a limited
  image offer shows that row with a Limited badge but gets no Create image starter.
- **Fade.** The fade uses the `duration-quick` token (160 ms) rather than a literal 150.
- **Attach.** The chooser is opened from the composer's `starterRequest` effect; the file input's
  click paths are the + menu's Add photos & files row, the add-files shortcut and the starter, and
  each of the first two clears the Summarize marker.
- **Office predicate.** `officeFormatsNeedPaidPlan` lives in `apps/web/lib/chat-output-format.ts`
  (client-safe); `OFFICE_FILE_FORMATS_NEED_PAID_PLAN_MESSAGE` is in
  `managed-office-file-service.ts`, and the server-only `isFreePlanTier` lowercases and treats a
  missing plan as not Free, which the predicate keeps. When the server rule that limits Free to
  text files goes, this predicate and the slash filter go with it.
- **Style.** `StyleMenu` in `StyleMenu.tsx` is the preset and custom list without its trigger.
  The composer mounts it outside the + menu, anchored to the + button, so the delete confirmation
  survives a press inside it. The zero-prop `StyleSelector` stays for `ComposerFooter` and keeps its single export, so the
  footer tests that mock it are unaffected.
- **Ledger.** The feature-surface-map row is `home-starters`, mapped to S12.04. The Chrome side
  panel has its own prompt suggestions, acknowledged as a ledger disagreement.
- **Connector copy.** `common:newChat.connectors.optionalLink` is removed in all 12 locales;
  `dismiss` stays because the mobile app reads it.
