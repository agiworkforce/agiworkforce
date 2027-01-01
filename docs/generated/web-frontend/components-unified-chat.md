<!-- GENERATED FILE, do not edit.
     Source: packages/ui/unified-chat/src/
     Render: pnpm generate:web-frontend-docs
     Verify: pnpm check:web-frontend-docs -->

# Components of the shared package unified-chat

The chat as every surface shows it, imported from `@agiworkforce/unified-chat`. They get their data and actions from the surface that uses them. How to read an entry, and the other lists, are in [components.md](components.md).

## `packages/ui/unified-chat/src/components`

### ActionBar

File: [`ActionBar.tsx`](../../../packages/ui/unified-chat/src/components/ActionBar.tsx). Imported by 0 files of the web app and 1 file elsewhere. Tested in `__tests__/ClientFailureCallSites.test.tsx`.

Used in: `packages/ui/unified-chat/src/components/MessageBubble.tsx`.

Shown on: 30 pages (3 account, 25 chat, 2 public).

Built from: `Button`, `DropdownMenu`, `DropdownMenuContent`, `DropdownMenuItem`, `DropdownMenuLabel`, `DropdownMenuSeparator`, `DropdownMenuTrigger`.

| Prop | Type | Default |
| --- | --- | --- |
| `messageId` | `string` | required |
| `content` | `string` | required |
| `model` | `string` |  |
| `details` | `string` |  |
| `onRetry` | `(messageId: string) => void` |  |
| `slots` | `MessageActionSlots` |  |

### AgentActivityTimeline

File: [`AgentActivityTimeline.tsx`](../../../packages/ui/unified-chat/src/components/AgentActivityTimeline.tsx). Imported by 2 files of the web app and 1 file elsewhere. Tested in `__tests__/AgentActivityTimeline.agiWork.test.tsx`, `__tests__/AgentActivityTimeline.askedElsewhere.test.tsx`, `__tests__/AgentActivityTimeline.computerUse.test.tsx`, `__tests__/AgentActivityTimeline.connectorLabel.test.tsx`, `__tests__/AgentActivityTimeline.connectorSteps.test.tsx`, `__tests__/AgentActivityTimeline.deckSteps.test.tsx`, `__tests__/AgentActivityTimeline.deviceStep.test.tsx`, `__tests__/AgentActivityTimeline.finishedTense.test.tsx`, `__tests__/AgentActivityTimeline.labelHold.test.tsx`, `__tests__/AgentActivityTimeline.leaderPattern.test.tsx`, `__tests__/AgentActivityTimeline.liveReasoning.test.tsx`, `__tests__/AgentActivityTimeline.shimmer.test.tsx`, `__tests__/AgentActivityTimeline.sourceCount.test.ts`, `__tests__/AgentActivityTimeline.stepHeader.test.tsx`, `__tests__/AgentActivityTimeline.stopped.test.tsx`, `__tests__/AgentActivityTimeline.test.tsx`, `__tests__/AgentActivityTimeline.unsafeHref.test.tsx`, `__tests__/AgentActivityTimeline.waitCounter.test.tsx`.

Used in: `features/chat/components/Voice/VoiceActivityPanel.tsx`, `features/chat/components/messages/MessageBubble.tsx`, `packages/ui/unified-chat/src/components/MessageBubble.tsx`.

Shown on: 30 pages (3 account, 25 chat, 2 public).

Built from: `ComputerUseStepCard`, `ConnectorConnectCard`, `LiveReasoning`, `ProgressRow`, `ReasoningRow`, `RunningRing`, `SourceFaviconStack`, `StaticRow` and 3 more; the hooks `useGenericStartWindowExpiry`, `useHeldRunningSummary`.

Described in: [components.md](../../../docs/architecture/web-frontend/components.md), [pages-chat.md](../../../docs/architecture/web-frontend/pages-chat.md), [responsive-and-accessibility.md](../../../docs/architecture/web-frontend/responsive-and-accessibility.md).

| Prop | Type | Default |
| --- | --- | --- |
| `activity` | `AgentActivityState` | required |
| `workMode` | `CloudWorkMode` |  |
| `className` | `string` |  |
| `announceStopped` | `boolean` | `true` |
| `defaultExpanded` | `boolean` | `false` |
| `onApprove` | `(toolCallId: string) => void` |  |
| `onApproveForChat` | `(toolCallId: string) => void` |  |
| `onReject` | `(toolCallId: string) => void` |  |
| `onCancel` | `(toolCallId: string) => void` |  |
| `onResend` | `(toolCallId: string) => void` |  |
| `isApprovalExpired` | `(toolCallId: string) => boolean` |  |
| `onRetryTurn` | `() => void` |  |
| `failureReason` | `string` |  |
| `failureActions` | `ReactNode` |  |
| `sourceCount` | `number` |  |
| `citedSourceUrls` | `readonly string[]` |  |
| `screenshotFor` | `(toolCallId: string) => string \| undefined` |  |
| `onOpenStepImage` | `(images: readonly StepImage[], index: number) => void` |  |
| `stepImagesFor` | `StepImagesFor` |  |
| `renderInputRequest` | `(entry: AgentActivityToolEntry) => ReactNode` |  |
| `renderApprovalRequest` | `(toolCallId: string) => ReactNode` |  |
| `approvalAskedElsewhere` | `boolean` | `false` |
| `approvalAction` | `ReactNode` |  |
| `renderConnectorMark` | `(serverId: string) => ReactNode` |  |
| `notes` | `readonly string[]` | `NO_NOTES` |
| `reasoning` | `readonly AgentActivityReasoning[]` | `NO_REASONING` |
| `answerStarted` | `boolean` | `false` |
| `deviceStepHere` | `DeviceStepHere \| null` |  |
| `deviceWaitOver` | `DeviceWaitOver \| null` |  |

### WaitingActivityLabel

File: [`AgentActivityTimeline.tsx`](../../../packages/ui/unified-chat/src/components/AgentActivityTimeline.tsx). Imported by 2 files of the web app. No test imports it.

Used in: `features/chat/components/messages/MessageBubble.tsx`, `features/chat/components/messages/ToolTimeline.tsx`.

Shown on: 98 pages (66 account, 27 chat, 5 public).

| Prop | Type | Default |
| --- | --- | --- |
| `label` | `string` | required |
| `startedAtMs` | `number` | required |

### AgentControl

File: [`AgentControl.tsx`](../../../packages/ui/unified-chat/src/components/AgentControl.tsx). Imported by 0 files of the web app and 1 file elsewhere. Tested in `__tests__/AgentControl.chipGating.test.tsx`, `__tests__/AgentControl.reactivity.test.tsx`.

Used in: `packages/ui/unified-chat/src/components/ChatInput.tsx`.

Shown on: no page of the web app.

Built from: `EffortChip`, `ModeChip`.

| Prop | Type | Default |
| --- | --- | --- |
| `conversationId` | `string` | required |
| `projectId` | `string \| null` | required |
| `modelId` | `string` | required |
| `showMode` | `boolean` | `true` |
| `showEffort` | `boolean` | `true` |
| `className` | `string` |  |

### AgentQuestionCard

File: [`AgentQuestionCard.tsx`](../../../packages/ui/unified-chat/src/components/AgentQuestionCard.tsx). Imported by 0 files of the web app and 1 file elsewhere. Tested in `__tests__/AgentQuestionCard.test.tsx`.

Used in: `packages/ui/unified-chat/src/components/ChatInterface.tsx`.

Shown on: no page of the web app.

Built from: the hooks `useAgentQuestionStore`, `useUiTranslation`.

| Prop | Type | Default |
| --- | --- | --- |
| `conversationId` | `string \| null` | required |
| `onAnswer` | `(question: AgentQuestion, answer: string \| string[]) => Promise<void>` | required |
| `className` | `string` |  |

### ArtifactPanel

File: [`ArtifactPanel.tsx`](../../../packages/ui/unified-chat/src/components/ArtifactPanel.tsx). Imported by 0 files of the web app and 1 file elsewhere. Tested in `__tests__/ArtifactPanel.chart-preview.test.tsx`, `__tests__/ArtifactPanel.hostActions.test.tsx`, `__tests__/ArtifactPanel.live-preview.test.tsx`, `__tests__/ArtifactPanel.noRawSrcDoc.test.tsx`.

Used in: `packages/ui/unified-chat/src/components/ChatInterface.tsx`.

Shown on: no page of the web app.

Built from: `ArtifactSandboxFrame`, `ArtifactVersionHistory`, `Button`, `ChartArtifact`, `CodeView`, `DropdownMenu`, `MermaidArtifact`, `ReactPreview`; the hooks `useConfirmAction`, `useSameDocumentScriptSupport`.

| Prop | Type | Default |
| --- | --- | --- |
| `artifact` | `Artifact \| null` | required |
| `viewMode` | `'preview' \| 'code'` | required |
| `onViewModeChange` | `(mode: 'preview' \| 'code') => void` | required |
| `onClose` | `() => void` | required |
| `versions` | `Artifact[]` |  |
| `onSelectVersion` | `(artifact: Artifact) => void` |  |
| `onRestoreVersion` | `(version: Artifact) => Promise<void>` |  |
| `onSaveEdit` | `(artifactId: string, content: string) => void \| Promise<void>` |  |
| `publishArtifact` | `() => Promise<ArtifactPublishResult>` |  |
| `hostActions` | `readonly ArtifactPanelHostAction[]` |  |
| `onRequestFix` | `(prompt: string) => boolean` |  |

### ArtifactRenderer

File: [`ArtifactRenderer.tsx`](../../../packages/ui/unified-chat/src/components/ArtifactRenderer.tsx). Imported by 0 files of the web app and 1 file elsewhere. Tested in `__tests__/ArtifactRenderer.csvExport.test.tsx`, `__tests__/ArtifactRenderer.nativeExport.test.tsx`.

Used in: `packages/ui/unified-chat/src/components/library/LibraryView.tsx`.

Shown on: 30 pages (3 account, 25 chat, 2 public).

Built from: `ChartArtifact`, `CodeArtifact`, `EmailArtifact`, `HtmlArtifact`, `MarkdownArtifact`, `MermaidArtifact`, `PresentationArtifact`, `ReactPreview` and 2 more; the hook `useMenuKeyboard`.

| Prop | Type | Default |
| --- | --- | --- |
| `artifact` | `Artifact` | required |
| `className` | `string` |  |
| `isDark` | `boolean` |  |
| `onApplyCode` | `(artifactId: string, content: string) => Promise<void>` |  |
| `onExportNative` | `( format: NativeExportFormat, artifactId: string, content: string, title: string) => Promise<void>` |  |
| `nativeExportFormats` | `readonly NativeExportFormat[]` | `ALL_NATIVE_EXPORT_FORMATS` |

### MermaidArtifact

AUDIT-FIX ART-18: exported so `ArtifactPanel` renders mermaid artifacts with this component instead of labelling them "Mermaid" and then refusing to preview them.

File: [`ArtifactRenderer.tsx`](../../../packages/ui/unified-chat/src/components/ArtifactRenderer.tsx). Imported by 0 files of the web app and 1 file elsewhere. No test imports it.

Used in: `packages/ui/unified-chat/src/components/ArtifactPanel.tsx`.

Shown on: 30 pages (3 account, 25 chat, 2 public).

| Prop | Type | Default |
| --- | --- | --- |
| `artifact` | `Artifact` | required |
| `isDark` | `boolean` | required |

### AttachmentMenu

File: [`AttachmentMenu.tsx`](../../../packages/ui/unified-chat/src/components/AttachmentMenu.tsx). Imported by 0 files of the web app and 1 file elsewhere. Tested in `__tests__/AttachmentMenu.addPlugins.test.tsx`, `__tests__/AttachmentMenu.cameraCapture.test.tsx`, `__tests__/AttachmentMenu.folderSelect.test.tsx`, `__tests__/AttachmentMenu.liveVisual.test.tsx`.

Used in: `packages/ui/unified-chat/src/components/ChatInput.tsx`.

Shown on: no page of the web app.

Built from: `CameraCaptureOverlay`, `Divider`, `LiveVisualOverlay`, `MenuItem`; the hook `useCapability`; the package `@radix-ui/react-popover`.

| Prop | Type | Default |
| --- | --- | --- |
| `open` | `boolean` | required |
| `onOpenChange` | `(open: boolean) => void` | required |
| `onAddFiles` | `() => void` | required |
| `onScreenshot` | `(file: File) => void` |  |
| `onSelectFolder` | `() => void` |  |
| `onRecordSkill` | `() => void` |  |
| `currentFolderLabel` | `string \| null` | `null` |
| `onAddToProject` | `() => void` |  |
| `onAddFromGoogleDrive` | `() => void` |  |
| `onAddFromGitHub` | `() => void` |  |
| `researchEnabled` | `boolean` | required |
| `onResearchToggle` | `() => void` | required |
| `supportsResearch` | `boolean` | `false` |
| `explicitWebSearchEnabled` | `boolean` | `false` |
| `onExplicitWebSearchToggle` | `() => void` |  |
| `codeExecutionEnabled` | `boolean` | `false` |
| `onCodeExecutionToggle` | `() => void` |  |
| `codeExecutionAvailable` | `boolean` | `false` |
| `mediaMode` | `MediaMode` | `'text'` |
| `mediaGenerationKinds` | `MediaKind[]` |  |
| `onMediaModeToggle` | `(kind: MediaKind) => void` |  |
| `activeStyle` | `StyleOption \| null` | `null` |
| `onStyleChange` | `(style: StyleOption \| null) => void` |  |
| `onLiveVisualFrame` | `(frame: VisualFrame, status: VisualSessionStatus) => void` |  |
| `children` | `React.ReactNode` | required |

### BackgroundTaskRows

The background tasks a turn started, each with the state the host reads for it now: running, finished, failed, cancelled or expired, and Cancel while it runs.

File: [`BackgroundTaskRows.tsx`](../../../packages/ui/unified-chat/src/components/BackgroundTaskRows.tsx). Imported by 1 file of the web app. Tested in `__tests__/BackgroundTaskRows.test.tsx`.

Used in: `features/chat/components/messages/MessageBubble.tsx`.

Shown on: 26 pages (1 account, 25 chat).

Built from: `Spinner`; the hook `useConfirmAction`.

| Prop | Type | Default |
| --- | --- | --- |
| `activity` | `Pick<AgentActivityState, 'entries'> \| null \| undefined` | required |
| `loadTasks` | `(signal: AbortSignal) => Promise<McpBackgroundTask[]>` | required |
| `cancelTask` | `(taskId: string) => Promise<McpBackgroundTask>` |  |
| `className` | `string` |  |

### BranchNavigator

File: [`BranchNavigator.tsx`](../../../packages/ui/unified-chat/src/components/BranchNavigator.tsx). Imported by 1 file of the web app. Tested in `__tests__/CheckpointComponents.test.tsx`.

Used in: `features/chat/components/messages/MessageBubble.tsx`.

Shown on: 26 pages (1 account, 25 chat).

Built from: `Button`.

Described in: [components.md](../../../docs/architecture/web-frontend/components.md).

| Prop | Type | Default |
| --- | --- | --- |
| `branches` | `BranchItem[]` | required |
| `activeBranchId` | `string` | required |
| `onSwitch` | `(branchId: string) => void` | required |
| `messageId` | `string` | required |

### BrandedGreeting

File: [`BrandedGreeting.tsx`](../../../packages/ui/unified-chat/src/components/BrandedGreeting.tsx). Imported by 3 files of the web app and 1 file elsewhere. Tested in `__tests__/ChatUxShell.test.tsx`.

Used in: `features/chat/components/GreetingBanner/GreetingBanner.tsx`, `features/chat/guest/GuestChat.tsx`, `features/code/CloudCodePage.tsx`, `apps/desktop/src/features/v3/EmptyChat.tsx`.

Shown on: 27 pages (2 account, 25 chat).

Built from: the hook `useUiTranslation`.

Described in: [design-system.md](../../../docs/architecture/web-frontend/design-system.md), [pages-chat.md](../../../docs/architecture/web-frontend/pages-chat.md).

