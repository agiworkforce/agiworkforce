<!-- GENERATED FILE, do not edit.
     Source: apps/web, packages/ui
     Render: pnpm generate:web-frontend-docs
     Verify: pnpm check:web-frontend-docs -->

# Components

Every exported React component of the web app and of the two packages it shares with other surfaces, except the pages themselves. This is a list to look things up in. Which component to use for what, with its states and behaviour, is in `docs/architecture/web-frontend/components.md`.

| List | Holds | Components | With a sentence of purpose |
| --- | --- | --- | --- |
| [Components of the shared package ui](components-ui.md) | Small parts with no knowledge of accounts or data, used by the web app and other surfaces, imported from `@agiworkforce/ui`. | 185 | 13 |
| [Components of the shared package unified-chat](components-unified-chat.md) | The chat as every surface shows it, imported from `@agiworkforce/unified-chat`. They get their data and actions from the surface that uses them. | 128 | 14 |
| [Shared components of the web app](components-web-shared.md) | Used by more than one area of the web app, imported from `@shared/components`. | 53 | 20 |
| [Components of the public site](components-web-site.md) | The public pages, their parts and their scenes. | 307 | 150 |
| [Components of the chat feature](components-web-chat.md) | What the web app adds around the shared chat. | 228 | 47 |
| [Components of the other features](components-web-features.md) | Accounts, settings, Code, projects, schedules, the workspace console and the rest, by folder. | 565 | 183 |
| [Components beside a page](components-web-app.md) | Parts that stand in the folder of the page they were made for, under `apps/web/app`, and the providers around the pages. Pages, layouts and loading, error and not-found screens are in the lists of pages. | 71 | 9 |

## How to read an entry

- **Props** are read from the type the component declares, through types it takes from other files of the repository. A long type is cut at three dots; the file has the whole of it.
- **Default** is the value written where the component takes its props apart, or the default of its variant. An empty cell is an optional prop without one.
- **Also takes** names a type from an outside package, such as every attribute of a `button`. **Set when you leave it out** gives the defaults of those.
- **Imported by** counts files, without tests. The check compares only whether anything imports a component, not how many files do.
- **Used in** names the first of those files. A path without `apps` or `packages` at its front starts at `apps/web`.
- **Shown on** names the pages whose code reaches the component through imports, their layouts and their loading, error and not-found screens included. It is the widest answer: a part may appear only for some people, after a press or while something runs.
- **Built from** names what the component draws, the hooks it asks and the outside packages it uses. Icons, React and links are left out.
- **Described in** names the hand-written pages that speak of a component with this name. Where two components share a name, the page says which one it means.
- The number of files and these four lines are those of the last render: they change with the code around a component, so the check lets them age. Render again to be sure.
- **Tested in** names the test files beside the component, or, where there are none, tests elsewhere that import it. A test of a larger part may cover it too.
- The sentence under a name says what the component is for. It is the first one of the comment above it. Most components have no such comment. Then follow **Described in**, or read **Shown on** and the name of the folder.
- Left out: components that are not exported, those in tests, fixtures and stories, and a context provider that is exported from a file without markup.

## Components that no other file imports

Where the last column says `Yes`, the component is a part of another one in the same file. Where it says `No`, nothing in the repository shows it: it is left over, or offered to an app that does not take it yet. Check before you remove one.

