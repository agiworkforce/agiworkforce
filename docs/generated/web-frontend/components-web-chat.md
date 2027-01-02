<!-- GENERATED FILE, do not edit.
     Source: apps/web/features/chat/
     Render: pnpm generate:web-frontend-docs
     Verify: pnpm check:web-frontend-docs -->

# Components of the chat feature

What the web app adds around the shared chat. How to read an entry, and the other lists, are in [components.md](components.md).

## `apps/web/features/chat/components`

### ChatConversationBoundary

Keeps a broken conversation from taking the app shell with it.

File: [`ChatConversationBoundary.tsx`](../../../apps/web/features/chat/components/ChatConversationBoundary.tsx). Imported by 1 file of the web app. Tested in `__tests__/ChatConversationBoundary.test.tsx`.

Used in: `features/chat/pages/WebChatPage.tsx`.

Shown on: 25 chat pages, such as `/chat`, `/chat/[sessionId]`.

Built from: `ChatFailureNotice`, `SectionErrorBoundary`.

Described in: [implementation.md](../../../docs/architecture/web-frontend/implementation.md), [pages-chat.md](../../../docs/architecture/web-frontend/pages-chat.md).

| Prop | Type | Default |
| --- | --- | --- |
| `children` | `ReactNode` | required |
| `homeHref` | `string` |  |

### ChatFailureNotice

What the user sees when a conversation fails to render.

File: [`ChatFailureNotice.tsx`](../../../apps/web/features/chat/components/ChatFailureNotice.tsx). Imported by 3 files of the web app. Tested in `__tests__/ChatLook.test.tsx`.

Used in: `app/chat/error.tsx`, `features/chat/components/ChatConversationBoundary.tsx`, `features/chat/pages/WebChatPage.tsx`.

Shown on: 25 chat pages, such as `/chat`, `/chat/[sessionId]`.

Built from: `Button`; the hooks `useFriendlyErrorCopy`, `useRecoveryAction`, `useUiTranslation`.

Described in: [components.md](../../../docs/architecture/web-frontend/components.md), [pages-chat.md](../../../docs/architecture/web-frontend/pages-chat.md).

| Prop | Type | Default |
| --- | --- | --- |
| `error` | `Error & { digest?: string }` | required |
| `onRetry` | `() => void` | required |
| `homeHref` | `string` | `'/chat'` |

### ChatLoadingSkeleton

The wait for the code of a chat in a window without the list, such as Quick Ask.