| Prop | Type | Default |
| --- | --- | --- |
| `headline` | `string` |  |
| `workspaceLabel` | `string \| null` | `null` |
| `onSelectWorkspace` | `() => void` |  |
| `className` | `string` |  |

### ChatInput

File: [`ChatInput.tsx`](../../../packages/ui/unified-chat/src/components/ChatInput.tsx). Imported by 0 files of the web app and 1 file elsewhere. Tested in `__tests__/ChatInput.composerEditorArm.test.tsx`, `__tests__/ChatInput.draftOwnership.test.tsx`, `__tests__/ChatInput.escapeStops.test.tsx`, `__tests__/ChatInput.followUps.test.tsx`, `__tests__/ChatInput.hostControls.layout.test.tsx`, `__tests__/ChatInput.imeComposition.test.tsx`, `__tests__/ChatInput.largePaste.test.tsx`, `__tests__/ChatInput.mediaMode.test.tsx`, `__tests__/ChatInput.reasoningEffort.test.tsx`, `__tests__/ChatInput.refusedPaste.i18n.test.tsx`, `__tests__/ChatInput.refusedPaste.test.tsx`, `__tests__/ChatInput.refusedPasteEditor.test.tsx`, `__tests__/ChatInput.screenshotOwnership.test.tsx`, `__tests__/ChatInput.sendBlocked.test.tsx`, `__tests__/ChatInput.skillSuggestions.test.tsx`, `__tests__/ChatInput.stylePersistence.test.tsx`, `__tests__/ChatInput.voiceOrb.test.tsx`, `__tests__/ChatInput.workScope.test.tsx`.

Used in: `packages/ui/unified-chat/src/components/ChatInterface.tsx`.

Shown on: no page of the web app.

Built from: `AgentControl`, `AttachmentMenu`, `ComposerEditor`, `ContextUsageMeter`, `ModelSelector`, `PlanModeToggle`, `SendButton`, `SkillMentionPicker` and 3 more; the hooks `useAgentControlStore`, `useChatStore`, `useMediaModeStore`, `useMenuKeyboard`, `useModelStore`, `useReducedMotion` and 3 more.

Described in: [components.md](../../../docs/architecture/web-frontend/components.md).

| Prop | Type | Default |
| --- | --- | --- |
| `onSend` | `( content: string, agentMode?: string, effort?: string, attachments?: File[], research?: boolean, writingStyle...` | required |
| `onStop` | `() => void` | required |
| `onModelSelectorClick` | `() => void` |  |
| `allowModelFallbackModels` | `boolean` | `true` |
| `supportsAgentControl` | `boolean` | `true` |
| `supportsReasoningEffort` | `boolean` | `supportsAgentControl` |
| `sendShortcut` | `'enter' \| 'mod-enter'` | `'enter'` |
| `hostControls` | `ReactNode` |  |
| `onSelectFolder` | `() => void` |  |
| `onRecordSkill` | `() => void` |  |
| `currentFolderLabel` | `string \| null` | `null` |
| `onClearFolder` | `() => void` |  |
| `projectPicker` | `ChatInputProjectPicker` |  |
| `canUseAgiWork` | `boolean` | `true` |
| `agiWorkUnavailableReason` | `string` |  |
| `isStreamingOverride` | `boolean` |  |
| `acceptsFollowUps` | `boolean` | `false` |
| `canSteerFollowUps` | `boolean` | `false` |
| `onFollowUpInvert` | `() => void` |  |
| `hasMessages` | `boolean` | required |
| `notice` | `ReactNode` |  |
| `className` | `string` |  |
| `disabled` | `boolean` | `false` |
| `disabledMessage` | `string` |  |
| `sendBlockedReason` | `string` |  |
| `conversationId` | `string \| null` |  |
| `projectId` | `string \| null` |  |
| `supportsCodeExecution` | `boolean` | `false` |
| `supportsResearch` | `boolean` | `false` |
| `supportsImageGeneration` | `boolean` | `false` |
| `supportsVideoGeneration` | `boolean` | `false` |
| `supportsExplicitLocalWebSearch` | `boolean` | `false` |
| `attachmentPolicy` | `ChatAttachmentPolicy` |  |
| `pendingAttachments` | `{ id: string; files: File[] } \| null` | `null` |
| `attachmentContextKey` | `string` |  |
| `voiceInputController` | `ComposerVoiceController` |  |
| `slashCommandHost` | `ChatInputSlashCommandHost` |  |
| `skills` | `MentionSkill[]` | `[]` |
| `suggestSkills` | `(content: string) => Promise<ComposerSkillSuggestion[]>` |  |
| `composerEditorMode` | `ChatComposerEditorMode` | `CHAT_COMPOSER_EDITOR_MODES.textarea` |

### ChatInputToolbar

File: [`ChatInputToolbar.tsx`](../../../packages/ui/unified-chat/src/components/ChatInputToolbar.tsx). Imported by no other file. Tested in `__tests__/ChatUxShell.test.tsx`.

Built from: `PlanModeToggle`, `ToolbarButton`.

Described in: [components.md](../../../docs/architecture/web-frontend/components.md).

| Prop | Type | Default |
| --- | --- | --- |
| `thinkingEnabled` | `boolean` | `false` |
| `thinkingBudget` | `string` |  |
| `onThinkingToggle` | `() => void` |  |
| `isIncognito` | `boolean` | `false` |
| `onIncognitoToggle` | `() => void` |  |
| `isAutoMode` | `boolean` | `true` |
| `onAutoModeToggle` | `() => void` |  |
| `modelSelector` | `React.ReactNode` |  |
| `speedSelector` | `React.ReactNode` |  |
| `className` | `string` |  |

### PlanModeToggle

File: [`ChatInputToolbar.tsx`](../../../packages/ui/unified-chat/src/components/ChatInputToolbar.tsx). Imported by 0 files of the web app and 1 file elsewhere. No test imports it.

Used in: `packages/ui/unified-chat/src/components/ChatInput.tsx`.

Shown on: no page of the web app.

Built from: `ToolbarButton`; the hook `usePlanModeStore`.

| Prop | Type | Default |
| --- | --- | --- |
| `active` | `boolean` |  |
| `onToggle` | `() => void` |  |
| `className` | `string` |  |

### ChatInterface

File: [`ChatInterface.tsx`](../../../packages/ui/unified-chat/src/components/ChatInterface.tsx). Imported by 0 files of the web app and 1 file elsewhere. Tested in `__tests__/ChatInterface.modelSettings.test.tsx`, `__tests__/ChatInterface.redirect.test.tsx`, `__tests__/ChatInterface.slashClear.test.tsx`.

Used in: `apps/desktop/src/features/v3/DesktopShellV3.tsx`.

Shown on: no page of the web app.

Built from: `AgentQuestionCard`, `ArtifactPanel`, `ChatErrorBoundary`, `ChatInput`, `ConversationHeader`, `ConversationStatsPanel`, `Disclaimer`, `EmptyState` and 11 more; the hooks `useAgentControlStore`, `useArtifact`, `useChat`, `useChatStore`, `useHostBridgeSync`, `useKeyboard` and 3 more.

| Prop | Type | Default |
| --- | --- | --- |
| `runtime` | `ChatRuntime \| null` | required |
| `className` | `string` |  |
| `pendingAttachments` | `{ id: string; files: File[] } \| null` | `null` |
| `attachmentContextKey` | `string` |  |
| `voiceInputController` | `ComposerVoiceController` |  |
| `externalSendRequest` | `{ id: string; content: string; } \| null` | `null` |
| `manageTheme` | `boolean` | `false` |
| `enableShortcuts` | `boolean` | `true` |
| `enableSearchOverlay` | `boolean` | `true` |
| `onModelSelectorClick` | `() => void` |  |
| `allowModelFallbackModels` | `boolean` | `true` |
| `onSelectFolder` | `() => void` |  |
| `onRecordSkill` | `() => void` |  |
| `currentFolderLabel` | `string \| null` | `null` |
| `onClearFolder` | `() => void` |  |
| `projectPicker` | `ChatInputProjectPicker` |  |
| `canUseAgiWork` | `boolean` | `true` |
| `agiWorkUnavailableReason` | `string` |  |
| `sendBlockedReason` | `string` |  |
| `composerHostControls` | `ReactNode` |  |
| `usageWarning` | `ManagedUsageWarning \| null` |  |
| `onUpgradeUsage` | `() => void` |  |
| `onDismissUsageWarning` | `() => void` |  |
| `composerSendShortcut` | `'enter' \| 'mod-enter'` |  |
| `composerEditorMode` | `ChatComposerEditorMode` |  |
| `skills` | `MentionSkill[]` | `[]` |
| `suggestSkills` | `(content: string) => Promise<ComposerSkillSuggestion[]>` |  |
| `onNavigateView` | `(view: string) => void` |  |
| `hostBridge` | `ChatHostBridge \| null` | `null` |
| `onAddMessage` | `(msg: { role: string; content: string; id?: string }) => void` |  |
| `sidebarSlot` | `ReactNode` |  |
| `emptyStateSlot` | `ReactNode` |  |
| `composerSlot` | `ReactNode` |  |
| `artifactMode` | `'split' \| 'fullscreen'` | `'split'` |
| `conversationActions` | `ConversationHeaderProps` |  |
| `agentRedirect` | `AgentRedirect` |  |
| `deriveMessageArtifacts` | `DeriveMessageArtifacts` |  |
| `showProvenanceFooter` | `boolean` | `true` |
| `showModelName` | `boolean` | `false` |
| `messageActions` | `MessageActionSlots` |  |
| `regenerateModelOptions` | `readonly RegenerateModelOption[]` |  |
| `artifactActions` | `readonly ArtifactPanelHostAction[]` |  |

### CitationPill

File: [`CitationPill.tsx`](../../../packages/ui/unified-chat/src/components/CitationPill.tsx). Imported by 0 files of the web app and 1 file elsewhere. Tested in `__tests__/CitationPill.unsafeUrl.test.tsx`.

Used in: `packages/ui/unified-chat/src/components/MessageBubble.tsx`.

Shown on: 30 pages (3 account, 25 chat, 2 public).

Built from: `FaviconImage`.

| Prop | Type | Default |
| --- | --- | --- |
| `citation` | `Citation` | required |
| `className` | `string` |  |

### CodeExecutionOutput

File: [`CodeExecutionOutput.tsx`](../../../packages/ui/unified-chat/src/components/CodeExecutionOutput.tsx). Imported by 0 files of the web app and 1 file elsewhere. Tested in `__tests__/MessageBubble.codeExecution.test.tsx`.

Used in: `packages/ui/unified-chat/src/components/MessageBubble.tsx`.

Shown on: 30 pages (3 account, 25 chat, 2 public).

Built from: `AgiMark`.

| Prop | Type | Default |
| --- | --- | --- |
| `isExecuting` | `boolean` |  |
| `result` | `CodeExecutionResult` |  |

### CommandPalette

File: [`CommandPalette.tsx`](../../../packages/ui/unified-chat/src/components/CommandPalette.tsx). Imported by no other file. No test imports it.

Built from: the hooks `useChatStore`, `useHostBridge`, `useUIStore`; the package `cmdk`.

Described in: [components.md](../../../docs/architecture/web-frontend/components.md), [information-architecture.md](../../../docs/architecture/web-frontend/information-architecture.md), [pages-chat-other-views.md](../../../docs/architecture/web-frontend/pages-chat-other-views.md).

No props.

### CompactionMarker

File: [`CompactionMarker.tsx`](../../../packages/ui/unified-chat/src/components/CompactionMarker.tsx). Imported by 0 files of the web app and 1 file elsewhere. No test imports it.

Used in: `packages/ui/unified-chat/src/components/MessageList.tsx`.

Shown on: no page of the web app.

Built from: the hook `useUiTranslation`.

| Prop | Type | Default |
| --- | --- | --- |
| `state` | `MessageCompaction` | required |

### ComposerNoticeBar

File: [`ComposerNoticeBar.tsx`](../../../packages/ui/unified-chat/src/components/ComposerNoticeBar.tsx). Imported by 0 files of the web app and 1 file elsewhere. No test imports it.

Used in: `packages/ui/unified-chat/src/components/UsageWarningBanner.tsx`.

Shown on: 27 pages (2 account, 25 chat).

| Prop | Type | Default |
| --- | --- | --- |
| `tone` | `'neutral' \| 'warning'` | `'neutral'` |
| `attached` | `boolean` | `false` |
| `children` | `ReactNode` | required |

Also takes: `HTMLAttributes<HTMLDivElement>`.

### ConnectorConnectCard

File: [`ConnectorConnectCard.tsx`](../../../packages/ui/unified-chat/src/components/ConnectorConnectCard.tsx). Imported by 1 file of the web app and 1 file elsewhere. Tested in `__tests__/ConnectorConnectCard.test.tsx`.

Used in: `features/chat/components/ConnectorConnectCard.tsx`, `packages/ui/unified-chat/src/components/AgentActivityTimeline.tsx`.

Shown on: 101 pages (66 account, 28 chat, 7 public).

Built from: the hook `useUiTranslation`.

| Prop | Type | Default |
| --- | --- | --- |
| `request` | `ConnectorConnectRequest` | required |
| `onRetryTurn` | `() => void` |  |
| `className` | `string` |  |

### ConnectorConnectProvider

File: [`ConnectorConnectCard.tsx`](../../../packages/ui/unified-chat/src/components/ConnectorConnectCard.tsx). Imported by 3 files of the web app. Tested in `__tests__/ConnectorConnectCard.test.tsx`.

Used in: `features/chat/components/Voice/VoiceActivityPanel.tsx`, `features/chat/components/Voice/VoiceModeSurface.tsx`, `features/chat/components/messages/MessageBubble.tsx`.

Shown on: 26 pages (1 account, 25 chat).

Built from: `ConnectorConnectContext`.

| Prop | Type | Default |
| --- | --- | --- |
| `value` | `ConnectorConnectHandler \| null` | required |
| `children` | `ReactNode` | required |

### ConnectorOfferCard

File: [`ConnectorOfferCard.tsx`](../../../packages/ui/unified-chat/src/components/ConnectorOfferCard.tsx). Imported by 1 file of the web app. Tested in `__tests__/ConnectorOfferCard.test.tsx`.

Used in: `features/chat/components/messages/cards/ConnectorOfferBlock.tsx`.

Shown on: 26 pages (1 account, 25 chat).

Built from: the hook `useUiTranslation`.

| Prop | Type | Default |
| --- | --- | --- |
| `rows` | `readonly ConnectorOfferRow[]` | required |
| `onConnect` | `(connectorId: string) => void` | required |
| `onUpgrade` | `(connectorId: string) => void` | required |
| `onDismiss` | `() => void` | required |
| `className` | `string` |  |

### ContextUsageMeter

File: [`ContextUsageMeter.tsx`](../../../packages/ui/unified-chat/src/components/ContextUsageMeter.tsx). Imported by 0 files of the web app and 1 file elsewhere. Tested in `__tests__/ContextUsageMeter.test.tsx`.

Used in: `packages/ui/unified-chat/src/components/ChatInput.tsx`.

Shown on: no page of the web app.

Built from: the hooks `useChatStore`, `usePlanUsage`, `useUiTranslation`.

| Prop | Type | Default |
| --- | --- | --- |
| `conversationId` | `string` | required |
| `fetchInitialUsage` | `(conversationId: string) => Promise<ContextUsage \| null>` |  |

### ContextWindowFullCard

The notice card above the composer when a chat is full or close to it: what happened, then a new chat with a summary of this one, a blank new chat and, when a larger plan exists, Upgrade to continue here.

File: [`ContextWindowFullCard.tsx`](../../../packages/ui/unified-chat/src/components/ContextWindowFullCard.tsx). Imported by 1 file of the web app. Tested in `__tests__/ContextWindowFullCard.test.tsx`.

Used in: `features/chat/components/ContextWindowFullNotice.tsx`.

Shown on: 25 chat pages, such as `/chat`, `/chat/[sessionId]`.

Built from: `NoticeCard`.

