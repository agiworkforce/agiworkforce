# The frame of the chat: one first row, one side panel, one message box

Status: Current
Owner: Founder
Last updated: 2026-12-27

The founder asked on 2026-12-26 why the chat still looked unfinished beside the leading products, and
to study the newest screens of all of them before designing. The position of every part below comes from
that comparison. Colors, corners and line widths are owned by `packages/ui/design-tokens`, the rules of
the look by `docs/standards/ui-colour-and-interaction.md`, and the look itself by D-2026-12-26-02.

- **D-2026-12-27-01 The first row never moves.** The button that folds the list comes first, then the
  name of the product on the web, or back and forward in AGI Desktop, then Home and Code as one switch.
  They stand at the same place in Home, in Code, and whether the list is open or folded.
- **D-2026-12-27-02 A folded list leaves nothing behind.** Only its button and New chat stay, before the
  title. A strip of icons without words helped little and moved the button.
- **D-2026-12-27-03 One side panel.** Files, research, side chats, a council, an agent and the browser of
  AGI Desktop are tabs of one panel with one button, always the last in the header. A new feature that
  needs room beside the chat adds a tab and no panel of its own. What a chat made, read and is connected
  to stands in the Overview.
- **D-2026-12-27-04 The message box is one quiet row.** Model, effort and permission are plain words
  under it. It is the same box in Home and in Code, and both read
  `apps/web/features/chat/components/Composer/message-box.ts`. On the start page it never moves: a notice
  takes its room from the greeting above.
- **D-2026-12-27-05 A question takes the place of the message box.** It asks in words of the person,
  shows the content in full, and has Deny and Allow in sight. Past answers are in Settings, Capabilities,
  Approval history; the header has no button for them.

## How to go back

The change holds no migration. The width of the panel and the order of the Overview are kept in the
browser under `agi-side-panel`; an older version ignores them. Revert the commit titled "give the chat
one frame with home and code".