File: [`ChatLoadingSkeleton.tsx`](../../../apps/web/features/chat/components/ChatLoadingSkeleton.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/chat/components/WebChatRoot.tsx`.

Shown on: 25 chat pages, such as `/chat`, `/chat/[sessionId]`.

Built from: `Spinner`.

No props.

### ChatStreamRuntimeProvider

File: [`ChatStreamRuntimeProvider.tsx`](../../../apps/web/features/chat/components/ChatStreamRuntimeProvider.tsx). Imported by 2 files of the web app. Tested in `ChatStreamRuntimeProvider.test.tsx`.

Used in: `app/chat/layout.tsx`, `app/quick-ask/layout.tsx`.

Shown on: 26 chat pages, such as `/chat`, `/chat/[sessionId]`.

Built from: `ChatStreamRuntimeContext`; the hook `useChatStream`.

Described in: [implementation.md](../../../docs/architecture/web-frontend/implementation.md), [overview.md](../../../docs/architecture/web-frontend/overview.md).

| Prop | Type | Default |
| --- | --- | --- |
| `children` | `ReactNode` | required |

### ChatsAndTasksList

File: [`ChatsAndTasksList.tsx`](../../../apps/web/features/chat/components/ChatsAndTasksList.tsx). Imported by 1 file of the web app. Tested in `__tests__/ChatsAndTasksList.test.tsx`.

Used in: `app/chat/chats/page.tsx`.

Shown on: `/chat/chats`.

Built from: `Button`, `ChatsAndTasksRow`, `DropdownMenu`, `DropdownMenuContent`, `DropdownMenuItem`, `DropdownMenuRadioGroup`, `DropdownMenuRadioItem`, `DropdownMenuTrigger` and 5 more; the hooks `useChatStore`, `useConfirmAction`, `useConversationTitleSearch`, `useConversations`, `useGuardedRouter`, `useManagedCloudProjects` and 2 more.

Described in: [pages-chat-other-views.md](../../../docs/architecture/web-frontend/pages-chat-other-views.md).

No props.

### ConnectorConnectCard

The card's "This will request" list arrives with the tool failure and can carry scopes a provider's challenge named, which the Reconnect link never asks for.

File: [`ConnectorConnectCard.tsx`](../../../apps/web/features/chat/components/ConnectorConnectCard.tsx). Imported by 1 file of the web app. Tested in `__tests__/ConnectorConnectCard.test.tsx`.

Used in: `features/chat/components/messages/ToolTimeline.tsx`.

Shown on: 98 pages (66 account, 27 chat, 5 public).

Built from: `ConnectorConnectCard`; the hook `useRequestedConnectorPermissions`.

| Prop | Type | Default |
| --- | --- | --- |
| `request` | `ConnectorConnectRequest` | required |
| `onRetryTurn` | `() => void` |  |
| `className` | `string` |  |

### ContextWindowFullNotice

File: [`ContextWindowFullNotice.tsx`](../../../apps/web/features/chat/components/ContextWindowFullNotice.tsx). Imported by 1 file of the web app. Tested in `__tests__/ContextWindowFullNotice.test.tsx`.

Used in: `features/chat/pages/WebChatPage.tsx`.

Shown on: 25 chat pages, such as `/chat`, `/chat/[sessionId]`.

Built from: `ContextWindowFullCard`; the hook `useConversationContinuation`.

Described in: [pages-chat-message-box.md](../../../docs/architecture/web-frontend/pages-chat-message-box.md), [pages-chat.md](../../../docs/architecture/web-frontend/pages-chat.md).

| Prop | Type | Default |
| --- | --- | --- |
| `lastMessage` | `TurnMessage \| undefined` | required |
| `refusedText` | `string \| null` | required |
| `conversationId` | `string \| null` | required |
| `isTemporary` | `boolean` | required |
| `holdsLocalOrOwnKeyMessages` | `boolean` | required |
| `planTier` | `string \| null \| undefined` | required |
| `onUpgrade` | `() => void` | required |
| `onOpenConversation` | `(conversationId: string) => void` | required |
| `onStartNewChat` | `(draft: string \| null) => void` | required |
| `className` | `string` |  |

### ConversationTitleMenu

File: [`ConversationTitleMenu.tsx`](../../../apps/web/features/chat/components/ConversationTitleMenu.tsx). Imported by 1 file of the web app. Tested in `__tests__/ConversationTitleMenu.agiWork.test.tsx`, `__tests__/ConversationTitleMenu.test.tsx`.

Used in: `features/chat/pages/WebChatPage.tsx`.

Shown on: 25 chat pages, such as `/chat`, `/chat/[sessionId]`.

Built from: `DropdownMenu`, `DropdownMenuContent`, `DropdownMenuItem`, `DropdownMenuSeparator`, `DropdownMenuSub`, `DropdownMenuSubContent`, `DropdownMenuSubTrigger`, `DropdownMenuTrigger` and 2 more; the hook `useUiTranslation`.

Described in: [pages-chat.md](../../../docs/architecture/web-frontend/pages-chat.md).

| Prop | Type | Default |
| --- | --- | --- |
| `title` | `string` | required |
| `agiWork` | `boolean` | `false` |
| `archived` | `boolean` | `false` |
| `projects` | `ReadonlyArray<{ id: string; name: string }>` | required |
| `projectId` | `string \| null` | `null` |
| `onRename` | `(title: string) => void \| Promise<boolean>` | required |
| `onMoveToProject` | `(projectId: string \| null) => void` |  |
| `onArchiveToggle` | `() => void` |  |
| `onDelete` | `() => void` | required |
| `pinned` | `boolean` | `false` |
| `onPinToggle` | `() => void` |  |
| `unread` | `boolean` | `false` |
| `onUnreadToggle` | `() => void` |  |
| `onCopyLink` | `() => void` |  |
| `onPrint` | `() => void` |  |
| `onExport` | `(format: ExportFormat) => void` |  |
| `onShare` | `() => void` |  |
| `onFork` | `() => void` |  |
| `onCopyMarkdown` | `() => void` |  |
| `onEditInstructions` | `() => void` |  |
| `hasInstructions` | `boolean` | `false` |

### ConversationTitlePlaceholder

The header keeps the title slot while a conversation loads, so the row does not collapse and then push the trailing controls when the name arrives.

File: [`ConversationTitleMenu.tsx`](../../../apps/web/features/chat/components/ConversationTitleMenu.tsx). Imported by 1 file of the web app. Tested in `__tests__/ConversationTitleMenu.test.tsx`.

Used in: `features/chat/pages/WebChatPage.tsx`.

Shown on: 25 chat pages, such as `/chat`, `/chat/[sessionId]`.

Built from: `Skeleton`; the hook `useUiTranslation`.

No props.

### DraftConflictDialog

File: [`DraftConflictDialog.tsx`](../../../apps/web/features/chat/components/DraftConflictDialog.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/chat/pages/WebChatPage.tsx`.

Shown on: 25 chat pages, such as `/chat`, `/chat/[sessionId]`.

Built from: `Button`, `Dialog`, `DialogContent`, `DialogDescription`, `DialogFooter`, `DialogHeader`, `DialogTitle`, `DraftVersion`; the hook `useChatStore`.

Described in: [pages-chat-message-box.md](../../../docs/architecture/web-frontend/pages-chat-message-box.md).

| Prop | Type | Default |
| --- | --- | --- |
| `conflict` | `OpenDraftConflict \| null` | required |
| `onResolve` | `(keep: 'mine' \| 'theirs') => void` | required |
| `onClose` | `() => void` | required |

### FollowUpSuggestions

File: [`FollowUpSuggestions.tsx`](../../../apps/web/features/chat/components/FollowUpSuggestions.tsx). Imported by 1 file of the web app. Tested in `FollowUpSuggestions.test.tsx`.

Used in: `features/chat/components/messages/ChatMessageList.tsx`.

Shown on: 25 chat pages, such as `/chat`, `/chat/[sessionId]`.

Described in: [components.md](../../../docs/architecture/web-frontend/components.md), [pages-chat.md](../../../docs/architecture/web-frontend/pages-chat.md).

| Prop | Type | Default |
| --- | --- | --- |
| `lastAssistantContent` | `string` | required |
| `lastUserContent` | `string` |  |
| `onSelect` | `(prompt: string) => void` | required |
| `isGenerating` | `boolean` | `false` |
| `isUserTyping` | `boolean` | `false` |
| `messageCount` | `number` | `0` |
| `suggestions` | `readonly string[]` |  |
| `keywordFallback` | `boolean` | `true` |
| `searched` | `boolean` | `false` |
| `searchUnavailable` | `boolean` | `false` |
| `className` | `string` |  |

### HomeActiveTasks

The work this person left open, one press away; the Tasks page holds the rest.

File: [`HomeActiveTasks.tsx`](../../../apps/web/features/chat/components/HomeActiveTasks.tsx). Imported by 1 file of the web app. Tested in `__tests__/HomeActiveTasks.test.tsx`.

Used in: `features/chat/pages/WebChatPage.tsx`.

Shown on: 25 chat pages, such as `/chat`, `/chat/[sessionId]`.

Built from: `Button`, `Spinner`; the hooks `useAccountReadFailed`, `useAccountReading`, `useAuthStore`, `useOnlineStatus`, `useRereadAccount`, `useTranslation`.

Described in: [pages-chat.md](../../../docs/architecture/web-frontend/pages-chat.md).

No props.

### ImageGenerationCard

File: [`ImageGenerationCard.tsx`](../../../apps/web/features/chat/components/ImageGenerationCard.tsx). Imported by 2 files of the web app. Tested in `ImageGenerationCard.test.tsx`, `__tests__/ImageGenerationCard.a11y.test.tsx`.

Used in: `features/chat/components/messages/MessageBubble.tsx`, `features/chat/components/messages/cards/ImageToolCard.tsx`.

Shown on: 27 pages (1 account, 26 chat).

Built from: `EditPanel`, `GeneratingCard`, `ImageLightbox`, `ResultCard`, `ShareModal`; the hook `useChatStore`.

Described in: [pages-chat.md](../../../docs/architecture/web-frontend/pages-chat.md).

| Prop | Type | Default |
| --- | --- | --- |
| `imageUrl` | `string` |  |
| `isGenerating` | `boolean` | `!imageUrl` |
| `prompt` | `string` | `''` |
| `aspectRatio` | `ImageAspectRatio` |  |
| `modelId` | `string` |  |
| `retryAt` | `string` |  |
| `previousVersions` | `ImageVersion[]` |  |
| `reasonShown` | `boolean` | `false` |
| `onRegenerate` | `(opts: ImageRevisionRequest) => Promise<string>` |  |

### ShareModal

File: [`ImageGenerationCard.tsx`](../../../apps/web/features/chat/components/ImageGenerationCard.tsx). Imported by no other file. Tested in `ImageGenerationCard.test.tsx`, `__tests__/ImageGenerationCard.a11y.test.tsx`.

Built from: the hook `useDialogKeyboard`.

| Prop | Type | Default |
| --- | --- | --- |
| `imageUrl` | `string` | required |
| `prompt` | `string` | required |
| `onClose` | `() => void` | required |
| `mediaKind` | `'image' \| 'video'` | `'image'` |

### ImageLightbox

File: [`ImageLightbox.tsx`](../../../apps/web/features/chat/components/ImageLightbox.tsx). Imported by 2 files of the web app. Tested in `__tests__/ImageLightbox.test.tsx`.

Used in: `features/chat/components/ImageGenerationCard.tsx`, `features/chat/components/messages/MessageBubble.tsx`.

Shown on: 27 pages (1 account, 26 chat).

Built from: the hook `useDialogKeyboard`.

Described in: [pages-chat.md](../../../docs/architecture/web-frontend/pages-chat.md).

| Prop | Type | Default |
| --- | --- | --- |
| `images` | `LightboxImage[]` | required |
| `initialIndex` | `number` | `0` |
| `onClose` | `() => void` | required |
| `onEdit` | `() => void` |  |

### ImageTranscriptRecoveryNotice

File: [`ImageTranscriptRecoveryNotice.tsx`](../../../apps/web/features/chat/components/ImageTranscriptRecoveryNotice.tsx). Imported by 1 file of the web app. Tested in `ImageTranscriptRecoveryNotice.test.tsx`.

Used in: `features/chat/pages/WebChatPage.tsx`.

Shown on: 25 chat pages, such as `/chat`, `/chat/[sessionId]`.

Built from: `NoticeCard`.

Described in: [pages-chat-message-box.md](../../../docs/architecture/web-frontend/pages-chat-message-box.md).

| Prop | Type | Default |
| --- | --- | --- |
| `phase` | `ImageTranscriptRecoveryPhase` | required |
| `resultKind` | `'asset' \| 'generation-failure'` |  |
| `retrying` | `boolean` | required |
| `onRetry` | `() => void \| Promise<void>` | required |
| `onDismiss` | `() => void` | required |

### InlinePaywallCard

File: [`InlinePaywallCard.tsx`](../../../apps/web/features/chat/components/InlinePaywallCard.tsx). Imported by 1 file of the web app. Tested in `__tests__/InlinePaywallCard.freeCapacity.test.tsx`, `__tests__/InlinePaywallCard.freeLimit.test.tsx`, `__tests__/InlinePaywallCard.outOfChat.test.tsx`, `__tests__/InlinePaywallCard.test.tsx`.

Used in: `features/chat/components/messages/ChatMessageList.tsx`.

Shown on: 25 chat pages, such as `/chat`, `/chat/[sessionId]`.

Built from: `Button`, `Card`, `CardContent`, `CardFooter`, `CardHeader`, `CardTitle`, `CtaButtons`, `FeatureIcon` and 3 more.

Described in: [pages-chat.md](../../../docs/architecture/web-frontend/pages-chat.md).

| Prop | Type | Default |
| --- | --- | --- |
| `feature` | `PaywallFeature` | required |
| `currentTier` | `UserTier` | required |
| `requiredTier` | `RequiredTier` | required |
| `reason` | `string` | `EMPTY_REASON` |
| `showUpgradeCta` | `boolean` | `true` |
| `suggestStandardModel` | `boolean` | `false` |
| `resetLabel` | `string` | `EMPTY_REASON` |
| `recoveryAction` | `PaywallRecoveryAction` | `'upgrade'` |
| `freeCapacity` | `FreeCapacityRecovery` |  |
| `freeLimit` | `FreeLimitRecovery` |  |
| `onUpgrade` | `() => void` | required |
| `onDismiss` | `() => void` | required |
| `alternativeModel` | `{ id: string; name: string }` |  |
| `onSwitchModel` | `(modelId: string) => void` |  |

### PluginDraftCard

File: [`PluginDraftCard.tsx`](../../../apps/web/features/chat/components/PluginDraftCard.tsx). Imported by no other file. Tested in `__tests__/PluginDraftCard.test.tsx`.

Built from: `Spinner`.

| Prop | Type | Default |
| --- | --- | --- |
| `draft` | `PluginDraft` | required |
| `className` | `string` |  |

### TurnPluginDraftCard

File: [`PluginDraftCard.tsx`](../../../apps/web/features/chat/components/PluginDraftCard.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/chat/components/messages/MessageBubble.tsx`.

Shown on: 26 pages (1 account, 25 chat).

Built from: `PluginDraftCard`, `StoredPluginDraftCard`; the hook `useChatStore`.

| Prop | Type | Default |
| --- | --- | --- |
| `activity` | `Pick<AgentActivityState, 'entries'>` |  |
| `tools` | `readonly ToolEntry[]` |  |
| `className` | `string` |  |

### RegionSelector

File: [`RegionSelector.tsx`](../../../apps/web/features/chat/components/RegionSelector.tsx). Imported by 2 files of the web app. No test imports it.

Used in: `features/chat/components/Composer/ImageMaskDialog.tsx`, `features/chat/components/ImageGenerationCard.tsx`.

Shown on: 27 pages (1 account, 26 chat).

| Prop | Type | Default |
| --- | --- | --- |
| `imageUrl` | `string` | required |
| `onMaskChange` | `(mask: File \| null) => void` | required |

### SandboxedIframe

File: [`SandboxedIframe.tsx`](../../../apps/web/features/chat/components/SandboxedIframe.tsx). Imported by 4 files of the web app. Tested in `SandboxedIframe.origin.test.tsx`, `SandboxedIframe.test.tsx`.

Used in: `app/shared-artifact/[token]/PublishedArtifactView.tsx`, `features/chat/components/artifacts/ArtifactPreview.tsx`, `features/chat/components/artifacts/InlineInteractiveArtifact.tsx`, `features/sites/components/SiteThumbnail.tsx`.

Shown on: 29 pages (1 account, 26 chat, 2 public).

Built from: the package `next-themes`.

Described in: [pages-chat-side-panel.md](../../../docs/architecture/web-frontend/pages-chat-side-panel.md).

| Prop | Type | Default |
| --- | --- | --- |
| `payload` | `ArtifactRenderPayload` | required |
| `fallbackSrcDoc` | `string` | required |
| `title` | `string` | required |
| `className` | `string` |  |
| `style` | `React.CSSProperties` |  |
| `refreshKey` | `number` | `0` |
| `onRenderError` | `(error: string) => void` |  |
| `onRuntimeError` | `(error: ArtifactRuntimeError) => void` |  |
| `runtime` | `ArtifactRuntimeHost` |  |
| `picker` | `SandboxedIframePicker` |  |

### TemporaryChatState

The word after the title of a chat that is not kept; it opens what that means.

File: [`TemporaryChatState.tsx`](../../../apps/web/features/chat/components/TemporaryChatState.tsx). Imported by 1 file of the web app. Tested in `__tests__/ChatLook.test.tsx`.

Used in: `features/chat/pages/WebChatPage.tsx`.

Shown on: 25 chat pages, such as `/chat`, `/chat/[sessionId]`.

Built from: `Popover`, `PopoverContent`, `PopoverTrigger`, `Switch`; the hook `useUiTranslation`.

| Prop | Type | Default |
| --- | --- | --- |
| `personalized` | `boolean` | required |
| `onPersonalizedChange` | `(personalized: boolean) => void` | required |

### ThinkingBlock

File: [`ThinkingBlock.tsx`](../../../apps/web/features/chat/components/ThinkingBlock.tsx). Imported by 1 file of the web app. Tested in `ThinkingBlock.test.tsx`.

Used in: `features/chat/components/messages/MessageBubble.tsx`.

Shown on: 26 pages (1 account, 25 chat).

Built from: `MarkdownContent`, `StreamingMarkdownContent`.

Described in: [components.md](../../../docs/architecture/web-frontend/components.md), [responsive-and-accessibility.md](../../../docs/architecture/web-frontend/responsive-and-accessibility.md).

| Prop | Type | Default |
| --- | --- | --- |
| `content` | `string` | required |
| `isStreaming` | `boolean` | required |
| `startedAt` | `string` |  |
| `completedAt` | `string` |  |
| `durationSeconds` | `number` |  |
| `defaultExpanded` | `boolean` |  |

### ToolCallCard

File: [`ToolCallCard.tsx`](../../../apps/web/features/chat/components/ToolCallCard.tsx). Imported by 1 file of the web app. Tested in `ToolCallCard.test.ts`.

Used in: `features/chat/components/messages/ToolTimeline.tsx`.

Shown on: 98 pages (66 account, 27 chat, 5 public).

Built from: `ToolCallCard`.

Described in: [components.md](../../../docs/architecture/web-frontend/components.md).

| Prop | Type | Default |
| --- | --- | --- |
| `toolCall` | `ToolCall` | required |
| `onCancel` | `(id: string) => void` |  |
| `onApprove` | `(id: string) => void` |  |
| `onReject` | `(id: string) => void` |  |
| `expired` | `boolean` |  |
| `onResend` | `(id: string) => void` |  |
| `showParameters` | `boolean` | `true` |
| `className` | `string` |  |

### UnavailableModelNotice

File: [`UnavailableModelNotice.tsx`](../../../apps/web/features/chat/components/UnavailableModelNotice.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/chat/pages/WebChatPage.tsx`.

Shown on: 25 chat pages, such as `/chat`, `/chat/[sessionId]`.

Built from: `NoticeCard`.

Described in: [pages-chat-message-box.md](../../../docs/architecture/web-frontend/pages-chat-message-box.md).

| Prop | Type | Default |
| --- | --- | --- |
| `substitution` | `ModelSubstitution \| null` | required |
| `onUseSuccessor` | `(modelId: string) => void` | required |
| `onDismiss` | `() => void` | required |

### WebChatRoot

File: [`WebChatRoot.tsx`](../../../apps/web/features/chat/components/WebChatRoot.tsx). Imported by 5 files of the web app. Tested in `__tests__/WebChatRoot.loading.test.tsx`.

Used in: `app/chat/[sessionId]/page.tsx`, `app/chat/not-found.tsx`, `app/chat/page.tsx`, `app/quick-ask/[sessionId]/page.tsx` and 1 more.

Shown on: 25 chat pages, such as `/chat`, `/chat/[sessionId]`.

Built from: `ChatPage`, `CompactChatPage`; the hook `useNewChatEntry`.

Described in: [overview.md](../../../docs/architecture/web-frontend/overview.md), [pages-chat.md](../../../docs/architecture/web-frontend/pages-chat.md).

| Prop | Type | Default |
| --- | --- | --- |
| `compact` | `boolean` | `false` |

### WorkUsageCard

File: [`WorkUsageCard.tsx`](../../../apps/web/features/chat/components/WorkUsageCard.tsx). Imported by 1 file of the web app. Tested in `WorkUsageCard.test.tsx`.

Used in: `features/chat/components/Composer/ChatComposerNew.tsx`.

Shown on: 25 chat pages, such as `/chat`, `/chat/[sessionId]`.

Built from: `Button`, `Dialog`, `DialogContent`, `DialogDescription`, `DialogHeader`, `DialogTitle`, `TopUpPanel`.

| Prop | Type | Default |
| --- | --- | --- |
| `creditTopUpTier` | `string \| undefined` |  |
| `action` | `WorkUsageCardAction \| undefined` |  |
| `resetLabel` | `string \| null \| undefined` |  |
| `footer` | `ReactNode` |  |

## `apps/web/features/chat/components/Composer`

### AnchoredComposerMenu

File: [`AnchoredComposerMenu.tsx`](../../../apps/web/features/chat/components/Composer/AnchoredComposerMenu.tsx). Imported by 5 files of the web app. Tested in `AnchoredComposerMenu.test.tsx`.

Used in: `features/chat/components/Composer/ChatComposerNew.tsx`, `features/chat/components/Composer/ComposerPlusMenu.tsx`, `features/chat/components/Composer/SlashCommandMenu.tsx`, `features/chat/components/Composer/StyleMenu.tsx` and 1 more.

Shown on: 27 pages (2 account, 25 chat).

Described in: [components.md](../../../docs/architecture/web-frontend/components.md), [responsive-and-accessibility.md](../../../docs/architecture/web-frontend/responsive-and-accessibility.md).

| Prop | Type | Default |
| --- | --- | --- |
| `anchorRef` | `React.RefObject<HTMLElement \| null>` | required |
| `open` | `boolean` | required |
| `align` | `'start' \| 'end'` | `'start'` |
| `contentRef` | `React.RefObject<HTMLDivElement \| null>` |  |
| `className` | `string` |  |
| `label` | `string` | required |
| `autoFocusFirstItem` | `boolean` | `true` |
| `onRequestClose` | `() => void` |  |
| `matchAnchorWidth` | `boolean` | `false` |
| `children` | `React.ReactNode` | required |

### AttachmentPreview

File: [`AttachmentPreview.tsx`](../../../apps/web/features/chat/components/Composer/AttachmentPreview.tsx). Imported by 3 files of the web app. Tested in `AttachmentPreview.staged.test.tsx`, `AttachmentPreview.test.tsx`.

Used in: `features/chat/components/Composer/ChatComposerNew.tsx`, `features/code/components/CodeComposer.tsx`, `features/code/components/LocalSessionPanel.tsx`.

Shown on: 27 pages (2 account, 25 chat).

Built from: `DocumentChip`, `ImageThumbnail`; the package `framer-motion`.

Described in: [components.md](../../../docs/architecture/web-frontend/components.md).

| Prop | Type | Default |
| --- | --- | --- |
| `previews` | `AttachmentPreviewData[]` | required |
| `onRemove` | `(index: number) => void` | required |
| `onLastRemovedByKey` | `() => void` |  |
| `statuses` | `ReadonlyArray<AttachmentUploadVisualStatus \| undefined>` |  |
| `onRetry` | `(index: number) => void` |  |
| `disableRemove` | `boolean` |  |
| `numberImages` | `boolean` | `false` |
| `className` | `string` |  |

### BoxColumn

The notices and the message box, which move above the phone's keyboard as one.

File: [`BoxColumn.tsx`](../../../apps/web/features/chat/components/Composer/BoxColumn.tsx). Imported by 1 file of the web app. Tested in `__tests__/BoxColumn.test.tsx`.

Used in: `features/chat/pages/WebChatPage.tsx`.

Shown on: 25 chat pages, such as `/chat`, `/chat/[sessionId]`.

Built from: `ColumnMovesContext`; the hook `useSoftKeyboardInset`.

Described in: [components.md](../../../docs/architecture/web-frontend/components.md), [pages-chat.md](../../../docs/architecture/web-frontend/pages-chat.md), [responsive-and-accessibility.md](../../../docs/architecture/web-frontend/responsive-and-accessibility.md).

| Prop | Type | Default |
| --- | --- | --- |
| `children` | `ReactNode` | required |

### ChatComposerNew

File: [`ChatComposerNew.tsx`](../../../apps/web/features/chat/components/Composer/ChatComposerNew.tsx). Imported by 2 files of the web app. Tested in `ChatComposerNew.attachmentPending.test.tsx`, `ChatComposerNew.attachmentSources.test.tsx`, `ChatComposerNew.blockedSendRestore.test.tsx`, `ChatComposerNew.chatSlashCommands.test.tsx`, `ChatComposerNew.codePaste.test.tsx`, `ChatComposerNew.density.test.tsx`, `ChatComposerNew.draftNeverReturns.test.tsx`, `ChatComposerNew.draftPersistence.test.tsx`, `ChatComposerNew.draftReload.test.tsx`, `ChatComposerNew.draftRestore.test.tsx`, `ChatComposerNew.editorArm.test.tsx`, `ChatComposerNew.failedSendRestore.test.tsx`, `ChatComposerNew.focusRing.test.tsx`, `ChatComposerNew.followUpQueue.test.tsx`, `ChatComposerNew.followUpSteer.test.tsx`, `ChatComposerNew.freeModelPromotionSearch.test.tsx`, `ChatComposerNew.homeStarters.test.tsx`, `ChatComposerNew.imageRequest.test.tsx`, `ChatComposerNew.imeComposition.test.tsx`, `ChatComposerNew.largePaste.test.tsx`, `ChatComposerNew.localAttachments.test.tsx`, `ChatComposerNew.mediaChips.test.tsx`, `ChatComposerNew.mentionMenu.test.tsx`, `ChatComposerNew.mobileFooter.test.tsx`, `ChatComposerNew.portaledMenus.test.tsx`, `ChatComposerNew.pressBurst.test.tsx`, `ChatComposerNew.question.test.tsx`, `ChatComposerNew.searchAllowanceDefer.test.tsx`, `ChatComposerNew.searchCommand.test.tsx`, `ChatComposerNew.searchGateTimeWords.test.tsx`, `ChatComposerNew.sendContract.test.tsx`, `ChatComposerNew.sendPending.test.tsx`, `ChatComposerNew.shortcuts.test.tsx`, `ChatComposerNew.temporaryChat.test.tsx`, `ChatComposerNew.test.tsx`, `ChatComposerNew.uploadOnAttach.test.tsx`, `ChatComposerNew.usageBlock.test.tsx`, `ChatComposerNew.videoInputImages.test.tsx`, `ChatComposerNew.visualIntent.test.tsx`.

Used in: `app/chat/projects/[id]/page.tsx`, `features/chat/pages/WebChatPage.tsx`.

Shown on: 25 chat pages, such as `/chat`, `/chat/[sessionId]`.

Built from: `AnchoredComposerMenu`, `AttachmentPreview`, `BrowserToolsDialog`, `ComposerApprovalModeControl`, `ComposerFooter`, `ComposerInput`, `ComposerPlusMenu`, `CouncilComposerCost` and 18 more; the hooks `useAccountResponseStyles`, `useActiveStyleName`, `useAgiWorkAccess`, `useAttachments`, `useBillingStore`, `useBoxYieldsToQuestion` and 35 more; the package `next/navigation`.

Described in: [components.md](../../../docs/architecture/web-frontend/components.md), [coverage.md](../../../docs/architecture/web-frontend/coverage.md), [overview.md](../../../docs/architecture/web-frontend/overview.md), [pages-chat-message-box.md](../../../docs/architecture/web-frontend/pages-chat-message-box.md), [pages-chat.md](../../../docs/architecture/web-frontend/pages-chat.md).

| Prop | Type | Default |
| --- | --- | --- |
| `onSend` | `( content: string, attachments?: File[], skillId?: string, meta?: ComposerSendMeta, isCurrent?: () => boolean)...` | required |
| `conversationId` | `string \| null` | `null` |
| `toggleScope` | `string` |  |
| `councilBlockedReason` | `string \| null` |  |
| `projectId` | `string \| null` | `null` |
| `isLoading` | `boolean` | `false` |
| `awaitingApproval` | `boolean` | `false` |
| `noticeSlot` | `HTMLElement \| null` | `null` |
| `question` | `React.ReactNode` |  |
| `isGenerating` | `boolean` | `false` |
| `councilAtWork` | `string \| null` | `null` |
| `unsettledCouncils` | `readonly string[]` | `NO_COUNCILS` |
| `placeholder` | `string` | `'Ask anything. Type / for commands'` |
| `disabled` | `boolean` | `false` |
| `prefillText` | `string` |  |
| `onPrefillConsumed` | `() => void` |  |
| `starterRequest` | `ComposerStarterRequest` |  |
| `draftReplacement` | `DraftReplacement \| null` | `null` |
| `onDraftReplacementApplied` | `(nonce: number) => void` |  |
| `droppedFiles` | `File[] \| null` |  |
| `onDroppedFilesConsumed` | `() => void` |  |
| `attachmentUploadAttempt` | `ComposerAttachmentUploadAttempt \| null` |  |
| `onRetryAttachmentUpload` | `(index: number) => void` |  |
| `onRemoveAttachmentUpload` | `(index: number) => void` |  |
| `resolveAttachmentStaging` | `ResolveChatAttachmentStaging` |  |
| `onTypingChange` | `(isTyping: boolean) => void` |  |
| `onStop` | `() => void` |  |
| `onSteerQueuedMessage` | `(message: string) => Promise<string \| null>` |  |
| `agentRedirect` | `{ agentName: string }` |  |
| `onEditLastMessage` | `() => void` |  |
| `onEnterVoiceMode` | `() => void` |  |
| `clearSignal` | `number` |  |
| `emptyState` | `boolean` | `false` |
| `showMistakesReminder` | `boolean` | `false` |
| `sendPreviewPresentation` | `SendPreviewPresentation` |  |
| `onUpgradeRequest` | `(targetTier?: UpgradeTarget \| null, context?: UpgradeContext) => void` |  |
| `chatSlashActions` | `ChatSlashActions` |  |
| `fastModeDisabledByWorkspace` | `boolean` | `false` |
| `onModelChange` | `(modelId: string) => Promise<boolean>` |  |
| `onGenerateImage` | `( prompt: string, options: { aspectRatio: ImageAspectRatio; modelId: string; edit?: ImageEditRequest; transpar...` |  |
| `onGenerateVideo` | `( prompt: string, options?: { modelId?: string; aspectRatio?: string; resolution?: string; durationSecs?: numb...` |  |
| `freeTrial` | `{ enabled: boolean; limitReached: boolean; }` |  |
| `notice` | `React.ReactNode` |  |
| `usageBlock` | `{ reason: string; /** ISO instant the capacity returns, when the refusal carried one. */ resetAt?: string; act...` |  |
| `onSetTemporaryChat` | `(isTemporary: boolean) => Promise<boolean>` |  |
| `onEndTemporaryChat` | `(conversationId: string) => Promise<boolean>` |  |
| `projectPicker` | `ComposerProjectPicker` |  |
| `suppressAutoFocus` | `boolean` | `false` |

### ComposerFeedbackDialog

File: [`ComposerFeedbackDialog.tsx`](../../../apps/web/features/chat/components/Composer/ComposerFeedbackDialog.tsx). Imported by 4 files of the web app. Tested in `ComposerFeedbackDialog.test.tsx`.

Used in: `features/chat/components/messages/ChatMessageList.tsx`, `features/chat/components/messages/MessageBubble.tsx`, `features/chat/pages/WebChatPage.tsx`, `shared/components/layout/WebAppShell.tsx`.

Shown on: 36 pages (11 account, 25 chat).

Built from: `Button`, `Dialog`, `DialogContent`, `DialogDescription`, `DialogHeader`, `DialogTitle`, `Label`, `SavedFeedbackNotice` and 1 more; the hook `useDesktopHost`.

| Prop | Type | Default |
| --- | --- | --- |
| `conversationId` | `string \| null` |  |
| `messageId` | `string \| null` |  |
| `runId` | `string \| null` |  |
| `finishReason` | `'refusal' \| 'content_filter' \| null` |  |
| `variant` | `FeedbackVariant` | `'general'` |
| `triggerClassName` | `string` |  |
| `open` | `boolean` |  |
| `onOpenChange` | `(open: boolean) => void` |  |
| `hideTrigger` | `boolean` | `false` |

### ComposerFooter

File: [`ComposerFooter.tsx`](../../../apps/web/features/chat/components/Composer/ComposerFooter.tsx). Imported by 2 files of the web app. Tested in `ComposerFooter.localModels.test.tsx`, `ComposerFooter.modelSwitch.test.tsx`, `ComposerFooter.overflow.test.tsx`, `__tests__/ComposerFooter.auto-fast.test.tsx`, `__tests__/ComposerFooter.billing-readiness.test.tsx`, `__tests__/ComposerFooter.deprecation-warning.test.tsx`, `__tests__/ComposerFooter.effort-model-switch.test.tsx`, `__tests__/ComposerFooter.env-gating.test.tsx`, `__tests__/ComposerFooter.free-lane-copy.test.tsx`, `__tests__/ComposerFooter.free-model-promotion.test.tsx`, `__tests__/ComposerFooter.free-section.test.tsx`, `__tests__/ComposerFooter.integration.test.tsx`, `__tests__/ComposerFooter.keyboard-contract.test.tsx`, `__tests__/ComposerFooter.model-switch-note.test.tsx`, `__tests__/ComposerFooter.picker-parity.test.tsx`, `__tests__/ComposerFooter.reasoning-flyout.test.tsx`, `__tests__/ComposerFooter.upgrades-closed.test.tsx`.

Used in: `features/chat/components/Composer/ChatComposerNew.tsx`, `features/chat/pages/WebChatPage.tsx`.

Shown on: 25 chat pages, such as `/chat`, `/chat/[sessionId]`.

Built from: `AutoRow`, `Drawer`, `DrawerContent`, `DrawerTitle`, `FreeQuotaModelSection`, `LocalModelSection`, `ModelCatalogue`, `ModelCompatibilityNotice` and 15 more; the hooks `useBillingStore`, `useChatModelStore`, `useChatStore`, `useFastModeAvailability`, `useFreeLaneUiEnabled`, `useFreeModelSources` and 14 more.

Described in: [components.md](../../../docs/architecture/web-frontend/components.md), [pages-chat-message-box.md](../../../docs/architecture/web-frontend/pages-chat-message-box.md), [pages-chat.md](../../../docs/architecture/web-frontend/pages-chat.md).

| Prop | Type | Default |
| --- | --- | --- |
| `conversationId` | `string \| null` |  |
| `thinkingScope` | `string` |  |
| `showModelSelector` | `boolean` | `true` |
| `onUpgradeRequest` | `() => void` |  |
| `onModelChange` | `(modelId: string) => Promise<boolean>` |  |
| `lockModelSelector` | `boolean` | `false` |
| `inline` | `boolean` | `false` |
| `className` | `string` |  |
| `pendingImageCount` | `number` | `0` |
| `pendingAttachmentCount` | `number` | `0` |
| `toolsArmed` | `boolean` | `false` |
| `toolsLabel` | `string` |  |
| `fastModeDisabledByWorkspace` | `boolean` | `false` |

### ComposerInput

File: [`ComposerInput.tsx`](../../../apps/web/features/chat/components/Composer/ComposerInput.tsx). Imported by 1 file of the web app. Tested in `__tests__/ComposerInput.test.tsx`.

Used in: `features/chat/components/Composer/ChatComposerNew.tsx`.

Shown on: 25 chat pages, such as `/chat`, `/chat/[sessionId]`.

Described in: [design-system.md](../../../docs/architecture/web-frontend/design-system.md).

| Prop | Type | Default |
| --- | --- | --- |
| `textareaRef` | `RefObject<HTMLTextAreaElement \| null>` | required |
| `editorRef` | `RefObject<ComposerEditorHandle \| null>` | required |
| `value` | `string` | required |
| `onChange` | `ChangeEventHandler<HTMLTextAreaElement>` | required |
| `onTextChange` | `(value: string) => void` | required |
| `onKeyDown` | `KeyboardEventHandler<HTMLTextAreaElement>` | required |
| `onPaste` | `ClipboardEventHandler<HTMLTextAreaElement>` | required |
| `onPasteDecision` | `(decision: ComposerAttachmentPasteDecision) => boolean \| void` | required |
| `onPasteCode` | `(paste: ComposerCodePaste) => void` | required |
| `onPasteOverflow` | `(text: string) => void` | required |
| `onDropFiles` | `(files: readonly File[]) => void` | required |
| `onSubmit` | `() => void` | required |
| `onAlternateSubmit` | `() => void` | required |
| `placeholder` | `string \| undefined` | required |
| `disabled` | `boolean` | required |
| `maxLength` | `number` | required |
| `expanded` | `boolean` | required |
| `reserveEndInset` | `boolean` | required |
| `ariaDescribedBy` | `string \| undefined` | required |
| `existingFileNames` | `readonly string[]` | required |
| `mention` | `ComposerMentionConfig` | required |
| `isSlashMenuActive` | `() => boolean` | required |
| `onSlashMenuKey` | `(key: string) => boolean` | required |

### ComposerApprovalModeControl

File: [`ComposerPlusMenu.tsx`](../../../apps/web/features/chat/components/Composer/ComposerPlusMenu.tsx). Imported by 2 files of the web app. Tested in `ComposerPlusMenu.approvalMode.test.tsx`.

Used in: `features/chat/components/Composer/ChatComposerNew.tsx`, `features/code/components/CodeComposer.tsx`.

Shown on: 27 pages (2 account, 25 chat).

Built from: `DropdownMenu`, `DropdownMenuTrigger`, `PermissionMenuContent`; the hook `useUiTranslation`.

| Prop | Type | Default |
| --- | --- | --- |
| `disabled` | `boolean` | `false` |
| `plan` | `ComposerPlanChoice \| undefined` |  |

### ComposerPlusMenu

File: [`ComposerPlusMenu.tsx`](../../../apps/web/features/chat/components/Composer/ComposerPlusMenu.tsx). Imported by 1 file of the web app. Tested in `ComposerPlusMenu.approvalMode.test.tsx`, `ComposerPlusMenu.recordSkill.test.tsx`, `ComposerPlusMenu.test.tsx`.

Used in: `features/chat/components/Composer/ChatComposerNew.tsx`.

Shown on: 25 chat pages, such as `/chat`, `/chat/[sessionId]`.

Built from: `AnchoredComposerMenu`, `ChatMenu`, `SkillRecorder`; the hook `useSkillRecorderEntry`.

Described in: [components.md](../../../docs/architecture/web-frontend/components.md), [coverage.md](../../../docs/architecture/web-frontend/coverage.md), [pages-chat-message-box.md](../../../docs/architecture/web-frontend/pages-chat-message-box.md).

| Prop | Type | Default |
| --- | --- | --- |
| `anchorRef` | `React.RefObject<HTMLElement \| null>` | required |
| `contentRef` | `React.RefObject<HTMLDivElement \| null>` | required |
| `open` | `boolean` | required |
| `onRequestClose` | `() => void` | required |
| `closeMenu` | `() => void` | required |
| `onAddFiles` | `() => void` | required |
| `onAttachLibraryFile` | `(file: File) => Promise<boolean>` | required |
| `mediaModeActive` | `boolean` | required |
| `mediaModeNoun` | `string` | required |
| `attachmentsUnavailable` | `boolean` | required |
| `attachmentUnavailableTitle` | `string` |  |
| `attachLimitNote` | `string` |  |
| `billingPolicyReady` | `boolean` | required |
| `billingPolicyError` | `boolean` | required |
| `mediaAvailabilityStatus` | `MediaAvailabilityStatus` | required |
| `hostCanGenerateImage` | `boolean` | required |
| `imageModelsAvailable` | `boolean` | required |
| `canUseImageGeneration` | `boolean` | required |
| `imageAccess` | `FreeMediaAccess` |  |
| `imageOfferNote` | `string \| null` |  |
| `freeMediaOfferChecking` | `boolean` |  |
| `imageMode` | `boolean` | required |
| `onCreateImage` | `() => void` | required |
| `hostCanGenerateVideo` | `boolean` | required |
| `videoModelsAvailable` | `boolean` | required |
| `canUseVideoGeneration` | `boolean` | required |
| `videoAccess` | `FreeMediaAccess` |  |
| `videoOfferNote` | `string \| null` |  |
| `videoMode` | `boolean` | required |
| `onCreateVideo` | `() => void` | required |
| `showLocalFolderRow` | `boolean` | required |
| `onAttachFromLocalFolder` | `() => void` | required |
| `showDesktopActionRows` | `boolean` | required |
| `isReadingClipboard` | `boolean` | required |
| `onAttachClipboard` | `() => void` | required |
| `onRunLocalCommand` | `() => void` | required |
| `onUseBrowser` | `() => void` | required |
| `deviceStepsEnabled` | `boolean` | required |
| `onToggleDeviceSteps` | `() => void` | required |
| `showWorkingFolderRow` | `boolean` | required |
| `canPickFolder` | `boolean` | required |
| `folderName` | `string \| null` | required |
| `onPickFolder` | `() => void` | required |
| `onClearFolder` | `() => void` | required |
| `selectedSkillName` | `string \| null` | required |
| `onOpenSettings` | `(section: string) => void` | required |
| `onOpenStyle` | `() => void` |  |
| `sendPreviewPresentation` | `SendPreviewPresentation` |  |
| `connectorsSubmenuOpen` | `boolean` | required |
| `onToggleConnectorsSubmenu` | `() => void` | required |
| `connectorsNeedUpgrade` | `boolean` |  |
| `connectorsLoading` | `boolean` | required |
| `connectors` | `ComposerPlusMenuConnector[]` | required |
| `disabledConnectorIds` | `string[]` | required |
| `onSetConnectorEnabled` | `(connectorId: string, enabled: boolean) => void` | required |
| `webSearchEnabled` | `boolean` | required |
| `researchEnabled` | `boolean` | required |
| `researchDisabled` | `boolean` | required |
| `researchTitle` | `string` |  |
| `onToggleResearch` | `() => void` | required |
| `onResearchUpgrade` | `() => void` |  |
| `onResearchRetryPlan` | `() => void` |  |
| `council` | `ComposerPlusMenuCouncil` |  |
| `codeExecutionEnabled` | `boolean` | required |
| `codeExecutionDisabled` | `boolean` | required |
| `codeExecutionTitle` | `string` |  |
| `onToggleCodeExecution` | `() => void` | required |
| `officeOutputFormat` | `ChatOutputFormat \| null` | required |
| `officeCreationDisabled` | `boolean` | required |
| `officeCreationTitle` | `string` |  |
| `onSelectOfficeOutput` | `(format: ChatOutputFormat \| null) => void` | required |
| `memoryEnabled` | `boolean` | required |
| `memoryDisabled` | `boolean` | required |
| `memoryTitle` | `string` |  |
| `onToggleMemory` | `() => void` | required |
| `showTemporaryChat` | `boolean` | required |
| `temporaryChatSaving` | `boolean` | required |
| `isIncognito` | `boolean` | required |
| `canToggleIncognito` | `boolean` | required |
| `onToggleIncognito` | `() => void` | required |
| `canEndTemporaryChat` | `boolean` | required |
| `onEndTemporaryChat` | `() => void` | required |
| `skills` | `SkillItem[]` | required |
| `onSelectSkill` | `(skillName: string) => void` | required |

### ConnectorsGlyph

File: [`ComposerPlusMenu.tsx`](../../../apps/web/features/chat/components/Composer/ComposerPlusMenu.tsx). Imported by 1 file of the web app. Tested in `__tests__/composer-icon-contract.test.ts`.

Used in: `features/chat/components/HomeStarters/HomeStarters.tsx`.

Shown on: 27 pages (2 account, 25 chat).

| Prop | Type | Default |
| --- | --- | --- |
| `className` | `string` |  |

### PluginsGlyph

Plugins' own mark: a block grid plus a connection point, distinct from the generic `Globe` glyph `Web search` uses.

File: [`ComposerPlusMenu.tsx`](../../../apps/web/features/chat/components/Composer/ComposerPlusMenu.tsx). Imported by no other file. Tested in `__tests__/composer-icon-contract.test.ts`.

| Prop | Type | Default |
| --- | --- | --- |
| `className` | `string` |  |

### ConnectorToggleRow

The one connector toggle in the composer.

File: [`ConnectorToggleRow.tsx`](../../../apps/web/features/chat/components/Composer/ConnectorToggleRow.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/chat/components/Composer/ComposerPlusMenu.tsx`.

Shown on: 27 pages (2 account, 25 chat).

Built from: `OfficialConnectorLogo`.

| Prop | Type | Default |
| --- | --- | --- |
| `connector` | `{ id: string; name: string; iconBg: string; iconText: string }` | required |
| `label` | `string` | required |
| `checked` | `boolean` | required |
| `onToggle` | `() => void` | required |
| `indented` | `boolean` | `false` |

### DictationStrip

File: [`DictationStrip.tsx`](../../../apps/web/features/chat/components/Composer/DictationStrip.tsx). Imported by 3 files of the web app. Tested in `DictationStrip.test.tsx`.

Used in: `features/chat/components/Composer/ChatComposerNew.tsx`, `features/code/components/CodeComposer.tsx`, `features/remote-dispatch/components/RemoteComputerPage.tsx`.

Shown on: 28 pages (3 account, 25 chat).

Built from: `SendButton`, `Spinner`.

| Prop | Type | Default |
| --- | --- | --- |
| `status` | `DictationStatus` | required |
| `bars` | `readonly number[]` | required |
| `error` | `string \| null` | required |
| `reducedMotion` | `boolean` | required |
| `usageLimited` | `DictationLimit \| null` | `null` |
| `waitingForMicrophone` | `boolean` | `false` |
| `onCancel` | `() => void` | required |
| `onStop` | `() => void` | required |
| `onSend` | `() => void` | required |
| `onRetry` | `() => void` | required |
| `onUpgrade` | `() => void` |  |

### DragDropOverlay

File: [`DragDropOverlay.tsx`](../../../apps/web/features/chat/components/Composer/DragDropOverlay.tsx). Imported by 1 file of the web app. Tested in `DragDropOverlay.test.tsx`, `__tests__/DragDropOverlay.dropZone.test.tsx`.

Used in: `features/chat/components/Composer/ChatComposerNew.tsx`.

Shown on: 25 chat pages, such as `/chat`, `/chat/[sessionId]`.

Built from: the package `framer-motion`.

Described in: [components.md](../../../docs/architecture/web-frontend/components.md).

| Prop | Type | Default |
| --- | --- | --- |
| `onDrop` | `(files: File[]) => void` | required |
| `maxFiles` | `number` | `MAX_CHAT_ATTACHMENT_COUNT` |
| `className` | `string` |  |

### FreeModelTurnNotes

File: [`FreeModelTurnNotes.tsx`](../../../apps/web/features/chat/components/Composer/FreeModelTurnNotes.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/chat/components/Composer/ChatComposerNew.tsx`.

Shown on: 25 chat pages, such as `/chat`, `/chat/[sessionId]`.

| Prop | Type | Default |
| --- | --- | --- |
| `notes` | `readonly FreeModelTurnNote[]` | required |

### FreeQuotaModelSection

File: [`FreeQuotaModelSection.tsx`](../../../apps/web/features/chat/components/Composer/FreeQuotaModelSection.tsx). Imported by 1 file of the web app. Tested in `FreeQuotaModelSection.test.tsx`.

Used in: `features/chat/components/Composer/ComposerFooter.tsx`.

Shown on: 25 chat pages, such as `/chat`, `/chat/[sessionId]`.

Built from: `Disclosure`, `PoolHeading`, `ReadyRow`, `Spinner`, `UnavailableRow`.

| Prop | Type | Default |
| --- | --- | --- |
| `sources` | `FreeModelSources` | required |
| `selectedId` | `string` | required |
| `onSelect` | `(id: string) => void` | required |
| `fallback` | `{ name: string; row: ReactNode } \| null` | required |
| `defaultExpanded` | `boolean` | `true` |

### ImageMaskDialog

File: [`ImageMaskDialog.tsx`](../../../apps/web/features/chat/components/Composer/ImageMaskDialog.tsx). Imported by 1 file of the web app. Tested in `__tests__/ImageMaskDialog.test.tsx`.

Used in: `features/chat/components/Composer/ChatComposerNew.tsx`.

Shown on: 25 chat pages, such as `/chat`, `/chat/[sessionId]`.

Built from: `Button`, `Dialog`, `DialogContent`, `DialogDescription`, `DialogFooter`, `DialogHeader`, `DialogTitle`, `RegionSelector` and 1 more.

| Prop | Type | Default |
| --- | --- | --- |
| `file` | `File \| null` | required |
| `onClose` | `() => void` | required |
| `onDone` | `(result: ImageMaskResult) => void` | required |

### LimitedBadge

File: [`LimitedBadge.tsx`](../../../apps/web/features/chat/components/Composer/LimitedBadge.tsx). Imported by 2 files of the web app. No test imports it.

Used in: `features/chat/components/Composer/ComposerPlusMenu.tsx`, `features/chat/components/Composer/FreeQuotaModelSection.tsx`.

Shown on: 27 pages (2 account, 25 chat).

No props.

### ModelCatalogue

File: [`ModelCatalogue.tsx`](../../../apps/web/features/chat/components/Composer/ModelCatalogue.tsx). Imported by 2 files of the web app. Tested in `__tests__/ModelCatalogue.about-card.test.tsx`, `__tests__/ModelCatalogue.dead-control.test.tsx`, `__tests__/ModelCatalogue.high-usage.test.tsx`, `__tests__/ModelCatalogue.rail-count.test.tsx`, `__tests__/ModelCatalogue.supply-and-event.test.tsx`.

Used in: `features/chat/components/Composer/ComposerFooter.tsx`, `features/council/components/CouncilModelPicker.tsx`.

Shown on: 25 chat pages, such as `/chat`, `/chat/[sessionId]`.

Built from: `ModelCard`, `PriceBandMark`, `ProviderLogo`.

Described in: [components.md](../../../docs/architecture/web-frontend/components.md).

| Prop | Type | Default |
| --- | --- | --- |
| `entries` | `readonly ModelCatalogueEntry[]` | required |
| `developers` | `readonly ModelCatalogueDeveloper[]` | required |
| `status` | `'idle' \| 'loading' \| 'ready' \| 'error'` | `'ready'` |
| `onRetry` | `() => void` |  |
| `favouriteModelIds` | `readonly string[]` | required |
| `recentModelIds` | `readonly string[]` | required |
| `selectedModelId` | `string` | required |
| `query` | `string` | required |
| `onQueryChange` | `(query: string) => void` | required |
| `onSelect` | `(modelId: string) => void` | required |
| `onToggleFavourite` | `(modelId: string) => void` | required |
| `onUpgradeRequest` | `() => void` |  |
| `onBack` | `() => void` | required |
| `initialDeveloperKey` | `string` |  |
| `isEnvironmentLocked` | `(requiresEnvironment: string) => { locked: boolean; reason?: string }` | required |
| `isSelectable` | `(modelId: string) => boolean` |  |

### ModelCompatibilityNotice

File: [`ModelCompatibilityNotice.tsx`](../../../apps/web/features/chat/components/Composer/ModelCompatibilityNotice.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/chat/components/Composer/ComposerFooter.tsx`.

Shown on: 25 chat pages, such as `/chat`, `/chat/[sessionId]`.

| Prop | Type | Default |
| --- | --- | --- |
| `findings` | `readonly ModelCompatibilityFinding[]` | required |
| `substitutionNotice` | `string \| null` |  |
| `className` | `string` |  |

### ModelLineDisclosure

File: [`ModelPickerChrome.tsx`](../../../apps/web/features/chat/components/Composer/ModelPickerChrome.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/chat/components/Composer/ComposerFooter.tsx`.

Shown on: 25 chat pages, such as `/chat`, `/chat/[sessionId]`.

| Prop | Type | Default |
| --- | --- | --- |
| `expanded` | `boolean` | required |
| `label` | `string` | required |
| `onToggle` | `() => void` | required |

### ModelPickerFilters

File: [`ModelPickerChrome.tsx`](../../../apps/web/features/chat/components/Composer/ModelPickerChrome.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/chat/components/Composer/ComposerFooter.tsx`.

Shown on: 25 chat pages, such as `/chat`, `/chat/[sessionId]`.

| Prop | Type | Default |
| --- | --- | --- |
| `active` | `readonly ModelPickerFilterId[]` | required |
| `open` | `boolean` | required |
| `onOpenChange` | `(open: boolean) => void` | required |
| `onToggle` | `(filter: ModelPickerFilterId) => void` | required |
| `quick` | `{ on: boolean; onToggle: () => void }` |  |

### ModelPickerHeader

File: [`ModelPickerChrome.tsx`](../../../apps/web/features/chat/components/Composer/ModelPickerChrome.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/chat/components/Composer/ComposerFooter.tsx`.

Shown on: 25 chat pages, such as `/chat`, `/chat/[sessionId]`.

| Prop | Type | Default |
| --- | --- | --- |
| `title` | `string` | required |
| `onClose` | `() => void` | required |

### ModelPickerSearch

File: [`ModelPickerChrome.tsx`](../../../apps/web/features/chat/components/Composer/ModelPickerChrome.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/chat/components/Composer/ComposerFooter.tsx`.

Shown on: 25 chat pages, such as `/chat`, `/chat/[sessionId]`.

| Prop | Type | Default |
| --- | --- | --- |
| `value` | `string` | required |
| `onChange` | `(value: string) => void` | required |
| `inputRef` | `RefObject<HTMLInputElement \| null>` | required |

### PermissionMenuContent

The list behind the permission word under the message box, the same in Home and Code.

File: [`PermissionMenu.tsx`](../../../apps/web/features/chat/components/Composer/PermissionMenu.tsx). Imported by 2 files of the web app. No test imports it.

Used in: `features/chat/components/Composer/ComposerPlusMenu.tsx`, `features/code/components/CodePermissionMenu.tsx`.

Shown on: 27 pages (2 account, 25 chat).

Built from: `DropdownMenuContent`, `DropdownMenuLabel`, `DropdownMenuRadioGroup`, `DropdownMenuRadioItem`, `DropdownMenuSeparator`, `DropdownMenuShortcut`.

Described in: [components.md](../../../docs/architecture/web-frontend/components.md).

| Prop | Type | Default |
| --- | --- | --- |
| `heading` | `string` | required |
| `rows` | `readonly PermissionMenuRow<Value>[]` | required |
| `moreRows` | `readonly PermissionMenuRow<Value>[]` | `[]` |
| `value` | `Value \| null` | required |
| `note` | `ReactNode` |  |
| `disabled` | `boolean` | `false` |
| `align` | `'start' \| 'end'` | `'end'` |
| `collisionPadding` | `number \| Partial<Record<'top' \| 'right' \| 'bottom' \| 'left', number>>` |  |
| `onChange` | `(value: Value) => void` | required |

### ProviderLogo

Provider logo: AGI mark for Auto modes → official vector mark → local SVG → brand dot.

File: [`ProviderLogo.tsx`](../../../apps/web/features/chat/components/Composer/ProviderLogo.tsx). Imported by 8 files of the web app. Tested in `__tests__/ProviderLogo.test.tsx`.

Used in: `features/chat/components/Composer/ComposerFooter.tsx`, `features/chat/components/Composer/ModelCatalogue.tsx`, `features/code/components/CodeModelPanel.tsx`, `features/council/components/CouncilModelMark.tsx` and 4 more.

Shown on: 30 pages (5 account, 25 chat).

Built from: `AgiMark`, `ProviderMark`.

| Prop | Type | Default |
| --- | --- | --- |
| `providerKey` | `string` |  |
| `size` | `number` | `14` |

### SendButton

File: [`SendButton.tsx`](../../../apps/web/features/chat/components/Composer/SendButton.tsx). Imported by 7 files of the web app. Tested in `SendButton.test.tsx`.

Used in: `features/chat/components/Composer/ChatComposerNew.tsx`, `features/chat/components/Composer/DictationStrip.tsx`, `features/chat/components/Voice/VoiceComposer.tsx`, `features/chat/guest/GuestChat.tsx` and 3 more.

Shown on: 29 pages (4 account, 25 chat).

Built from: `Spinner`; the hook `useUiTranslation`.

Described in: [components.md](../../../docs/architecture/web-frontend/components.md), [design-system.md](../../../docs/architecture/web-frontend/design-system.md), [responsive-and-accessibility.md](../../../docs/architecture/web-frontend/responsive-and-accessibility.md).

| Prop | Type | Default |
| --- | --- | --- |
| `mode` | `SendButtonMode` | required |
| `isSending` | `boolean` | `false` |
| `hasContent` | `boolean` | `false` |
| `disabled` | `boolean` | `false` |
| `disabledReason` | `string` |  |
| `quiet` | `boolean` | `false` |
| `label` | `string` |  |
| `keyShortcuts` | `string` |  |
| `onClick` | `() => void` | required |
| `className` | `string` |  |

### SlashCommandMenu

File: [`SlashCommandMenu.tsx`](../../../apps/web/features/chat/components/Composer/SlashCommandMenu.tsx). Imported by 1 file of the web app. Tested in `SlashCommandMenu.test.tsx`.

Used in: `features/chat/components/Composer/ChatComposerNew.tsx`.

Shown on: 25 chat pages, such as `/chat`, `/chat/[sessionId]`.

Built from: `AnchoredComposerMenu`, `SlashCommandList`; the hooks `useCapabilities`, `useSettingsStore`, `useTranslation`.

Described in: [components.md](../../../docs/architecture/web-frontend/components.md).

| Prop | Type | Default |
| --- | --- | --- |
| `anchorRef` | `React.RefObject<HTMLElement \| null>` | required |
| `query` | `string` | required |
| `onSelect` | `(command: string) => void` | required |
| `onClose` | `() => void` | required |
| `skills` | `readonly SkillMeta[]` | required |
| `onSkillSelect` | `(skillName: string) => void` |  |
| `imageCommandAvailable` | `boolean` | required |
| `codeCommandAvailable` | `boolean` | required |
| `chatCommands` | `readonly AvailableChatSlashCommand[]` | `NO_CHAT_COMMANDS` |

### StyleMenu

File: [`StyleMenu.tsx`](../../../apps/web/features/chat/components/Composer/StyleMenu.tsx). Imported by 1 file of the web app. Tested in `StyleMenu.test.tsx`.

Used in: `features/chat/components/Composer/ChatComposerNew.tsx`.

Shown on: 25 chat pages, such as `/chat`, `/chat/[sessionId]`.

Built from: `AnchoredComposerMenu`; the hooks `useConfirmAction`, `useStyleStore`, `useTranslation`.

| Prop | Type | Default |
| --- | --- | --- |
| `open` | `boolean` | required |
| `anchorRef` | `React.RefObject<HTMLElement \| null>` | required |
| `onClose` | `() => void` | required |

### TaskRerunPanel

The limits a past task ran under, shown while its goal is loaded to run again.

File: [`TaskRerunPanel.tsx`](../../../apps/web/features/chat/components/Composer/TaskRerunPanel.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/chat/components/Composer/ChatComposerNew.tsx`.

Shown on: 25 chat pages, such as `/chat`, `/chat/[sessionId]`.

Built from: the hook `useTranslation`.

| Prop | Type | Default |
| --- | --- | --- |
| `rerun` | `TaskRerunScope` | required |
| `disabled` | `boolean` | required |
| `onChange` | `(next: TaskRerunScope \| null) => void` | required |

### SavedFeedbackNotice

What became of a report that was kept: it waits until it is seen to have gone.

File: [`UnsentFeedbackReports.tsx`](../../../apps/web/features/chat/components/Composer/UnsentFeedbackReports.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/chat/components/Composer/ComposerFeedbackDialog.tsx`.

Shown on: 36 pages (11 account, 25 chat).

Built from: `UnsentFeedbackReports`; the hooks `useKeptFeedback`, `useTranslation`.

| Prop | Type | Default |
| --- | --- | --- |
| `reportId` | `string` | required |
| `because` | `'offline' \| 'server'` | required |
| `screenshotLost` | `boolean` | required |

### UnsentFeedbackReports

What this person wrote here and AGI does not have yet: to read, to send now, or to delete.

File: [`UnsentFeedbackReports.tsx`](../../../apps/web/features/chat/components/Composer/UnsentFeedbackReports.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/chat/components/Composer/ComposerFeedbackDialog.tsx`.

Shown on: 36 pages (11 account, 25 chat).

Built from: `Button`, `ReportNotes`; the hooks `useConfirmAction`, `useKeptFeedback`.

No props.

### VideoCostEstimate

File: [`VideoCostEstimate.tsx`](../../../apps/web/features/chat/components/Composer/VideoCostEstimate.tsx). Imported by 1 file of the web app. Tested in `apps/web/features/chat/components/__tests__/PlanUsageInEstimates.test.tsx`.

Used in: `features/chat/components/Composer/ChatComposerNew.tsx`.

Shown on: 25 chat pages, such as `/chat`, `/chat/[sessionId]`.

Built from: the hook `useManagedUsageSummary`.

| Prop | Type | Default |
| --- | --- | --- |
| `modelId` | `string` | required |
| `resolution` | `string` | required |
| `aspectRatio` | `string` | required |
| `durationSecs` | `number` |  |
| `className` | `string` |  |

### VoiceEntryButton

File: [`VoiceEntryButton.tsx`](../../../apps/web/features/chat/components/Composer/VoiceEntryButton.tsx). Imported by 1 file of the web app. Tested in `VoiceEntryButton.test.tsx`.

Used in: `features/chat/components/Composer/ChatComposerNew.tsx`.

Shown on: 25 chat pages, such as `/chat`, `/chat/[sessionId]`.

Built from: the hook `useUiTranslation`.

| Prop | Type | Default |
| --- | --- | --- |
| `onStart` | `() => void` | required |
| `disabled` | `boolean` | `false` |
| `className` | `string` |  |

### VoiceInputButton

File: [`VoiceInputButton.tsx`](../../../apps/web/features/chat/components/Composer/VoiceInputButton.tsx). Imported by 1 file of the web app. Tested in `VoiceInputButton.test.tsx`.

Used in: `features/chat/components/Composer/ChatComposerNew.tsx`.

Shown on: 25 chat pages, such as `/chat`, `/chat/[sessionId]`.

Built from: the hook `useTranslation`.

| Prop | Type | Default |
| --- | --- | --- |
| `onStart` | `() => void` | required |
| `active` | `boolean` | `false` |
| `disabled` | `boolean` |  |
| `disabledReason` | `string` |  |
| `className` | `string` |  |

## `apps/web/features/chat/components/GreetingBanner`

### GreetingBanner

File: [`GreetingBanner.tsx`](../../../apps/web/features/chat/components/GreetingBanner/GreetingBanner.tsx). Imported by 2 files of the web app. Tested in `GreetingBanner.test.tsx`.

Used in: `features/chat/components/messages/ChatMessageList.tsx`, `features/chat/pages/WebChatPage.tsx`.

Shown on: 25 chat pages, such as `/chat`, `/chat/[sessionId]`.

Built from: `BrandedGreeting`, `NewChatWorkspace`.

Described in: [pages-chat.md](../../../docs/architecture/web-frontend/pages-chat.md).

| Prop | Type | Default |
| --- | --- | --- |
| `showWorkspace` | `boolean` | `false` |

### NewChatWorkspace

File: [`NewChatWorkspace.tsx`](../../../apps/web/features/chat/components/GreetingBanner/NewChatWorkspace.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/chat/components/GreetingBanner/GreetingBanner.tsx`.

Shown on: 25 chat pages, such as `/chat`, `/chat/[sessionId]`.

Built from: the hooks `useAccountWorkspaces`, `useTranslation`.

Described in: [pages-chat.md](../../../docs/architecture/web-frontend/pages-chat.md).

No props.

## `apps/web/features/chat/components/HomeStarters`

### HomeStarters

File: [`HomeStarters.tsx`](../../../apps/web/features/chat/components/HomeStarters/HomeStarters.tsx). Imported by 1 file of the web app. Tested in `__tests__/HomeStarters.test.tsx`.

Used in: `features/chat/pages/WebChatPage.tsx`.

Shown on: 25 chat pages, such as `/chat`, `/chat/[sessionId]`.

Built from: the hooks `useBoundedWait`, `useHomeStarterEligibility`, `useSettingsModal`, `useTranslation`.

Described in: [pages-chat.md](../../../docs/architecture/web-frontend/pages-chat.md).

| Prop | Type | Default |
| --- | --- | --- |
| `isFreeTrial` | `boolean` | required |
| `hostCanGenerateImage` | `boolean` | required |
| `onPrefill` | `(text: string) => void` | required |
| `onRequest` | `(kind: HomeStarterRequestKind) => void` | required |
| `composerNoticesSettled` | `boolean` | `true` |
| `held` | `boolean` | `false` |

## `apps/web/features/chat/components/Voice`

### AudioRoutePicker

File: [`AudioRoutePicker.tsx`](../../../apps/web/features/chat/components/Voice/AudioRoutePicker.tsx). Imported by 1 file of the web app. Tested in `AudioRoutePicker.test.tsx`.

Used in: `features/chat/components/Voice/VoiceModeSurface.tsx`.

Shown on: 25 chat pages, such as `/chat`, `/chat/[sessionId]`.

Built from: the hooks `useAudioOutputDevices`, `useMenuKeyboard`.

| Prop | Type | Default |
| --- | --- | --- |
| `audioRef` | `RefObject<HTMLAudioElement \| null>` | required |
| `className` | `string` |  |

### VoiceActivityAffordance

File: [`VoiceActivityAffordance.tsx`](../../../apps/web/features/chat/components/Voice/VoiceActivityAffordance.tsx). Imported by 1 file of the web app. Tested in `VoiceActivityAffordance.test.tsx`.

Used in: `features/chat/components/messages/MessageBubble.tsx`.

Shown on: 26 pages (1 account, 25 chat).

| Prop | Type | Default |
| --- | --- | --- |
| `activity` | `AgentActivityState` | required |
| `onOpen` | `() => void` | required |

### VoiceActivityPanel

File: [`VoiceActivityPanel.tsx`](../../../apps/web/features/chat/components/Voice/VoiceActivityPanel.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/chat/pages/WebChatPage.tsx`.

Shown on: 25 chat pages, such as `/chat`, `/chat/[sessionId]`.

Built from: `AgentActivityTimeline`, `ConnectorConnectProvider`.

| Prop | Type | Default |
| --- | --- | --- |
| `open` | `boolean` | required |
| `activity` | `AgentActivityState \| null` | required |
| `onClose` | `() => void` | required |

### VoiceCaptions

File: [`VoiceCaptions.tsx`](../../../apps/web/features/chat/components/Voice/VoiceCaptions.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/chat/components/Voice/VoiceModeSurface.tsx`.

Shown on: 25 chat pages, such as `/chat`, `/chat/[sessionId]`.

| Prop | Type | Default |
| --- | --- | --- |
| `lines` | `readonly VoiceCaptionLine[]` | required |

### VoiceChatDock

File: [`VoiceChatDock.tsx`](../../../apps/web/features/chat/components/Voice/VoiceChatDock.tsx). Imported by 1 file of the web app. Tested in `VoiceChatDock.test.tsx`.

Used in: `features/chat/components/Voice/VoiceModeSurface.tsx`.

Shown on: 25 chat pages, such as `/chat`, `/chat/[sessionId]`.

Built from: `AnchoredComposerMenu`; the hook `useMenuKeyboard`.

| Prop | Type | Default |
| --- | --- | --- |
| `open` | `boolean` | required |
| `triggerRef` | `RefObject<HTMLElement \| null>` | required |
| `onClose` | `() => void` | required |
| `onNewChat` | `() => void` | required |
| `onAddFiles` | `() => void` | required |
| `onOpenLibrary` | `() => void` | required |
| `onOpenConnectors` | `() => void` | required |
| `captionsOpen` | `boolean` | required |
| `onToggleCaptions` | `() => void` | required |
| `onPause` | `(() => void) \| undefined` |  |

### VoiceComposer

File: [`VoiceComposer.tsx`](../../../apps/web/features/chat/components/Voice/VoiceComposer.tsx). Imported by 1 file of the web app. Tested in `VoiceComposer.test.tsx`, `__tests__/VoiceComposer.a11y.test.tsx`.

Used in: `features/chat/components/Voice/VoiceModeSurface.tsx`.

Shown on: 25 chat pages, such as `/chat`, `/chat/[sessionId]`.

Built from: `SendButton`.

| Prop | Type | Default |
| --- | --- | --- |
| `value` | `string` | required |
| `muted` | `boolean` | required |
| `microphone` | `VoiceMicrophone` | `VOICE_MICROPHONE.pending` |
| `deviceName` | `string` | required |
| `dockOpen` | `boolean` | required |
| `dockTriggerRef` | `RefObject<HTMLButtonElement \| null>` | required |
| `modelSelector` | `ReactNode` |  |
| `onChange` | `(value: string) => void` | required |
| `onSubmit` | `() => void` | required |
| `onToggleMute` | `() => void` | required |
| `onToggleDock` | `() => void` | required |
| `onExit` | `() => void` | required |

### VoiceHeaderLabel

File: [`VoiceHeaderLabel.tsx`](../../../apps/web/features/chat/components/Voice/VoiceHeaderLabel.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/chat/pages/WebChatPage.tsx`.

Shown on: 25 chat pages, such as `/chat`, `/chat/[sessionId]`.

Built from: `AgiMark`; the hook `useVoiceSessionStore`.

No props.

### VoiceModeSurface

File: [`VoiceModeSurface.tsx`](../../../apps/web/features/chat/components/Voice/VoiceModeSurface.tsx). Imported by 1 file of the web app. Tested in `VoiceModeSurface.test.tsx`.

Used in: `features/chat/pages/WebChatPage.tsx`.

Shown on: 25 chat pages, such as `/chat`, `/chat/[sessionId]`.

Built from: `AudioRoutePicker`, `Button`, `ConnectorConnectProvider`, `Spinner`, `ToolTimeline`, `VoiceCaptions`, `VoiceChatDock`, `VoiceComposer` and 3 more; the hooks `useDesktopHost`, `useModelStore`, `useVisualSession`, `useVoiceSession`, `useVoiceSessionStore`.

Described in: [pages-chat-other-views.md](../../../docs/architecture/web-frontend/pages-chat-other-views.md).

| Prop | Type | Default |
| --- | --- | --- |
| `managed` | `boolean` | required |
| `variant` | `VoiceSurfaceVariant` | required |
| `turnActive` | `boolean` | required |
| `conversationId` | `string \| null` | required |
| `onSend` | `(text: string) => boolean` | required |
| `onStartWorkTask` | `(goal: string, conversationId: string, authority: RequestAuthority) => boolean` |  |
| `onEnsureConversation` | `( authority: RequestAuthority, bindConversation: (id: string) => void) => Promise<string \| null>` | required |
| `onDiscardConversation` | `(conversationId: string) => void` |  |
| `onTranscript` | `( conversationId: string, turn: VoiceTranscriptTurn, authority: RequestAuthority) => void` | required |
| `onNewChat` | `() => void` | required |
| `onOpenLibrary` | `() => void` | required |
| `onOpenConnectors` | `() => void` | required |
| `chatIntelligence` | `VoiceChatIntelligence \| undefined` |  |
| `onVisualFrame` | `(frame: VisualFrame) => void` |  |
| `modelSelector` | `ReactNode` |  |
| `latestReply` | `VoiceLatestReply \| null` | `null` |

### VoiceOrb

File: [`VoiceOrb.tsx`](../../../apps/web/features/chat/components/Voice/VoiceOrb.tsx). Imported by 1 file of the web app. Tested in `VoiceOrb.test.tsx`.

Used in: `features/chat/components/Voice/VoiceModeSurface.tsx`.

Shown on: 25 chat pages, such as `/chat`, `/chat/[sessionId]`.

Built from: `VoiceOrb`.

| Prop | Type | Default |
| --- | --- | --- |
| `status` | `VoiceSessionStatus` | required |
| `backendBusy` | `boolean` | `false` |
| `focus` | `boolean` | required |
| `growIn` | `boolean` | required |
| `reducedMotion` | `boolean` | required |
| `onClick` | `() => void` | required |
| `className` | `string` |  |
| `level` | `VoiceOrbLevelSource` |  |
| `showLabel` | `boolean` | `true` |

### VoiceOrbPreview

File: [`VoiceOrb.tsx`](../../../apps/web/features/chat/components/Voice/VoiceOrb.tsx). Imported by 1 file of the web app. Tested in `VoiceModeSurface.test.tsx`, `__tests__/VoiceComposer.a11y.test.tsx`.

Used in: `features/chat/components/Voice/VoiceSettingsModal.tsx`.

Shown on: 25 chat pages, such as `/chat`, `/chat/[sessionId]`.

Built from: `VoiceOrbCanvas`.

| Prop | Type | Default |
| --- | --- | --- |
| `status` | `VoiceSessionStatus` | required |
| `focus` | `boolean` | required |
| `growIn` | `boolean` | required |
| `reducedMotion` | `boolean` | required |
| `className` | `string` |  |
| `level` | `VoiceOrbLevelSource` |  |
| `showLabel` | `boolean` |  |

### VoiceSampleButton

File: [`VoiceSampleButton.tsx`](../../../apps/web/features/chat/components/Voice/VoiceSampleButton.tsx). Imported by 2 files of the web app. Tested in `VoiceSampleButton.test.tsx`.

Used in: `features/chat/components/Voice/VoiceSettingsModal.tsx`, `features/settings/sections/VoiceSection.tsx`.

Shown on: 98 pages (66 account, 27 chat, 5 public).

| Prop | Type | Default |
| --- | --- | --- |
| `voiceUri` | `string` | required |
| `voiceName` | `string` | required |
| `compact` | `boolean` | `false` |

### VoiceSettingsModal

File: [`VoiceSettingsModal.tsx`](../../../apps/web/features/chat/components/Voice/VoiceSettingsModal.tsx). Imported by 1 file of the web app. Tested in `VoiceSettingsModal.test.tsx`.

Used in: `features/chat/components/Voice/VoiceModeSurface.tsx`.

Shown on: 25 chat pages, such as `/chat`, `/chat/[sessionId]`.

Built from: `Dialog`, `DialogContent`, `DialogDescription`, `DialogTitle`, `Picker`, `VoiceCarousel`, `VoiceLanguagePicker`, `VoiceOrbPreview`; the hook `useVoiceSessionStore`.

| Prop | Type | Default |
| --- | --- | --- |
| `open` | `boolean` | required |
| `reducedMotion` | `boolean` | required |
| `voices` | `readonly VoicePickerOption[]` | required |
| `voiceUri` | `string \| null` | required |
| `chatIntelligence` | `VoiceChatIntelligence \| undefined` |  |
| `language` | `string` | required |
| `onOpenChange` | `(open: boolean) => void` | required |
| `onVoiceChange` | `(uri: string) => void` | required |
| `onLanguageChange` | `(language: string) => void` | required |
| `audioOutput` | `ReactNode` |  |

## `apps/web/features/chat/components/approvals`

### ApprovalDockProvider

File: [`ApprovalDock.tsx`](../../../apps/web/features/chat/components/approvals/ApprovalDock.tsx). Imported by 1 file of the web app. Tested in `apps/web/features/chat/components/messages/ChatMessageList.newChatPin.test.tsx`, `apps/web/features/chat/components/messages/MessageBubble.scopedApproval.test.tsx`.

Used in: `features/chat/pages/WebChatPage.tsx`.

Shown on: 25 chat pages, such as `/chat`, `/chat/[sessionId]`.

Props: those of `ApprovalDockContext.Provider`.

### DockedApproval

The question AGI waits on, drawn where the message box is.

File: [`DockedApproval.tsx`](../../../apps/web/features/chat/components/approvals/DockedApproval.tsx). Imported by 1 file of the web app. Tested in `DockedApproval.test.tsx`.

Used in: `features/chat/components/approvals/ApprovalDock.tsx`.

Shown on: 26 pages (1 account, 25 chat).

Built from: `ToolApprovalCard`.

Described in: [components.md](../../../docs/architecture/web-frontend/components.md), [pages-chat-message-box.md](../../../docs/architecture/web-frontend/pages-chat-message-box.md).

| Prop | Type | Default |
| --- | --- | --- |
| `toolCallId` | `string` | required |
| `toolName` | `string` |  |
| `label` | `string` | required |
| `question` | `string` |  |
| `connectorName` | `string` |  |
| `toolLabel` | `string` |  |
| `parameters` | `Record<string, unknown>` |  |
| `review` | `ToolApprovalReview` |  |
| `request` | `ToolApprovalRequestContext` |  |
| `decided` | `boolean` | required |
| `onDecide` | `(toolCallId: string, decision: ToolApprovalDecision) => void` | required |
| `position` | `string` |  |
| `notice` | `string` |  |
| `problem` | `string` |  |
| `extraAnswers` | `readonly ApprovalFurtherAnswer[]` |  |
| `className` | `string` |  |

### ToolApprovalActionDetails

The action a person is deciding on, in full: every recipient or destination, the whole content of a send, any amount, then every other parameter.

File: [`ToolApprovalActionDetails.tsx`](../../../apps/web/features/chat/components/approvals/ToolApprovalActionDetails.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/chat/components/approvals/ToolApprovalCard.tsx`.

Shown on: 26 pages (1 account, 25 chat).

Built from: `FieldRow`; the hook `useUiTranslation`.

| Prop | Type | Default |
| --- | --- | --- |
| `toolName` | `string \| undefined` |  |
| `parameters` | `Record<string, unknown> \| undefined` |  |
| `request` | `ToolApprovalRequestContext \| undefined` |  |

### ToolApprovalChange

What will happen; it scrolls so the answers under it stay in view.

File: [`ToolApprovalActionDetails.tsx`](../../../apps/web/features/chat/components/approvals/ToolApprovalActionDetails.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/chat/components/approvals/ToolApprovalCard.tsx`.

Shown on: 26 pages (1 account, 25 chat).

| Prop | Type | Default |
| --- | --- | --- |
| `label` | `string` | required |
| `className` | `string` |  |
| `children` | `ReactNode` | required |

### ToolApprovalFacts

Who asks and why, then what cannot be taken back: one sentence each, in plain words.

File: [`ToolApprovalActionDetails.tsx`](../../../apps/web/features/chat/components/approvals/ToolApprovalActionDetails.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/chat/components/approvals/ToolApprovalCard.tsx`.

Shown on: 26 pages (1 account, 25 chat).

Built from: the hook `useUiTranslation`.

| Prop | Type | Default |
| --- | --- | --- |
| `request` | `ToolApprovalRequestContext \| undefined` |  |
| `destructive` | `boolean` | required |

### ToolApprovalCard

File: [`ToolApprovalCard.tsx`](../../../apps/web/features/chat/components/approvals/ToolApprovalCard.tsx). Imported by 3 files of the web app. Tested in `ToolApprovalCard.language.test.tsx`, `ToolApprovalCard.mail.test.tsx`, `ToolApprovalCard.test.tsx`.

Used in: `features/chat/components/Voice/VoiceModeSurface.tsx`, `features/chat/components/approvals/DockedApproval.tsx`, `features/chat/components/messages/MessageBubble.tsx`.

Shown on: 26 pages (1 account, 25 chat).

Built from: `ApprovalAnswers`, `ToolApprovalActionDetails`, `ToolApprovalChange`, `ToolApprovalFacts`; the hooks `useConfirmAction`, `useUiTranslation`.

Described in: [components.md](../../../docs/architecture/web-frontend/components.md), [pages-chat-message-box.md](../../../docs/architecture/web-frontend/pages-chat-message-box.md).

| Prop | Type | Default |
| --- | --- | --- |
| `toolCallId` | `string` | required |
| `toolName` | `string` |  |
| `label` | `string` | required |
| `question` | `string` | `` `${label}?` `` |
| `connectorName` | `string` |  |
| `toolLabel` | `string` |  |
| `parameters` | `Record<string, unknown>` |  |
| `review` | `ToolApprovalReview` |  |
| `request` | `ToolApprovalRequestContext` |  |
| `decided` | `boolean` | required |
| `onDecide` | `(toolCallId: string, decision: ToolApprovalDecision) => void` | required |
| `position` | `string` |  |
| `notice` | `string` |  |
| `problem` | `string` |  |
| `extraAnswers` | `readonly ApprovalFurtherAnswer[]` | `[]` |
| `className` | `string` |  |

## `apps/web/features/chat/components/artifacts`

### ArtifactCard

The leaders' file row: icon, name and one short type line.

File: [`ArtifactCard.tsx`](../../../apps/web/features/chat/components/artifacts/ArtifactCard.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/chat/components/artifacts/InlineArtifactCards.tsx`.

Shown on: 26 pages (1 account, 25 chat).

Built from: `TypeIcon`; the hooks `useArtifactDownload`, `usePublishedSite`.

Described in: [components.md](../../../docs/architecture/web-frontend/components.md).

| Prop | Type | Default |
| --- | --- | --- |
| `artifact` | `ArtifactData` | required |
| `shownInPanel` | `boolean` | required |
| `onOpen` | `(opener: HTMLElement) => void` | required |
| `grouped` | `boolean` | `false` |

### ArtifactChangesView

File: [`ArtifactChangesView.tsx`](../../../apps/web/features/chat/components/artifacts/ArtifactChangesView.tsx). Imported by 1 file of the web app. Tested in `ArtifactChangesView.test.tsx`.

Used in: `features/chat/components/artifacts/ArtifactPreview.tsx`.

Shown on: 27 pages (25 chat, 2 public).

Built from: `ChangedRun`, `Lines`.

| Prop | Type | Default |
| --- | --- | --- |
| `previous` | `string` | required |
| `next` | `string` | required |
| `unit` | `ArtifactChangeUnit` | required |
| `fromVersion` | `number` | required |
| `toVersion` | `number` | required |

### ArtifactCodeEditor

File: [`ArtifactCodeEditor.tsx`](../../../apps/web/features/chat/components/artifacts/ArtifactCodeEditor.tsx). Imported by 3 files of the web app. Tested in `ArtifactCodeEditor.externalSync.test.tsx`.

Used in: `features/chat/components/artifacts/ArtifactDocumentEditor.tsx`, `features/chat/components/artifacts/ArtifactPreview.tsx`, `features/chat/components/artifacts/presentation/SlideTextEditor.tsx`.

Shown on: 37 pages (10 account, 25 chat, 2 public).

| Prop | Type | Default |
| --- | --- | --- |
| `value` | `string` | required |
| `onChange` | `(value: string) => void` | required |
| `language` | `string \| undefined` |  |
| `wraps` | `Readonly<Record<string, CodeEditorWrap>> \| undefined` |  |
| `ariaLabel` | `string` | required |
| `focusRequest` | `number \| undefined` | `0` |

### ArtifactCreatedRow

The same row once the reply is done: one collapsed line that names what was made, as Claude's activity summary does, expanding to the file list.

File: [`ArtifactCreatingRow.tsx`](../../../apps/web/features/chat/components/artifacts/ArtifactCreatingRow.tsx). Imported by 1 file of the web app. Tested in `ArtifactCreatingRow.test.tsx`.

Used in: `features/chat/components/messages/MessageBubble.tsx`.

Shown on: 26 pages (1 account, 25 chat).

| Prop | Type | Default |
| --- | --- | --- |
| `artifacts` | `readonly ArtifactData[]` | required |

### ArtifactCreatingRow

The activity row while an artifact is being written: its file name, the lines so far and the time spent, never the raw code.

File: [`ArtifactCreatingRow.tsx`](../../../apps/web/features/chat/components/artifacts/ArtifactCreatingRow.tsx). Imported by 1 file of the web app. Tested in `ArtifactCreatingRow.test.tsx`.

Used in: `features/chat/components/messages/MessageBubble.tsx`.

Shown on: 26 pages (1 account, 25 chat).

Built from: `Spinner`; the hook `useElapsedSeconds`.

| Prop | Type | Default |
| --- | --- | --- |
| `language` | `string` | required |
| `content` | `string` | required |
| `onShow` | `() => void` | required |

### ArtifactDocumentEditor

File: [`ArtifactDocumentEditor.tsx`](../../../apps/web/features/chat/components/artifacts/ArtifactDocumentEditor.tsx). Imported by 2 files of the web app. Tested in `ArtifactDocumentEditor.toolbar.test.tsx`.

Used in: `features/chat/components/artifacts/ArtifactPreview.tsx`, `features/projects/components/ProjectNotes.tsx`.

Shown on: 27 pages (25 chat, 2 public).

Built from: `ArtifactCodeEditor`, `RichDocumentEditor`.

| Prop | Type | Default |
| --- | --- | --- |
| `value` | `string` | required |
| `onChange` | `(value: string) => void` | required |
| `wraps` | `Readonly<Record<string, CodeEditorWrap>>` | required |
| `focusRequest` | `number` | `0` |

### ArtifactEditRequestLayer

ChatGPT's "Request edits" layer over the panel preview.

File: [`ArtifactEditRequestLayer.tsx`](../../../apps/web/features/chat/components/artifacts/ArtifactEditRequestLayer.tsx). Imported by 1 file of the web app. Tested in `ArtifactEditRequestLayer.design.test.tsx`, `ArtifactEditRequestLayer.test.tsx`.

Used in: `features/chat/components/artifacts/ArtifactPreview.tsx`.

Shown on: 27 pages (25 chat, 2 public).

| Prop | Type | Default |
| --- | --- | --- |
| `selection` | `ArtifactPickerSelection \| null` | required |
| `onSubmit` | `(instruction: string) => void` | required |
| `onCancel` | `() => void` | required |
| `onComment` | `(point: { selection: ArtifactPickerSelection; x: number; y: number }) => void` |  |
| `onReplaceImage` | `(selection: ArtifactPickerSelection) => void` |  |

### TypeIcon

File: [`ArtifactLabels.tsx`](../../../apps/web/features/chat/components/artifacts/ArtifactLabels.tsx). Imported by 4 files of the web app. No test imports it.

Used in: `app/gallery/GalleryClient.tsx`, `features/chat/components/artifacts/ArtifactCard.tsx`, `features/chat/components/side-panel/SidePanel.tsx`, `features/chat/components/work-session/OutputsList.tsx`.

Shown on: 27 pages (1 account, 25 chat, 1 public).

| Prop | Type | Default |
| --- | --- | --- |
| `type` | `ArtifactData['type']` | required |
| `language` | `string \| undefined` |  |
| `className` | `string` |  |

### ArtifactMoreMenu

The panel header's overflow: every action that does not earn a slot in a 400px header, in one keyboard-complete menu (arrows, Home/End, Escape back to the trigger, Tab out), so nothing is clipped or hidden at any width.

File: [`ArtifactMoreMenu.tsx`](../../../apps/web/features/chat/components/artifacts/ArtifactMoreMenu.tsx). Imported by 1 file of the web app. Tested in `ArtifactMoreMenu.test.tsx`.

Used in: `features/chat/components/artifacts/ArtifactPreview.tsx`.

Shown on: 27 pages (25 chat, 2 public).

Built from: the hook `useMenuKeyboard`.

| Prop | Type | Default |
| --- | --- | --- |
| `items` | `readonly ArtifactMenuItem[]` | required |

### ArtifactPanelMemory

File: [`ArtifactPanelMemory.tsx`](../../../apps/web/features/chat/components/artifacts/ArtifactPanelMemory.tsx). Imported by 1 file of the web app. Tested in `ArtifactPanelMemory.test.tsx`.

Used in: `features/chat/pages/WebChatPage.tsx`.

Shown on: 25 chat pages, such as `/chat`, `/chat/[sessionId]`.

Built from: the hooks `useArtifactPanelMemory`, `useArtifactsStore`, `useChatStore`.

No props.

### ArtifactPreview

File: [`ArtifactPreview.tsx`](../../../apps/web/features/chat/components/artifacts/ArtifactPreview.tsx). Imported by 3 files of the web app. Tested in `ArtifactPreview.card.test.tsx`, `ArtifactPreview.cloudSave.test.tsx`, `ArtifactPreview.commentIdentity.test.tsx`, `ArtifactPreview.connectorsUnreleased.test.tsx`, `ArtifactPreview.csvInjection.test.tsx`, `ArtifactPreview.draftRetention.test.tsx`, `ArtifactPreview.edit.test.tsx`, `ArtifactPreview.editSteps.test.tsx`, `ArtifactPreview.editorLoad.test.tsx`, `ArtifactPreview.exportOpenLink.test.tsx`, `ArtifactPreview.forkAndProjectSave.test.tsx`, `ArtifactPreview.googleDocs.test.tsx`, `ArtifactPreview.header.test.tsx`, `ArtifactPreview.imageSource.test.tsx`, `ArtifactPreview.interrupted.test.tsx`, `ArtifactPreview.live.test.tsx`, `ArtifactPreview.markdownExport.test.tsx`, `ArtifactPreview.mermaidVersion.test.tsx`, `ArtifactPreview.openForEditing.test.tsx`, `ArtifactPreview.pagePreviews.test.tsx`, `ArtifactPreview.presentation.test.tsx`, `ArtifactPreview.publish.test.tsx`, `ArtifactPreview.rename.test.tsx`, `ArtifactPreview.restore.test.tsx`, `ArtifactPreview.selectionEdit.test.tsx`, `ArtifactPreview.simplifiedDocx.test.tsx`, `ArtifactPreview.test.tsx`, `ArtifactPreview.workbook.test.tsx`.

Used in: `app/gallery/GalleryClient.tsx`, `app/gallery/[templateId]/TemplatePreview.tsx`, `features/chat/components/artifacts/ArtifactsPanel.tsx`.

Shown on: 27 pages (25 chat, 2 public).

Built from: `Alert`, `AlertDescription`, `ArtifactChangesReview`, `ArtifactChangesView`, `ArtifactCodeEditor`, `ArtifactCommentsPanel`, `ArtifactDocumentEditor`, `ArtifactEditRequestLayer` and 36 more; the hooks `useArtifactComments`, `useArtifactsStore`, `useCommentHighlights`, `useConfirmAction`, `useLiveArtifactRuntime`, `useMounted` and 3 more.

Described in: [pages-chat-side-panel.md](../../../docs/architecture/web-frontend/pages-chat-side-panel.md).

| Prop | Type | Default |
| --- | --- | --- |
| `artifact` | `ArtifactData` | required |
| `awaitingApproval` | `boolean` | `false` |
| `onShare` | `() => void` |  |
| `className` | `string` |  |
| `variant` | `'card' \| 'panel'` | `'card'` |
| `versionHistory` | `SharedArtifact[]` |  |
| `publishArtifact` | `(selection: ArtifactPublishSelection) => Promise<PublishResult>` |  |
| `artifactAudience` | `ArtifactAudienceControl` |  |
| `publishedLink` | `string` |  |
| `publicationScope` | `object` |  |
| `projectLink` | `ArtifactProjectLink` |  |
| `projectSave` | `ArtifactProjectSave` |  |
| `onRequestEdits` | `(prompt: string) => boolean` |  |
| `liveRuntime` | `boolean` | `false` |
| `panelMenuItems` | `readonly ArtifactMenuItem[]` | `[]` |
| `panelMenuAnchor` | `ReactNode` |  |

### ArtifactRuntimeErrorNotice

The page is still shown, since part of it may work: this says it hit an error, names the error, and offers to have it fixed in the conversation.

File: [`ArtifactRuntimeErrorNotice.tsx`](../../../apps/web/features/chat/components/artifacts/ArtifactRuntimeErrorNotice.tsx). Imported by 2 files of the web app. Tested in `apps/web/__tests__/security/artifact-runtime-errors.test.ts`.

Used in: `features/chat/components/artifacts/ArtifactPreview.tsx`, `features/chat/components/artifacts/InlineInteractiveArtifact.tsx`.

Shown on: 28 pages (1 account, 25 chat, 2 public).

Built from: `Button`.

| Prop | Type | Default |
| --- | --- | --- |
| `error` | `ArtifactRuntimeError` | required |
| `onFix` | `() => void` |  |

### ArtifactSelectionToolbar

File: [`ArtifactSelectionToolbar.tsx`](../../../apps/web/features/chat/components/artifacts/ArtifactSelectionToolbar.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/chat/components/artifacts/ArtifactPreview.tsx`.

Shown on: 27 pages (25 chat, 2 public).

Built from: `ImproveMenu`.

| Prop | Type | Default |
| --- | --- | --- |
| `containerRef` | `RefObject<HTMLElement \| null>` | required |
| `onRequest` | `( selectedText: string, instruction: string, origin: Node, rendered: OccurrenceContext) => boolean` | required |
| `onComment` | `(selectedText: string, origin: Node, rendered: OccurrenceContext) => void` |  |

### ArtifactTitleField

File: [`ArtifactTitleField.tsx`](../../../apps/web/features/chat/components/artifacts/ArtifactTitleField.tsx). Imported by 1 file of the web app. Tested in `ArtifactTitleField.test.tsx`.

Used in: `features/chat/components/artifacts/ArtifactPreview.tsx`.

Shown on: 27 pages (25 chat, 2 public).

Built from: `ArtifactTitleInput`.

| Prop | Type | Default |
| --- | --- | --- |
| `title` | `string` | required |
| `editing` | `boolean` | required |
| `canRename` | `boolean` | required |
| `onStartEditing` | `() => void` | required |
| `onRename` | `(title: string) => void` | required |
| `onDone` | `() => void` | required |

### ArtifactVersionHistory

File: [`ArtifactVersionHistory.tsx`](../../../apps/web/features/chat/components/artifacts/ArtifactVersionHistory.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/chat/components/artifacts/ArtifactPreview.tsx`.

Shown on: 27 pages (25 chat, 2 public).

| Prop | Type | Default |
| --- | --- | --- |
| `id` | `string` | required |
| `versions` | `SharedArtifact[]` | required |
| `shownIndex` | `number` | required |
| `onOpen` | `(index: number) => void` | required |
| `onRestore` | `(index: number) => void` | required |
| `onClose` | `() => void` | required |

### ArtifactsPanel

File: [`ArtifactsPanel.tsx`](../../../apps/web/features/chat/components/artifacts/ArtifactsPanel.tsx). Imported by 1 file of the web app. Tested in `ArtifactsPanel.branch.test.tsx`, `ArtifactsPanel.conflict.test.tsx`, `ArtifactsPanel.newFromTemplate.test.tsx`, `ArtifactsPanel.privacy.test.tsx`, `ArtifactsPanel.publish.test.tsx`, `ArtifactsPanel.requestEdits.test.tsx`, `ArtifactsPanel.shortcut.test.tsx`, `ArtifactsPanel.test.tsx`.

Used in: `features/chat/components/side-panel/ChatSidePanel.tsx`.

Shown on: 25 chat pages, such as `/chat`, `/chat/[sessionId]`.

Built from: `ArtifactPrivacyNotice`, `ArtifactViewer`, `ArtifactsEmptyState`, `NewArtifactMenu`, `StreamingArtifactView`; the hooks `useArtifactsStore`, `useChatProjectStore`, `useChatStore`, `useConfirmAction`, `usePublicationView`, `usePublishedSitesStore` and 3 more.

Described in: [pages-chat-side-panel.md](../../../docs/architecture/web-frontend/pages-chat-side-panel.md).

| Prop | Type | Default |
| --- | --- | --- |
| `onRequestEdits` | `(prompt: string) => boolean` |  |

### DocumentFormattingToolbar

File: [`DocumentFormattingToolbar.tsx`](../../../apps/web/features/chat/components/artifacts/DocumentFormattingToolbar.tsx). Imported by 2 files of the web app. No test imports it.

Used in: `features/chat/components/artifacts/ArtifactDocumentEditor.tsx`, `features/chat/components/artifacts/presentation/SlideTextEditor.tsx`.

Shown on: 37 pages (10 account, 25 chat, 2 public).

Built from: `Divider`, `ToolbarButton`; the package `@tiptap/react`.

| Prop | Type | Default |
| --- | --- | --- |
| `editor` | `Editor` | required |

### InlineArtifactCards

File: [`InlineArtifactCards.tsx`](../../../apps/web/features/chat/components/artifacts/InlineArtifactCards.tsx). Imported by 1 file of the web app. Tested in `InlineArtifactCards.inline.test.tsx`, `InlineArtifactCards.test.tsx`.

Used in: `features/chat/components/messages/MessageBubble.tsx`.

Shown on: 26 pages (1 account, 25 chat).

Built from: `ArtifactCardList`, `InlineInteractiveArtifact`; the hook `useOpenArtifact`.

Described in: [components.md](../../../docs/architecture/web-frontend/components.md).

| Prop | Type | Default |
| --- | --- | --- |
| `artifacts` | `ArtifactData[]` | required |
| `onOpen` | `(artifactId: string) => void` |  |
| `className` | `string` |  |

### InlineInteractiveArtifact

File: [`InlineInteractiveArtifact.tsx`](../../../apps/web/features/chat/components/artifacts/InlineInteractiveArtifact.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/chat/components/artifacts/InlineArtifactCards.tsx`.

Shown on: 26 pages (1 account, 25 chat).

Built from: `ArtifactRuntimeErrorNotice`, `SandboxedIframe`, `Spinner`; the hook `useMounted`.

| Prop | Type | Default |
| --- | --- | --- |
| `artifact` | `ArtifactData` | required |
| `onOpen` | `(opener: HTMLElement) => void` | required |
| `className` | `string` |  |

### RenderedPages

File: [`RenderedPages.tsx`](../../../apps/web/features/chat/components/artifacts/RenderedPages.tsx). Imported by 1 file of the web app. Tested in `RenderedPages.test.tsx`.

Used in: `features/chat/components/artifacts/ArtifactPreview.tsx`.

Shown on: 27 pages (25 chat, 2 public).

Built from: `RenderedDeck`, `RenderedStack`.

| Prop | Type | Default |
| --- | --- | --- |
| `fileId` | `string` | required |
| `title` | `string` | required |
| `manifest` | `FilePagePreviewManifest` | required |
| `layout` | `'deck' \| 'pages'` | required |
| `className` | `string` |  |

### StreamingArtifactView

File: [`StreamingArtifactView.tsx`](../../../apps/web/features/chat/components/artifacts/StreamingArtifactView.tsx). Imported by 1 file of the web app. Tested in `StreamingArtifactView.test.tsx`.

Used in: `features/chat/components/artifacts/ArtifactsPanel.tsx`.

Shown on: 25 chat pages, such as `/chat`, `/chat/[sessionId]`.

| Prop | Type | Default |
| --- | --- | --- |
| `artifact` | `StreamingArtifact` | required |
| `className` | `string` |  |

## `apps/web/features/chat/components/artifacts/comments`

### ArtifactCommentsPanel

File: [`ArtifactCommentsPanel.tsx`](../../../apps/web/features/chat/components/artifacts/comments/ArtifactCommentsPanel.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/chat/components/artifacts/ArtifactPreview.tsx`.

Shown on: 27 pages (25 chat, 2 public).

Built from: `AnchorQuote`, `CommentComposer`, `Spinner`, `ThreadCard`; the hooks `useArtifactComments`, `useConfirmAction`.

| Prop | Type | Default |
| --- | --- | --- |
| `artifactId` | `string` | required |
| `title` | `string` | required |
| `artifactType` | `string` |  |
| `draftAnchor` | `ArtifactCommentAnchor \| null` | required |
| `onDraftDone` | `() => void` | required |
| `onClose` | `() => void` | required |
| `onRequestEdits` | `(prompt: string) => boolean` |  |
| `onLocate` | `(anchor: ArtifactCommentAnchor) => void` |  |

## `apps/web/features/chat/components/artifacts/design`

### DesignBriefDialog

File: [`DesignBriefDialog.tsx`](../../../apps/web/features/chat/components/artifacts/design/DesignBriefDialog.tsx). Imported by 2 files of the web app. No test imports it.

Used in: `features/chat/components/artifacts/ArtifactPreview.tsx`, `features/chat/components/artifacts/templates/NewArtifactMenu.tsx`.

Shown on: 27 pages (25 chat, 2 public).

Built from: `Button`, `Dialog`, `DialogContent`, `DialogDescription`, `DialogHeader`, `DialogTitle`.

| Prop | Type | Default |
| --- | --- | --- |
| `open` | `boolean` | required |
| `onOpenChange` | `(open: boolean) => void` | required |
| `initial` | `DesignBrief` | `EMPTY_BRIEF` |
| `heading` | `string` | required |
| `submitLabel` | `string` | required |
| `onSubmit` | `(brief: DesignBrief) => boolean` | required |

## `apps/web/features/chat/components/artifacts/library`

### BrandKitDialog

File: [`LibraryDialogs.tsx`](../../../apps/web/features/chat/components/artifacts/library/LibraryDialogs.tsx). Imported by 1 file of the web app. Tested in `LibraryDialogs.test.tsx`.

Used in: `features/chat/components/artifacts/ArtifactPreview.tsx`.

Shown on: 27 pages (25 chat, 2 public).

Built from: `Button`, `Dialog`, `DialogContent`, `DialogDescription`, `DialogHeader`, `DialogTitle`.

| Prop | Type | Default |
| --- | --- | --- |
| `open` | `boolean` | required |
| `onOpenChange` | `(open: boolean) => void` | required |
| `onSaved` | `(item: StudioLibraryItem) => void` |  |

### LibraryManagerDialog

File: [`LibraryDialogs.tsx`](../../../apps/web/features/chat/components/artifacts/library/LibraryDialogs.tsx). Imported by 1 file of the web app. Tested in `LibraryDialogs.test.tsx`.

Used in: `features/chat/components/artifacts/templates/NewArtifactMenu.tsx`.

Shown on: 25 chat pages, such as `/chat`, `/chat/[sessionId]`.

Built from: `Dialog`, `DialogContent`, `DialogDescription`, `DialogHeader`, `DialogTitle`; the hooks `useConfirmAction`, `useStudioLibrary`.

| Prop | Type | Default |
| --- | --- | --- |
| `open` | `boolean` | required |
| `onOpenChange` | `(open: boolean) => void` | required |

### SaveTemplateDialog

File: [`LibraryDialogs.tsx`](../../../apps/web/features/chat/components/artifacts/library/LibraryDialogs.tsx). Imported by 1 file of the web app. Tested in `LibraryDialogs.test.tsx`.

Used in: `features/chat/components/artifacts/ArtifactPreview.tsx`.

Shown on: 27 pages (25 chat, 2 public).

Built from: `Button`, `Dialog`, `DialogContent`, `DialogDescription`, `DialogHeader`, `DialogTitle`.

| Prop | Type | Default |
| --- | --- | --- |
| `open` | `boolean` | required |
| `onOpenChange` | `(open: boolean) => void` | required |
| `kind` | `'document_template' \| 'deck_template'` | required |
| `defaultName` | `string` | required |
| `content` | `string` | required |
| `title` | `string` | required |

## `apps/web/features/chat/components/artifacts/presentation`

### ChartDataEditor

File: [`ChartDataEditor.tsx`](../../../apps/web/features/chat/components/artifacts/presentation/ChartDataEditor.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/chat/components/artifacts/presentation/PresentationWorkspace.tsx`.

Shown on: 37 pages (10 account, 25 chat, 2 public).

| Prop | Type | Default |
| --- | --- | --- |
| `initial` | `EditableChart` | required |
| `onApply` | `(chart: EditableChart) => void` | required |
| `onRemove` | `() => void` | required |
| `onCancel` | `() => void` | required |

### DeckMenu

File: [`DeckMenu.tsx`](../../../apps/web/features/chat/components/artifacts/presentation/DeckMenu.tsx). Imported by 2 files of the web app. No test imports it.

Used in: `features/chat/components/artifacts/presentation/PresentationWorkspace.tsx`, `features/chat/components/artifacts/templates/NewArtifactMenu.tsx`.

Shown on: 37 pages (10 account, 25 chat, 2 public).

Built from: the hook `useMenuKeyboard`.

| Prop | Type | Default |
| --- | --- | --- |
| `label` | `string` | required |
| `icon` | `ComponentType<{ className?: string }>` | required |
| `items` | `readonly DeckMenuItem[]` | required |
| `testId` | `string` |  |
| `align` | `'start' \| 'end'` | `'start'` |
| `compact` | `boolean` | `false` |
| `button` | `boolean` | `false` |
| `onOpenChange` | `(open: boolean) => void` |  |
| `open` | `boolean` |  |
| `hideTrigger` | `boolean` | `false` |
| `returnFocusRef` | `RefObject<HTMLElement \| null>` |  |

### PptxFilePreview

File: [`PptxFilePreview.tsx`](../../../apps/web/features/chat/components/artifacts/presentation/PptxFilePreview.tsx). Imported by 1 file of the web app. Tested in `PptxFilePreview.test.tsx`.

Used in: `features/projects/components/FilePreviewModal.tsx`.

Shown on: 35 pages (10 account, 25 chat).

Built from: `PresentationWorkspace`, `Spinner`.

| Prop | Type | Default |
| --- | --- | --- |
| `source` | `string \| Blob` | required |
| `fileName` | `string` | required |
| `byteCount` | `number` |  |

### PresentationWorkspace

File: [`PresentationWorkspace.tsx`](../../../apps/web/features/chat/components/artifacts/presentation/PresentationWorkspace.tsx). Imported by 2 files of the web app. Tested in `PresentationWorkspace.test.tsx`.

Used in: `features/chat/components/artifacts/ArtifactPreview.tsx`, `features/chat/components/artifacts/presentation/PptxFilePreview.tsx`.

Shown on: 37 pages (10 account, 25 chat, 2 public).

Built from: `Button`, `ChartDataEditor`, `DeckMenu`, `SlideShapes`, `SlideTextEditor`, `SlideView`, `ThemeSwatch`; the hook `useOverlayDialog`.

| Prop | Type | Default |
| --- | --- | --- |
| `title` | `string` | required |
| `content` | `string` | required |
| `editable` | `boolean` | required |
| `handEdited` | `boolean` | required |
| `onSave` | `(content: string) => void` | required |
| `onRequestEdits` | `(prompt: string) => boolean` |  |
| `onCommentSlide` | `(slideIndex: number) => void` |  |
| `onCreateBrand` | `(apply: (meta: Record<string, string>) => void) => void` |  |
| `brandThemes` | `readonly { id: string; name: string; meta: Record<string, string> }[]` | `[]` |

### SlideShapes

File: [`SlideShapes.tsx`](../../../apps/web/features/chat/components/artifacts/presentation/SlideShapes.tsx). Imported by 2 files of the web app. No test imports it.

Used in: `features/chat/components/artifacts/presentation/PresentationWorkspace.tsx`, `features/chat/components/artifacts/presentation/SlideView.tsx`.

Shown on: 37 pages (10 account, 25 chat, 2 public).

Built from: `ShapeGeometry`.

| Prop | Type | Default |
| --- | --- | --- |
| `shapes` | `readonly DeckShape[]` | required |
| `theme` | `DeckTheme` | required |
| `editable` | `boolean` | `false` |
| `selectedId` | `string \| null` | `null` |
| `onSelect` | `(id: string \| null) => void` |  |
| `onChange` | `(shapes: DeckShape[]) => void` |  |

### SlideTextEditor

File: [`SlideTextEditor.tsx`](../../../apps/web/features/chat/components/artifacts/presentation/SlideTextEditor.tsx). Imported by 1 file of the web app. Tested in `SlideTextEditor.test.tsx`.

Used in: `features/chat/components/artifacts/presentation/PresentationWorkspace.tsx`.

Shown on: 37 pages (10 account, 25 chat, 2 public).

Built from: `ArtifactCodeEditor`, `RichSlideEditor`.

| Prop | Type | Default |
| --- | --- | --- |
| `value` | `string` | required |
| `onChange` | `(value: string) => void` | required |
| `theme` | `DeckTheme` | required |
| `index` | `number` | required |
| `overlay` | `ReactNode` |  |

### SlideView

File: [`SlideView.tsx`](../../../apps/web/features/chat/components/artifacts/presentation/SlideView.tsx). Imported by 1 file of the web app. Tested in `SlideView.test.tsx`.

Used in: `features/chat/components/artifacts/presentation/PresentationWorkspace.tsx`.

Shown on: 37 pages (10 account, 25 chat, 2 public).

Built from: `ChartArtifact`, `MermaidDiagram`, `SlideMarkdown`, `SlideShapes`.

| Prop | Type | Default |
| --- | --- | --- |
| `markdown` | `string` | required |
| `theme` | `DeckTheme` | required |
| `index` | `number` | required |
| `total` | `number` | required |
| `title` | `string` |  |
| `className` | `string` |  |
| `interactive` | `boolean` | `true` |
| `thumbnail` | `boolean` | `false` |
| `shapeLayer` | `(shapes: DeckShape[]) => ReactNode` |  |

## `apps/web/features/chat/components/artifacts/review`

### ArtifactChangesReview

File: [`ArtifactChangesReview.tsx`](../../../apps/web/features/chat/components/artifacts/review/ArtifactChangesReview.tsx). Imported by 1 file of the web app. Tested in `ArtifactChangesReview.test.tsx`.

Used in: `features/chat/components/artifacts/ArtifactPreview.tsx`.

Shown on: 27 pages (25 chat, 2 public).

Built from: `Button`.

| Prop | Type | Default |
| --- | --- | --- |
| `previous` | `string` | required |
| `next` | `string` | required |
| `fromVersion` | `number` | required |
| `toVersion` | `number` | required |
| `onApply` | `(text: string) => void` | required |
| `onClose` | `() => void` | required |

## `apps/web/features/chat/components/artifacts/study`

### FlashcardsView

File: [`FlashcardsView.tsx`](../../../apps/web/features/chat/components/artifacts/study/FlashcardsView.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/chat/components/artifacts/study/StudyDocument.tsx`.

Shown on: 27 pages (25 chat, 2 public).

Built from: `Button`.

| Prop | Type | Default |
| --- | --- | --- |
| `set` | `FlashcardSet` | required |

### QuizView

File: [`QuizView.tsx`](../../../apps/web/features/chat/components/artifacts/study/QuizView.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/chat/components/artifacts/study/StudyDocument.tsx`.

Shown on: 27 pages (25 chat, 2 public).

Built from: `Button`.

| Prop | Type | Default |
| --- | --- | --- |
| `quiz` | `Quiz` | required |
| `onAsk` | `(prompt: string) => boolean` |  |

### StudyDocument

File: [`StudyDocument.tsx`](../../../apps/web/features/chat/components/artifacts/study/StudyDocument.tsx). Imported by 1 file of the web app. Tested in `StudyDocument.test.tsx`.

Used in: `features/chat/components/artifacts/ArtifactPreview.tsx`.

Shown on: 27 pages (25 chat, 2 public).

Built from: `Button`, `FlashcardsEditor`, `FlashcardsView`, `MarkdownContent`, `QuizEditor`, `QuizView`.

| Prop | Type | Default |
| --- | --- | --- |
| `content` | `string` | required |
| `className` | `string` |  |
| `editable` | `boolean` | required |
| `onSave` | `(next: string) => void` | required |
| `onAsk` | `(prompt: string) => boolean` |  |

### FlashcardsEditor

File: [`StudySetEditors.tsx`](../../../apps/web/features/chat/components/artifacts/study/StudySetEditors.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/chat/components/artifacts/study/StudyDocument.tsx`.

Shown on: 27 pages (25 chat, 2 public).

Built from: `Button`, `EditorActions`.

| Prop | Type | Default |
| --- | --- | --- |
| `initial` | `FlashcardSet` | required |
| `onSave` | `(set: FlashcardSet) => void` | required |
| `onCancel` | `() => void` | required |

### QuizEditor

File: [`StudySetEditors.tsx`](../../../apps/web/features/chat/components/artifacts/study/StudySetEditors.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/chat/components/artifacts/study/StudyDocument.tsx`.

Shown on: 27 pages (25 chat, 2 public).

Built from: `Button`, `EditorActions`.

| Prop | Type | Default |
| --- | --- | --- |
| `initial` | `Quiz` | required |
| `onSave` | `(quiz: Quiz) => void` | required |
| `onCancel` | `() => void` | required |

## `apps/web/features/chat/components/artifacts/templates`

### NewArtifactMenu

File: [`NewArtifactMenu.tsx`](../../../apps/web/features/chat/components/artifacts/templates/NewArtifactMenu.tsx). Imported by 2 files of the web app. Tested in `NewArtifactMenu.test.tsx`.

Used in: `features/chat/components/artifacts/ArtifactsPanel.tsx`, `features/chat/components/side-panel/FilesPanel.tsx`.

Shown on: 25 chat pages, such as `/chat`, `/chat/[sessionId]`.

Built from: `DeckMenu`, `DesignBriefDialog`, `LibraryManagerDialog`; the hooks `useCreateFromTemplate`, `useStudioLibrary`.

| Prop | Type | Default |
| --- | --- | --- |
| `conversationId` | `string \| null` | required |
| `onRequestEdits` | `(prompt: string) => boolean` |  |
| `open` | `boolean` |  |
| `onOpenChange` | `(open: boolean) => void` |  |
| `hideTrigger` | `boolean` |  |
| `returnFocusRef` | `RefObject<HTMLElement \| null>` |  |
| `buttonLabel` | `string` |  |

## `apps/web/features/chat/components/cards`

### CalculationCard

File: [`CalculationCard.tsx`](../../../apps/web/features/chat/components/cards/CalculationCard.tsx). Imported by 1 file of the web app. Tested in `CalculationCard.test.tsx`.

Used in: `features/chat/components/cards/index.tsx`.

Shown on: 26 pages (1 account, 25 chat).

Built from: `Badge`, `Button`, `Card`, `CardContent`, `CardExtraSections`, `CardHeader`, `Collapsible`, `CollapsibleContent` and 2 more; the hook `useUiTranslation`.

| Prop | Type | Default |
| --- | --- | --- |
| `content` | `string` | required |

### CardExtraSections

Every card parser classifies only the shapes its layout has a slot for.

File: [`CardExtras.tsx`](../../../apps/web/features/chat/components/cards/CardExtras.tsx). Imported by 4 files of the web app. No test imports it.

Used in: `features/chat/components/cards/CalculationCard.tsx`, `features/chat/components/cards/ComparisonCard.tsx`, `features/chat/components/cards/RecipeCard.tsx`, `features/chat/components/cards/StepsCard.tsx`.

Shown on: 26 pages (1 account, 25 chat).

Built from: `CardMarkdown`.

| Prop | Type | Default |
| --- | --- | --- |
| `sections` | `ExtraSection[]` | required |

### CardMarkdown

File: [`CardMarkdown.tsx`](../../../apps/web/features/chat/components/cards/CardMarkdown.tsx). Imported by 2 files of the web app. No test imports it.

Used in: `features/chat/components/cards/CardExtras.tsx`, `features/chat/components/cards/RecipeCard.tsx`.

Shown on: 26 pages (1 account, 25 chat).

Built from: `MarkdownContent`.

| Prop | Type | Default |
| --- | --- | --- |
| `text` | `string` | required |
| `className` | `string` |  |

### ComparisonCard

File: [`ComparisonCard.tsx`](../../../apps/web/features/chat/components/cards/ComparisonCard.tsx). Imported by 1 file of the web app. Tested in `CardRoundtrip.test.tsx`, `CardTokens.test.tsx`.

Used in: `features/chat/components/cards/index.tsx`.

Shown on: 26 pages (1 account, 25 chat).

Built from: `Badge`, `Card`, `CardContent`, `CardExtraSections`, `CardHeader`.

| Prop | Type | Default |
| --- | --- | --- |
| `content` | `string` | required |

### MessageFormatCard

File: [`MessageFormatCard.tsx`](../../../apps/web/features/chat/components/cards/MessageFormatCard.tsx). Imported by 1 file of the web app. Tested in `MessageFormatCard.test.tsx`.

Used in: `features/chat/components/messages/MessageBubble.tsx`.

Shown on: 26 pages (1 account, 25 chat).

Built from: `MessageCardRenderer`, `RecipeViews`.

| Prop | Type | Default |
| --- | --- | --- |
| `content` | `string` | required |
| `cardType` | `Exclude<CardType, null>` | required |
| `children` | `React.ReactNode` | required |
| `messageId` | `string` |  |

### RecipeCard

File: [`RecipeCard.tsx`](../../../apps/web/features/chat/components/cards/RecipeCard.tsx). Imported by 1 file of the web app. Tested in `CardRoundtrip.test.tsx`, `CardTokens.test.tsx`, `MessageFormatCard.test.tsx`.

Used in: `features/chat/components/cards/index.tsx`.

Shown on: 26 pages (1 account, 25 chat).

Built from: `Button`, `CardExtraSections`, `CardMarkdown`, `Checkbox`.

| Prop | Type | Default |
| --- | --- | --- |
| `content` | `string` | required |

### StepsCard

File: [`StepsCard.tsx`](../../../apps/web/features/chat/components/cards/StepsCard.tsx). Imported by 1 file of the web app. Tested in `StepsCard.test.tsx`.

Used in: `features/chat/components/cards/index.tsx`.

Shown on: 26 pages (1 account, 25 chat).

Built from: `Badge`, `Card`, `CardContent`, `CardExtraSections`, `CardHeader`, `Collapsible`, `CollapsibleContent`, `CollapsibleTrigger` and 1 more.

| Prop | Type | Default |
| --- | --- | --- |
| `content` | `string` | required |
| `messageId` | `string` |  |

### MessageCardRenderer

File: [`index.tsx`](../../../apps/web/features/chat/components/cards/index.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/chat/components/cards/MessageFormatCard.tsx`.

Shown on: 26 pages (1 account, 25 chat).

Built from: `CalculationCard`, `ComparisonCard`, `RecipeCard`, `StepsCard`.

| Prop | Type | Default |
| --- | --- | --- |
| `content` | `string` | required |
| `cardType` | `CardType` | required |
| `messageId` | `string` |  |

## `apps/web/features/chat/components/dialogs`

### ConversationInstructionsDialog

File: [`ConversationInstructionsDialog.tsx`](../../../apps/web/features/chat/components/dialogs/ConversationInstructionsDialog.tsx). Imported by 1 file of the web app. Tested in `__tests__/ConversationInstructionsDialog.test.tsx`.

Used in: `features/chat/pages/WebChatPage.tsx`.

Shown on: 25 chat pages, such as `/chat`, `/chat/[sessionId]`.

Built from: `Button`, `Dialog`, `DialogContent`, `DialogDescription`, `DialogHeader`, `DialogTitle`, `Label`, `Textarea`.

| Prop | Type | Default |
| --- | --- | --- |
| `open` | `boolean` | required |
| `instructions` | `string` | required |
| `onOpenChange` | `(open: boolean) => void` | required |
| `onSave` | `(instructions: string) => Promise<boolean>` | required |

### CreateProjectDialog

File: [`CreateProjectDialog.tsx`](../../../apps/web/features/chat/components/dialogs/CreateProjectDialog.tsx). Imported by 3 files of the web app. Tested in `CreateProjectDialog.templates.test.tsx`.

Used in: `app/chat/projects/page.tsx`, `features/chat/pages/WebChatPage.tsx`, `shared/components/layout/WebAppShell.tsx`.

Shown on: 35 pages (10 account, 25 chat).

Built from: `Button`, `Dialog`, `DialogContent`, `DialogDescription`, `DialogHeader`, `DialogTitle`, `Input`, `Label` and 1 more; the hook `useProjectStore`; the package `next/navigation`.

Described in: [pages-account-work.md](../../../docs/architecture/web-frontend/pages-account-work.md).

| Prop | Type | Default |
| --- | --- | --- |
| `open` | `boolean` | required |
| `onOpenChange` | `(open: boolean) => void` | required |
| `onCreated` | `(project: Project) => void` |  |

### EnhancedExportDialog

File: [`EnhancedExportDialog.tsx`](../../../apps/web/features/chat/components/dialogs/EnhancedExportDialog.tsx). Imported by 1 file of the web app. Tested in `EnhancedExportDialog.test.tsx`.

Used in: `features/chat/pages/WebChatPage.tsx`.

Shown on: 25 chat pages, such as `/chat`, `/chat/[sessionId]`.

Built from: `Badge`, `Button`, `Checkbox`, `Dialog`, `DialogContent`, `DialogDescription`, `DialogFooter`, `DialogHeader` and 4 more.

| Prop | Type | Default |
| --- | --- | --- |
| `open` | `boolean` | required |
| `onOpenChange` | `(open: boolean) => void` | required |
| `session` | `ChatSession \| null` | required |
| `messages` | `ChatMessage[]` | required |
| `initialFormat` | `ExportFormat` | `'markdown'` |

### GlobalSearchDialog

File: [`GlobalSearchDialog.tsx`](../../../apps/web/features/chat/components/dialogs/GlobalSearchDialog.tsx). Imported by 2 files of the web app. Tested in `GlobalSearchDialog.test.tsx`, `__tests__/GlobalSearchDialog.a11y.test.tsx`, `__tests__/GlobalSearchDialog.behaviour.test.tsx`, `__tests__/GlobalSearchDialog.shortcut-hint.test.tsx`.

Used in: `features/chat/pages/WebChatPage.tsx`, `shared/components/layout/WebAppShell.tsx`.

Shown on: 35 pages (10 account, 25 chat).

Built from: `Button`, `Calendar`, `Dialog`, `DialogContent`, `DialogDescription`, `DialogHeader`, `DialogTitle`, `Label` and 11 more; the hooks `useAuthStore`, `useConfirmAction`, `useDesktopHost`, `useUiTranslation`; the package `next/navigation`.

Described in: [components.md](../../../docs/architecture/web-frontend/components.md), [information-architecture.md](../../../docs/architecture/web-frontend/information-architecture.md), [pages-chat-other-views.md](../../../docs/architecture/web-frontend/pages-chat-other-views.md).

| Prop | Type | Default |
| --- | --- | --- |
| `open` | `boolean` | required |
| `onOpenChange` | `(open: boolean) => void` | required |

### KeyboardShortcutsDialog

File: [`KeyboardShortcutsDialog.tsx`](../../../apps/web/features/chat/components/dialogs/KeyboardShortcutsDialog.tsx). Imported by 2 files of the web app. Tested in `__tests__/KeyboardShortcutsDialog.narrow-layout.test.tsx`, `__tests__/KeyboardShortcutsDialog.registry.test.tsx`.

Used in: `features/chat/pages/WebChatPage.tsx`, `shared/components/layout/WebAppShell.tsx`.

Shown on: 35 pages (10 account, 25 chat).

Built from: `Badge`, `Dialog`, `DialogContent`, `DialogDescription`, `DialogHeader`, `DialogTitle`, `KeyboardShortcutsPane`.

Described in: [pages-chat.md](../../../docs/architecture/web-frontend/pages-chat.md).

| Prop | Type | Default |
| --- | --- | --- |
| `open` | `boolean` | required |
| `onOpenChange` | `(open: boolean) => void` | required |
| `shortcuts` | `readonly KeyboardShortcutDoc[]` | required |

### KeyboardShortcutsPane

File: [`KeyboardShortcutsDialog.tsx`](../../../apps/web/features/chat/components/dialogs/KeyboardShortcutsDialog.tsx). Imported by 1 file of the web app. Tested in `__tests__/KeyboardShortcutsPane.test.tsx`.

Used in: `features/settings/components/WebSettingsModal.tsx`.

Shown on: 98 pages (66 account, 27 chat, 5 public).

Built from: `Badge`, `Button`, `KeyBadges`, `PreferenceSyncNotice`, `SearchInput`, `ShortcutRow`; the hooks `useConfirmAction`, `useHostShortcuts`, `useSettingsStore`, `useUiTranslation`.

| Prop | Type | Default |
| --- | --- | --- |
| `shortcuts` | `readonly KeyboardShortcutDoc[]` | required |
| `showHeading` | `boolean` | `true` |

### UpgradePlanDialog

File: [`UpgradePlanDialog.tsx`](../../../apps/web/features/chat/components/dialogs/UpgradePlanDialog.tsx). Imported by 1 file of the web app. Tested in `UpgradePlanDialog.layout.test.tsx`, `UpgradePlanDialog.test.tsx`.

Used in: `features/billing/hooks/useUpgradePlanFlow.tsx`.

Shown on: 35 pages (10 account, 25 chat).

Built from: `Dialog`, `DialogContent`, `DialogDescription`, `DialogHeader`, `DialogTitle`, `PlanCardView`, `ServiceNotices`; the hooks `useAuthStore`, `useLocalizedPricing`, `useTranslation`, `useUpgradeWaitlistStatus`.

Described in: [pages-account-settings.md](../../../docs/architecture/web-frontend/pages-account-settings.md).

| Prop | Type | Default |
| --- | --- | --- |
| `open` | `boolean` | required |
| `onOpenChange` | `(open: boolean) => void` | required |
| `currentTier` | `string` |  |
| `targetTier` | `UpgradeTarget \| null` | `null` |
| `reason` | `string \| null` | `null` |
| `waitlistApplies` | `boolean` | `false` |
| `onUpgrade` | `(plan: UpgradeTarget, action: UpgradeAction) => void` | required |

## `apps/web/features/chat/components/mcp`

### McpResourceList

File: [`McpResourceList.tsx`](../../../apps/web/features/chat/components/mcp/McpResourceList.tsx). Imported by 1 file of the web app. Tested in `__tests__/McpResourceList.test.tsx`.

Used in: `features/connectors/hooks/useConnectorsSettingsAdapter.tsx`.

Shown on: 98 pages (66 account, 27 chat, 5 public).

Built from: `ResourceRow`, `Spinner`, `TemplateRow`; the hook `useConnectorCapabilities`.

| Prop | Type | Default |
| --- | --- | --- |
| `connectorId` | `string \| null` | required |
| `enabled` | `boolean` | `true` |
| `onOpenResource` | `(uri: string) => void` |  |

## `apps/web/features/chat/components/messages`

### ChatLoadingState

File: [`ChatLoadingState.tsx`](../../../apps/web/features/chat/components/messages/ChatLoadingState.tsx). Imported by 1 file of the web app. Tested in `ChatLoadingState.test.tsx`.

Used in: `features/chat/pages/WebChatPage.tsx`.

Shown on: 25 chat pages, such as `/chat`, `/chat/[sessionId]`.

Built from: `MessageBubbleSkeleton`.

| Prop | Type | Default |
| --- | --- | --- |
| `count` | `number` | `4` |
| `animation` | `'pulse' \| 'wave' \| 'none'` | `'pulse'` |
| `className` | `string` |  |

### ChatMessageList

File: [`ChatMessageList.tsx`](../../../apps/web/features/chat/components/messages/ChatMessageList.tsx). Imported by 1 file of the web app. Tested in `ChatMessageList.newChatPin.test.tsx`, `ChatMessageList.retryAnchor.test.tsx`, `ChatMessageList.searchJump.test.tsx`, `ChatMessageList.sendTransition.test.tsx`, `ChatMessageList.test.tsx`, `ChatMessageList.variants.test.tsx`, `__tests__/ChatMessageList.accountBlockAnnouncement.test.tsx`, `__tests__/ChatMessageList.emptyStoppedTurn.test.tsx`, `__tests__/ChatMessageList.followUpFence.test.tsx`, `__tests__/ChatMessageList.lengthLimit.test.tsx`, `__tests__/ChatMessageList.mixedAttachments.test.tsx`, `__tests__/ChatMessageList.noDateDivider.test.tsx`, `__tests__/ChatMessageList.noticeAlignment.test.tsx`, `__tests__/ChatMessageList.rowPosition.test.tsx`, `__tests__/ChatMessageList.saveAsSkill.test.tsx`, `__tests__/ChatMessageList.serverStoppedTurn.test.tsx`, `__tests__/ChatMessageList.settledAnnouncement.test.tsx`, `__tests__/ChatMessageList.stopAnnouncement.test.tsx`, `__tests__/ChatMessageList.temporaryChat.test.tsx`, `__tests__/ChatMessageList.turnFailureNotice.test.tsx`.

Used in: `features/chat/pages/WebChatPage.tsx`.

Shown on: 25 chat pages, such as `/chat`, `/chat/[sessionId]`.

Built from: `ComposerFeedbackDialog`, `FollowUpSuggestions`, `GreetingBanner`, `MessageSearch`, `SaveAsSkillProvider`, `ScheduleFromTurnProvider`, `ScrollToBottomButton`, `TranscriptNotice` and 2 more; the hooks `useApprovalDock`, `useBillingStore`, `useCouncilStartStore`, `useGeneratedFollowUps`, `useSettingsStore`, `useSkillAuthoringCapability` and 3 more; the packages `framer-motion`, `react-window`.

Described in: [components.md](../../../docs/architecture/web-frontend/components.md), [implementation.md](../../../docs/architecture/web-frontend/implementation.md), [pages-chat.md](../../../docs/architecture/web-frontend/pages-chat.md), [responsive-and-accessibility.md](../../../docs/architecture/web-frontend/responsive-and-accessibility.md).

| Prop | Type | Default |
| --- | --- | --- |
| `messages` | `ChatMessage[]` | required |
| `transcriptPatch` | `{ previous: readonly ChatMessage[]; index: number } \| null` |  |
| `currentTier` | `UserTier` | `'free'` |
| `conversationId` | `string \| null` | `null` |
| `isLoading` | `boolean` |  |
| `onRegenerate` | `(messageId: string) => void` |  |
| `onRetryResearch` | `(messageId: string) => void` |  |
| `onResearchPlanDecision` | `( messageId: string, decision: ResearchPlanDecision, options?: ResearchPlanOptions) => void` |  |
| `onAgiWorkPlanDecision` | `(id: string, decision: AgiWorkPlanDecision) => void` |  |
| `retryingResearchMessageId` | `string \| null` | `null` |
| `onContinue` | `(messageId: string) => void` |  |
| `onEdit` | `(messageId: string, newContent: string) => void` |  |
| `onDelete` | `(messageId: string) => void` |  |
| `onDeleteVariant` | `(messageId: string) => void` |  |
| `countVariantFollowers` | `(messageId: string) => number` |  |
| `onReact` | `(messageId: string, reactionType: 'up' \| 'down' \| null) => void` |  |
| `onPin` | `(messageId: string) => void` |  |
| `onFenceEdit` | `(messageId: string, edit: AssistantFenceEdit) => Promise<void>` |  |
| `branchGroupsByMessageId` | `Readonly<Record<string, MessageBranchGroup>>` |  |
| `branchingMessageId` | `string \| null` | `null` |
| `onBranch` | `(messageId: string, kind: 'branch') => void` |  |
| `onSwitchBranch` | `(conversationId: string) => void` |  |
| `variantInfoByMessageId` | `VariantInfoByMessageId` |  |
| `onSelectVariant` | `(messageId: string) => void` |  |
| `activeLeafId` | `string \| null` | `null` |
| `variantAnchorMessageId` | `string \| null` | `null` |
| `jumpToMessageId` | `string \| null` | `null` |
| `isConversationStreaming` | `boolean` | `false` |
| `onRegenerateImage` | `(messageId: string, opts: ImageRevisionRequest) => Promise<string>` |  |
| `onResumeVideo` | `(messageId: string) => void` |  |
| `onRetryVideo` | `(messageId: string) => void` |  |
| `onSendMessage` | `(content: string) => void` |  |
| `isUserTyping` | `boolean` | `false` |
| `className` | `string` |  |
| `onPaywallUpgrade` | `( messageId: string, requiredTier: RequiredTier, recoveryAction: PaywallRecoveryAction) => void` |  |
| `onPaywallDismiss` | `(messageId: string) => void` |  |
| `onSubmitPrompt` | `(prompt: string) => void` |  |
| `temporaryChat` | `boolean` | `false` |
| `transcriptHeader` | `React.ReactNode` |  |
| `onScheduleTurn` | `(prompt: string) => void` |  |
| `onRegenerateWithModel` | `(messageId: string, modelId: string) => void` |  |
| `regenerateModelOptions` | `ReadonlyArray<RegenerateModelOption>` |  |
| `turnErrorActive` | `boolean` | `false` |

### CitationPastChats

The previous chats an answer drew on.

File: [`CitationPastChats.tsx`](../../../apps/web/features/chat/components/messages/CitationPastChats.tsx). Imported by 1 file of the web app. Tested in `__tests__/CitationPastChats.test.tsx`.

Used in: `features/chat/components/messages/MessageBubble.tsx`.

Shown on: 26 pages (1 account, 25 chat).

| Prop | Type | Default |
| --- | --- | --- |
| `citations` | `readonly PastChatCitation[]` | required |

### CodeExecutionBlock

File: [`CodeExecutionBlock.tsx`](../../../apps/web/features/chat/components/messages/CodeExecutionBlock.tsx). Imported by 1 file of the web app. Tested in `CodeExecutionBlock.test.tsx`.

Used in: `features/chat/components/messages/MessageBubble.tsx`.

Shown on: 26 pages (1 account, 25 chat).

Built from: `Spinner`.

| Prop | Type | Default |
| --- | --- | --- |
| `isExecuting` | `boolean` |  |
| `result` | `CodeExecutionResult` |  |

### CodeRunAgain

File: [`CodeRunAgain.tsx`](../../../apps/web/features/chat/components/messages/CodeRunAgain.tsx). Imported by 1 file of the web app. Tested in `__tests__/CodeRunAgain.test.tsx`.

Used in: `features/chat/components/messages/ToolTimeline.tsx`.

Shown on: 98 pages (66 account, 27 chat, 5 public).

Built from: `Spinner`; the hooks `useCapability`, `useConfirmAction`.

| Prop | Type | Default |
| --- | --- | --- |
| `conversationId` | `string` | required |
| `language` | `string` | required |
| `code` | `string` | required |

### DeliverableCard

File: [`DeliverableCard.tsx`](../../../apps/web/features/chat/components/messages/DeliverableCard.tsx). Imported by 1 file of the web app. Tested in `DeliverableCard.unsafeUri.test.tsx`.

Used in: `features/chat/components/messages/MessageBubble.tsx`.

Shown on: 26 pages (1 account, 25 chat).

| Prop | Type | Default |
| --- | --- | --- |
| `name` | `string` | required |
| `uri` | `string` | required |
| `kind` | `string \| null` |  |
| `mimeType` | `string \| null` |  |
| `byteCount` | `number \| null` |  |
| `className` | `string` |  |

### EditableMessage

File: [`EditableMessage.tsx`](../../../apps/web/features/chat/components/messages/EditableMessage.tsx). Imported by 1 file of the web app. Tested in `EditableMessage.test.tsx`.

Used in: `features/chat/components/messages/MessageBubble.tsx`.

Shown on: 26 pages (1 account, 25 chat).

Built from: `Button`; the hook `useUiTranslation`.

| Prop | Type | Default |
| --- | --- | --- |
| `message` | `{ id: string; content: string }` | required |
| `draft` | `string` |  |
| `onDraftChange` | `(draft: string) => void` |  |
| `onSave` | `(newContent: string) => void` | required |
| `onCancel` | `() => void` | required |
| `className` | `string` |  |

### FileTypeIcon

File: [`FileTypeIcon.tsx`](../../../apps/web/features/chat/components/messages/FileTypeIcon.tsx). Imported by 1 file of the web app. Tested in `FileTypeIcon.test.tsx`.

Used in: `features/chat/components/messages/ToolTimeline.tsx`.

Shown on: 98 pages (66 account, 27 chat, 5 public).

| Prop | Type | Default |
| --- | --- | --- |
| `filename` | `string` | required |
| `className` | `string` |  |

### InteractiveCardBlock

File: [`InteractiveCardBlock.tsx`](../../../apps/web/features/chat/components/messages/InteractiveCardBlock.tsx). Imported by 2 files of the web app. Tested in `InteractiveCardBlock.answer-ui.test.tsx`, `InteractiveCardBlock.currency.test.tsx`, `InteractiveCardBlock.respond.test.tsx`, `InteractiveCardBlock.test.tsx`.

Used in: `features/chat/components/messages/MessageBubble.tsx`, `features/chat/components/share/SharedSessionViewer.tsx`.

Shown on: 27 pages (1 account, 26 chat).

Built from: `CurrencyCard`, `SingleCard`.

| Prop | Type | Default |
| --- | --- | --- |
| `cards` | `readonly InteractiveCard[]` | required |
| `className` | `string` |  |
| `assistantText` | `string` |  |
| `trustedImageUrls` | `readonly string[]` |  |

### MediaGenerationPlaceholder

File: [`MediaGenerationPlaceholder.tsx`](../../../apps/web/features/chat/components/messages/MediaGenerationPlaceholder.tsx). Imported by 1 file of the web app. Tested in `__tests__/MediaGenerationPlaceholder.test.tsx`.

Used in: `features/chat/components/messages/MessageBubble.tsx`.

Shown on: 26 pages (1 account, 25 chat).

Built from: `DotField`.

| Prop | Type | Default |
| --- | --- | --- |
| `category` | `MediaTurnCategory` | required |
| `frame` | `MediaFrame` | required |
| `startedAt` | `string` |  |
| `aspectRatio` | `string` |  |
| `taskId` | `string` |  |
| `progress` | `number` |  |
| `stage` | `ImageGenerationStage` |  |
| `className` | `string` |  |
| `modelLabel` | `string` |  |

### MessageBubble

File: [`MessageBubble.tsx`](../../../apps/web/features/chat/components/messages/MessageBubble.tsx). Imported by 2 files of the web app. Tested in `MessageBubble.actionRowFit.test.tsx`, `MessageBubble.citedSources.test.tsx`, `MessageBubble.contentPending.test.tsx`, `MessageBubble.copyRichBlocks.test.tsx`, `MessageBubble.functionalBlocks.test.tsx`, `MessageBubble.math.test.tsx`, `MessageBubble.pluginDraft.test.tsx`, `MessageBubble.scopedApproval.test.tsx`, `MessageBubble.sources.test.tsx`, `MessageBubble.test.tsx`, `MessageBubble.timestamp.test.tsx`, `MessageBubble.unsafeUrl.test.tsx`, `MessageBubble.variantDelete.test.tsx`, `MessageBubble.webImages.test.tsx`, `__tests__/MessageBubble.activityReserve.test.tsx`, `__tests__/MessageBubble.codeBlockEdit.test.tsx`, `__tests__/MessageBubble.connectorSteps.test.tsx`, `__tests__/MessageBubble.council.test.tsx`, `__tests__/MessageBubble.deviceWait.test.tsx`, `__tests__/MessageBubble.editRequest.test.tsx`, `__tests__/MessageBubble.emptyTurnActions.test.tsx`, `__tests__/MessageBubble.interruptedArtifact.test.tsx`, `__tests__/MessageBubble.metadataNotSaved.test.tsx`, `__tests__/MessageBubble.rating.test.tsx`, `__tests__/MessageBubble.researchTranscript.test.tsx`, `__tests__/MessageBubble.saveAsDocument.test.tsx`, `__tests__/MessageBubble.saveAsSkill.test.tsx`, `__tests__/MessageBubble.savedArtifactChange.test.tsx`, `__tests__/MessageBubble.scheduleFromTurn.test.tsx`, `__tests__/MessageBubble.searchSourceCount.test.tsx`, `__tests__/MessageBubble.sharedAttachments.test.tsx`, `__tests__/MessageBubble.stalePlanCard.test.tsx`, `__tests__/MessageBubble.stepPreviews.test.tsx`, `__tests__/MessageBubble.streamingStepNote.test.tsx`, `__tests__/MessageBubble.taskFeedback.test.tsx`, `__tests__/MessageBubble.thinking.test.tsx`, `__tests__/MessageBubble.waitingLabel.test.tsx`, `__tests__/MessageBubble.waitingSkeleton.test.tsx`, `__tests__/MessageBubble.workWithheld.test.tsx`.

Used in: `app/dev/renderer-probe/RendererProbe.tsx`, `features/chat/components/messages/ChatMessageList.tsx`.

Shown on: 26 pages (1 account, 25 chat).

Built from: `AgentActivityTimeline`, `AgentThreadCard`, `AgiMark`, `AgiWorkPlanReview`, `AnswerImageRendererContext`, `ArtifactCreatedRow`, `ArtifactCreatingRow`, `BackgroundTaskRows` and 61 more; the hooks `useApprovalDock`, `useArtifactsStore`, `useChatStore`, `useChatToolAllowanceStore`, `useConfirmAction`, `useCouncilKeepsEarlierAnswer` and 20 more; the package `framer-motion`.

Described in: [components.md](../../../docs/architecture/web-frontend/components.md), [implementation.md](../../../docs/architecture/web-frontend/implementation.md), [pages-chat.md](../../../docs/architecture/web-frontend/pages-chat.md).

| Prop | Type | Default |
| --- | --- | --- |
| `message` | `Message` | required |
| `onEdit` | `(messageId: string) => void` |  |
| `onFenceEdit` | `(messageId: string, edit: AssistantFenceEdit) => Promise<void>` |  |
| `onRegenerate` | `(messageId: string) => void` |  |
| `onRetryResearch` | `(messageId: string) => void` |  |
| `onResearchPlanDecision` | `( messageId: string, decision: ResearchPlanDecision, options?: ResearchPlanOptions) => void` |  |
| `onAgiWorkPlanDecision` | `(messageId: string, decision: AgiWorkPlanDecision) => void` |  |
| `isRetryingResearch` | `boolean` | `false` |
| `onDelete` | `(messageId: string) => void` |  |
| `onDeleteVariant` | `(messageId: string) => void` |  |
| `countVariantFollowers` | `(messageId: string) => number` |  |
| `onPin` | `(messageId: string) => void` |  |
| `ratingUnavailable` | `boolean` | `false` |
| `onReact` | `(messageId: string, reactionType: 'up' \| 'down' \| null) => void` |  |
| `onBranch` | `(messageId: string) => void` |  |
| `isBranching` | `boolean` | `false` |
| `branchNavigation` | `{ branches: BranchItem[]; activeBranchId: string; onSwitch: (branchId: string) => void; }` |  |
| `onReadAloud` | `(messageId: string, content: string) => void` |  |
| `isReadingAloud` | `boolean` | `false` |
| `isReadAloudSupported` | `boolean` | `false` |
| `readAloudUnavailableReason` | `string \| null` |  |
| `isLatestTurn` | `boolean` | `false` |
| `isSuperseded` | `boolean` | `false` |
| `turnFailureReason` | `string` |  |
| `turnFailureActions` | `React.ReactNode` |  |
| `onRegenerateWithModel` | `(messageId: string, modelId: string) => void` |  |
| `regenerateModelOptions` | `ReadonlyArray<RegenerateModelOption>` |  |
| `hasBranches` | `boolean` |  |
| `variantInfo` | `VariantInfo` |  |
| `onSelectVariant` | `(messageId: string) => void` |  |
| `isConversationStreaming` | `boolean` | `false` |
| `onRegenerateImage` | `(opts: ImageRevisionRequest) => Promise<string>` |  |
| `onResumeVideo` | `(messageId: string) => void` |  |
| `onRetryVideo` | `(messageId: string) => void` |  |
| `onFollowUp` | `(text: string) => void` |  |
| `animationIndex` | `number` | `0` |

### MessageInlineEditProvider

File: [`MessageBubble.tsx`](../../../apps/web/features/chat/components/messages/MessageBubble.tsx). Imported by 1 file of the web app. Tested in `ChatMessageList.test.tsx`, `__tests__/MessageBubble.editRequest.test.tsx`.

Used in: `features/chat/pages/WebChatPage.tsx`.

Shown on: 25 chat pages, such as `/chat`, `/chat/[sessionId]`.

Props: those of `MessageInlineEditContext.Provider`.

### MessageBubbleSkeleton

File: [`MessageBubbleSkeleton.tsx`](../../../apps/web/features/chat/components/messages/MessageBubbleSkeleton.tsx). Imported by 1 file of the web app. Tested in `ChatLoadingState.test.tsx`.

Used in: `features/chat/components/messages/ChatLoadingState.tsx`.

Shown on: 25 chat pages, such as `/chat`, `/chat/[sessionId]`.

Built from: `Skeleton`.

| Prop | Type | Default |
| --- | --- | --- |
| `isUser` | `boolean` | `false` |
| `lines` | `number` | `2` |
| `animation` | `'pulse' \| 'wave' \| 'none'` | `'pulse'` |
| `className` | `string` |  |

### MessageContextChips

File: [`MessageContextChips.tsx`](../../../apps/web/features/chat/components/messages/MessageContextChips.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/chat/components/messages/MessageBubble.tsx`.

Shown on: 26 pages (1 account, 25 chat).

| Prop | Type | Default |
| --- | --- | --- |
| `mcpContext` | `MessageMetadata['mcpContext']` |  |
| `skillName` | `string` |  |

### MessageSearch

File: [`MessageSearch.tsx`](../../../apps/web/features/chat/components/messages/MessageSearch.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/chat/components/messages/ChatMessageList.tsx`.

Shown on: 25 chat pages, such as `/chat`, `/chat/[sessionId]`.

Built from: the hook `useTextMatchHighlight`.

| Prop | Type | Default |
| --- | --- | --- |
| `query` | `string` | required |
| `onQueryChange` | `(query: string) => void` | required |
| `totalMatches` | `number` | required |
| `currentMatchIndex` | `number` | required |
| `onNext` | `() => void` | required |
| `onPrev` | `() => void` | required |
| `onClose` | `() => void` | required |
| `className` | `string` |  |

### ReportResponseDialog

The reason picker behind "Report this response".

File: [`ReportResponseDialog.tsx`](../../../apps/web/features/chat/components/messages/ReportResponseDialog.tsx). Imported by 1 file of the web app. Tested in `ReportResponseDialog.test.tsx`.

Used in: `features/chat/components/messages/MessageBubble.tsx`.

Shown on: 26 pages (1 account, 25 chat).

Built from: `Button`, `Dialog`, `DialogContent`, `DialogDescription`, `DialogHeader`, `DialogTitle`, `Label`, `RadioGroup` and 3 more; the hook `useUiTranslation`.

| Prop | Type | Default |
| --- | --- | --- |
| `open` | `boolean` | required |
| `onOpenChange` | `(open: boolean) => void` | required |
| `messageId` | `string` | required |
| `conversationId` | `string` | required |
| `answerText` | `string` | required |
| `onReported` | `() => void` | required |
| `returnFocusRef` | `RefObject<HTMLElement \| null>` |  |

### ResponseRatingDetails

File: [`ResponseRatingDetails.tsx`](../../../apps/web/features/chat/components/messages/ResponseRatingDetails.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/chat/components/messages/MessageBubble.tsx`.

Shown on: 26 pages (1 account, 25 chat).

Built from: `Button`, `Label`, `Spinner`, `Textarea`; the hook `useResponseRatingDraftStore`.

| Prop | Type | Default |
| --- | --- | --- |
| `messageId` | `string` | required |
| `onSubmit` | `(details: ResponseRatingDetailsInput) => Promise<void>` | required |
| `onClose` | `() => void` | required |
| `autoFocus` | `boolean` | `false` |
| `className` | `string` |  |
| `ref` | `Ref<HTMLFormElement>` |  |

### ResponseSkeleton

File: [`ResponseSkeleton.tsx`](../../../apps/web/features/chat/components/messages/ResponseSkeleton.tsx). Imported by 1 file of the web app. Tested in `__tests__/ResponseSkeleton.rowHeight.test.tsx`.

Used in: `features/chat/components/messages/MessageBubble.tsx`.

Shown on: 26 pages (1 account, 25 chat).

Built from: `Skeleton`.

| Prop | Type | Default |
| --- | --- | --- |
| `className` | `string` |  |

### StreamPhaseNotice

File: [`StreamPhaseNotice.tsx`](../../../apps/web/features/chat/components/messages/StreamPhaseNotice.tsx). Imported by 1 file of the web app. Tested in `StreamPhaseNotice.test.tsx`.

Used in: `features/chat/components/messages/MessageBubble.tsx`.

Shown on: 26 pages (1 account, 25 chat).

Built from: `Spinner`; the hooks `useStreamPhaseStore`, `useUiTranslation`.

| Prop | Type | Default |
| --- | --- | --- |
| `messageId` | `string` | required |
| `workTask` | `boolean` | `false` |

### ToolTimeline

File: [`ToolTimeline.tsx`](../../../apps/web/features/chat/components/messages/ToolTimeline.tsx). Imported by 2 files of the web app. Tested in `ToolTimeline.test.tsx`.

Used in: `features/chat/components/Voice/VoiceModeSurface.tsx`, `features/chat/components/messages/MessageBubble.tsx`.

Shown on: 26 pages (1 account, 25 chat).

Built from: `RunningRing`, `TimelineStepRow`, `WaitingActivityLabel`; the package `framer-motion`.

Described in: [components.md](../../../docs/architecture/web-frontend/components.md).

| Prop | Type | Default |
| --- | --- | --- |
| `tools` | `ToolEntry[]` | required |
| `className` | `string` |  |
| `compact` | `boolean` |  |
| `searchSources` | `ResearchSource[]` |  |
| `searchQuery` | `string` |  |
| `onApprove` | `(toolCallId: string) => void` |  |
| `onReject` | `(toolCallId: string) => void` |  |
| `expired` | `boolean` |  |
| `onResend` | `(toolCallId: string) => void` |  |
| `onRetryTurn` | `() => void` |  |
| `renderInputRequest` | `(tool: ToolEntry) => ReactNode` |  |
| `renderApprovalRequest` | `(toolCallId: string) => ReactNode` |  |
| `approvalAskedElsewhere` | `boolean` | `false` |
| `approvalAction` | `ReactNode` |  |
| `codeRunConversationId` | `string` |  |

### TranscriptNotice

File: [`TranscriptNotice.tsx`](../../../apps/web/features/chat/components/messages/TranscriptNotice.tsx). Imported by 4 files of the web app. Tested in `TranscriptNotice.test.tsx`.

Used in: `features/chat/components/messages/ChatMessageList.tsx`, `features/chat/components/messages/MessageBubble.tsx`, `features/chat/guest/GuestChat.tsx`, `features/models/components/CompareAnswersPage.tsx`.

Shown on: 27 pages (2 account, 25 chat).

Described in: [components.md](../../../docs/architecture/web-frontend/components.md).

| Prop | Type | Default |
| --- | --- | --- |
| `icon` | `Icon` | required |
| `message` | `React.ReactNode` | required |
| `tone` | `TranscriptNoticeTone` | `'neutral'` |
| `surface` | `TranscriptNoticeSurface` | `'framed'` |
| `action` | `TranscriptNoticeAction` |  |
| `actionSlot` | `React.ReactNode` |  |
| `role` | `'status' \| 'alert'` |  |
| `className` | `string` |  |

### TypingIndicator

File: [`TypingIndicator.tsx`](../../../apps/web/features/chat/components/messages/TypingIndicator.tsx). Imported by 1 file of the web app. Tested in `ChatMessageList.newChatPin.test.tsx`, `ChatMessageList.retryAnchor.test.tsx`, `ChatMessageList.searchJump.test.tsx`, `ChatMessageList.sendTransition.test.tsx`, `ChatMessageList.test.tsx`, `ChatMessageList.variants.test.tsx`.

Used in: `features/chat/components/messages/ChatMessageList.tsx`.

Shown on: 25 chat pages, such as `/chat`, `/chat/[sessionId]`.

Built from: `AgiMark`.

| Prop | Type | Default |
| --- | --- | --- |
| `className` | `string` |  |

### VariantPager

File: [`VariantPager.tsx`](../../../apps/web/features/chat/components/messages/VariantPager.tsx). Imported by 1 file of the web app. Tested in `VariantPager.test.tsx`.

Used in: `features/chat/components/messages/MessageBubble.tsx`.

Shown on: 26 pages (1 account, 25 chat).

Built from: `Button`.

Described in: [components.md](../../../docs/architecture/web-frontend/components.md), [responsive-and-accessibility.md](../../../docs/architecture/web-frontend/responsive-and-accessibility.md).

| Prop | Type | Default |
| --- | --- | --- |
| `index` | `number` | required |
| `total` | `number` | required |
| `onPrevious` | `() => void` | required |
| `onNext` | `() => void` | required |
| `disabled` | `boolean` |  |
| `kind` | `VariantPagerKind` | `'response'` |

### WorkWithheldNotice

File: [`WorkWithheldNotice.tsx`](../../../apps/web/features/chat/components/messages/WorkWithheldNotice.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/chat/components/messages/MessageBubble.tsx`.

Shown on: 26 pages (1 account, 25 chat).

No props.

## `apps/web/features/chat/components/messages/cards`

### ClarifyCard

File: [`ClarifyCard.tsx`](../../../apps/web/features/chat/components/messages/cards/ClarifyCard.tsx). Imported by 1 file of the web app. Tested in `ClarifyCard.test.tsx`.

Used in: `features/chat/components/messages/InteractiveCardBlock.tsx`.

Shown on: 27 pages (1 account, 26 chat).

Built from: `Spinner`.

| Prop | Type | Default |
| --- | --- | --- |
| `card` | `InteractiveCard` | required |
| `body` | `ClarifyCardBody` | required |
| `ctx` | `ClarifyCardContext` | required |

### ConnectorOfferBlock

The reply's Connect card on web and the public Desktop.

File: [`ConnectorOfferBlock.tsx`](../../../apps/web/features/chat/components/messages/cards/ConnectorOfferBlock.tsx). Imported by 1 file of the web app. Tested in `__tests__/ConnectorOfferBlock.test.tsx`.

Used in: `features/chat/components/messages/MessageBubble.tsx`.

Shown on: 26 pages (1 account, 25 chat).

Built from: `ConnectorOfferCard`, `OfficialConnectorLogo`; the hook `useConnectors`.

| Prop | Type | Default |
| --- | --- | --- |
| `messageId` | `string` | required |
| `conversationId` | `string \| undefined` | required |
| `offer` | `unknown` | required |
| `privacyMode` | `string \| undefined` |  |

### CurrencyCard

File: [`CurrencyCard.tsx`](../../../apps/web/features/chat/components/messages/cards/CurrencyCard.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/chat/components/messages/InteractiveCardBlock.tsx`.

Shown on: 27 pages (1 account, 26 chat).

Built from: `Converter`.

| Prop | Type | Default |
| --- | --- | --- |
| `view` | `CurrencyTableView` | required |

### ImageToolCard

File: [`ImageToolCard.tsx`](../../../apps/web/features/chat/components/messages/cards/ImageToolCard.tsx). Imported by 2 files of the web app. No test imports it.

Used in: `features/chat/components/messages/InteractiveCardBlock.tsx`, `features/chat/components/messages/MessageBubble.tsx`.

Shown on: 27 pages (1 account, 26 chat).

Built from: `ImageGenerationCard`.

| Prop | Type | Default |
| --- | --- | --- |
| `body` | `ImageCardBody` | required |

### ItineraryCard

The stops of a plan, in order, with a route link out.

File: [`ItineraryCard.tsx`](../../../apps/web/features/chat/components/messages/cards/ItineraryCard.tsx). Imported by 1 file of the web app. Tested in `ItineraryCard.test.tsx`.

Used in: `features/chat/components/messages/InteractiveCardBlock.tsx`.

Shown on: 27 pages (1 account, 26 chat).

Built from: `AnswerMap`.

| Prop | Type | Default |
| --- | --- | --- |
| `body` | `ItineraryCardBody` | required |

### MapSearchCardLazy

The map library and its stylesheet are the heaviest thing a transcript can pull in, and most chats never show a map, so the map card arrives on demand.

File: [`LazyMapCards.tsx`](../../../apps/web/features/chat/components/messages/cards/LazyMapCards.tsx). Loaded when it is first needed. Imported by 1 file of the web app. No test imports it.

Used in: `features/chat/components/messages/InteractiveCardBlock.tsx`.

Shown on: 27 pages (1 account, 26 chat).

Built from: `LeafletMapCanvas`; the hook `useMapTileConfig`; the package `next-themes`.

| Prop | Type | Default |
| --- | --- | --- |
| `body` | `MapSearchCardBody` | required |
| `ctx` | `InteractiveCardRenderContext` | required |

### MapCardFallback

File: [`MapCardFallback.tsx`](../../../apps/web/features/chat/components/messages/cards/MapCardFallback.tsx). Imported by 2 files of the web app. No test imports it.

Used in: `features/chat/components/messages/cards/LazyMapCards.tsx`, `features/chat/components/messages/cards/answer-ui/AnswerUiCard.tsx`.

Shown on: 27 pages (1 account, 26 chat).

Built from: `Spinner`.

No props.

### MapSearchCard

File: [`MapSearchCard.tsx`](../../../apps/web/features/chat/components/messages/cards/MapSearchCard.tsx). Imported by 1 file of the web app. Tested in `MapSearchCard.test.tsx`.

Used in: `features/chat/components/messages/cards/LazyMapCards.tsx`.

Shown on: 27 pages (1 account, 26 chat).

Built from: `LeafletMapCanvas`; the hook `useMapTileConfig`; the package `next-themes`.

| Prop | Type | Default |
| --- | --- | --- |
| `body` | `MapSearchCardBody` | required |
| `ctx` | `InteractiveCardRenderContext` | required |

### McpAppCallArguments

What the app asked the tool to do, in the same key and value rows the chat's approval card uses.

File: [`McpAppCard.tsx`](../../../apps/web/features/chat/components/messages/cards/McpAppCard.tsx). Imported by no other file. Tested in `McpAppCard.test.tsx`.

| Prop | Type | Default |
| --- | --- | --- |
| `args` | `Record<string, unknown>` | required |

### McpAppCard

File: [`McpAppCard.tsx`](../../../apps/web/features/chat/components/messages/cards/McpAppCard.tsx). Imported by 1 file of the web app. Tested in `McpAppCard.test.tsx`.

Used in: `features/chat/components/messages/InteractiveCardBlock.tsx`.

Shown on: 27 pages (1 account, 26 chat).

Built from: `McpAppCallArguments`, `Spinner`.

| Prop | Type | Default |
| --- | --- | --- |
| `body` | `McpAppCardBody` | required |

### NewsStoriesCard

File: [`NewsStoriesCard.tsx`](../../../apps/web/features/chat/components/messages/cards/NewsStoriesCard.tsx). Imported by 1 file of the web app. Tested in `NewsStoriesCard.test.tsx`.

Used in: `features/chat/components/messages/MessageBubble.tsx`.

Shown on: 26 pages (1 account, 25 chat).

| Prop | Type | Default |
| --- | --- | --- |
| `stories` | `NewsStory[]` | required |
| `now` | `Date` |  |

### PlacesCard

Places from Google Maps are shown as a list with links out, never on a map of ours: Google's terms allow its place content beside its own map or with no map at all, and the maps this app draws are not Google's.

File: [`PlacesCard.tsx`](../../../apps/web/features/chat/components/messages/cards/PlacesCard.tsx). Imported by 1 file of the web app. Tested in `PlacesCard.test.tsx`.

Used in: `features/chat/components/messages/InteractiveCardBlock.tsx`.

Shown on: 27 pages (1 account, 26 chat).

Built from: `PlaceRow`.

| Prop | Type | Default |
| --- | --- | --- |
| `body` | `PlacesCardBody` | required |
| `assistantText` | `string` |  |

### ProductComparisonCard

File: [`ProductComparisonCard.tsx`](../../../apps/web/features/chat/components/messages/cards/ProductComparisonCard.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/chat/components/messages/InteractiveCardBlock.tsx`.

Shown on: 27 pages (1 account, 26 chat).

Built from: `SourceLinks`.

| Prop | Type | Default |
| --- | --- | --- |
| `body` | `ProductComparisonCardBody` | required |

### QuizCard

File: [`QuizCard.tsx`](../../../apps/web/features/chat/components/messages/cards/QuizCard.tsx). Imported by 1 file of the web app. Tested in `QuizCard.test.tsx`.

Used in: `features/chat/components/messages/InteractiveCardBlock.tsx`.

Shown on: 27 pages (1 account, 26 chat).

Built from: `FlashcardMode`, `QuizMode`; the hooks `useFlashcardProgress`, `useQuizProgress`.

| Prop | Type | Default |
| --- | --- | --- |
| `body` | `QuizCardBody` | required |

### StockQuoteCard

File: [`StockQuoteCard.tsx`](../../../apps/web/features/chat/components/messages/cards/StockQuoteCard.tsx). Imported by 1 file of the web app. Tested in `StockQuoteCard.test.tsx`.

Used in: `features/chat/components/messages/InteractiveCardBlock.tsx`.

Shown on: 27 pages (1 account, 26 chat).

Built from: `Change`, `ChartData`, `Logo`, `PriceChart`, `Spinner`, `Tabs`, `TabsContent`, `TabsList` and 1 more.

| Prop | Type | Default |
| --- | --- | --- |
| `body` | `StockQuoteCardBody` | required |
| `fetchChart` | `(symbol: string, range: StockQuoteChartRange) => Promise<StockQuoteChart \| null>` | `defaultFetchChart` |

### TranslationCard

File: [`TranslationCard.tsx`](../../../apps/web/features/chat/components/messages/cards/TranslationCard.tsx). Imported by 1 file of the web app. Tested in `TranslationCard.test.tsx`.

Used in: `features/chat/components/messages/InteractiveCardBlock.tsx`.

Shown on: 27 pages (1 account, 26 chat).

Built from: `CopyTranslationButton`.

| Prop | Type | Default |
| --- | --- | --- |
| `body` | `TranslationCardBody` | required |

### WeatherCard

File: [`WeatherCard.tsx`](../../../apps/web/features/chat/components/messages/cards/WeatherCard.tsx). Imported by 1 file of the web app. Tested in `WeatherCard.test.tsx`.

Used in: `features/chat/components/messages/InteractiveCardBlock.tsx`.

Shown on: 27 pages (1 account, 26 chat).

Built from: `WeatherIcon`.

| Prop | Type | Default |
| --- | --- | --- |
| `view` | `WeatherCardView` | required |

## `apps/web/features/chat/components/messages/cards/answer-ui`

### AnswerUiCard

File: [`AnswerUiCard.tsx`](../../../apps/web/features/chat/components/messages/cards/answer-ui/AnswerUiCard.tsx). Imported by 1 file of the web app. Tested in `AnswerUiCard.test.tsx`, `AnswerUiCard.toolCards.test.tsx`.

Used in: `features/chat/components/messages/InteractiveCardBlock.tsx`.

Shown on: 27 pages (1 account, 26 chat).

Built from: `BlockList`.

| Prop | Type | Default |
| --- | --- | --- |
| `body` | `AnswerUiCardBody` | required |
| `label` | `string` | required |
| `ctx` | `AnswerUiCardContext` | required |
| `groupNumberInputs` | `boolean` | `false` |

### AnswerUiChart

File: [`AnswerUiChart.tsx`](../../../apps/web/features/chat/components/messages/cards/answer-ui/AnswerUiChart.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/chat/components/messages/cards/answer-ui/AnswerUiCard.tsx`.

Shown on: 27 pages (1 account, 26 chat).

Built from: `ChartSpecView`, `ChartViewControls`.

| Prop | Type | Default |
| --- | --- | --- |
| `block` | `AnswerUiChartBlock` | required |
| `controls` | `ReadonlyMap<string, AnswerUiControlBlock>` | required |
| `values` | `AnswerUiValues` | required |

### AnswerUiMap

File: [`AnswerUiMap.tsx`](../../../apps/web/features/chat/components/messages/cards/answer-ui/AnswerUiMap.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/chat/components/messages/cards/answer-ui/AnswerUiCard.tsx`.

Shown on: 27 pages (1 account, 26 chat).

Built from: `LeafletMapCanvas`; the hook `useMapTileConfig`; the package `next-themes`.

| Prop | Type | Default |
| --- | --- | --- |
| `block` | `AnswerUiMapBlock` | required |

## `apps/web/features/chat/components/messages/cards/map`

### LeafletMapCanvas

File: [`LeafletMapCanvas.tsx`](../../../apps/web/features/chat/components/messages/cards/map/LeafletMapCanvas.tsx). Imported by 2 files of the web app. No test imports it.

Used in: `features/chat/components/messages/cards/MapSearchCard.tsx`, `features/chat/components/messages/cards/answer-ui/AnswerUiMap.tsx`.

Shown on: 27 pages (1 account, 26 chat).

Built from: the hook `useDialogKeyboard`.

| Prop | Type | Default |
| --- | --- | --- |
| `points` | `readonly MapPoint[]` | required |
| `tile` | `MapTileConfig` | required |
| `dark` | `boolean` | required |
| `label` | `string` | required |
| `focusKey` | `string \| null` | required |
| `animate` | `boolean` | required |
| `fitPadding` | `(size: MapCanvasSize) => MapFitPadding` |  |
| `renderPoint` | `(point: MapPoint, projected: MapProjection) => React.ReactNode` | required |
| `onViewChange` | `( projections: Readonly<Record<string, MapProjection>>, size: MapCanvasSize) => void` |  |
| `className` | `string` |  |
| `style` | `React.CSSProperties` |  |
| `children` | `React.ReactNode` |  |
| `fullscreenable` | `boolean` | `false` |

### PlacePhotoCarousel

A photo is shown with its author, linked to their Google Maps profile when Google sent one, and a link to the photo itself on Google Maps, because Google's terms require both wherever a photo is shown larger than a thumbnail.

File: [`PlacePhotoCarousel.tsx`](../../../apps/web/features/chat/components/messages/cards/map/PlacePhotoCarousel.tsx). Imported by 1 file of the web app. Tested in `PlacePhotoCarousel.test.tsx`.

Used in: `features/chat/components/messages/cards/map/PlaceRow.tsx`.

Shown on: 27 pages (1 account, 26 chat).

| Prop | Type | Default |
| --- | --- | --- |
| `photos` | `readonly PlacesCardPhoto[]` | required |
| `placeName` | `string` | required |

### PlaceRow

One place.

File: [`PlaceRow.tsx`](../../../apps/web/features/chat/components/messages/cards/map/PlaceRow.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/chat/components/messages/cards/PlacesCard.tsx`.

Shown on: 27 pages (1 account, 26 chat).

Built from: `PlacePhotoCarousel`.

| Prop | Type | Default |
| --- | --- | --- |
| `place` | `PlacesCardPlace` | required |
| `index` | `number` | required |
| `scope` | `string` | required |
| `assistantText` | `string \| undefined` | required |

## `apps/web/features/chat/components/research`

### ResearchActivity

File: [`ResearchActivity.tsx`](../../../apps/web/features/chat/components/research/ResearchActivity.tsx). Imported by 1 file of the web app. Tested in `ResearchActivity.costEstimate.test.tsx`, `ResearchActivity.estimateModel.test.tsx`, `ResearchActivity.sources.test.tsx`, `ResearchActivity.test.tsx`.

Used in: `features/chat/components/messages/MessageBubble.tsx`.

Shown on: 26 pages (1 account, 25 chat).

Built from: `AgiMark`, `PlanStepRow`, `ResearchAskingCard`, `ResearchNotifyFooter`, `ResearchPlan`; the hooks `useChatStore`, `useManagedUsageSummary`, `useModelStore`, `useResearchPanelStore`, `useResearchRunControls`, `useSettledResearchCost` and 1 more.

| Prop | Type | Default |
| --- | --- | --- |
| `research` | `MessageResearchState` | required |
| `messageId` | `string` |  |
| `isStreaming` | `boolean` | required |
| `onRetry` | `() => void` |  |
| `isRetrying` | `boolean` | `false` |
| `onPlanDecision` | `(decision: ResearchPlanDecision, options?: ResearchPlanOptions) => void` |  |
| `connectorOptions` | `readonly ResearchConnectorOption[]` |  |
| `servedModelId` | `string \| null` |  |

### ResearchActivityView

File: [`ResearchActivityView.tsx`](../../../apps/web/features/chat/components/research/ResearchActivityView.tsx). Imported by 1 file of the web app. Tested in `ResearchActivityView.test.tsx`.

Used in: `features/chat/components/research/ResearchPanel.tsx`.

Shown on: 26 pages (1 account, 25 chat).

Built from: `StepMark`; the hook `useResearchElapsed`.

| Prop | Type | Default |
| --- | --- | --- |
| `research` | `MessageResearchState` | required |
| `live` | `boolean` | required |

### ResearchAskingCard

File: [`ResearchAskingCard.tsx`](../../../apps/web/features/chat/components/research/ResearchAskingCard.tsx). Imported by 1 file of the web app. Tested in `ResearchAskingCard.test.tsx`.

Used in: `features/chat/components/research/ResearchActivity.tsx`.

Shown on: 26 pages (1 account, 25 chat).

Built from: the hook `useAutoProceed`.

| Prop | Type | Default |
| --- | --- | --- |
| `questions` | `readonly ClarifyQuestion[]` | required |
| `busy` | `boolean` | `false` |
| `autoSkipSeconds` | `number` | required |
| `countdownActive` | `boolean` | required |
| `onAnswer` | `(guidance: string) => void` | required |
| `onSkip` | `() => void` | required |

### ResearchCostEstimate

File: [`ResearchCostEstimate.tsx`](../../../apps/web/features/chat/components/research/ResearchCostEstimate.tsx). Imported by 1 file of the web app. Tested in `ResearchActivity.costEstimate.test.tsx`.

Used in: `features/chat/components/research/ResearchPlan.tsx`.

Shown on: 98 pages (66 account, 27 chat, 5 public).

Built from: the hook `useResearchCostOutlook`.

| Prop | Type | Default |
| --- | --- | --- |
| `modelId` | `string \| null \| undefined` | required |
| `rounds` | `number \| undefined` | required |
| `searches` | `number \| undefined` | required |
| `className` | `string` |  |

### ResearchOfferCard

File: [`ResearchOfferCard.tsx`](../../../apps/web/features/chat/components/research/ResearchOfferCard.tsx). Imported by 1 file of the web app. Tested in `ResearchOfferCard.test.tsx`.

Used in: `features/chat/components/messages/MessageBubble.tsx`.

Shown on: 26 pages (1 account, 25 chat).

Built from: the hook `useResearchRunControls`.

| Prop | Type | Default |
| --- | --- | --- |
| `messageId` | `string` | required |

### ResearchPanel

File: [`ResearchPanel.tsx`](../../../apps/web/features/chat/components/research/ResearchPanel.tsx). Imported by 2 files of the web app. Tested in `ResearchPanel.artifact.test.tsx`, `ResearchPanel.memorySources.test.tsx`, `ResearchPanel.sourceTitle.test.ts`, `ResearchPanel.sourcesNumbering.test.tsx`, `ResearchPanel.unsafeSourceUrl.test.tsx`.

Used in: `features/chat/components/side-panel/ChatSidePanel.tsx`, `features/chat/pages/WebChatPage.tsx`.

Shown on: 25 chat pages, such as `/chat`, `/chat/[sessionId]`.

Built from: `MemorySources`, `PanelToolbar`, `PanelWindowButton`, `ReportTab`, `ResearchActivityView`, `ResearchReportsGallery`, `SourceRow`, `SourcesEmptyState`; the hooks `useChatStore`, `useDetachedWindowTitle`, `useResearchPanelStore`, `useTablistKeyboard`, `useUiTranslation`.

| Prop | Type | Default |
| --- | --- | --- |
| `onAskFollowUp` | `ResearchFollowUpHandler` |  |
| `onRunAgain` | `(query: string) => void` |  |
| `windowControls` | `PanelWindowControls` |  |

### SourcesControl

File: [`ResearchPanel.tsx`](../../../apps/web/features/chat/components/research/ResearchPanel.tsx). Imported by 1 file of the web app. Tested in `ResearchPanel.unsafeSourceUrl.test.tsx`.

Used in: `features/chat/components/messages/MessageBubble.tsx`.

Shown on: 26 pages (1 account, 25 chat).

Built from: `SourceFavicon`; the hooks `useChatStore`, `useResearchPanelStore`.

| Prop | Type | Default |
| --- | --- | --- |
| `messageId` | `string` | required |
| `cited` | `ResearchSource[]` | required |
| `more` | `ResearchSource[]` | required |
| `query` | `string` |  |
| `memories` | `ManagedMemoryCitations \| null` |  |
| `countCitedOnly` | `boolean` | `false` |

### ResearchPlan

File: [`ResearchPlan.tsx`](../../../apps/web/features/chat/components/research/ResearchPlan.tsx). Imported by 1 file of the web app. Tested in `__tests__/ResearchPlan.test.tsx`.

Used in: `features/chat/components/research/ResearchActivity.tsx`.

Shown on: 26 pages (1 account, 25 chat).

Built from: `ResearchCostEstimate`; the hook `useAutoProceed`.

| Prop | Type | Default |
| --- | --- | --- |
| `steps` | `readonly ResearchStep[]` | required |
| `gaps` | `readonly ResearchGap[]` |  |
| `title` | `string` |  |
| `editable` | `boolean` | required |
| `busy` | `boolean` | `false` |
| `onStart` | `(submission: ResearchPlanSubmission) => void` |  |
| `onCancel` | `() => void` |  |
| `costEstimate` | `Omit<ResearchCostEstimateProps, 'className'>` |  |
| `autoStartSeconds` | `number` | `0` |
| `autoStart` | `boolean` | `false` |
| `sourcesEditor` | `ReactNode` |  |
| `className` | `string` |  |

### ResearchReportView

File: [`ResearchReportView.tsx`](../../../apps/web/features/chat/components/research/ResearchReportView.tsx). Imported by 2 files of the web app. Tested in `ResearchReportView.projectSave.test.tsx`, `ResearchReportView.test.tsx`, `ResearchReportView.toc.test.tsx`, `ResearchReportView.unsafeCitationUrl.test.tsx`.

Used in: `features/chat/components/research/ResearchPanel.tsx`, `features/chat/components/research/ResearchReportsGallery.tsx`.

Shown on: 26 pages (1 account, 25 chat).

Built from: `Button`, `CitationRow`, `DropdownMenu`, `DropdownMenuContent`, `DropdownMenuItem`, `DropdownMenuTrigger`, `MarkdownContent`; the hooks `useChatProjectStore`, `useDialogKeyboard`, `usePortalContainer`.

| Prop | Type | Default |
| --- | --- | --- |
| `report` | `ResearchReport` | required |
| `onClose` | `() => void` |  |
| `exportService` | `Pick<typeof documentExportService, 'exportDocument'>` |  |
| `onCreateArtifact` | `(artifact: ReportArtifactInput) => void` |  |
| `onAskFollowUp` | `ResearchFollowUpHandler` |  |
| `onRunAgain` | `(query: string) => void` |  |
| `onSaveToLibrary` | `(file: File, reportId: string) => Promise<void>` |  |
| `saveToProject` | `(projectId: string, file: File) => Promise<void>` |  |

### ReportsLoadFailed

File: [`ResearchReportsGallery.tsx`](../../../apps/web/features/chat/components/research/ResearchReportsGallery.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/chat/components/research/ResearchPanel.tsx`.

Shown on: 26 pages (1 account, 25 chat).

Built from: `Button`.

| Prop | Type | Default |
| --- | --- | --- |
| `message` | `string \| null` | required |
| `onRetry` | `() => void` | required |

### ResearchReportsGallery

File: [`ResearchReportsGallery.tsx`](../../../apps/web/features/chat/components/research/ResearchReportsGallery.tsx). Imported by 1 file of the web app. Tested in `ResearchReportsGallery.test.tsx`.

Used in: `features/chat/components/research/ResearchPanel.tsx`.

Shown on: 26 pages (1 account, 25 chat).

Built from: `ReportRow`, `ReportsLoadFailed`, `ResearchReportView`.

| Prop | Type | Default |
| --- | --- | --- |
| `onAskFollowUp` | `ResearchFollowUpHandler` |  |

## `apps/web/features/chat/components/share`

### ExpiredShareBanner

File: [`ExpiredShareBanner.tsx`](../../../apps/web/features/chat/components/share/ExpiredShareBanner.tsx). Imported by 1 file of the web app. Tested in `ExpiredShareBanner.test.tsx`.

Used in: `app/share/[token]/not-found.tsx`.

Shown on: `/share/[token]`.

No props.

### ShareConversationDialog

File: [`ShareConversationDialog.tsx`](../../../apps/web/features/chat/components/share/ShareConversationDialog.tsx). Imported by 1 file of the web app. Tested in `ShareConversationDialog.test.tsx`.

Used in: `features/chat/pages/WebChatPage.tsx`.

Shown on: 25 chat pages, such as `/chat`, `/chat/[sessionId]`.

Built from: `Button`, `Dialog`, `DialogContent`, `DialogDescription`, `DialogFooter`, `DialogHeader`, `DialogTitle`, `Input` and 1 more; the hooks `useConfirmAction`, `useShareConversation`.

Described in: [pages-chat-other-views.md](../../../docs/architecture/web-frontend/pages-chat-other-views.md).

| Prop | Type | Default |
| --- | --- | --- |
| `open` | `boolean` | required |
| `onOpenChange` | `(open: boolean) => void` | required |
| `conversationTitle` | `string` |  |
| `modelId` | `string` |  |
| `conversationId` | `string \| null` |  |
| `conversationLoadError` | `string \| null` |  |

### SharedSessionViewer

File: [`SharedSessionViewer.tsx`](../../../apps/web/features/chat/components/share/SharedSessionViewer.tsx). Imported by 1 file of the web app. Tested in `SharedSessionViewer.cards.test.tsx`, `SharedSessionViewer.cookieNotice.test.tsx`, `SharedSessionViewer.messageStyle.test.tsx`, `SharedSessionViewer.test.tsx`.

Used in: `app/share/[token]/page.tsx`.

Shown on: `/share/[token]`.

Built from: `MarkdownContent`, `ModelBadge`, `SharedAnswer`.

Described in: [pages-chat-other-views.md](../../../docs/architecture/web-frontend/pages-chat-other-views.md).

| Prop | Type | Default |
| --- | --- | --- |
| `session` | `SharedSession` | required |
| `token` | `string` | required |
| `signedIn` | `boolean` | required |

## `apps/web/features/chat/components/side-panel`

### BrowserPanel

File: [`BrowserPanel.tsx`](../../../apps/web/features/chat/components/side-panel/BrowserPanel.tsx). Imported by 1 file of the web app. Tested in `BrowserPanel.test.tsx`.

Used in: `features/chat/components/side-panel/ChatSidePanel.tsx`.

Shown on: 25 chat pages, such as `/chat`, `/chat/[sessionId]`.

Built from: `Button`, `DropdownMenu`, `DropdownMenuContent`, `DropdownMenuItem`, `DropdownMenuTrigger`, `HeaderIconButton`, `PanelToolbar`; the hooks `useBrowserPane`, `useSettingsModal`, `useSidePanelStore`, `useUiTranslation`.

No props.

### ChatSidePanel

Every page of the side panel, and the page a new tab starts on.

File: [`ChatSidePanel.tsx`](../../../apps/web/features/chat/components/side-panel/ChatSidePanel.tsx). Imported by 1 file of the web app. Tested in `SidePanel.test.tsx`.

Used in: `features/chat/pages/WebChatPage.tsx`.

Shown on: 25 chat pages, such as `/chat`, `/chat/[sessionId]`.

Built from: `AgentThreadPanel`, `ArtifactsPanel`, `BrowserPanel`, `CouncilPanel`, `FilesPanel`, `ResearchPanel`, `SideChat`, `SidePanel` and 1 more.

Described in: [components.md](../../../docs/architecture/web-frontend/components.md), [pages-chat-side-panel.md](../../../docs/architecture/web-frontend/pages-chat-side-panel.md), [pages-chat.md](../../../docs/architecture/web-frontend/pages-chat.md).

| Prop | Type | Default |
| --- | --- | --- |
| `panel` | `SidePanelControls` | required |
| `coversChat` | `boolean` | required |
| `messages` | `Message[]` | required |
| `sideChatParentId` | `string \| null` | required |
| `project` | `PanelProject \| null` | required |
| `agent` | `ManagedCloudAgent \| null` | required |
| `browser` | `boolean` | required |
| `research` | `Pick<ResearchPanelProps, 'onAskFollowUp' \| 'onRunAgain'>` | required |
| `researchWindow` | `PanelWindowControls \| null` | required |
| `onRequestEdits` | `(prompt: string) => boolean` | required |
| `onWriteFirst` | `() => void` | required |

### FilesPanel

Everything this chat made, and the files its project lends it.

File: [`FilesPanel.tsx`](../../../apps/web/features/chat/components/side-panel/FilesPanel.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/chat/components/side-panel/ChatSidePanel.tsx`.

Shown on: 25 chat pages, such as `/chat`, `/chat/[sessionId]`.

Built from: `ArtifactPrivacyNotice`, `HeaderIconButton`, `NewArtifactMenu`, `OutputsList`, `PanelHeading`, `PanelSearch`, `SourcesPanel`; the hooks `useArtifactsStore`, `useChatStore`, `useTaskDockSummary`, `useUiTranslation`.

| Prop | Type | Default |
| --- | --- | --- |
| `messages` | `Message[]` | required |
| `project` | `PanelProject \| null` | required |
| `onRequestEdits` | `(prompt: string) => boolean` |  |

### HeaderIconButton

An icon of the chat's first row: 32 px from centre to centre, with no number on it.

File: [`HeaderIconButton.tsx`](../../../apps/web/features/chat/components/side-panel/HeaderIconButton.tsx). Imported by 6 files of the web app. No test imports it.

Used in: `features/chat/components/side-panel/BrowserPanel.tsx`, `features/chat/components/side-panel/FilesPanel.tsx`, `features/chat/components/side-panel/Overview.tsx`, `features/chat/components/side-panel/SidePanel.tsx` and 2 more.

Shown on: 25 chat pages, such as `/chat`, `/chat/[sessionId]`.

Described in: [components.md](../../../docs/architecture/web-frontend/components.md), [pages-chat.md](../../../docs/architecture/web-frontend/pages-chat.md).

| Prop | Type | Default |
| --- | --- | --- |
| `icon` | `Icon` | required |
| `label` | `string` | required |
| `open` | `boolean` |  |
| `news` | `string \| null` | `null` |

Also takes: `Omit<ComponentProps<'button'>, 'children'>`.

### OverviewButton

The button and, where a column would leave the chat too narrow, the card under it.

File: [`Overview.tsx`](../../../apps/web/features/chat/components/side-panel/Overview.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/chat/pages/WebChatPage.tsx`.

Shown on: 25 chat pages, such as `/chat`, `/chat/[sessionId]`.

Built from: `HeaderIconButton`, `Popover`, `PopoverContent`, `PopoverTrigger`, `WorkSessionPanel`; the hook `useUiTranslation`.

Described in: [components.md](../../../docs/architecture/web-frontend/components.md).

| Prop | Type | Default |
| --- | --- | --- |
| `asCard` | `boolean` | required |
| `open` | `boolean` | required |
| `onOpenChange` | `(open: boolean) => void` | required |
| `news` | `boolean` | required |

Also takes: `Omit<ComponentProps<typeof WorkSessionPanel>, 'onOpened'>`.

### OverviewColumn

File: [`Overview.tsx`](../../../apps/web/features/chat/components/side-panel/Overview.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/chat/pages/WebChatPage.tsx`.

Shown on: 25 chat pages, such as `/chat`, `/chat/[sessionId]`.

Built from: `WorkSessionPanel`; the hook `useUiTranslation`.

Described in: [components.md](../../../docs/architecture/web-frontend/components.md), [pages-chat.md](../../../docs/architecture/web-frontend/pages-chat.md).

Props: `Omit<ComponentProps<typeof WorkSessionPanel>, 'onOpened'>`.

### PanelHeading

File: [`PanelRow.tsx`](../../../apps/web/features/chat/components/side-panel/PanelRow.tsx). Imported by 2 files of the web app. No test imports it.

Used in: `features/chat/components/side-panel/FilesPanel.tsx`, `features/chat/components/side-panel/SidePanelStart.tsx`.

Shown on: 25 chat pages, such as `/chat`, `/chat/[sessionId]`.

Described in: [components.md](../../../docs/architecture/web-frontend/components.md).

| Prop | Type | Default |
| --- | --- | --- |
| `children` | `ReactNode` | required |

### PanelRow

File: [`PanelRow.tsx`](../../../apps/web/features/chat/components/side-panel/PanelRow.tsx). Imported by 2 files of the web app. No test imports it.

Used in: `features/chat/components/side-panel/SidePanelStart.tsx`, `features/chat/components/work-session/WorkSessionPanel.tsx`.

Shown on: 25 chat pages, such as `/chat`, `/chat/[sessionId]`.

Described in: [components.md](../../../docs/architecture/web-frontend/components.md).

| Prop | Type | Default |
| --- | --- | --- |
| `icon` | `Icon` | required |
| `label` | `string` | required |
| `hint` | `ReactNode` |  |
| `onClick` | `() => void` | required |

### PanelToolbar

The second row of a tab, drawn only where the tab has something to put in it.

File: [`PanelRow.tsx`](../../../apps/web/features/chat/components/side-panel/PanelRow.tsx). Imported by 3 files of the web app. No test imports it.

Used in: `features/chat/components/research/ResearchPanel.tsx`, `features/chat/components/side-panel/BrowserPanel.tsx`, `features/chat/components/side-panel/SideChat.tsx`.

Shown on: 26 pages (1 account, 25 chat).

Described in: [components.md](../../../docs/architecture/web-frontend/components.md).

| Prop | Type | Default |
| --- | --- | --- |
| `children` | `ReactNode` | required |
| `className` | `string` |  |

### PanelSearch

File: [`PanelSearch.tsx`](../../../apps/web/features/chat/components/side-panel/PanelSearch.tsx). Imported by 2 files of the web app. No test imports it.

Used in: `features/chat/components/side-panel/FilesPanel.tsx`, `features/chat/components/side-panel/SidePanelStart.tsx`.

Shown on: 25 chat pages, such as `/chat`, `/chat/[sessionId]`.

Described in: [components.md](../../../docs/architecture/web-frontend/components.md).

| Prop | Type | Default |
| --- | --- | --- |
| `label` | `string` | required |
| `value` | `string` | required |
| `onChange` | `(value: string) => void` | required |
| `onSubmit` | `() => void` |  |
| `autoFocus` | `boolean` | `false` |

### SideChat

A second conversation beside the one this window is showing.

File: [`SideChat.tsx`](../../../apps/web/features/chat/components/side-panel/SideChat.tsx). Imported by 1 file of the web app. Tested in `SideChat.test.tsx`.

Used in: `features/chat/components/side-panel/ChatSidePanel.tsx`.

Shown on: 25 chat pages, such as `/chat`, `/chat/[sessionId]`.

Built from: `Button`, `SideConversation`; the hook `useUiTranslation`.

Described in: [components.md](../../../docs/architecture/web-frontend/components.md), [pages-chat-side-panel.md](../../../docs/architecture/web-frontend/pages-chat-side-panel.md).

| Prop | Type | Default |
| --- | --- | --- |
| `parentId` | `string \| null` | required |
| `onClose` | `() => void` | required |
| `onWriteFirst` | `() => void` | required |

### SideChatRuntimeHost

Keeps an answer coming in a side chat while its tab is closed or another chat is open.

File: [`SideChatRuntimeHost.tsx`](../../../apps/web/features/chat/components/side-panel/SideChatRuntimeHost.tsx). Imported by 1 file of the web app. Tested in `SideChat.test.tsx`.

Used in: `features/chat/pages/WebChatPage.tsx`.

Shown on: 25 chat pages, such as `/chat`, `/chat/[sessionId]`.

Built from: the hook `useChatStream`.

No props.

### SidePanel

File: [`SidePanel.tsx`](../../../apps/web/features/chat/components/side-panel/SidePanel.tsx). Imported by 1 file of the web app. Tested in `SidePanel.test.tsx`.

Used in: `features/chat/components/side-panel/ChatSidePanel.tsx`.

Shown on: 25 chat pages, such as `/chat`, `/chat/[sessionId]`.

Built from: `HeaderIconButton`, `PanelTab`, `SidePanelCoversChatProvider`, `SidePanelResizeHandle`; the hooks `useOverlayDialog`, `useSidePanelStore`, `useTabFaces`, `useUiTranslation`.

Described in: [components.md](../../../docs/architecture/web-frontend/components.md), [pages-chat-side-panel.md](../../../docs/architecture/web-frontend/pages-chat-side-panel.md), [pages-chat.md](../../../docs/architecture/web-frontend/pages-chat.md).

| Prop | Type | Default |
| --- | --- | --- |
| `panel` | `SidePanelControls` | required |
| `coversChat` | `boolean` | required |
| `agentName` | `string \| null` | `null` |
| `children` | `ReactNode` | required |

### SidePanelButton

The last icon of the header; an open panel puts its own close button in this spot.

File: [`SidePanelButton.tsx`](../../../apps/web/features/chat/components/side-panel/SidePanelButton.tsx). Imported by 1 file of the web app. Tested in `SidePanel.test.tsx`.

Used in: `features/chat/pages/WebChatPage.tsx`.

Shown on: 25 chat pages, such as `/chat`, `/chat/[sessionId]`.

Built from: `HeaderIconButton`; the hook `useUiTranslation`.

Described in: [pages-chat.md](../../../docs/architecture/web-frontend/pages-chat.md).

| Prop | Type | Default |
| --- | --- | --- |
| `panel` | `SidePanelControls` | required |

### SidePanelResizeHandle

File: [`SidePanelResizeHandle.tsx`](../../../apps/web/features/chat/components/side-panel/SidePanelResizeHandle.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/chat/components/side-panel/SidePanel.tsx`.

Shown on: 25 chat pages, such as `/chat`, `/chat/[sessionId]`.

Built from: the hooks `useSidePanelStore`, `useUiTranslation`.

No props.

### SidePanelStart

File: [`SidePanelStart.tsx`](../../../apps/web/features/chat/components/side-panel/SidePanelStart.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/chat/components/side-panel/ChatSidePanel.tsx`.

Shown on: 25 chat pages, such as `/chat`, `/chat/[sessionId]`.

Built from: `OutputsList`, `PanelHeading`, `PanelRow`, `PanelSearch`; the hooks `useResearchPanelStore`, `useSidePanelStore`, `useTaskDockSummary`, `useUiTranslation`.

Described in: [components.md](../../../docs/architecture/web-frontend/components.md).

| Prop | Type | Default |
| --- | --- | --- |
| `panel` | `SidePanelControls` | required |
| `messages` | `Message[]` | required |
| `browser` | `boolean` | required |
| `agentName` | `string \| null` | `null` |

## `apps/web/features/chat/components/tokens`

### TokenUsageDisplay

File: [`TokenUsageDisplay.tsx`](../../../apps/web/features/chat/components/tokens/TokenUsageDisplay.tsx). Imported by 1 file of the web app. Tested in `apps/web/features/chat/components/__tests__/PlanUsageInEstimates.test.tsx`.

Used in: `features/chat/components/messages/MessageBubble.tsx`.

Shown on: 26 pages (1 account, 25 chat).

Built from: `Badge`, `Tooltip`, `TooltipContent`, `TooltipProvider`, `TooltipTrigger`; the hook `useSettledTurnCredits`.

| Prop | Type | Default |
| --- | --- | --- |
| `tokensUsed` | `number` | required |
| `inputTokens` | `number` |  |
| `outputTokens` | `number` |  |
| `model` | `string` |  |
| `requestId` | `string` |  |
| `className` | `string` |  |
| `variant` | `'compact' \| 'detailed'` | `'compact'` |

## `apps/web/features/chat/components/work-session`

### AgiWorkAutonomyNotice

File: [`AgiWorkAutonomyNotice.tsx`](../../../apps/web/features/chat/components/work-session/AgiWorkAutonomyNotice.tsx). Imported by 1 file of the web app. Tested in `__tests__/AgiWorkAutonomyNotice.test.tsx`.

Used in: `features/chat/pages/WebChatPage.tsx`.

Shown on: 25 chat pages, such as `/chat`, `/chat/[sessionId]`.

Built from: `NoticeCard`; the hook `useUIStore`.

Described in: [pages-chat-message-box.md](../../../docs/architecture/web-frontend/pages-chat-message-box.md).

| Prop | Type | Default |
| --- | --- | --- |
| `active` | `boolean` | required |
| `onReviewApprovals` | `() => void` | required |

### AgiWorkPlanReview

File: [`AgiWorkPlanReview.tsx`](../../../apps/web/features/chat/components/work-session/AgiWorkPlanReview.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/chat/components/messages/MessageBubble.tsx`.

Shown on: 26 pages (1 account, 25 chat).

| Prop | Type | Default |
| --- | --- | --- |
| `steps` | `readonly AgiWorkPlanStep[]` | required |
| `awaitingApproval` | `boolean` | required |
| `runFinished` | `boolean` | required |
| `busy` | `boolean` | required |
| `onDecision` | `(decision: AgiWorkPlanDecision) => void` | required |

### OutputsList

The files this chat made, one line each: a press opens the file as a tab.

File: [`OutputsList.tsx`](../../../apps/web/features/chat/components/work-session/OutputsList.tsx). Imported by 3 files of the web app. Tested in `OutputsList.unsafeUri.test.tsx`.

Used in: `features/chat/components/side-panel/FilesPanel.tsx`, `features/chat/components/side-panel/SidePanelStart.tsx`, `features/chat/components/work-session/WorkSessionPanel.tsx`.

Shown on: 25 chat pages, such as `/chat`, `/chat/[sessionId]`.

Built from: `TypeIcon`; the hooks `useOutputActions`, `useUiTranslation`.

| Prop | Type | Default |
| --- | --- | --- |
| `outputs` | `readonly TaskDockOutput[]` | required |
| `onOpened` | `() => void` |  |

### OverviewSection

A section folds to one short answer at the right of its heading.

File: [`OverviewSection.tsx`](../../../apps/web/features/chat/components/work-session/OverviewSection.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/chat/components/work-session/WorkSessionPanel.tsx`.

Shown on: 25 chat pages, such as `/chat`, `/chat/[sessionId]`.

Built from: the hooks `useSidePanelStore`, `useUiTranslation`.

Described in: [components.md](../../../docs/architecture/web-frontend/components.md).

| Prop | Type | Default |
| --- | --- | --- |
| `id` | `OverviewSectionId` | required |
| `label` | `string` | required |
| `answer` | `string` | required |
| `actions` | `ReactNode` |  |
| `children` | `ReactNode` | required |

### OverviewSections

The sections that have something to show, in the person's order.

File: [`OverviewSection.tsx`](../../../apps/web/features/chat/components/work-session/OverviewSection.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/chat/components/work-session/WorkSessionPanel.tsx`.

Shown on: 25 chat pages, such as `/chat`, `/chat/[sessionId]`.

Built from: `SectionsContext`; the hook `useSidePanelStore`.

Described in: [responsive-and-accessibility.md](../../../docs/architecture/web-frontend/responsive-and-accessibility.md).

| Prop | Type | Default |
| --- | --- | --- |
| `sections` | `Partial<Record<OverviewSectionId, ReactNode>>` | required |

### WorkSessionPanel

File: [`WorkSessionPanel.tsx`](../../../apps/web/features/chat/components/work-session/WorkSessionPanel.tsx). Imported by 2 files of the web app. Tested in `WorkSessionPanel.outputs.test.tsx`, `WorkSessionPanel.steps.test.tsx`, `WorkSessionPanel.test.tsx`, `WorkSessionPanel.title.test.tsx`, `WorkSessionPanel.unsafeSourceUrl.test.tsx`, `__tests__/WorkSessionPanel.earlierSteps.test.tsx`.

Used in: `features/chat/components/side-panel/Overview.tsx`, `features/chat/pages/WebChatPage.tsx`.

Shown on: 25 chat pages, such as `/chat`, `/chat/[sessionId]`.

Built from: `ConnectionsSection`, `OutputsList`, `OverviewSection`, `OverviewSections`, `OverviewSources`, `PanelRow`, `TaskDockProgressSection`; the hooks `useChatStore`, `useDetachedWindowTitle`, `useSidePanelStore`, `useTaskDockSummary`, `useUiTranslation`.

Described in: [pages-chat-side-panel.md](../../../docs/architecture/web-frontend/pages-chat-side-panel.md).

| Prop | Type | Default |
| --- | --- | --- |
| `messages` | `Message[]` | required |
| `agiWork` | `boolean` | `false` |
| `windowControls` | `PanelWindowControls` |  |
| `onOpened` | `() => void` |  |

## `apps/web/features/chat/guest`

### GuestAgeStep

File: [`GuestAgeStep.tsx`](../../../apps/web/features/chat/guest/GuestAgeStep.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/chat/guest/GuestChat.tsx`.

Shown on: 23 chat pages, such as `/chat`, `/chat/[sessionId]`.

| Prop | Type | Default |
| --- | --- | --- |
| `focusOnMount` | `boolean` | required |
| `onChecked` | `(minimumAge: number) => void` | required |

### GuestChat

File: [`GuestChat.tsx`](../../../apps/web/features/chat/guest/GuestChat.tsx). Imported by 1 file of the web app. Tested in `GuestChat.test.tsx`.

Used in: `app/chat/layout.tsx`.

Shown on: 23 chat pages, such as `/chat`, `/chat/[sessionId]`.

Built from: `AgiMark`, `BrandedGreeting`, `GuestAgeStep`, `MarkdownContent`, `SendButton`, `SessionEndedNotice`, `Spinner`, `StreamingMarkdownContent` and 1 more; the hook `useUiTranslation`.

Described in: [information-architecture.md](../../../docs/architecture/web-frontend/information-architecture.md), [pages-chat-other-views.md](../../../docs/architecture/web-frontend/pages-chat-other-views.md).

| Prop | Type | Default |
| --- | --- | --- |
| `dailyLimit` | `number` | required |
| `signInHref` | `string` | required |
| `signUpHref` | `string` | required |

## `apps/web/features/chat/hooks`

### ConversationMailSendScope

File: [`useMailSendCapability.tsx`](../../../apps/web/features/chat/hooks/useMailSendCapability.tsx). Imported by 1 file of the web app. Tested in `apps/web/features/chat/pages/__tests__/WebChatPage.media-effort.test.tsx`.

Used in: `features/chat/pages/WebChatPage.tsx`.

Shown on: 25 chat pages, such as `/chat`, `/chat/[sessionId]`.

Built from: `EmailSendContext`, `MailSendReceiptsContext`; the hook `useMailSendCapability`.

| Prop | Type | Default |
| --- | --- | --- |
| `conversationId` | `string \| null` | required |
| `children` | `ReactNode` | required |

### MessageMailSendScope

Gives the email cards of one saved answer its id and the sends recorded on it, so a reload or a second device shows Sent for a draft that already went.

File: [`useMailSendCapability.tsx`](../../../apps/web/features/chat/hooks/useMailSendCapability.tsx). Imported by 1 file of the web app. Tested in `useMailSendCapability.test.tsx`.

Used in: `features/chat/components/messages/MessageBubble.tsx`.

Shown on: 26 pages (1 account, 25 chat).

Built from: `EmailSendContext`.

| Prop | Type | Default |
| --- | --- | --- |
| `messageId` | `string` | required |
| `metadata` | `unknown` | required |
| `children` | `ReactNode` | required |

## `apps/web/features/chat/pages`

### WebChatPage

File: [`WebChatPage.tsx`](../../../apps/web/features/chat/pages/WebChatPage.tsx). The default export. Imported by 1 file of the web app. Tested in `__tests__/WebChatPage.auto-title.test.tsx`, `__tests__/WebChatPage.cached-chat-refresh.test.tsx`, `__tests__/WebChatPage.composer-public.test.tsx`, `__tests__/WebChatPage.concurrent-attachment-send.test.tsx`, `__tests__/WebChatPage.council.test.tsx`, `__tests__/WebChatPage.desktop-completion.test.tsx`, `__tests__/WebChatPage.effort-send-transition.test.tsx`, `__tests__/WebChatPage.emptyStateOrder.test.tsx`, `__tests__/WebChatPage.export.test.tsx`, `__tests__/WebChatPage.free-model-promotion-ended.test.tsx`, `__tests__/WebChatPage.free-model-promotion.test.tsx`, `__tests__/WebChatPage.header.test.tsx`, `__tests__/WebChatPage.headerTitle.test.tsx`, `__tests__/WebChatPage.highlight-message.test.tsx`, `__tests__/WebChatPage.image-persistence.test.tsx`, `__tests__/WebChatPage.library-handoff.test.tsx`, `__tests__/WebChatPage.load-failure.test.tsx`, `__tests__/WebChatPage.local-byok-handoff.test.ts`, `__tests__/WebChatPage.local-model-and-voice.test.tsx`, `__tests__/WebChatPage.local-model-project.test.tsx`, `__tests__/WebChatPage.media-effort.test.tsx`, `__tests__/WebChatPage.model-pick-cold-load.test.tsx`, `__tests__/WebChatPage.new-chat-typing.test.tsx`, `__tests__/WebChatPage.permission-question.test.tsx`, `__tests__/WebChatPage.project-handoff-work-mode.test.tsx`, `__tests__/WebChatPage.provider-notice.test.tsx`, `__tests__/WebChatPage.reload-mid-run.test.tsx`, `__tests__/WebChatPage.research-resume.test.tsx`, `__tests__/WebChatPage.retired-model.test.tsx`, `__tests__/WebChatPage.schedule-open-chat.test.tsx`, `__tests__/WebChatPage.second-tab.test.tsx`, `__tests__/WebChatPage.sendTransition.test.tsx`, `__tests__/WebChatPage.settings-appearance-public.test.tsx`, `__tests__/WebChatPage.settings-deeplink.test.tsx`, `__tests__/WebChatPage.shortcuts.test.tsx`, `__tests__/WebChatPage.sidebarUsageProps.test.tsx`, `__tests__/WebChatPage.turnErrorPlacement.test.tsx`, `__tests__/WebChatPage.usage-warning-dismissal.test.tsx`, `__tests__/WebChatPage.workPanelSignal.test.tsx`.

Used in: `features/chat/components/WebChatRoot.tsx`.

Shown on: 25 chat pages, such as `/chat`, `/chat/[sessionId]`.

Built from: `AccountFooter`, `AccountMenuItems`, `AgentThreadHeader`, `AgentThreadIntro`, `AgentThreadTakeOver`, `AgiWorkAutonomyNotice`, `AnswerUiFollowUpProvider`, `ApprovalDockProvider` and 58 more; the hooks `useAgentForThread`, `useAgentNavPins`, `useAgentTurnPresence`, `useApprovalDockState`, `useArtifactCloudSync`, `useAuthStore` and 78 more; the package `next/navigation`.

Described in: [components.md](../../../docs/architecture/web-frontend/components.md), [coverage.md](../../../docs/architecture/web-frontend/coverage.md), [implementation.md](../../../docs/architecture/web-frontend/implementation.md), [overview.md](../../../docs/architecture/web-frontend/overview.md), [pages-chat-message-box.md](../../../docs/architecture/web-frontend/pages-chat-message-box.md), [pages-chat.md](../../../docs/architecture/web-frontend/pages-chat.md).

| Prop | Type | Default |
| --- | --- | --- |
| `compact` | `boolean` | `false` |