| Prop | Type | Default |
| --- | --- | --- |
| `state` | `ContextWindowFullState` | required |
| `pending` | `boolean` | `false` |
| `failed` | `boolean` | `false` |
| `onNewChat` | `() => void` | required |
| `onContinueWithSummary` | `() => void` |  |
| `onUpgrade` | `() => void` |  |
| `onDismiss` | `() => void` |  |
| `className` | `string` |  |

### ContinuedFromHeader

The top of a chat that continues a full one: "Continued from \<title\>" linking back, or "Continued from an earlier chat" when the original was deleted, and the summary the new chat carries, readable under Summary.

File: [`ContinuedFromHeader.tsx`](../../../packages/ui/unified-chat/src/components/ContinuedFromHeader.tsx). Imported by 1 file of the web app. Tested in `__tests__/ContextWindowFullCard.test.tsx`.

Used in: `features/chat/pages/WebChatPage.tsx`.

Shown on: 25 chat pages, such as `/chat`, `/chat/[sessionId]`.

| Prop | Type | Default |
| --- | --- | --- |
| `continuedFrom` | `{ conversationId: string \| null; title: string \| null } \| null \| undefined` | required |
| `summary` | `string \| null` |  |
| `hrefFor` | `(conversationId: string) => string` | required |
| `renderLink` | `(props: ContinuedFromLinkProps) => ReactNode` | `PlainLink` |
| `className` | `string` |  |

### ConversationHeader

File: [`ConversationHeader.tsx`](../../../packages/ui/unified-chat/src/components/ConversationHeader.tsx). Imported by 0 files of the web app and 1 file elsewhere. Tested in `__tests__/ConversationHeader.agent.test.tsx`, `__tests__/ConversationHeader.artifactCount.test.tsx`, `__tests__/ConversationHeader.test.tsx`.

Used in: `packages/ui/unified-chat/src/components/ChatInterface.tsx`.

Shown on: no page of the web app.

Built from: `AgentHeaderControls`, `ConversationTitle`, `HeaderAction`; the hooks `useChatStore`, `useUiTranslation`.

| Prop | Type | Default |
| --- | --- | --- |
| `agent` | `ConversationHeaderAgent` |  |
| `onRename` | `(conversationId: string, title: string) => void \| Promise<void>` |  |
| `temporaryChat` | `TemporaryChatControl` |  |
| `onShare` | `(conversationId: string) => void \| Promise<void>` |  |
| `onToggleArtifacts` | `() => void` |  |
| `artifactsOpen` | `boolean` | `false` |
| `artifactCount` | `number` | `0` |
| `onToggleStats` | `() => void` |  |
| `statsOpen` | `boolean` | `false` |

### ConversationStatsPanel

File: [`ConversationStatsPanel.tsx`](../../../packages/ui/unified-chat/src/components/ConversationStatsPanel.tsx). Imported by 0 files of the web app and 1 file elsewhere. Tested in `__tests__/ConversationStatsPanel.i18nCatalogue.test.tsx`, `__tests__/ConversationStatsPanel.test.tsx`.

Used in: `packages/ui/unified-chat/src/components/ChatInterface.tsx`.

Shown on: no page of the web app.

Built from: the hook `useUiTranslation`.

| Prop | Type | Default |
| --- | --- | --- |
| `messages` | `readonly ChatMessage[]` | required |

### Disclaimer

File: [`Disclaimer.tsx`](../../../packages/ui/unified-chat/src/components/Disclaimer.tsx). Imported by 0 files of the web app and 1 file elsewhere. No test imports it.

Used in: `packages/ui/unified-chat/src/components/ChatInterface.tsx`.

Shown on: no page of the web app.

| Prop | Type | Default |
| --- | --- | --- |
| `variant` | `'default' \| 'citations' \| 'code'` | `'default'` |

### DownloadCard

File: [`DownloadCard.tsx`](../../../packages/ui/unified-chat/src/components/DownloadCard.tsx). Imported by 0 files of the web app and 1 file elsewhere. Tested in `__tests__/ArtifactDownloadSinks.csvInjection.test.tsx`, `__tests__/MediaActionHonesty.test.tsx`.

Used in: `packages/ui/unified-chat/src/components/MessageBubble.tsx`.

Shown on: 30 pages (3 account, 25 chat, 2 public).

Built from: `ArtifactIcon`, `Button`.

| Prop | Type | Default |
| --- | --- | --- |
| `artifact` | `Artifact` | required |
| `onClick` | `() => void` |  |
| `onDownload` | `() => void` |  |

### EmptyState

File: [`EmptyState.tsx`](../../../packages/ui/unified-chat/src/components/EmptyState.tsx). Imported by 0 files of the web app and 1 file elsewhere. Tested in `__tests__/ChatUxShell.test.tsx`.

Used in: `packages/ui/unified-chat/src/components/ChatInterface.tsx`.

Shown on: no page of the web app.

Built from: the hooks `useTierStore`, `useUIStore`.

Described in: [components.md](../../../docs/architecture/web-frontend/components.md).

| Prop | Type | Default |
| --- | --- | --- |
| `headline` | `string` |  |
| `planBadgeLabel` | `string` |  |
| `planBadgeActionLabel` | `string` |  |
| `planBadgeActionAriaLabel` | `string` |  |
| `planBadgeActionTab` | `string` | `'billing'` |
| `onPlanBadgeAction` | `() => void` |  |
| `showPlanBadgeNoun` | `boolean` | `true` |

### FaviconImage

A site's icon on a light plate, so a dark glyph (the New York Times mark is near-black on transparent) stays visible in the dark theme.

File: [`FaviconImage.tsx`](../../../packages/ui/unified-chat/src/components/FaviconImage.tsx). Imported by 1 file of the web app and 4 files elsewhere. Tested in `__tests__/FaviconImage.test.tsx`.

Used in: `features/chat/components/research/ResearchPanel.tsx`, `packages/ui/unified-chat/src/components/CitationPill.tsx`, `packages/ui/unified-chat/src/components/SourceFaviconStack.tsx`, `packages/ui/unified-chat/src/components/WebSearchCard.tsx` and 1 more.

Shown on: 104 pages (68 account, 29 chat, 7 public).

| Prop | Type | Default |
| --- | --- | --- |
| `src` | `string \| undefined` | required |
| `className` | `string` | required |
| `fallbackClassName` | `string` | required |
| `size` | `number` |  |

### FollowUpQueue

File: [`FollowUpQueue.tsx`](../../../packages/ui/unified-chat/src/components/FollowUpQueue.tsx). Imported by 0 files of the web app and 1 file elsewhere. Tested in `__tests__/FollowUpQueue.redirect.test.tsx`, `__tests__/FollowUpQueue.test.tsx`.

Used in: `packages/ui/unified-chat/src/components/ChatInterface.tsx`.

Shown on: no page of the web app.

Built from: the hooks `useFollowUpStore`, `useUiTranslation`.

| Prop | Type | Default |
| --- | --- | --- |
| `conversationId` | `string \| null` | required |
| `isStreaming` | `boolean` | required |
| `onEdit` | `(id: string, content: string) => void` | required |
| `onRemove` | `(id: string) => void` | required |
| `onSendNow` | `(id: string) => void` | required |
| `redirect` | `AgentRedirect` |  |
| `className` | `string` |  |

### GeneratedFileCard

File: [`GeneratedFileCard.tsx`](../../../packages/ui/unified-chat/src/components/GeneratedFileCard.tsx). Imported by 1 file of the web app and 1 file elsewhere. Tested in `__tests__/GeneratedFileCard.test.tsx`, `__tests__/GeneratedFileCard.video.test.tsx`.

Used in: `features/chat/components/artifacts/ArtifactPreview.tsx`, `packages/ui/unified-chat/src/components/MessageGeneratedFiles.tsx`.

Shown on: 30 pages (3 account, 25 chat, 2 public).

Built from: `Button`, `StatusBadge`, `VideoMarker`.

Described in: [components.md](../../../docs/architecture/web-frontend/components.md).

| Prop | Type | Default |
| --- | --- | --- |
| `presentation` | `GeneratedFilePresentation` | required |
| `onDownload` | `() => void` |  |
| `onShare` | `() => void` |  |
| `onOpenSourceSession` | `() => void` |  |
| `onPreview` | `() => void` |  |
| `onPreviewError` | `() => void` |  |
| `className` | `string` |  |

### InlineToolCall

File: [`InlineToolCall.tsx`](../../../packages/ui/unified-chat/src/components/InlineToolCall.tsx). Imported by 1 file of the web app and 1 file elsewhere. Tested in `__tests__/InlineToolCall.test.tsx`.

Used in: `app/dev/inline-toolcall-demo/page.tsx`, `packages/ui/unified-chat/src/components/ToolCallCard.tsx`.

Shown on: 102 pages (67 account, 28 chat, 7 public).

Built from: `BadgeIcon`, `MarkSlot`, `StatusIndicator`.

| Prop | Type | Default |
| --- | --- | --- |
| `id` | `string` | required |
| `label` | `string` | required |
| `labelObject` | `string` |  |
| `labelStatesFailure` | `boolean` | `false` |
| `argSummary` | `string` |  |
| `status` | `InlineToolCallStatus` | required |
| `statusLabel` | `string` |  |
| `kind` | `InlineToolKind` | `'auto'` |
| `body` | `ReactNode` |  |
| `errorMessage` | `string` |  |
| `open` | `boolean` |  |
| `onOpenChange` | `(open: boolean) => void` |  |
| `defaultOpen` | `boolean` | `false` |
| `className` | `string` |  |
| `iconOverride` | `ComponentType<LucideProps>` |  |
| `iconStyle` | `InlineToolIconStyle` | `'lucide'` |
| `iconLetter` | `string` |  |
| `mark` | `ReactNode` |  |
| `errorReason` | `string` |  |
| `resultLabel` | `string` | `'Result'` |
| `completionLabel` | `string` |  |
| `trailingAction` | `ReactNode` |  |

### InlineToolCallGroup

File: [`InlineToolCallGroup.tsx`](../../../packages/ui/unified-chat/src/components/InlineToolCallGroup.tsx). Imported by 1 file of the web app. Tested in `__tests__/InlineToolCallGroup.test.tsx`.

Used in: `app/dev/inline-toolcall-demo/page.tsx`.

Shown on: `/dev/inline-toolcall-demo`.

| Prop | Type | Default |
| --- | --- | --- |
| `integrationName` | `string` | required |
| `summary` | `string` | required |
| `defaultOpen` | `boolean` | `true` |
| `children` | `ReactNode` | required |
| `className` | `string` |  |

### InterruptedTurnNotice

File: [`InterruptedTurnNotice.tsx`](../../../packages/ui/unified-chat/src/components/InterruptedTurnNotice.tsx). Imported by 0 files of the web app and 1 file elsewhere. No test imports it.

Used in: `packages/ui/unified-chat/src/components/ChatInterface.tsx`.

Shown on: no page of the web app.

Built from: the hook `useUiTranslation`.

| Prop | Type | Default |
| --- | --- | --- |
| `turn` | `InterruptedTurn` | required |
| `disabled` | `boolean` | `false` |
| `onRetry` | `(turn: InterruptedTurn) => void` | required |
| `onDismiss` | `(turn: InterruptedTurn) => void` | required |
| `className` | `string` |  |

### LocalByokHandoffDialog

File: [`LocalByokHandoffDialog.tsx`](../../../packages/ui/unified-chat/src/components/LocalByokHandoffDialog.tsx). Imported by 1 file of the web app and 2 files elsewhere. Tested in `__tests__/LocalByokHandoffDialog.test.tsx`.

Used in: `features/chat/pages/WebChatPage.tsx`, `apps/desktop/src/features/byok/ByokConversationDialog.tsx`, `apps/desktop/src/features/context-handoff/CloudFolderAttachSheet.tsx`.

Shown on: 25 chat pages, such as `/chat`, `/chat/[sessionId]`.

Built from: `Badge`, `Button`, `Checkbox`, `Dialog`, `DialogContent`, `DialogDescription`, `DialogFooter`, `DialogHeader` and 1 more.

| Prop | Type | Default |
| --- | --- | --- |
| `open` | `boolean` | required |
| `onOpenChange` | `(open: boolean) => void` | required |
| `preview` | `LocalToByokHandoffPreview \| null` | required |
| `isBuilding` | `boolean` | required |
| `isConfirming` | `boolean` | `false` |
| `error` | `string \| null` | `null` |
| `notice` | `string \| null` | `null` |
| `unscannedContextCount` | `number` | `0` |
| `onConfirm` | `() => void \| Promise<void>` | required |
| `candidates` | `HandoffContextCandidate[]` |  |
| `selectedContextIds` | `string[]` | `[]` |
| `onToggleContext` | `(contextId: string) => void` |  |
| `confirmLabel` | `string` |  |
| `confirmingLabel` | `string` |  |
| `targetProviderLabel` | `string` |  |
| `target` | `HandoffTarget` | `'byok'` |

### MemoryEditor

File: [`MemoryEditor.tsx`](../../../packages/ui/unified-chat/src/components/MemoryEditor.tsx). Imported by 1 file of the web app and 1 file elsewhere. Tested in `__tests__/MemoryEditor.content.test.tsx`, `__tests__/MemoryEditor.error.test.tsx`, `__tests__/MemoryEditor.pin.test.tsx`, `__tests__/MemoryEditor.search.test.tsx`, `__tests__/MemoryEditor.updated.test.tsx`.

Used in: `features/settings/sections/MemorySection.tsx`, `apps/desktop/src/features/settings/tabs/Memory.tsx`.

Shown on: 98 pages (66 account, 27 chat, 5 public).

Built from: `LegacyMemoryEditor`, `MemoryEditorContent`.

| Prop | Type | Default |
| --- | --- | --- |
| `title` | `string \| null` |  |
| `description` | `string` |  |
| `hideClearAll` | `boolean` |  |
| `className` | `string` |  |
| `adapter` | `MemoryEditorDataAdapter` |  |
| `conversationHref` | `(conversationId: string) => string` |  |
| `errorAction` | `(message: string) => ReactNode` |  |

### MarkdownLite

File: [`MessageBubble.tsx`](../../../packages/ui/unified-chat/src/components/MessageBubble.tsx). Imported by 0 files of the web app and 1 file elsewhere. No test imports it.

Used in: `packages/ui/unified-chat/src/components/artifact-components/PresentationArtifact.tsx`.

Shown on: 30 pages (3 account, 25 chat, 2 public).

| Prop | Type | Default |
| --- | --- | --- |
| `content` | `string` | required |
| `className` | `string` |  |

### MessageBubble

File: [`MessageBubble.tsx`](../../../packages/ui/unified-chat/src/components/MessageBubble.tsx). Imported by 0 files of the web app and 1 file elsewhere. Tested in `__tests__/MessageBubble.actionSlots.test.tsx`, `__tests__/MessageBubble.artifactProjection.test.tsx`, `__tests__/MessageBubble.codeExecution.test.tsx`, `__tests__/MessageBubble.edit.test.tsx`, `__tests__/MessageBubble.failure.test.tsx`, `__tests__/MessageBubble.i18nCatalogue.test.tsx`, `__tests__/MessageBubble.test.tsx`, `__tests__/MessageBubble.turnCitations.test.tsx`.

Used in: `packages/ui/unified-chat/src/components/MessageList.tsx`.

Shown on: no page of the web app.

Built from: `ActionBar`, `AgentActivityTimeline`, `Button`, `CitationPill`, `CodeExecutionOutput`, `DownloadCard`, `GeneratedFileLinksContext`, `LegacyWebSearchCard` and 12 more; the hooks `useHostBridge`, `useUiTranslation`.

Described in: [components.md](../../../docs/architecture/web-frontend/components.md), [implementation.md](../../../docs/architecture/web-frontend/implementation.md), [pages-chat.md](../../../docs/architecture/web-frontend/pages-chat.md).