| Component | File | Its own file uses it |
| --- | --- | --- |
| `CodeBlock` | `packages/ui/ui/src/directory/SkillFileViewer.tsx` | Yes |
| `RenderedBody` | `packages/ui/ui/src/directory/SkillFileViewer.tsx` | Yes |
| `AlertDialogOverlay` | `packages/ui/ui/src/primitives/AlertDialog.tsx` | Yes |
| `AlertDialogPortal` | `packages/ui/ui/src/primitives/AlertDialog.tsx` | Yes |
| `AlertDialogTrigger` | `packages/ui/ui/src/primitives/AlertDialog.tsx` | No |
| `DialogOverlay` | `packages/ui/ui/src/primitives/Dialog.tsx` | Yes |
| `DialogPortal` | `packages/ui/ui/src/primitives/Dialog.tsx` | Yes |
| `DrawerClose` | `packages/ui/ui/src/primitives/Drawer.tsx` | No |
| `DrawerDescription` | `packages/ui/ui/src/primitives/Drawer.tsx` | No |
| `DrawerFooter` | `packages/ui/ui/src/primitives/Drawer.tsx` | No |
| `DrawerHeader` | `packages/ui/ui/src/primitives/Drawer.tsx` | No |
| `DrawerOverlay` | `packages/ui/ui/src/primitives/Drawer.tsx` | Yes |
| `DrawerPortal` | `packages/ui/ui/src/primitives/Drawer.tsx` | Yes |
| `DrawerTrigger` | `packages/ui/ui/src/primitives/Drawer.tsx` | No |
| `DropdownMenuGroup` | `packages/ui/ui/src/primitives/DropdownMenu.tsx` | No |
| `DropdownMenuPortal` | `packages/ui/ui/src/primitives/DropdownMenu.tsx` | No |
| `Pagination` | `packages/ui/ui/src/primitives/Pagination.tsx` | No |
| `PaginationContent` | `packages/ui/ui/src/primitives/Pagination.tsx` | No |
| `PaginationEllipsis` | `packages/ui/ui/src/primitives/Pagination.tsx` | No |
| `PaginationItem` | `packages/ui/ui/src/primitives/Pagination.tsx` | No |
| `PaginationLink` | `packages/ui/ui/src/primitives/Pagination.tsx` | Yes |
| `PaginationNext` | `packages/ui/ui/src/primitives/Pagination.tsx` | No |
| `PaginationPrevious` | `packages/ui/ui/src/primitives/Pagination.tsx` | No |
| `PromptDialog` | `packages/ui/ui/src/primitives/PromptDialog.tsx` | Yes |
| `ResizeHandle` | `packages/ui/ui/src/primitives/ResizeHandle.tsx` | No |
| `ScrollBar` | `packages/ui/ui/src/primitives/ScrollArea.tsx` | No |
| `SelectScrollDownButton` | `packages/ui/ui/src/primitives/Select.tsx` | Yes |
| `SelectScrollUpButton` | `packages/ui/ui/src/primitives/Select.tsx` | Yes |
| `SelectSeparator` | `packages/ui/ui/src/primitives/Select.tsx` | No |
| `Separator` | `packages/ui/ui/src/primitives/Separator.tsx` | No |
| `SheetFooter` | `packages/ui/ui/src/primitives/Sheet.tsx` | No |
| `SheetOverlay` | `packages/ui/ui/src/primitives/Sheet.tsx` | Yes |
| `SheetPortal` | `packages/ui/ui/src/primitives/Sheet.tsx` | Yes |
| `SkeletonCard` | `packages/ui/ui/src/primitives/Skeleton.tsx` | No |
| `SkeletonChatMessage` | `packages/ui/ui/src/primitives/Skeleton.tsx` | No |
| `SkeletonFormField` | `packages/ui/ui/src/primitives/Skeleton.tsx` | No |
| `SkeletonListItem` | `packages/ui/ui/src/primitives/Skeleton.tsx` | No |
| `SkeletonTableRow` | `packages/ui/ui/src/primitives/Skeleton.tsx` | No |
| `SkeletonText` | `packages/ui/ui/src/primitives/Skeleton.tsx` | Yes |
| `ThemeToggle` | `packages/ui/ui/src/primitives/ThemeToggle.tsx` | No |
| `TooltipLabel` | `packages/ui/ui/src/sidebar/SidebarHead.tsx` | Yes |
| `ChatInputToolbar` | `packages/ui/unified-chat/src/components/ChatInputToolbar.tsx` | No |
| `CommandPalette` | `packages/ui/unified-chat/src/components/CommandPalette.tsx` | No |
| `RewindTimelineContainer` | `packages/ui/unified-chat/src/components/RewindTimeline.tsx` | No |
| `SendPreview` | `packages/ui/unified-chat/src/components/SendPreview.tsx` | No |
| `ToolTimeline` | `packages/ui/unified-chat/src/components/ToolTimeline.tsx` | No |
| `MemberAvatar` | `apps/web/shared/components/people/MemberPicker.tsx` | Yes |
| `PlanPiece` | `apps/web/features/site/features/Boxes.tsx` | No |
| `ComposerStop` | `apps/web/features/marketing/components/app-preview/AppPreviews.tsx` | Yes |
| `PluginsGlyph` | `apps/web/features/chat/components/Composer/ComposerPlusMenu.tsx` | Yes |
| `ShareModal` | `apps/web/features/chat/components/ImageGenerationCard.tsx` | Yes |
| `PluginDraftCard` | `apps/web/features/chat/components/PluginDraftCard.tsx` | Yes |
| `McpAppCallArguments` | `apps/web/features/chat/components/messages/cards/McpAppCard.tsx` | Yes |
| `AgentWebsitesField` | `apps/web/features/agents/components/AgentConfigForm.tsx` | Yes |
| `ChangedFile` | `apps/web/features/code/components/CodeDiffFile.tsx` | No |
| `MakerMark` | `apps/web/features/code/components/CodeModelPanel.tsx` | Yes |
| `LocalTerminal` | `apps/web/features/code/components/LocalTerminal.tsx` | Yes |
| `LocalTerminalDock` | `apps/web/features/code/components/LocalTerminal.tsx` | Yes |
| `ConnectorConsentDialog` | `apps/web/features/connectors/components/ConnectorConsentDialog.tsx` | Yes |
| `CouncilNumberField` | `apps/web/features/council/components/CouncilLimitFields.tsx` | Yes |
| `WebPushToggle` | `apps/web/features/notifications/components/WebPushToggle.tsx` | No |
| `RemoteComputerLink` | `apps/web/features/remote-dispatch/components/RemoteComputerLink.tsx` | No |
| `RemoteComputerPage` | `apps/web/features/remote-dispatch/components/RemoteComputerPage.tsx` | Yes |
| `ApiKeysPanel` | `apps/web/features/settings/components/Settings/ApiKeys.tsx` | Yes |
| `SitesEmptyState` | `apps/web/features/sites/components/SitesPage.tsx` | Yes |
| `ConversationRows` | `apps/web/features/support/components/MessengerHome.tsx` | Yes |