| Prop | Type | Default |
| --- | --- | --- |
| `message` | `ChatMessage` | required |
| `isLast` | `boolean` |  |
| `onRetry` | `(messageId: string) => void` |  |
| `onArtifactClick` | `(artifact: Artifact) => void` |  |
| `onToolApprove` | `(messageId: string, toolCallId: string) => void` |  |
| `onToolReject` | `(messageId: string, toolCallId: string) => void` |  |
| `approvalTurnExpired` | `boolean` |  |
| `onResendApproval` | `(messageId: string) => void` |  |
| `artifactProjection` | `MessageArtifactProjection \| null` |  |
| `onEdit` | `(messageId: string, newContent: string) => boolean \| void` |  |
| `onFollowUp` | `(text: string) => void` |  |
| `actionSlots` | `MessageActionSlots` |  |

### StreamingThinkingStatus

File: [`MessageBubble.tsx`](../../../packages/ui/unified-chat/src/components/MessageBubble.tsx). Imported by 0 files of the web app and 1 file elsewhere. No test imports it.

Used in: `packages/ui/unified-chat/src/components/MessageList.tsx`.

Shown on: 30 pages (3 account, 25 chat, 2 public).

Built from: the hook `useUiTranslation`.

No props.

### MessageGeneratedFiles

File: [`MessageGeneratedFiles.tsx`](../../../packages/ui/unified-chat/src/components/MessageGeneratedFiles.tsx). Imported by 0 files of the web app and 1 file elsewhere. Tested in `__tests__/MessageGeneratedFiles.privacy.test.tsx`, `__tests__/MessageGeneratedFiles.test.tsx`.

Used in: `packages/ui/unified-chat/src/components/MessageBubble.tsx`.

Shown on: 30 pages (3 account, 25 chat, 2 public).

Built from: `AgiMark`, `Button`, `Dialog`, `DialogContent`, `DialogDescription`, `DialogFooter`, `DialogHeader`, `DialogTitle` and 1 more; the hook `useHostBridge`.

| Prop | Type | Default |
| --- | --- | --- |
| `message` | `MessageGeneratedFilesMessage` | required |

### MessageLimitCard

File: [`MessageLimitCard.tsx`](../../../packages/ui/unified-chat/src/components/MessageLimitCard.tsx). Imported by 0 files of the web app and 1 file elsewhere. No test imports it.

Used in: `packages/ui/unified-chat/src/components/MessageBubble.tsx`.

Shown on: 30 pages (3 account, 25 chat, 2 public).

| Prop | Type | Default |
| --- | --- | --- |
| `block` | `MessagePaywallBlock` | required |
| `onRetry` | `() => void` |  |
| `onUpgrade` | `() => void` |  |
| `className` | `string` |  |

### MessageList

File: [`MessageList.tsx`](../../../packages/ui/unified-chat/src/components/MessageList.tsx). Imported by 0 files of the web app and 1 file elsewhere. Tested in `__tests__/MessageList.compaction.test.tsx`, `__tests__/MessageList.continue.test.tsx`, `__tests__/MessageList.layout.test.tsx`, `__tests__/MessageList.pinModel.test.tsx`, `__tests__/MessageList.regenerate.test.tsx`, `__tests__/MessageList.researchStatus.test.tsx`, `__tests__/MessageList.streamError.test.tsx`, `__tests__/MessageList.streaming.test.tsx`, `__tests__/MessageList.toolApproval.test.tsx`.

Used in: `packages/ui/unified-chat/src/components/ChatInterface.tsx`.

Shown on: no page of the web app.

Built from: `CompactionMarker`, `MessageBubble`, `ProvenanceFooter`, `ResearchStatusChip`, `StreamingThinkingStatus`; the hooks `useChatStore`, `useModelStore`, `useUiTranslation`.

Described in: [components.md](../../../docs/architecture/web-frontend/components.md).

| Prop | Type | Default |
| --- | --- | --- |
| `conversationId` | `string` | required |
| `onArtifactClick` | `(artifact: Artifact) => void` |  |
| `artifactProjections` | `ReadonlyMap<string, MessageArtifactProjection> \| null` |  |
| `showProvenanceFooter` | `boolean` | `true` |
| `showModelName` | `boolean` | `false` |
| `onContinueGeneration` | `(assistantMessageId: string) => void` |  |
| `onRegenerateMessage` | `(assistantMessageId: string) => void` |  |
| `onToolApprove` | `(messageId: string, toolCallId: string) => void` |  |
| `onToolReject` | `(messageId: string, toolCallId: string) => void` |  |
| `approvalTurnExpired` | `boolean` |  |
| `onEditMessage` | `(messageId: string, newContent: string) => boolean \| void` |  |
| `onFollowUp` | `(text: string) => void` |  |
| `messageActions` | `MessageActionSlots` |  |

### ModelSelector

File: [`ModelSelector.tsx`](../../../packages/ui/unified-chat/src/components/ModelSelector.tsx). Imported by 0 files of the web app and 1 file elsewhere. Tested in `__tests__/ModelSelector.description.test.tsx`, `__tests__/ModelSelector.executionMode.test.tsx`, `__tests__/ModelSelector.i18nCatalogue.test.tsx`.

Used in: `packages/ui/unified-chat/src/components/ChatInput.tsx`.

Shown on: no page of the web app.

Built from: `BestAutoRow`, `NewModelBadge`, `ProviderLogo`, `ThinkingToggle`, `TierBadge`, `TopPlanBadge`; the hooks `useChatStore`, `useHostBridge`, `useModel`, `useModelStore`, `useTierStore`, `useUiTranslation`; the package `@radix-ui/react-popover`.

Described in: [components.md](../../../docs/architecture/web-frontend/components.md).

| Prop | Type | Default |
| --- | --- | --- |
| `onSettingsClick` | `() => void` |  |
| `className` | `string` |  |
| `allowFallbackModels` | `boolean` | `true` |
| `effort` | `Effort \| null` |  |
| `onEffortChange` | `(effort: Effort \| null) => void` |  |
| `onProviderSwitchUpgradeRequired` | `(info: { attemptedProvider: string; currentProvider: string; attemptedModelId: string; }) => void` |  |
| `disabled` | `boolean` | `false` |

### ProjectCard

File: [`ProjectCard.tsx`](../../../packages/ui/unified-chat/src/components/ProjectCard.tsx). Imported by 0 files of the web app and 1 file elsewhere. Tested in `__tests__/ProjectCard.test.tsx`.

Used in: `packages/ui/unified-chat/src/components/ProjectGallery.tsx`.

Shown on: `/chat/projects`.

Built from: `DropdownMenu`, `DropdownMenuContent`, `DropdownMenuItem`, `DropdownMenuTrigger`, `ProjectCardIcon`; the hooks `useConfirmAction`, `useProjectStore`, `useUiTranslation`.

| Prop | Type | Default |
| --- | --- | --- |
| `project` | `Project` | required |
| `active` | `boolean` | `false` |
| `onSelect` | `(project: Project) => void` |  |
| `href` | `string` |  |
| `onShare` | `(project: Project) => void` |  |
| `onEdit` | `(project: Project) => void` |  |
| `onArchive` | `(project: Project) => void` |  |
| `onUnarchive` | `(project: Project) => void` |  |
| `onDelete` | `(project: Project) => void` |  |
| `onStarChange` | `(projectId: string, starred: boolean) => void` |  |
| `formatRelativeDate` | `(iso: string) => string` | `defaultFormatRelativeDate` |
| `className` | `string` |  |

### ProjectGallery

File: [`ProjectGallery.tsx`](../../../packages/ui/unified-chat/src/components/ProjectGallery.tsx). Imported by 1 file of the web app. Tested in `__tests__/ProjectGallery.test.tsx`.

Used in: `app/chat/projects/page.tsx`.

Shown on: `/chat/projects`.

Built from: `Button`, `EmptyState`, `ProjectCard`, `SearchInput`; the hooks `useProjectCardFocus`, `useProjectStore`.

Described in: [pages-account-work.md](../../../docs/architecture/web-frontend/pages-account-work.md).

| Prop | Type | Default |
| --- | --- | --- |
| `projects` | `Project[]` | required |
| `archived` | `boolean` | `false` |
| `onSelect` | `(project: Project) => void` |  |
| `projectHref` | `(project: Project) => string` |  |
| `onNewProject` | `() => void` | required |
| `onShareProject` | `(project: Project) => void` |  |
| `onEditProject` | `(project: Project) => void` |  |
| `onArchiveProject` | `(project: Project) => void` |  |
| `onUnarchiveProject` | `(project: Project) => void` |  |
| `onDeleteProject` | `(project: Project) => void` |  |
| `onStarProject` | `(projectId: string, starred: boolean) => void` |  |
| `moreAvailable` | `boolean` | `false` |
| `autoFocusSearch` | `boolean` | `true` |
| `className` | `string` |  |

### ProjectHeader

File: [`ProjectHeader.tsx`](../../../packages/ui/unified-chat/src/components/ProjectHeader.tsx). Imported by 1 file of the web app. Tested in `__tests__/ProjectHeader.test.tsx`.

Used in: `app/chat/projects/[id]/page.tsx`.

Shown on: `/chat/projects/[id]`.

Built from: `IconCircle`, `MetaRow`, `PrivacyChip`, `ProviderChip`, `SurfaceChips`.

| Prop | Type | Default |
| --- | --- | --- |
| `presentation` | `ProjectHeaderPresentation` | required |
| `className` | `string` |  |
| `compact` | `boolean` | `false` |

### ProvenanceFooter

File: [`ProvenanceFooter.tsx`](../../../packages/ui/unified-chat/src/components/ProvenanceFooter.tsx). Imported by 0 files of the web app and 1 file elsewhere. Tested in `__tests__/ProvenanceFooter.test.tsx`.

Used in: `packages/ui/unified-chat/src/components/MessageList.tsx`.

Shown on: no page of the web app.

Built from: the hook `useUiTranslation`.

| Prop | Type | Default |
| --- | --- | --- |
| `message` | `Pick<ChatMessage, 'model' \| 'provider' \| 'toolCalls' \| 'citations' \| 'createdAt' \| 'routing' \| 'metadata'>` | required |
| `conversationModelId` | `string \| null` |  |
| `onPinModel` | `(routing: MessageRouting) => void` |  |
| `showModelName` | `boolean` | `false` |

### ResearchStatusChip

File: [`ResearchStatusChip.tsx`](../../../packages/ui/unified-chat/src/components/ResearchStatusChip.tsx). Imported by 0 files of the web app and 1 file elsewhere. No test imports it.

Used in: `packages/ui/unified-chat/src/components/MessageList.tsx`.

Shown on: no page of the web app.

Built from: the hook `useUiTranslation`.

| Prop | Type | Default |
| --- | --- | --- |
| `status` | `MessageResearchStatus` | required |

### RewindTimeline

File: [`RewindTimeline.tsx`](../../../packages/ui/unified-chat/src/components/RewindTimeline.tsx). Imported by 0 files of the web app and 1 file elsewhere. Tested in `__tests__/CheckpointComponents.test.tsx`.

Used in: `packages/ui/unified-chat/src/components/ChatInterface.tsx`.

Shown on: no page of the web app.

Built from: `AgiMark`; the hooks `useCheckpointStore`, `useUiTranslation`.

| Prop | Type | Default |
| --- | --- | --- |
| `fetchCheckpoints` | `() => Promise<CodingCheckpoint[]>` | required |
| `rewindCheckpoint` | `(checkpointId: string) => Promise<void>` | required |
| `onToolEvent` | `(listener: (payload: { type: string }) => void) => () => void` |  |
| `conversationId` | `string` |  |

### RewindTimelineContainer

File: [`RewindTimeline.tsx`](../../../packages/ui/unified-chat/src/components/RewindTimeline.tsx). Imported by no other file. No test imports it.

Built from: `RewindTimeline`.

| Prop | Type | Default |
| --- | --- | --- |
| `conversationId` | `string` | required |
| `fetchCheckpoints` | `() => Promise<CodingCheckpoint[]>` | required |
| `rewindCheckpoint` | `(checkpointId: string) => Promise<void>` | required |
| `onToolEvent` | `(listener: (payload: { type: string }) => void) => () => void` |  |

### ScrollEdgeCues

File: [`ScrollEdgeCue.tsx`](../../../packages/ui/unified-chat/src/components/ScrollEdgeCue.tsx). Imported by 0 files of the web app and 4 files elsewhere. Tested in `__tests__/ScrollEdgeCue.test.tsx`.

Used in: `packages/ui/unified-chat/src/components/artifact-components/SpreadsheetArtifact.tsx`, `packages/ui/unified-chat/src/components/markdown/CodeBlock.tsx`, `packages/ui/unified-chat/src/components/markdown/MarkdownContent.tsx`, `packages/ui/unified-chat/src/components/markdown/MarkdownTable.tsx`.

Shown on: 103 pages (67 account, 29 chat, 7 public).

| Prop | Type | Default |
| --- | --- | --- |
| `edges` | `ScrollEdges` | required |

### SendButton

File: [`SendButton.tsx`](../../../packages/ui/unified-chat/src/components/SendButton.tsx). Imported by 0 files of the web app and 1 file elsewhere. Tested in `__tests__/SendButton.i18nCatalogue.test.tsx`.

Used in: `packages/ui/unified-chat/src/components/ChatInput.tsx`.

Shown on: no page of the web app.

Built from: `AgiMark`; the hook `useUiTranslation`.

Described in: [components.md](../../../docs/architecture/web-frontend/components.md), [design-system.md](../../../docs/architecture/web-frontend/design-system.md), [responsive-and-accessibility.md](../../../docs/architecture/web-frontend/responsive-and-accessibility.md).

| Prop | Type | Default |
| --- | --- | --- |
| `mode` | `SendButtonMode` | required |
| `isSending` | `boolean` | `false` |
| `hasContent` | `boolean` | `false` |
| `disabled` | `boolean` | `false` |
| `onClick` | `() => void` | required |
| `className` | `string` |  |
| `sendShortcutLabel` | `string` | `'Enter'` |

### SendPreview

File: [`SendPreview.tsx`](../../../packages/ui/unified-chat/src/components/SendPreview.tsx). Imported by no other file. Tested in `__tests__/SendPreview.test.tsx`.

Built from: `DestinationIcon`, `DetailRow`.

| Prop | Type | Default |
| --- | --- | --- |
| `presentation` | `SendPreviewPresentation` | required |
| `defaultExpanded` | `boolean` | `false` |
| `variant` | `'card' \| 'compact'` | `'card'` |
| `className` | `string` |  |

### SettingsModal

File: [`SettingsModal.tsx`](../../../packages/ui/unified-chat/src/components/SettingsModal.tsx). Imported by 0 files of the web app and 1 file elsewhere. No test imports it.

Used in: `packages/ui/unified-chat/src/components/ChatInterface.tsx`.

Shown on: no page of the web app.

Built from: the hook `useUIStore`.

Described in: [components.md](../../../docs/architecture/web-frontend/components.md), [design-system.md](../../../docs/architecture/web-frontend/design-system.md), [pages-account-settings.md](../../../docs/architecture/web-frontend/pages-account-settings.md).

No props.

### SkillMentionPicker

File: [`SkillMentionPicker.tsx`](../../../packages/ui/unified-chat/src/components/SkillMentionPicker.tsx). Imported by 0 files of the web app and 1 file elsewhere. Tested in `__tests__/ChatInput.imeComposition.test.tsx`, `__tests__/ChatUxShell.test.tsx`.

Used in: `packages/ui/unified-chat/src/components/ChatInput.tsx`.

Shown on: no page of the web app.

| Prop | Type | Default |
| --- | --- | --- |
| `query` | `string` | required |
| `skills` | `MentionSkill[]` | required |
| `onSelect` | `(skill: MentionSkill) => void` | required |
| `onClose` | `() => void` | required |

### SlashCommandList

File: [`SlashCommandMenu.tsx`](../../../packages/ui/unified-chat/src/components/SlashCommandMenu.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/chat/components/Composer/SlashCommandMenu.tsx`.

Shown on: 27 pages (2 account, 25 chat).

| Prop | Type | Default |
| --- | --- | --- |
| `suggestions` | `CommandSuggestion[]` | required |
| `selectedIndex` | `number` | required |
| `onSelect` | `(suggestion: CommandSuggestion) => void` | required |
| `onHover` | `(index: number) => void` | required |

### SlashCommandMenu

File: [`SlashCommandMenu.tsx`](../../../packages/ui/unified-chat/src/components/SlashCommandMenu.tsx). Imported by 1 file of the web app and 1 file elsewhere. Tested in `__tests__/ChatUxShell.test.tsx`.

Used in: `features/code/components/CodeComposer.tsx`, `packages/ui/unified-chat/src/components/ChatInput.tsx`.

Shown on: `/code`, `/code/[sessionId]`.

Built from: `SlashCommandList`; the package `framer-motion`.

Described in: [components.md](../../../docs/architecture/web-frontend/components.md).

| Prop | Type | Default |
| --- | --- | --- |
| `show` | `boolean` | required |
| `suggestions` | `CommandSuggestion[]` | required |
| `selectedIndex` | `number` | required |
| `onSelect` | `(suggestion: CommandSuggestion) => void` | required |
| `onHover` | `(index: number) => void` | required |

### SourceFaviconStack

The sites a step read, as a row of overlapping favicons, the way ChatGPT and Claude mark a search step.

File: [`SourceFaviconStack.tsx`](../../../packages/ui/unified-chat/src/components/SourceFaviconStack.tsx). Imported by 0 files of the web app and 1 file elsewhere. Tested in `__tests__/FaviconImage.test.tsx`.

Used in: `packages/ui/unified-chat/src/components/AgentActivityTimeline.tsx`.

Shown on: 101 pages (66 account, 28 chat, 7 public).

Built from: `SiteFavicon`.

Described in: [components.md](../../../docs/architecture/web-frontend/components.md).

| Prop | Type | Default |
| --- | --- | --- |
| `sources` | `readonly { url: string }[]` | required |
| `max` | `number` | `DEFAULT_MAX` |
| `className` | `string` |  |

### SponsoredCard

One clearly labelled sponsored card, drawn from plain props.

File: [`SponsoredCard.tsx`](../../../packages/ui/unified-chat/src/components/SponsoredCard.tsx). Imported by 1 file of the web app. Tested in `__tests__/SponsoredCard.test.tsx`.

Used in: `features/ads/SponsoredSlot.tsx`.

Shown on: 26 pages (1 account, 25 chat).

Built from: the hook `useMenuKeyboard`.

| Prop | Type | Default |
| --- | --- | --- |
| `ad` | `SponsoredCardAd` | required |
| `view` | `SponsoredCardView` | `'default'` |
| `topic` | `string` |  |
| `onCta` | `() => void` |  |
| `onHide` | `() => void` | required |
| `onUndoHide` | `() => void` | required |
| `onOpenReport` | `() => void` | required |
| `onReport` | `(reason: SponsoredReportReason) => void` | required |
| `onOpenWhy` | `() => void` | required |
| `onCloseView` | `() => void` | required |
| `onAsk` | `() => void` | required |
| `onOpenControls` | `() => void` | required |
| `className` | `string` |  |

### TaskPhaseSection

File: [`TaskPhaseSection.tsx`](../../../packages/ui/unified-chat/src/components/TaskPhaseSection.tsx). Imported by 0 files of the web app and 1 file elsewhere. No test imports it.

Used in: `packages/ui/unified-chat/src/components/TaskPhaseTimeline.tsx`.

Shown on: no page of the web app.

Built from: `StatusIcon`, `ToolPill`.

| Prop | Type | Default |
| --- | --- | --- |
| `phase` | `TaskPhase` | required |
| `defaultExpanded` | `boolean` |  |

### TaskPhaseTimeline

File: [`TaskPhaseTimeline.tsx`](../../../packages/ui/unified-chat/src/components/TaskPhaseTimeline.tsx). Imported by 0 files of the web app and 1 file elsewhere. No test imports it.

Used in: `packages/ui/unified-chat/src/components/ToolTimeline.tsx`.

Shown on: no page of the web app.

Built from: `TaskPhaseSection`, `ToolCallCard`.

| Prop | Type | Default |
| --- | --- | --- |
| `entries` | `ToolLabelEntryWithPhase[]` | required |
| `isStreaming` | `boolean` |  |
| `className` | `string` |  |

### ThinkingBlock

File: [`ThinkingBlock.tsx`](../../../packages/ui/unified-chat/src/components/ThinkingBlock.tsx). Imported by 0 files of the web app and 1 file elsewhere. Tested in `__tests__/ThinkingBlock.reasoning.test.tsx`.

Used in: `packages/ui/unified-chat/src/components/MessageBubble.tsx`.

Shown on: 30 pages (3 account, 25 chat, 2 public).

Built from: `MarkdownContent`, `Timeline`.

Described in: [components.md](../../../docs/architecture/web-frontend/components.md), [responsive-and-accessibility.md](../../../docs/architecture/web-frontend/responsive-and-accessibility.md).

| Prop | Type | Default |
| --- | --- | --- |
| `block` | `ThinkingBlockType` | required |
| `compact` | `boolean` |  |

### ThinkingControl

File: [`ThinkingControl.tsx`](../../../packages/ui/unified-chat/src/components/ThinkingControl.tsx). Imported by 0 files of the web app and 1 file elsewhere. Tested in `__tests__/ThinkingControl.test.tsx`.

Used in: `packages/ui/unified-chat/src/components/ChatInput.tsx`.

Shown on: no page of the web app.

Built from: the hook `useModelStore`.

| Prop | Type | Default |
| --- | --- | --- |
| `modelId` | `string` | required |
| `disabled` | `boolean` |  |
| `className` | `string` |  |

### ToolCallCard

File: [`ToolCallCard.tsx`](../../../packages/ui/unified-chat/src/components/ToolCallCard.tsx). Imported by 1 file of the web app and 4 files elsewhere. Tested in `__tests__/ToolCallCard.failureReason.test.tsx`, `__tests__/ToolCallCard.fileDiff.test.tsx`.

Used in: `features/chat/components/ToolCallCard.tsx`, `packages/ui/unified-chat/src/components/AgentActivityTimeline.tsx`, `packages/ui/unified-chat/src/components/MessageBubble.tsx`, `packages/ui/unified-chat/src/components/TaskPhaseTimeline.tsx` and 1 more.

Shown on: 101 pages (66 account, 28 chat, 7 public).

Built from: `ApprovalAnswers`, `Button`, `FileDiffBlock`, `HighlightedCodeBlock`, `InlineToolCall`.

Described in: [components.md](../../../docs/architecture/web-frontend/components.md).

| Prop | Type | Default |
| --- | --- | --- |
| `id` | `string` | required |
| `name` | `string` | required |
| `nameObject` | `string` |  |
| `nameStatesFailure` | `boolean` |  |
| `status` | `ToolCallStatus` | required |
| `requiresApproval` | `boolean` | `false` |
| `riskLevel` | `'low' \| 'medium' \| 'high'` |  |
| `deviceStep` | `{ deviceName: string; onThisDevice: boolean; waitOver?: DeviceWaitOver }` |  |
| `args` | `Record<string, unknown>` |  |
| `commandText` | `string` |  |
| `showParameters` | `boolean` | `true` |
| `result` | `string` |  |
| `error` | `string` |  |
| `errorDetail` | `string` |  |
| `elapsedMs` | `number` |  |
| `startedAt` | `number` |  |
| `kind` | `InlineToolKind` |  |
| `iconLetter` | `string` |  |
| `mark` | `ReactNode` |  |
| `failureReason` | `string` |  |
| `onApprove` | `(id: string) => void` |  |
| `onApproveForChat` | `(id: string) => void` |  |
| `onReject` | `(id: string) => void` |  |
| `onCancel` | `(id: string) => void` |  |
| `expired` | `boolean` | `false` |
| `expiryToldOutside` | `boolean` | `false` |
| `onResend` | `(id: string) => void` |  |
| `showCopyAction` | `boolean` | `true` |
| `completionLabel` | `string` |  |
| `iconStyle` | `Exclude<InlineToolIconStyle, 'lucide'>` | `'badge'` |
| `toolName` | `string` |  |
| `footer` | `ReactNode` |  |
| `className` | `string` |  |

### ToolTimeline

File: [`ToolTimeline.tsx`](../../../packages/ui/unified-chat/src/components/ToolTimeline.tsx). Imported by no other file. No test imports it.

Built from: `TaskPhaseTimeline`, `ToolCallCard`; the hook `useUiTranslation`; the package `framer-motion`.

Described in: [components.md](../../../docs/architecture/web-frontend/components.md).

| Prop | Type | Default |
| --- | --- | --- |
| `entries` | `ToolLabelEntry[]` | required |
| `className` | `string` |  |
| `enablePhaseGrouping` | `boolean` | `false` |

### TurnNotices

Things the running turn needs the user to know, such as a tool plan mode refused.

File: [`TurnNotices.tsx`](../../../packages/ui/unified-chat/src/components/TurnNotices.tsx). Imported by 0 files of the web app and 1 file elsewhere. No test imports it.

Used in: `packages/ui/unified-chat/src/components/ChatInterface.tsx`.

Shown on: no page of the web app.

Built from: the hooks `useTurnNoticeStore`, `useUiTranslation`.

| Prop | Type | Default |
| --- | --- | --- |
| `conversationId` | `string \| null` | required |
| `className` | `string` |  |

### TurnTodoPanel

File: [`TurnTodoPanel.tsx`](../../../packages/ui/unified-chat/src/components/TurnTodoPanel.tsx). Imported by 0 files of the web app and 1 file elsewhere. Tested in `__tests__/TurnTodoPanel.test.tsx`.

Used in: `packages/ui/unified-chat/src/components/ChatInterface.tsx`.

Shown on: no page of the web app.

Built from: the hooks `useTurnTodoStore`, `useUiTranslation`.

| Prop | Type | Default |
| --- | --- | --- |
| `conversationId` | `string \| null` | required |
| `className` | `string` |  |

### UsageWarningBanner

File: [`UsageWarningBanner.tsx`](../../../packages/ui/unified-chat/src/components/UsageWarningBanner.tsx). Imported by 2 files of the web app and 1 file elsewhere. Tested in `__tests__/UsageWarningBanner.test.tsx`.

Used in: `features/chat/pages/WebChatPage.tsx`, `features/code/components/CodeUsageWarning.tsx`, `packages/ui/unified-chat/src/components/ChatInterface.tsx`.

Shown on: 27 pages (2 account, 25 chat).

Built from: `Button`, `ComposerNoticeBar`, `NoticeCard`; the hook `useBrowserActivity`.

Described in: [pages-chat-message-box.md](../../../docs/architecture/web-frontend/pages-chat-message-box.md).

| Prop | Type | Default |
| --- | --- | --- |
| `warning` | `ManagedUsageWarning \| null` | required |
| `onUpgrade` | `() => void` |  |
| `upgradeLabel` | `string` | `'See plans'` |
| `onDismiss` | `() => void` |  |
| `attached` | `boolean` | `false` |
| `className` | `string` |  |

### VoiceOrb

File: [`VoiceOrb.tsx`](../../../packages/ui/unified-chat/src/components/VoiceOrb.tsx). Imported by 1 file of the web app. Tested in `__tests__/VoiceOrb.test.tsx`.

Used in: `features/chat/components/Voice/VoiceOrb.tsx`.

Shown on: 25 chat pages, such as `/chat`, `/chat/[sessionId]`.

Built from: `VoiceOrbCanvas`.

| Prop | Type | Default |
| --- | --- | --- |
| `orbState` | `OrbState` | required |
| `label` | `string` | required |
| `focus` | `boolean` | required |
| `growIn` | `boolean` | required |
| `reducedMotion` | `boolean` | required |
| `onClick` | `() => void` | required |
| `className` | `string` |  |
| `canvasSize` | `number` | `DEFAULT_ORB_CANVAS_SIZE` |
| `sphereSize` | `number` | `DEFAULT_ORB_SPHERE_SIZE` |
| `showLabel` | `boolean` | `true` |
| `level` | `VoiceOrbLevelSource` |  |

### VoiceOrbCanvas

The orb's painting alone, with no interactive chrome.

File: [`VoiceOrb.tsx`](../../../packages/ui/unified-chat/src/components/VoiceOrb.tsx). Imported by 1 file of the web app and 1 file elsewhere. No test imports it.

Used in: `features/chat/components/Voice/VoiceOrb.tsx`, `packages/ui/unified-chat/src/components/ChatInput.tsx`.

Shown on: 25 chat pages, such as `/chat`, `/chat/[sessionId]`.

| Prop | Type | Default |
| --- | --- | --- |
| `orbState` | `OrbState` | required |
| `focus` | `boolean` | required |
| `growIn` | `boolean` | required |
| `reducedMotion` | `boolean` | required |
| `canvasSize` | `number` | `DEFAULT_ORB_CANVAS_SIZE` |
| `sphereSize` | `number` | `DEFAULT_ORB_SPHERE_SIZE` |
| `className` | `string` |  |
| `level` | `VoiceOrbLevelSource` |  |

### WebImageStrip

File: [`WebImageStrip.tsx`](../../../packages/ui/unified-chat/src/components/WebImageStrip.tsx). Imported by 2 files of the web app. Tested in `__tests__/WebImageStrip.test.tsx`.

Used in: `features/chat/components/messages/InteractiveCardBlock.tsx`, `features/chat/components/messages/MessageBubble.tsx`.

Shown on: 27 pages (1 account, 26 chat).

Built from: `Button`, `Dialog`, `DialogClose`, `DialogContent`, `DialogTitle`; the hook `useUiTranslation`.

| Prop | Type | Default |
| --- | --- | --- |
| `body` | `WebImagesCardBody` | required |
| `className` | `string` |  |

### LegacyWebSearchCard

File: [`WebSearchCard.tsx`](../../../packages/ui/unified-chat/src/components/WebSearchCard.tsx). Imported by 0 files of the web app and 1 file elsewhere. No test imports it.

Used in: `packages/ui/unified-chat/src/components/MessageBubble.tsx`.

Shown on: 30 pages (3 account, 25 chat, 2 public).

Built from: `WebSearchCard`.

| Prop | Type | Default |
| --- | --- | --- |
| `search` | `WebSearchResult` | required |
| `className` | `string` |  |

### WebSearchCard

File: [`WebSearchCard.tsx`](../../../packages/ui/unified-chat/src/components/WebSearchCard.tsx). Imported by 1 file of the web app. Tested in `__tests__/WebSearchCard.links.test.tsx`.

Used in: `app/dev/inline-toolcall-demo/page.tsx`.

Shown on: 31 pages (4 account, 25 chat, 2 public).

Built from: `FaviconImage`.

| Prop | Type | Default |
| --- | --- | --- |
| `query` | `string` | required |
| `resultCount` | `number` | required |
| `results` | `WebSearchResultItem[]` | required |
| `showMoreThreshold` | `number` | `4` |
| `defaultOpen` | `boolean` | `true` |
| `className` | `string` |  |

## `packages/ui/unified-chat/src/components/agents`

### AgentHeaderControls

File: [`AgentHeaderControls.tsx`](../../../packages/ui/unified-chat/src/components/agents/AgentHeaderControls.tsx). Imported by 2 files of the web app and 1 file elsewhere. Tested in `__tests__/AgentHeaderControls.test.tsx`.

Used in: `features/agents/components/AgentManagePanel.tsx`, `features/agents/components/AgentThreadHeader.tsx`, `packages/ui/unified-chat/src/components/ConversationHeader.tsx`.

Shown on: 25 chat pages, such as `/chat`, `/chat/[sessionId]`.

Built from: the hooks `useConfirmAction`, `useUiTranslation`.

| Prop | Type | Default |
| --- | --- | --- |
| `agentName` | `string` | required |
| `takeOverHref` | `string` |  |
| `onDelete` | `() => void \| Promise<void>` |  |
| `className` | `string` |  |

### AgentPanel

File: [`AgentPanel.tsx`](../../../packages/ui/unified-chat/src/components/agents/AgentPanel.tsx). Imported by 1 file of the web app. Tested in `__tests__/AgentPanel.test.tsx`, `__tests__/AgentPanel.unsafeHref.test.tsx`.

Used in: `features/agents/components/AgentThreadPanel.tsx`.

Shown on: 25 chat pages, such as `/chat`, `/chat/[sessionId]`.

Built from: `ActivityTab`, `MemoryTab`, `OutputsTab`, `UpcomingTab`; the hook `useUiTranslation`.

| Prop | Type | Default |
| --- | --- | --- |
| `agentName` | `string` | required |
| `activity` | `AgentPanelSection<CloudAgentRun>` | required |
| `upcoming` | `AgentPanelSection<ManagedCloudScheduleTask>` | required |
| `memory` | `AgentPanelMemoryProps` | required |
| `outputs` | `AgentPanelSection<AgentPanelOutput>` | required |
| `computer` | `ReactNode` |  |
| `runTitle` | `(run: CloudAgentRun) => string` |  |
| `onOpenRun` | `(run: CloudAgentRun) => void` |  |
| `tab` | `AgentPanelTab` |  |
| `onTabChange` | `(tab: AgentPanelTab) => void` |  |
| `className` | `string` |  |

### AgentStatusPill

File: [`AgentStatusPill.tsx`](../../../packages/ui/unified-chat/src/components/agents/AgentStatusPill.tsx). Imported by 2 files of the web app and 3 files elsewhere. Tested in `__tests__/AgentStatusPill.test.tsx`.

Used in: `features/agents/components/AgentThreadHeader.tsx`, `features/agents/components/AgentsPage.tsx`, `packages/ui/unified-chat/src/components/ConversationHeader.tsx`, `packages/ui/unified-chat/src/components/agents/AgentPanel.tsx` and 1 more.

Shown on: 26 pages (1 account, 25 chat).

| Prop | Type | Default |
| --- | --- | --- |
| `status` | `AgentStatus` | required |
| `text` | `string` |  |
| `className` | `string` |  |

### AgentThreadCard

File: [`AgentThreadCard.tsx`](../../../packages/ui/unified-chat/src/components/agents/AgentThreadCard.tsx). Imported by 1 file of the web app. Tested in `__tests__/AgentThreadCard.test.tsx`, `__tests__/AgentThreadCard.unsafeLink.test.tsx`.

Used in: `features/chat/components/messages/MessageBubble.tsx`.

Shown on: 26 pages (1 account, 25 chat).

Built from: `AgentStatusPill`; the hook `useUiTranslation`.

| Prop | Type | Default |
| --- | --- | --- |
| `card` | `AgentThreadCardData` | required |
| `ageLabel` | `string` |  |
| `onOpen` | `(link: string) => void` |  |
| `className` | `string` |  |

## `packages/ui/unified-chat/src/components/artifact-components`

### ArtifactSandboxFrame

File: [`ArtifactSandboxFrame.tsx`](../../../packages/ui/unified-chat/src/components/artifact-components/ArtifactSandboxFrame.tsx). Imported by 0 files of the web app and 3 files elsewhere. Tested in `packages/ui/unified-chat/src/components/__tests__/ArtifactSandboxFrame.test.tsx`, `packages/ui/unified-chat/src/components/__tests__/ClientFailureCallSites.test.tsx`.

Used in: `packages/ui/unified-chat/src/components/ArtifactPanel.tsx`, `packages/ui/unified-chat/src/components/artifact-components/ReactPreview.tsx`, `packages/ui/unified-chat/src/components/markdown/HtmlCodePreview.tsx`.

Shown on: 103 pages (67 account, 29 chat, 7 public).

| Prop | Type | Default |
| --- | --- | --- |
| `payload` | `ArtifactRenderPayload` | required |
| `fallbackSrcDoc` | `string` | required |
| `fallbackSandbox` | `string` | required |
| `title` | `string` | required |
| `className` | `string` |  |
| `style` | `CSSProperties` |  |
| `refreshKey` | `number` | `0` |
| `onRenderComplete` | `() => void` |  |
| `onRenderError` | `(error: string) => void` |  |
| `onRuntimeError` | `(error: ArtifactRuntimeError) => void` |  |
| `onFallback` | `() => void` |  |
| `frameRef` | `{ current: HTMLIFrameElement \| null }` |  |
| `data-testid` | `string` |  |

### ArtifactVersionHistory

File: [`ArtifactVersionHistory.tsx`](../../../packages/ui/unified-chat/src/components/artifact-components/ArtifactVersionHistory.tsx). Imported by 0 files of the web app and 1 file elsewhere. No test imports it.

Used in: `packages/ui/unified-chat/src/components/ArtifactPanel.tsx`.

Shown on: no page of the web app.

| Prop | Type | Default |
| --- | --- | --- |
| `id` | `string` | required |
| `versions` | `Artifact[]` | required |
| `shownIndex` | `number` | required |
| `onOpen` | `(index: number) => void` | required |
| `onRestore` | `(index: number) => void` |  |
| `onClose` | `() => void` | required |

### ChartArtifact

File: [`ChartArtifact.tsx`](../../../packages/ui/unified-chat/src/components/artifact-components/ChartArtifact.tsx). Imported by 2 files of the web app and 4 files elsewhere. Tested in `__tests__/ChartArtifact.boundary.test.tsx`, `__tests__/ChartArtifact.donut.test.tsx`, `__tests__/ChartArtifact.draw.test.tsx`, `__tests__/ChartArtifact.test.tsx`.

Used in: `features/chat/components/artifacts/ArtifactPreview.tsx`, `features/chat/components/artifacts/presentation/SlideView.tsx`, `packages/ui/unified-chat/src/components/ArtifactPanel.tsx`, `packages/ui/unified-chat/src/components/ArtifactRenderer.tsx` and 2 more.

Shown on: 103 pages (67 account, 29 chat, 7 public).

Built from: `ChartCanvas`, `ChartErrorBoundary`, `ChartFallback`, `ChartViewControls`; the hooks `useDocumentTheme`, `useReducedMotion`.

| Prop | Type | Default |
| --- | --- | --- |
| `artifact` | `Artifact` | required |
| `className` | `string` |  |
| `isDark` | `boolean` |  |

### ChartCanvas

File: [`ChartCanvas.tsx`](../../../packages/ui/unified-chat/src/components/artifact-components/ChartCanvas.tsx). The default export. Imported by 0 files of the web app and 2 files elsewhere. Tested in `__tests__/ChartCanvas.labels.test.tsx`.

Used in: `packages/ui/unified-chat/src/components/artifact-components/ChartArtifact.tsx`, `packages/ui/unified-chat/src/components/artifact-components/ChartSpecView.tsx`.

Shown on: 103 pages (67 account, 29 chat, 7 public).

Built from: `CategoryTick`, `ChartHover`; the package `recharts`.

| Prop | Type | Default |
| --- | --- | --- |
| `spec` | `ChartRenderSpec` | required |
| `palette` | `readonly string[]` | required |
| `chrome` | `ChartChrome` | required |
| `animate` | `boolean` | required |
| `formatValue` | `(value: number) => string` |  |

### ChartViewControls

File: [`ChartControls.tsx`](../../../packages/ui/unified-chat/src/components/artifact-components/ChartControls.tsx). Imported by 1 file of the web app and 1 file elsewhere. No test imports it.

Used in: `features/chat/components/messages/cards/answer-ui/AnswerUiChart.tsx`, `packages/ui/unified-chat/src/components/artifact-components/ChartArtifact.tsx`.

Shown on: 103 pages (67 account, 29 chat, 7 public).

Built from: `Button`; the hooks `useDocumentTheme`, `useUiTranslation`.

| Prop | Type | Default |
| --- | --- | --- |
| `view` | `ChartView` | required |
| `onViewChange` | `(view: ChartView) => void` | required |
| `dataId` | `string` | required |
| `chartName` | `string` | required |
| `canvasRef` | `RefObject<HTMLElement \| null>` | required |
| `onExportError` | `(message: string \| null) => void` | required |
| `isDark` | `boolean` |  |
| `data` | `TabularData` |  |

### ChartErrorBoundary

Recharts throws during render for shapes validation cannot fully anticipate; a model-authored artifact must never take the surrounding chat down with it.

File: [`ChartSpecView.tsx`](../../../packages/ui/unified-chat/src/components/artifact-components/ChartSpecView.tsx). Imported by 0 files of the web app and 1 file elsewhere. No test imports it.

Used in: `packages/ui/unified-chat/src/components/artifact-components/ChartArtifact.tsx`.

Shown on: 103 pages (67 account, 29 chat, 7 public).

| Prop | Type | Default |
| --- | --- | --- |
| `fallback` | `React.ReactNode` | required |
| `resetKey` | `string` | required |
| `children` | `React.ReactNode` | required |

### ChartSpecView

File: [`ChartSpecView.tsx`](../../../packages/ui/unified-chat/src/components/artifact-components/ChartSpecView.tsx). Imported by 1 file of the web app. Tested in `__tests__/ChartCanvas.labels.test.tsx`.

Used in: `features/chat/components/messages/cards/answer-ui/AnswerUiChart.tsx`.

Shown on: 27 pages (1 account, 26 chat).

Built from: `ChartCanvas`, `ChartErrorBoundary`; the hooks `useDocumentTheme`, `useReducedMotion`.

| Prop | Type | Default |
| --- | --- | --- |
| `spec` | `ChartRenderSpec` | required |
| `height` | `number` | required |
| `fallback` | `React.ReactNode` | required |
| `loadingLabel` | `string` | required |
| `resetKey` | `string` | required |
| `formatValue` | `(value: number) => string` |  |

### EmailArtifact

File: [`EmailArtifact.tsx`](../../../packages/ui/unified-chat/src/components/artifact-components/EmailArtifact.tsx). Imported by 1 file of the web app and 1 file elsewhere. Tested in `__tests__/EmailArtifact.test.tsx`.

Used in: `features/chat/components/artifacts/ArtifactPreview.tsx`, `packages/ui/unified-chat/src/components/ArtifactRenderer.tsx`.

Shown on: 30 pages (3 account, 25 chat, 2 public).

Built from: `MarkdownContent`.

| Prop | Type | Default |
| --- | --- | --- |
| `artifact` | `Artifact` | required |
| `className` | `string` |  |

### PresentationArtifact

File: [`PresentationArtifact.tsx`](../../../packages/ui/unified-chat/src/components/artifact-components/PresentationArtifact.tsx). Imported by 1 file of the web app and 1 file elsewhere. Tested in `packages/ui/unified-chat/src/components/__tests__/ArtifactComponents.test.tsx`, `packages/ui/unified-chat/src/components/__tests__/ArtifactRenderingParity.test.tsx`.

Used in: `features/chat/components/artifacts/ArtifactPreview.tsx`, `packages/ui/unified-chat/src/components/ArtifactRenderer.tsx`.

Shown on: 30 pages (3 account, 25 chat, 2 public).

Built from: `MarkdownLite`.

| Prop | Type | Default |
| --- | --- | --- |
| `artifact` | `Artifact` | required |
| `className` | `string` |  |

### ReactPreview

File: [`ReactPreview.tsx`](../../../packages/ui/unified-chat/src/components/artifact-components/ReactPreview.tsx). Imported by 0 files of the web app and 2 files elsewhere. Tested in `packages/ui/unified-chat/src/components/__tests__/ArtifactComponents.test.tsx`, `packages/ui/unified-chat/src/components/__tests__/ArtifactPreviewScriptsBlocked.test.tsx`, `packages/ui/unified-chat/src/components/__tests__/ArtifactSandboxOriginPreview.test.tsx`.

Used in: `packages/ui/unified-chat/src/components/ArtifactPanel.tsx`, `packages/ui/unified-chat/src/components/ArtifactRenderer.tsx`.

Shown on: 30 pages (3 account, 25 chat, 2 public).

Built from: `ArtifactSandboxFrame`.

| Prop | Type | Default |
| --- | --- | --- |
| `code` | `string` | required |
| `className` | `string` |  |
| `scriptSupport` | `ArtifactPreviewScriptSupport` | `'unknown'` |
| `onViewSource` | `() => void` |  |

### SpreadsheetArtifact

A read-only worksheet: lettered columns, numbered rows, one selected cell whose formula or value shows in the formula bar, and a tab per worksheet.

File: [`SpreadsheetArtifact.tsx`](../../../packages/ui/unified-chat/src/components/artifact-components/SpreadsheetArtifact.tsx). Imported by 1 file of the web app and 1 file elsewhere. Tested in `__tests__/SpreadsheetArtifact.keyboard.test.tsx`, `__tests__/SpreadsheetArtifact.sheets.test.tsx`, `__tests__/SpreadsheetArtifact.styled.test.tsx`, `__tests__/SpreadsheetArtifact.workbook.test.tsx`.

Used in: `features/chat/components/artifacts/ArtifactPreview.tsx`, `packages/ui/unified-chat/src/components/ArtifactRenderer.tsx`.

Shown on: 30 pages (3 account, 25 chat, 2 public).

Built from: `ScrollEdgeCues`, `SheetTabs`; the hook `useScrollEdges`.

| Prop | Type | Default |
| --- | --- | --- |
| `artifact` | `Artifact` | required |
| `sheets` | `readonly SpreadsheetSheet[]` |  |
| `className` | `string` |  |
| `readOnly` | `boolean` |  |

## `packages/ui/unified-chat/src/components/library`

### FileKindIcon

File: [`FileKindIcon.tsx`](../../../packages/ui/unified-chat/src/components/library/FileKindIcon.tsx). Imported by 0 files of the web app and 1 file elsewhere. No test imports it.

Used in: `packages/ui/unified-chat/src/components/library/LibraryView.tsx`.

Shown on: 30 pages (3 account, 25 chat, 2 public).

Built from: `Glyph`.

| Prop | Type | Default |
| --- | --- | --- |
| `kind` | `GeneratedFileKind` | required |
| `className` | `string` |  |

### FileTextPreview

File: [`FileTextPreview.tsx`](../../../packages/ui/unified-chat/src/components/library/FileTextPreview.tsx). Imported by 1 file of the web app and 1 file elsewhere. No test imports it.

Used in: `features/projects/components/FilePreviewModal.tsx`, `packages/ui/unified-chat/src/components/library/LibraryView.tsx`.

Shown on: 38 pages (11 account, 25 chat, 2 public).

| Prop | Type | Default |
| --- | --- | --- |
| `preview` | `FileTextPreviewData` | required |

### LibraryView

File: [`LibraryView.tsx`](../../../packages/ui/unified-chat/src/components/library/LibraryView.tsx). Imported by 1 file of the web app and 1 file elsewhere. Tested in `__tests__/LibraryView.test.tsx`, `__tests__/LibraryView.unsafeUri.test.tsx`.

Used in: `features/library/components/LibraryView.tsx`, `apps/desktop/src/features/library/DesktopLibrary.tsx`.

Shown on: `/chat/library`.

Built from: `AddToProjectDialog`, `Button`, `EmptyState`, `FileViewerOverlay`, `IconToggle`, `LibraryGrid`, `LibraryList`, `MediaJobsSection` and 6 more; the hooks `useConfirmAction`, `useTablistKeyboard`, `useTierStore`, `useUiTranslation`.

Described in: [pages-chat-other-views.md](../../../docs/architecture/web-frontend/pages-chat-other-views.md).

| Prop | Type | Default |
| --- | --- | --- |
| `transport` | `LibraryTransport` | required |
| `initialQuery` | `string` | `''` |
| `initialSurface` | `SurfaceFilter` | `'all'` |
| `initialTab` | `LibraryTab \| null` | `null` |
| `initialItemId` | `string \| null` | `null` |
| `overlayContainerId` | `string` |  |
| `isFreePlan` | `boolean` |  |

### MediaJobsSection

File: [`MediaJobsSection.tsx`](../../../packages/ui/unified-chat/src/components/library/MediaJobsSection.tsx). Imported by 0 files of the web app and 1 file elsewhere. Tested in `MediaJobsSection.test.tsx`.

Used in: `packages/ui/unified-chat/src/components/library/LibraryView.tsx`.

Shown on: 30 pages (3 account, 25 chat, 2 public).

Built from: `Button`, `Spinner`.

| Prop | Type | Default |
| --- | --- | --- |
| `transport` | `MediaJobsTransport` | required |

## `packages/ui/unified-chat/src/components/markdown`

### AnswerForm

File: [`AnswerForm.tsx`](../../../packages/ui/unified-chat/src/components/markdown/AnswerForm.tsx). Imported by 0 files of the web app and 1 file elsewhere. No test imports it.

Used in: `packages/ui/unified-chat/src/components/markdown/AnswerSurface.tsx`.

Shown on: 103 pages (67 account, 29 chat, 7 public).

Built from: `Button`, `Checkbox`, `Input`, `Label`, `Textarea`; the hooks `useFollowUpAction`, `useUiTranslation`.

| Prop | Type | Default |
| --- | --- | --- |
| `spec` | `FormSpec` | required |
| `className` | `string` | required |
| `streaming` | `boolean` | `false` |

### AnswerCarousel

File: [`AnswerGallery.tsx`](../../../packages/ui/unified-chat/src/components/markdown/AnswerGallery.tsx). Imported by 0 files of the web app and 1 file elsewhere. No test imports it.

Used in: `packages/ui/unified-chat/src/components/markdown/AnswerSurface.tsx`.

Shown on: 103 pages (67 account, 29 chat, 7 public).

Built from: `AnswerImage`, `Button`, `ResourceActions`; the hook `useUiTranslation`.

| Prop | Type | Default |
| --- | --- | --- |
| `spec` | `CarouselSpec` | required |
| `className` | `string` | required |

### AnswerGallery

File: [`AnswerGallery.tsx`](../../../packages/ui/unified-chat/src/components/markdown/AnswerGallery.tsx). Imported by 0 files of the web app and 1 file elsewhere. No test imports it.

Used in: `packages/ui/unified-chat/src/components/markdown/AnswerSurface.tsx`.

Shown on: 103 pages (67 account, 29 chat, 7 public).

Built from: `AnswerImage`, `ResourceActions`; the hook `useUiTranslation`.

| Prop | Type | Default |
| --- | --- | --- |
| `items` | `GalleryItem[]` | required |
| `className` | `string` | required |

### AnswerImage

File: [`AnswerImage.tsx`](../../../packages/ui/unified-chat/src/components/markdown/AnswerImage.tsx). Imported by 0 files of the web app and 1 file elsewhere. No test imports it.

Used in: `packages/ui/unified-chat/src/components/markdown/AnswerGallery.tsx`.

Shown on: 103 pages (67 account, 29 chat, 7 public).

Built from: `GatedImage`.

| Prop | Type | Default |
| --- | --- | --- |
| `src` | `string` | required |
| `alt` | `string` | required |
| `className` | `string` |  |

### AnswerMap

The places of a `map` fence.

File: [`AnswerMap.tsx`](../../../packages/ui/unified-chat/src/components/markdown/AnswerMap.tsx). Imported by 1 file of the web app and 1 file elsewhere. Tested in `__tests__/AnswerMap.test.tsx`, `__tests__/AnswerMap.trip.test.tsx`.

Used in: `features/chat/components/messages/cards/ItineraryCard.tsx`, `packages/ui/unified-chat/src/components/markdown/AnswerSurface.tsx`.

Shown on: 103 pages (67 account, 29 chat, 7 public).

Built from: `MapFrame`; the hooks `useDocumentTheme`, `useMapTileConfig`, `useUiTranslation`.

| Prop | Type | Default |
| --- | --- | --- |
| `stops` | `readonly MapStop[]` | required |
| `streaming` | `boolean` | required |
| `className` | `string` | required |

### AnswerSurface

File: [`AnswerSurface.tsx`](../../../packages/ui/unified-chat/src/components/markdown/AnswerSurface.tsx). Imported by 0 files of the web app and 1 file elsewhere. No test imports it.

Used in: `packages/ui/unified-chat/src/components/markdown/MarkdownContent.tsx`.

Shown on: 103 pages (67 account, 29 chat, 7 public).

Built from: `AnswerCarousel`, `AnswerForm`, `AnswerGallery`, `AnswerMap`, `CheckList`, `CopyAction`, `DropdownCard`, `FollowUpList` and 3 more; the hook `useUiTranslation`.

| Prop | Type | Default |
| --- | --- | --- |
| `language` | `string` | required |
| `source` | `string` | required |
| `renderBody` | `(text: string) => ReactNode` |  |
| `streaming` | `boolean` | `false` |

### InlineChart

File: [`AnswerSurface.tsx`](../../../packages/ui/unified-chat/src/components/markdown/AnswerSurface.tsx). Imported by 0 files of the web app and 1 file elsewhere. No test imports it.

Used in: `packages/ui/unified-chat/src/components/markdown/CodeBlock.tsx`.

Shown on: 103 pages (67 account, 29 chat, 7 public).

Built from: `ChartArtifact`.

| Prop | Type | Default |
| --- | --- | --- |
| `source` | `string` | required |

### CitationChip

File: [`CitationChip.tsx`](../../../packages/ui/unified-chat/src/components/markdown/CitationChip.tsx). Imported by 0 files of the web app and 1 file elsewhere. Tested in `CitationChip.card.test.tsx`, `__tests__/CitationChip.test.tsx`.

Used in: `packages/ui/unified-chat/src/components/markdown/MarkdownContent.tsx`.

Shown on: 103 pages (67 account, 29 chat, 7 public).

Built from: `CitationFavicon`, `SourceRow`; the package `@radix-ui/react-popover`.

Described in: [components.md](../../../docs/architecture/web-frontend/components.md).

| Prop | Type | Default |
| --- | --- | --- |
| `items` | `readonly CitationItem[]` | required |

### CodeBlock

File: [`CodeBlock.tsx`](../../../packages/ui/unified-chat/src/components/markdown/CodeBlock.tsx). Imported by 0 files of the web app and 1 file elsewhere. Tested in `__tests__/CodeBlock.test.tsx`.

Used in: `packages/ui/unified-chat/src/components/markdown/MarkdownContent.tsx`.

Shown on: 103 pages (67 account, 29 chat, 7 public).

Built from: `ChartArtifact`, `DelimitedTable`, `FencedCodeBlock`, `InlineChart`, `InlineCode`, `MermaidDiagram`; the hook `useIsStreamTail`.

Described in: [components.md](../../../docs/architecture/web-frontend/components.md).

| Prop | Type | Default |
| --- | --- | --- |
| `className` | `string` |  |
| `children` | `React.ReactNode` | required |

### DelimitedTable

File: [`DelimitedTable.tsx`](../../../packages/ui/unified-chat/src/components/markdown/DelimitedTable.tsx). Imported by 0 files of the web app and 1 file elsewhere. Tested in `__tests__/DelimitedTable.test.tsx`.

Used in: `packages/ui/unified-chat/src/components/markdown/CodeBlock.tsx`.

Shown on: 103 pages (67 account, 29 chat, 7 public).

Built from: `MarkdownTable`, `TableActionButton`; the hooks `useCodeBlockEditor`, `useUiTranslation`.

| Prop | Type | Default |
| --- | --- | --- |
| `data` | `TabularData` | required |
| `code` | `string` | required |
| `language` | `string` | required |

### EmailBlock

File: [`EmailBlock.tsx`](../../../packages/ui/unified-chat/src/components/markdown/EmailBlock.tsx). Imported by 0 files of the web app and 1 file elsewhere. Tested in `__tests__/EmailBlock.send.test.tsx`.

Used in: `packages/ui/unified-chat/src/components/markdown/MarkdownContent.tsx`.

Shown on: 103 pages (67 account, 29 chat, 7 public).

Built from: `Button`, `Input`, `Spinner`, `Textarea`; the hooks `useAutoHeight`, `useConfirmAction`, `useEmailCardRef`, `useEmailSendCapability`, `usePriorSend`, `useRichBlockCopy` and 2 more.

| Prop | Type | Default |
| --- | --- | --- |
| `parsed` | `ParsedEmailBlock` | required |
| `streaming` | `boolean` | required |
| `fenceIndex` | `number \| null` | `null` |

### FollowUpActionProvider

File: [`FollowUpAction.tsx`](../../../packages/ui/unified-chat/src/components/markdown/FollowUpAction.tsx). Imported by 0 files of the web app and 1 file elsewhere. No test imports it.

Used in: `packages/ui/unified-chat/src/components/markdown/MarkdownContent.tsx`.

Shown on: 103 pages (67 account, 29 chat, 7 public).

Built from: `FollowUpActionContext`.

| Prop | Type | Default |
| --- | --- | --- |
| `onFollowUp` | `(text: string) => void` |  |
| `children` | `React.ReactNode` | required |

### HighlightedCode

File: [`HighlightedCode.tsx`](../../../packages/ui/unified-chat/src/components/markdown/HighlightedCode.tsx). Imported by 2 files of the web app and 2 files elsewhere. Tested in `__tests__/HighlightedCode.test.tsx`.

Used in: `features/chat/components/artifacts/ArtifactPreview.tsx`, `features/code/components/LocalFileEditor.tsx`, `packages/ui/unified-chat/src/components/ToolCallCard.tsx`, `packages/ui/unified-chat/src/components/markdown/CodeBlock.tsx`.

Shown on: 103 pages (67 account, 29 chat, 7 public).

| Prop | Type | Default |
| --- | --- | --- |
| `code` | `string` | required |
| `language` | `string` | required |
| `enabled` | `boolean` | required |
| `className` | `string` |  |

### HtmlCodePreview

File: [`HtmlCodePreview.tsx`](../../../packages/ui/unified-chat/src/components/markdown/HtmlCodePreview.tsx). Imported by 0 files of the web app and 1 file elsewhere. Tested in `__tests__/HtmlCodePreview.test.tsx`.

Used in: `packages/ui/unified-chat/src/components/markdown/CodeBlock.tsx`.

Shown on: 103 pages (67 account, 29 chat, 7 public).

Built from: `ArtifactSandboxFrame`, `Button`, `SameDocumentHtmlPreview`, `Spinner`, `StaticHtmlPreview`; the hook `useUiTranslation`.

| Prop | Type | Default |
| --- | --- | --- |
| `code` | `string` | required |

### GatedImage

An image named by model output inside an answer block.

File: [`ImageTrust.tsx`](../../../packages/ui/unified-chat/src/components/markdown/ImageTrust.tsx). Imported by 0 files of the web app and 1 file elsewhere. Tested in `__tests__/FunctionalBlocks.test.tsx`.

Used in: `packages/ui/unified-chat/src/components/markdown/AnswerImage.tsx`.

Shown on: 103 pages (67 account, 29 chat, 7 public).

Built from: `Button`, `Spinner`; the hook `useUiTranslation`.

| Prop | Type | Default |
| --- | --- | --- |
| `src` | `string` | required |
| `alt` | `string` | required |
| `className` | `string` |  |

### InlineCode

File: [`InlineCode.tsx`](../../../packages/ui/unified-chat/src/components/markdown/InlineCode.tsx). Imported by 0 files of the web app and 1 file elsewhere. No test imports it.

Used in: `packages/ui/unified-chat/src/components/markdown/CodeBlock.tsx`.

Shown on: 103 pages (67 account, 29 chat, 7 public).

| Prop | Type | Default |
| --- | --- | --- |
| `children` | `ReactNode` | required |

### TextWithCode

A line of prose that is not a whole Markdown document, with its code set as the answer sets it.

File: [`InlineCode.tsx`](../../../packages/ui/unified-chat/src/components/markdown/InlineCode.tsx). Imported by 0 files of the web app and 1 file elsewhere. No test imports it.

Used in: `packages/ui/unified-chat/src/components/AgentActivityTimeline.tsx`.

Shown on: 101 pages (66 account, 28 chat, 7 public).

Built from: `InlineCode`.

| Prop | Type | Default |
| --- | --- | --- |
| `text` | `string` | required |

### MarkdownContent

File: [`MarkdownContent.tsx`](../../../packages/ui/unified-chat/src/components/markdown/MarkdownContent.tsx). Imported by 15 files of the web app and 6 files elsewhere. Tested in `MarkdownContent.finishedAnswer.test.tsx`, `MarkdownContent.render.test.tsx`, `MarkdownContent.test.tsx`.

Used in: `app/dev/rich-blocks-probe/page.tsx`, `app/shared-artifact/[token]/PublishedArtifactView.tsx`, `features/chat/components/artifacts/ArtifactPreview.tsx`, `features/chat/components/artifacts/study/StudyDocument.tsx` and 17 more.

Shown on: 103 pages (67 account, 29 chat, 7 public).

Built from: `CitationsContext`, `EmailFenceOffsetContext`, `FollowUpActionProvider`, `RichBlockEditContext`, `StreamTailContext`, `SvgConceptGallery`, `TaskToggleContext`, `TrustedImagesContext`; the hook `useGeneratedFileLinks`; the packages `@radix-ui/react-tooltip`, `react-markdown`.

Described in: [components.md](../../../docs/architecture/web-frontend/components.md), [implementation.md](../../../docs/architecture/web-frontend/implementation.md), [pages-chat.md](../../../docs/architecture/web-frontend/pages-chat.md).

| Prop | Type | Default |
| --- | --- | --- |
| `content` | `string` | required |
| `isStreaming` | `boolean` |  |
| `skipPreprocess` | `boolean` |  |
| `citations` | `readonly MarkdownCitation[]` |  |
| `trustedImageUrls` | `readonly string[]` |  |
| `linkifyNumericCitations` | `boolean` | `true` |
| `literalHtml` | `boolean` |  |
| `onTaskToggle` | `(index: number) => void` |  |
| `onFollowUp` | `(text: string) => void` |  |
| `footnoteScope` | `string` |  |
| `onFenceEdit` | `AssistantFenceEditHandler` |  |
| `fenceIndexOffset` | `number` | `0` |
| `finishedAnswer` | `FinishedAnswer` |  |
| `revealChunks` | `readonly StreamRevealChunk[]` |  |

### MarkdownTable

File: [`MarkdownTable.tsx`](../../../packages/ui/unified-chat/src/components/markdown/MarkdownTable.tsx). Imported by 0 files of the web app and 2 files elsewhere. No test imports it.

Used in: `packages/ui/unified-chat/src/components/markdown/DelimitedTable.tsx`, `packages/ui/unified-chat/src/components/markdown/MarkdownContent.tsx`.

Shown on: 103 pages (67 account, 29 chat, 7 public).

Built from: `Button`, `Dialog`, `DialogClose`, `DialogContent`, `DialogTitle`, `ScrollEdgeCues`, `TableActionButton`, `TableActions`; the hooks `useScrollEdges`, `useUiTranslation`.

Described in: [components.md](../../../docs/architecture/web-frontend/components.md).

| Prop | Type | Default |
| --- | --- | --- |
| `children` | `React.ReactNode` |  |
| `actions` | `React.ReactNode` |  |
| `text` | `string` |  |
| `onDownload` | `() => void` |  |

### TableActionButton

File: [`MarkdownTable.tsx`](../../../packages/ui/unified-chat/src/components/markdown/MarkdownTable.tsx). Imported by 0 files of the web app and 1 file elsewhere. No test imports it.

Used in: `packages/ui/unified-chat/src/components/markdown/DelimitedTable.tsx`.

Shown on: 103 pages (67 account, 29 chat, 7 public).

Built from: `Button`.

| Prop | Type | Default |
| --- | --- | --- |
| `label` | `string` | required |
| `onClick` | `() => void` | required |
| `children` | `React.ReactNode` | required |

### MermaidDiagram

File: [`MermaidDiagram.tsx`](../../../packages/ui/unified-chat/src/components/markdown/MermaidDiagram.tsx). Imported by 3 files of the web app and 1 file elsewhere. Tested in `__tests__/MermaidDiagram.externalResources.test.tsx`, `__tests__/MermaidDiagram.test.tsx`.

Used in: `app/gallery/GalleryClient.tsx`, `features/chat/components/artifacts/ArtifactPreview.tsx`, `features/chat/components/artifacts/presentation/SlideView.tsx`, `packages/ui/unified-chat/src/components/markdown/CodeBlock.tsx`.

Shown on: 103 pages (67 account, 29 chat, 7 public).

Built from: `Button`, `Dialog`, `DialogClose`, `DialogContent`, `DialogTitle`, `DialogTrigger`, `MermaidDrawing`; the hooks `useRichBlockCopy`, `useUiTranslation`.

Described in: [components.md](../../../docs/architecture/web-frontend/components.md).

| Prop | Type | Default |
| --- | --- | --- |
| `source` | `string` | required |
| `isStreaming` | `boolean` | `false` |
| `className` | `string` |  |
| `interactive` | `boolean` | `true` |
| `onRenderResult` | `(result: MermaidRenderResult) => void` |  |

### ProjectFileCitations

The project files an answer drew on, one chip per place inside a file.

File: [`ProjectFileCitationChip.tsx`](../../../packages/ui/unified-chat/src/components/markdown/ProjectFileCitationChip.tsx). Imported by 1 file of the web app. Tested in `ProjectFileCitationChip.test.tsx`.

Used in: `features/chat/components/messages/MessageBubble.tsx`.

Shown on: 26 pages (1 account, 25 chat).

Built from: `ProjectFileChip`; the package `@radix-ui/react-tooltip`.

| Prop | Type | Default |
| --- | --- | --- |
| `citations` | `readonly ProjectFileCitation[]` | required |
| `answerText` | `string` | `''` |

### RichBlockCard

File: [`RichBlockCard.tsx`](../../../packages/ui/unified-chat/src/components/markdown/RichBlockCard.tsx). Imported by 0 files of the web app and 1 file elsewhere. No test imports it.

Used in: `packages/ui/unified-chat/src/components/markdown/WritingBlock.tsx`.

Shown on: 103 pages (67 account, 29 chat, 7 public).

| Prop | Type | Default |
| --- | --- | --- |
| `kind` | `string` | required |
| `label` | `string` | required |
| `actions` | `React.ReactNode` |  |
| `status` | `React.ReactNode` |  |
| `children` | `React.ReactNode` | required |

### RichBlockEditScope

File: [`RichBlockEdit.tsx`](../../../packages/ui/unified-chat/src/components/markdown/RichBlockEdit.tsx). Imported by 0 files of the web app and 1 file elsewhere. No test imports it.

Used in: `packages/ui/unified-chat/src/components/markdown/MarkdownContent.tsx`.

Shown on: 103 pages (67 account, 29 chat, 7 public).

Built from: `RichBlockCommitContext`.

| Prop | Type | Default |
| --- | --- | --- |
| `index` | `number` | required |
| `language` | `string` | required |
| `source` | `string` | required |
| `children` | `React.ReactNode` | required |

### StreamAnnouncer

File: [`StreamAnnouncer.tsx`](../../../packages/ui/unified-chat/src/components/markdown/StreamAnnouncer.tsx). Imported by 1 file of the web app and 2 files elsewhere. Tested in `__tests__/StreamAnnouncer.test.tsx`.

Used in: `features/chat/components/messages/MessageBubble.tsx`, `packages/ui/unified-chat/src/components/MessageBubble.tsx`, `packages/ui/unified-chat/src/components/markdown/StreamingMarkdownContent.tsx`.

Shown on: 31 pages (4 account, 25 chat, 2 public).

Built from: the hook `useStreamAnnouncement`.

Described in: [pages-chat.md](../../../docs/architecture/web-frontend/pages-chat.md), [responsive-and-accessibility.md](../../../docs/architecture/web-frontend/responsive-and-accessibility.md).

| Prop | Type | Default |
| --- | --- | --- |
| `text` | `string` | required |
| `isStreaming` | `boolean` | required |
| `announceIntervalMs` | `number` |  |
| `flushTail` | `boolean` |  |
| `children` | `React.ReactNode` | required |

### StreamRevealSpan

File: [`StreamRevealSpan.tsx`](../../../packages/ui/unified-chat/src/components/markdown/StreamRevealSpan.tsx). Imported by 0 files of the web app and 1 file elsewhere. No test imports it.

Used in: `packages/ui/unified-chat/src/components/markdown/MarkdownContent.tsx`.

Shown on: 103 pages (67 account, 29 chat, 7 public).

Described in: [design-system.md](../../../docs/architecture/web-frontend/design-system.md).

| Prop | Type | Default |
| --- | --- | --- |
| `at` | `number` | required |
| `children` | `React.ReactNode` |  |

### StreamingMarkdownContent

File: [`StreamingMarkdownContent.tsx`](../../../packages/ui/unified-chat/src/components/markdown/StreamingMarkdownContent.tsx). Imported by 2 files of the web app and 1 file elsewhere. Tested in `__tests__/StreamingMarkdownContent.test.tsx`.

Used in: `features/chat/guest/GuestChat.tsx`, `features/models/components/CompareAnswersPage.tsx`, `packages/ui/unified-chat/src/components/MessageBubble.tsx`.

Shown on: 31 pages (4 account, 25 chat, 2 public).

Built from: `MarkdownContent`, `StreamAnnouncer`; the hook `useStreamReveal`.

Described in: [components.md](../../../docs/architecture/web-frontend/components.md), [pages-chat.md](../../../docs/architecture/web-frontend/pages-chat.md).

| Prop | Type | Default |
| --- | --- | --- |
| `content` | `string` | required |
| `isStreaming` | `boolean` | `true` |
| `citations` | `readonly MarkdownCitation[]` |  |
| `linkifyNumericCitations` | `boolean` | `true` |
| `trustedImageUrls` | `readonly string[]` |  |
| `announce` | `boolean` | `true` |
| `onFollowUp` | `(text: string) => void` |  |
| `footnoteScope` | `string` |  |
| `literalHtml` | `boolean` |  |

### SvgConceptGallery

File: [`SvgConceptGallery.tsx`](../../../packages/ui/unified-chat/src/components/markdown/SvgConceptGallery.tsx). Imported by 0 files of the web app and 1 file elsewhere. Tested in `__tests__/SvgConceptGallery.test.tsx`.

Used in: `packages/ui/unified-chat/src/components/markdown/MarkdownContent.tsx`.

Shown on: 103 pages (67 account, 29 chat, 7 public).

| Prop | Type | Default |
| --- | --- | --- |
| `slides` | `readonly string[]` | required |

### WritingBlock

File: [`WritingBlock.tsx`](../../../packages/ui/unified-chat/src/components/markdown/WritingBlock.tsx). Imported by 0 files of the web app and 1 file elsewhere. No test imports it.

Used in: `packages/ui/unified-chat/src/components/markdown/MarkdownContent.tsx`.

Shown on: 103 pages (67 account, 29 chat, 7 public).

Built from: `Button`, `CopyButton`, `Dialog`, `DialogClose`, `DialogContent`, `DialogTitle`, `RichBlockCard`, `Textarea`; the hooks `useAutoHeight`, `useConfirmAction`, `useRichBlockCopy`, `useRichBlockEdit`, `useUiTranslation`, `useWritingLineage`.

| Prop | Type | Default |
| --- | --- | --- |
| `source` | `string` | required |
| `streaming` | `boolean` | required |
| `renderBody` | `(text: string) => React.ReactNode` | required |
| `kind` | `string` | `'writing'` |
| `label` | `string` |  |
| `inline` | `boolean` | `false` |

## `packages/ui/unified-chat/src/components/tasks`

### TaskDetailPanel

File: [`TaskDetailPanel.tsx`](../../../packages/ui/unified-chat/src/components/tasks/TaskDetailPanel.tsx). Imported by 0 files of the web app and 1 file elsewhere. Tested in `__tests__/TaskDetailPanel.dialog.test.tsx`, `__tests__/TaskDetailPanel.toolIcons.test.tsx`.

Used in: `packages/ui/unified-chat/src/components/tasks/TasksPage.tsx`.

Shown on: `/tasks`.

Built from: `AgiMark`, `Button`, `OutputRow`, `ProgressRow`, `TaskCostSection`, `TaskSteerSection`; the hooks `useIsNarrowViewport`, `useMobileTakeoverDialog`.

| Prop | Type | Default |
| --- | --- | --- |
| `run` | `CloudAgentRun \| null` | required |
| `events` | `AgentEventEnvelope[]` | required |
| `loading` | `boolean` | required |
| `error` | `string \| null` | required |
| `truncated` | `boolean` | `false` |
| `autoRefreshing` | `boolean` | `false` |
| `onRefresh` | `() => void` | required |
| `onClose` | `() => void` | required |
| `onOpenConversation` | `(conversationId: string) => void` | required |
| `onRerun` | `(goal: AgiWorkRerunGoal) => void` |  |
| `onSaveAsRoutine` | `(goal: AgiWorkRerunGoal) => void` |  |
| `onShare` | `(conversationId: string) => void` |  |
| `onSteer` | `(message: string) => Promise<void>` |  |
| `onSendSteerAsMessage` | `(steer: CloudAgentRunSteer) => Promise<void>` |  |

### TaskSteerSection

File: [`TaskSteerSection.tsx`](../../../packages/ui/unified-chat/src/components/tasks/TaskSteerSection.tsx). Imported by 0 files of the web app and 1 file elsewhere. Tested in `__tests__/TaskSteerSection.test.tsx`.

Used in: `packages/ui/unified-chat/src/components/tasks/TaskDetailPanel.tsx`.

Shown on: `/tasks`.

Built from: `Button`, `Spinner`.

| Prop | Type | Default |
| --- | --- | --- |
| `run` | `CloudAgentRun` | required |
| `onSteer` | `(message: string) => Promise<void>` |  |
| `onSendAsMessage` | `(steer: CloudAgentRunSteer) => Promise<void>` |  |

### TasksBoard

File: [`TasksBoard.tsx`](../../../packages/ui/unified-chat/src/components/tasks/TasksBoard.tsx). Imported by 0 files of the web app and 1 file elsewhere. Tested in `__tests__/TasksBoard.agentFilter.test.tsx`, `__tests__/TasksBoard.unread.test.tsx`.

Used in: `packages/ui/unified-chat/src/components/tasks/TasksPage.tsx`.

Shown on: `/tasks`.

Built from: `Button`, `Spinner`.

| Prop | Type | Default |
| --- | --- | --- |
| `runs` | `CloudAgentRun[]` | required |
| `agents` | `readonly TasksBoardAgent[]` |  |
| `agentFilter` | `string \| null` | `null` |
| `onAgentFilterChange` | `(agentId: string \| null) => void` |  |
| `showEmptyStages` | `boolean` | required |
| `selectedRunId` | `string \| null` | required |
| `runTitle` | `(run: CloudAgentRun) => { title: string; isFallback: boolean }` | required |
| `cancellingId` | `string \| null` | required |
| `pausingId` | `string \| null` | required |
| `archivingId` | `string \| null` | required |
| `resolvingApprovalId` | `string \| null` | required |
| `canArchive` | `boolean` | required |
| `onSelect` | `(runId: string) => void` | required |
| `onOpenConversation` | `(run: CloudAgentRun) => void` | required |
| `onApprove` | `(run: CloudAgentRun) => void` | required |
| `onDeny` | `(run: CloudAgentRun) => void` | required |
| `onPause` | `(runId: string) => void` | required |
| `onResume` | `(runId: string) => void` | required |
| `onCancel` | `(runId: string) => void` | required |
| `onArchive` | `(run: CloudAgentRun, archived: boolean) => void` | required |

### TasksPage

File: [`TasksPage.tsx`](../../../packages/ui/unified-chat/src/components/tasks/TasksPage.tsx). Imported by 1 file of the web app and 1 file elsewhere. Tested in `__tests__/TasksPage.agiwork.test.tsx`, `__tests__/TasksPage.approvals.test.tsx`, `__tests__/TasksPage.archive.test.tsx`, `__tests__/TasksPage.cost.test.tsx`, `__tests__/TasksPage.deepLink.test.tsx`, `__tests__/TasksPage.details.test.tsx`, `__tests__/TasksPage.identity.test.tsx`, `__tests__/TasksPage.live.test.tsx`, `__tests__/TasksPage.pause.test.tsx`.

Used in: `features/tasks/components/TasksPage.tsx`, `apps/desktop/src/features/tasks/DesktopTasks.tsx`.

Shown on: `/tasks`.

Built from: `AgiMark`, `ApprovalCard`, `Button`, `EmptyState`, `PageHeader`, `SegmentedControl`, `Spinner`, `TaskDetailPanel` and 1 more.

| Prop | Type | Default |
| --- | --- | --- |
| `transport` | `TasksTransport` | required |
| `initialRunId` | `string \| null` | `null` |
| `agents` | `readonly TasksBoardAgent[]` |  |
| `initialAgentId` | `string \| null` | `null` |

## `packages/ui/unified-chat/src/components/ui`

### ChatBadge

File: [`ChatBadge.tsx`](../../../packages/ui/unified-chat/src/components/ui/ChatBadge.tsx). Imported by 0 files of the web app and 1 file elsewhere. No test imports it.

Used in: `packages/ui/unified-chat/src/components/ThinkingBlock.tsx`.

Shown on: 30 pages (3 account, 25 chat, 2 public).

Built from: `Badge`.

| Prop | Type | Default |
| --- | --- | --- |
| `variant` | `'default' \| 'result' \| 'script' \| 'file' \| 'byok' \| 'local'` | `'default'` |

Also takes: `HTMLAttributes<HTMLDivElement>`.

## `packages/ui/unified-chat/src/composer-editor`

### ComposerEditor

File: [`ComposerEditor.tsx`](../../../packages/ui/unified-chat/src/composer-editor/ComposerEditor.tsx). Imported by 1 file of the web app and 1 file elsewhere. Tested in `__tests__/ComposerEditor.handle.test.tsx`, `__tests__/ComposerEditor.paste.test.tsx`.

Used in: `features/chat/components/Composer/ComposerInput.tsx`, `packages/ui/unified-chat/src/components/ChatInput.tsx`.

Shown on: 27 pages (2 account, 25 chat).

Built from: the package `@tiptap/react`.

| Prop | Type | Default |
| --- | --- | --- |
| `ariaLabel` | `string` | required |
| `ariaDescribedBy` | `string` |  |
| `placeholder` | `string` |  |
| `disabled` | `boolean` | `false` |
| `maxLength` | `number` |  |
| `sendShortcut` | `ComposerSendShortcut` |  |
| `className` | `string` |  |
| `existingFileNames` | `readonly string[]` |  |
| `mention` | `ComposerMentionConfig` |  |
| `onTextChange` | `(text: string) => void` |  |
| `onSubmit` | `() => void` |  |
| `onAlternateSubmit` | `() => void` |  |
| `onFocusChange` | `(focused: boolean) => void` |  |
| `onPasteDecision` | `(decision: ComposerAttachmentPasteDecision) => boolean \| void` |  |
| `onPasteCode` | `(paste: ComposerCodePaste) => void` |  |
| `onPasteOverflow` | `(text: string) => void` |  |
| `onDropFiles` | `(files: readonly File[]) => void` |  |
| `isSlashMenuActive` | `() => boolean` |  |
| `onSlashMenuKey` | `(key: string) => boolean` |  |

## `packages/ui/unified-chat/src/lib`

### CapabilityProvider

File: [`Capabilities.tsx`](../../../packages/ui/unified-chat/src/lib/Capabilities.tsx). Imported by 2 files of the web app and 1 file elsewhere. Tested in `apps/web/__tests__/CapabilityProvider.test.tsx`, `apps/web/features/chat/components/Composer/ChatComposerNew.test.tsx`, `apps/web/features/chat/components/Composer/SlashCommandMenu.test.tsx` and more.

Used in: `app/ProductRuntimeProviders.tsx`, `app/settings/SettingsRuntimeProviders.tsx`, `apps/desktop/src/features/v3/DesktopShellV3.tsx`.

Shown on: 96 pages (65 account, 26 chat, 5 public).

Built from: `CapabilityContext`.

Described in: [overview.md](../../../docs/architecture/web-frontend/overview.md).

| Prop | Type | Default |
| --- | --- | --- |
| `platform` | `SyncedAppSurface` | required |
| `document` | `CapabilityDocumentWireView \| null` | `null` |
| `children` | `ReactNode` | required |
