<!-- GENERATED FILE, do not edit.
     Source: packages/ui/ui/src/
     Render: pnpm generate:web-frontend-docs
     Verify: pnpm check:web-frontend-docs -->

# Components of the shared package ui

Small parts with no knowledge of accounts or data, used by the web app and other surfaces, imported from `@agiworkforce/ui`. How to read an entry, and the other lists, are in [components.md](components.md).

## `packages/ui/ui/src`

### AgiMark

File: [`AgiMark.tsx`](../../../packages/ui/ui/src/AgiMark.tsx). Imported by 44 files of the web app and 69 files elsewhere. Tested in `__tests__/AgiMark.test.tsx`.

Used in: `app/billing/UpgradeMark.tsx`, `app/billing/UpgradeWelcome.tsx`, `app/founder/page.tsx`, `app/global-error.tsx` and 109 more.

Shown on: every page.

Described in: [components.md](../../../docs/architecture/web-frontend/components.md), [design-system.md](../../../docs/architecture/web-frontend/design-system.md), [responsive-and-accessibility.md](../../../docs/architecture/web-frontend/responsive-and-accessibility.md).

| Prop | Type | Default |
| --- | --- | --- |
| `size` | `number` | `24` |
| `mono` | `boolean` |  |
| `spinning` | `boolean` | `false` |
| `animationPaused` | `boolean` | `false` |
| `accent` | `string` |  |
| `ariaLabel` | `string` |  |

Also takes: `Omit<ImgHTMLAttributes<HTMLImageElement>, 'src' \| 'width' \| 'height'>`.

### ProviderMark

File: [`ProviderMark.tsx`](../../../packages/ui/ui/src/ProviderMark.tsx). Imported by 2 files of the web app. Tested in `__tests__/ProviderMark.test.tsx`.

Used in: `features/chat/components/Composer/ProviderLogo.tsx`, `features/connectors/components/OfficialConnectorLogo.tsx`.

Shown on: 100 pages (66 account, 27 chat, 7 public).

Described in: [components.md](../../../docs/architecture/web-frontend/components.md), [design-system.md](../../../docs/architecture/web-frontend/design-system.md).

| Prop | Type | Default |
| --- | --- | --- |
| `providerKey` | `string \| undefined \| null` | required |
| `size` | `number` | `14` |

## `packages/ui/ui/src/directory`

### AddMarketplaceDialog

File: [`AddMarketplaceDialog.tsx`](../../../packages/ui/ui/src/directory/AddMarketplaceDialog.tsx). Imported by 1 file of the web app and 1 file elsewhere. Tested in `__tests__/AddMarketplaceDialog.test.tsx`.

Used in: `features/directory/components/PluginsPane.tsx`, `packages/ui/ui/src/directory/DirectoryPanel.tsx`.

Shown on: 98 pages (66 account, 27 chat, 5 public).

Built from: `ChoiceRow`, `Dialog`, `DialogContent`, `DialogDescription`, `DialogFooter`, `DialogHeader`, `DialogTitle`, `Spinner`; the hook `useConfirmAction`.

| Prop | Type | Default |
| --- | --- | --- |
| `open` | `boolean` | required |
| `onClose` | `() => void` | required |
| `onSubmit` | `(input: DirectoryMarketplaceInput) => Promise<DirectoryMarketplaceResult>` | required |
| `onBrowseSources` | `() => Promise<void> \| void` |  |
| `onRemove` | `(id: string) => Promise<void>` |  |

### ConnectorDetailView

File: [`ConnectorDetailView.tsx`](../../../packages/ui/ui/src/directory/ConnectorDetailView.tsx). Imported by 0 files of the web app and 1 file elsewhere. Tested in `__tests__/ConnectorDetailView.test.tsx`.

Used in: `packages/ui/ui/src/directory/DirectoryPanel.tsx`.

Shown on: 98 pages (66 account, 27 chat, 5 public).

Built from: `ComingSoonStatus`, `ConnectorLogoTile`, `DesktopAvailability`, `DetailRow`, `DirectoryBackLink`, `DirectoryBadge`, `DirectoryCard`, `DirectoryDetailHeader` and 3 more.

| Prop | Type | Default |
| --- | --- | --- |
| `detail` | `DirectoryConnectorDetail` | required |
| `onBack` | `(() => void) \| undefined` |  |
| `onConnect` | `() => void` |  |
| `onRequestCredentials` | `() => void` |  |
| `credentialForm` | `ReactNode` |  |
| `onDisconnect` | `() => void` |  |
| `onCopyLink` | `() => void` |  |
| `onCopyValue` | `(value: string) => Promise<void> \| void` |  |
| `onOpenHref` | `(href: string) => Promise<void> \| void` |  |
| `onOpenRelated` | `(id: string) => void` |  |
| `onInstallRelated` | `(id: string) => void` |  |
| `footer` | `ReactNode` |  |
| `busy` | `boolean` |  |

### CreatePluginDialog

File: [`CreatePluginDialog.tsx`](../../../packages/ui/ui/src/directory/CreatePluginDialog.tsx). Imported by 1 file of the web app and 1 file elsewhere. Tested in `__tests__/CreatePluginDialog.test.tsx`.

Used in: `features/directory/components/PluginsPane.tsx`, `packages/ui/ui/src/directory/DirectoryPanel.tsx`.

Shown on: 98 pages (66 account, 27 chat, 5 public).

Built from: `Dialog`, `DialogContent`, `DialogDescription`, `DialogFooter`, `DialogHeader`, `DialogTitle`, `Field`, `Spinner`; the hook `useUnsavedChangesGuard`.

| Prop | Type | Default |
| --- | --- | --- |
| `open` | `boolean` | required |
| `onClose` | `() => void` | required |
| `onSubmit` | `(draft: DirectoryPluginDraft) => Promise<DirectoryUploadResult>` | required |
| `initial` | `DirectoryPluginDraft` |  |
| `title` | `string` | `CREATE_PLUGIN_LABEL` |
| `intro` | `string` | `CREATE_PLUGIN_INTRO` |
| `submitLabel` | `string` | `CREATE_PLUGIN_SUBMIT_LABEL` |
| `failureCopy` | `string` | `CREATE_PLUGIN_FAILED_COPY` |

### DirectoryBadge

File: [`DirectoryBadges.tsx`](../../../packages/ui/ui/src/directory/DirectoryBadges.tsx). Imported by 0 files of the web app and 3 files elsewhere. No test imports it.

Used in: `packages/ui/ui/src/directory/ConnectorDetailView.tsx`, `packages/ui/ui/src/directory/DirectoryGrid.tsx`, `packages/ui/ui/src/directory/PluginDetailView.tsx`.

Shown on: 98 pages (66 account, 27 chat, 5 public).

| Prop | Type | Default |
| --- | --- | --- |
| `badge` | `DirectoryBadgeKind` | required |
| `className` | `string` |  |

### DirectoryBadges

File: [`DirectoryBadges.tsx`](../../../packages/ui/ui/src/directory/DirectoryBadges.tsx). Imported by 0 files of the web app and 1 file elsewhere. No test imports it.

Used in: `packages/ui/ui/src/directory/DirectoryGrid.tsx`.

Shown on: 98 pages (66 account, 27 chat, 5 public).

Built from: `DirectoryBadge`.

| Prop | Type | Default |
| --- | --- | --- |
| `badges` | `readonly DirectoryBadgeKind[]` |  |
| `className` | `string` |  |

### DetailMonogram

File: [`DirectoryDetailHeader.tsx`](../../../packages/ui/ui/src/directory/DirectoryDetailHeader.tsx). Imported by 0 files of the web app and 2 files elsewhere. No test imports it.

Used in: `packages/ui/ui/src/directory/ConnectorDetailView.tsx`, `packages/ui/ui/src/directory/PluginDetailView.tsx`.

Shown on: 98 pages (66 account, 27 chat, 5 public).

| Prop | Type | Default |
| --- | --- | --- |
| `monogram` | `string` | required |

### DirectoryBackLink

File: [`DirectoryDetailHeader.tsx`](../../../packages/ui/ui/src/directory/DirectoryDetailHeader.tsx). Imported by 0 files of the web app and 4 files elsewhere. No test imports it.

Used in: `packages/ui/ui/src/directory/ConnectorDetailView.tsx`, `packages/ui/ui/src/directory/DirectoryPanel.tsx`, `packages/ui/ui/src/directory/PluginDetailView.tsx`, `packages/ui/ui/src/directory/SkillDetailView.tsx`.

Shown on: 98 pages (66 account, 27 chat, 5 public).

| Prop | Type | Default |
| --- | --- | --- |
| `onBack` | `() => void` | required |

### DirectoryDetailHeader

File: [`DirectoryDetailHeader.tsx`](../../../packages/ui/ui/src/directory/DirectoryDetailHeader.tsx). Imported by 0 files of the web app and 3 files elsewhere. No test imports it.

Used in: `packages/ui/ui/src/directory/ConnectorDetailView.tsx`, `packages/ui/ui/src/directory/PluginDetailView.tsx`, `packages/ui/ui/src/directory/SkillDetailView.tsx`.

Shown on: 98 pages (66 account, 27 chat, 5 public).

Built from: `Spinner`.

| Prop | Type | Default |
| --- | --- | --- |
| `title` | `string` | required |
| `subtitle` | `ReactNode` |  |
| `icon` | `ReactNode` |  |
| `badge` | `ReactNode` |  |
| `name` | `string` | required |
| `primaryLabel` | `string` | required |
| `primaryDone` | `boolean` | required |
| `primarySecondary` | `boolean` |  |
| `onPrimary` | `() => void` |  |
| `onOpenSettings` | `() => void` |  |
| `onRemove` | `() => void` |  |
| `removeLabel` | `string` |  |
| `onCopyLink` | `() => void` |  |
| `statusNote` | `ReactNode` |  |
| `busy` | `boolean` |  |

### OutboundLink

File: [`DirectoryDetailHeader.tsx`](../../../packages/ui/ui/src/directory/DirectoryDetailHeader.tsx). Imported by 0 files of the web app and 2 files elsewhere. No test imports it.

Used in: `packages/ui/ui/src/directory/ConnectorDetailView.tsx`, `packages/ui/ui/src/directory/PluginDetailView.tsx`.

Shown on: 98 pages (66 account, 27 chat, 5 public).

| Prop | Type | Default |
| --- | --- | --- |
| `href` | `string` | required |
| `children` | `ReactNode` | required |
| `onOpenHref` | `(href: string) => Promise<void> \| void` |  |

### DirectoryCard

File: [`DirectoryGrid.tsx`](../../../packages/ui/ui/src/directory/DirectoryGrid.tsx). Imported by 0 files of the web app and 1 file elsewhere. Tested in `apps/web/app/agent-permissions/__tests__/connector-claims.test.ts`.

Used in: `packages/ui/ui/src/directory/ConnectorDetailView.tsx`.

Shown on: 98 pages (66 account, 27 chat, 5 public).

Built from: `DirectoryBadge`, `DirectoryBadges`, `EntryIcon`, `InstallCount`, `Spinner`.

Described in: [components.md](../../../docs/architecture/web-frontend/components.md).

| Prop | Type | Default |
| --- | --- | --- |
| `section` | `DirectorySectionKey` | required |
| `entry` | `DirectoryEntry` | required |
| `onOpen` | `(id: string) => void` | required |
| `onInstall` | `(id: string) => void` |  |
| `onOpenSettings` | `(id: string) => void` |  |

### DirectoryGrid

File: [`DirectoryGrid.tsx`](../../../packages/ui/ui/src/directory/DirectoryGrid.tsx). Imported by 0 files of the web app and 1 file elsewhere. Tested in `__tests__/DirectoryGrid.test.tsx`.

Used in: `packages/ui/ui/src/directory/DirectoryPanel.tsx`.

Shown on: 98 pages (66 account, 27 chat, 5 public).

Built from: `DirectoryCard`.

Described in: [components.md](../../../docs/architecture/web-frontend/components.md).

| Prop | Type | Default |
| --- | --- | --- |
| `section` | `DirectorySectionKey` | required |
| `entries` | `readonly DirectoryEntry[]` | required |
| `emptyCopy` | `string` |  |
| `emptyHint` | `string` |  |
| `loading` | `boolean` |  |
| `error` | `string \| null` |  |
| `onRetry` | `() => Promise<void> \| void` |  |
| `onOpen` | `(id: string) => void` | required |
| `onInstall` | `(id: string) => void` |  |
| `onOpenSettings` | `(id: string) => void` |  |

### DirectoryQuickAddChip

File: [`DirectoryGrid.tsx`](../../../packages/ui/ui/src/directory/DirectoryGrid.tsx). Imported by 0 files of the web app and 1 file elsewhere. No test imports it.

Used in: `packages/ui/ui/src/directory/DirectoryPanel.tsx`.

Shown on: 98 pages (66 account, 27 chat, 5 public).

Built from: `EntryIcon`, `Spinner`.

| Prop | Type | Default |
| --- | --- | --- |
| `section` | `DirectorySectionKey` | required |
| `entry` | `DirectoryEntry` | required |
| `onOpen` | `(id: string) => void` | required |
| `onInstall` | `(id: string) => void` | required |

### DirectoryManageView

File: [`DirectoryManageView.tsx`](../../../packages/ui/ui/src/directory/DirectoryManageView.tsx). Imported by 0 files of the web app and 1 file elsewhere. Tested in `__tests__/DirectoryManageView.test.tsx`.

Used in: `packages/ui/ui/src/directory/DirectoryPanel.tsx`.

Shown on: 98 pages (66 account, 27 chat, 5 public).

Built from: `Menu`, `MenuItem`, `Spinner`, `Switch`.

| Prop | Type | Default |
| --- | --- | --- |
| `section` | `DirectorySectionKey` | required |
| `view` | `DirectoryManageSection` | required |
| `onBrowse` | `() => void` | required |
| `onOpen` | `(id: string) => void` | required |
| `onSetEnabled` | `(id: string, enabled: boolean) => void` |  |
| `busyId` | `string \| null` |  |
| `status` | `ReactNode` |  |
| `headerActions` | `ReactNode` |  |

### DirectoryPanel

File: [`DirectoryPanel.tsx`](../../../packages/ui/ui/src/directory/DirectoryPanel.tsx). Imported by 1 file of the web app and 1 file elsewhere. Tested in `__tests__/DirectoryPanel.removal.test.tsx`, `__tests__/DirectoryPanel.test.tsx`.

Used in: `features/directory/components/PluginsDirectory.tsx`, `packages/ui/ui/src/settings-modal/SettingsModal.tsx`.

Shown on: 98 pages (66 account, 27 chat, 5 public).

Built from: `DirectorySectionPanel`.

Described in: [components.md](../../../docs/architecture/web-frontend/components.md).

| Prop | Type | Default |
| --- | --- | --- |
| `section` | `DirectorySectionKey` | required |
| `adapter` | `DirectoryAdapter` | required |
| `openEntryId` | `string \| null` |  |
| `onOpenEntryChange` | `(entryId: string \| null) => void` |  |
| `headerActions` | `ReactNode` |  |
| `hostShowsBack` | `boolean` |  |

### DirectoryToolbar

File: [`DirectoryToolbar.tsx`](../../../packages/ui/ui/src/directory/DirectoryToolbar.tsx). Imported by 0 files of the web app and 1 file elsewhere. No test imports it.

Used in: `packages/ui/ui/src/directory/DirectoryPanel.tsx`.

Shown on: 98 pages (66 account, 27 chat, 5 public).

Built from: `Menu`, `MenuItem`, `MenuSeparator`, `SearchInput`, `Switch`.

| Prop | Type | Default |
| --- | --- | --- |
| `section` | `DirectorySectionKey` | required |
| `query` | `string` | required |
| `onQueryChange` | `(value: string) => void` | required |
| `sources` | `readonly DirectorySourceChip[]` | required |
| `sourcesHeading` | `string` |  |
| `activeSource` | `string \| null` | required |
| `onSourceChange` | `(sourceId: string \| null) => void` | required |
| `filterGroups` | `readonly DirectoryFilterGroup[]` | required |
| `selection` | `DirectoryFilterSelection` | required |
| `onToggleFilter` | `(groupId: string, value: string) => void` | required |
| `onClearFilters` | `() => void` | required |
| `sortOptions` | `readonly DirectorySortKey[]` | required |
| `sort` | `DirectorySortKey` | required |
| `onSortChange` | `(sort: DirectorySortKey) => void` | required |
| `onAddMarketplace` | `() => void` |  |
| `countLabel` | `string` |  |
| `toggles` | `readonly DirectoryToggle[]` | `[]` |
| `toggleValues` | `Readonly<Record<string, boolean>>` | `{}` |
| `onToggle` | `(id: string, checked: boolean) => void` |  |
| `autoFocusSearch` | `boolean` | `false` |
| `onSearchAutoFocused` | `() => void` |  |

### PluginDetailView

File: [`PluginDetailView.tsx`](../../../packages/ui/ui/src/directory/PluginDetailView.tsx). Imported by 0 files of the web app and 1 file elsewhere. Tested in `__tests__/PluginDetailView.test.tsx`.

Used in: `packages/ui/ui/src/directory/DirectoryPanel.tsx`.

Shown on: 98 pages (66 account, 27 chat, 5 public).

Built from: `ComponentsSummary`, `ContentsTabs`, `DetailMonogram`, `DetailRow`, `DirectoryBackLink`, `DirectoryBadge`, `DirectoryDetailHeader`, `EnabledRow` and 7 more.

| Prop | Type | Default |
| --- | --- | --- |
| `detail` | `DirectoryPluginDetail` | required |
| `onBack` | `(() => void) \| undefined` |  |
| `onInstall` | `() => void` |  |
| `onUninstall` | `() => void` |  |
| `onCopyLink` | `() => void` |  |
| `onCopyValue` | `(value: string) => Promise<void> \| void` |  |
| `onOpenHref` | `(href: string) => Promise<void> \| void` |  |
| `settings` | `DirectoryPluginSettings` |  |
| `onSetEnabled` | `(enabled: boolean) => Promise<void> \| void` |  |
| `onSetSkillEnabled` | `(skill: string, enabled: boolean) => Promise<void> \| void` |  |
| `onOpenConnector` | `(connectorId: string) => void` |  |
| `onShowPublisher` | `() => void` |  |
| `onChangeVersion` | `(option: DirectoryPluginVersionOption) => void` |  |
| `onRepair` | `(repair: DirectoryPluginRepair) => void` |  |
| `onEdit` | `() => void` |  |
| `onCustomize` | `() => void` |  |
| `onSubmit` | `() => void` |  |
| `onWithdrawSubmission` | `() => void` |  |
| `onDelete` | `() => void` |  |
| `busy` | `boolean` |  |

### SkillDetailView

File: [`SkillDetailView.tsx`](../../../packages/ui/ui/src/directory/SkillDetailView.tsx). Imported by 0 files of the web app and 1 file elsewhere. Tested in `__tests__/SkillDetailView.test.tsx`.

Used in: `packages/ui/ui/src/directory/DirectoryPanel.tsx`.

Shown on: 98 pages (66 account, 27 chat, 5 public).

Built from: `DirectoryBackLink`, `DirectoryDetailHeader`, `SkillAccessSummary`, `SkillFileBody`, `SkillFileTree`, `Spinner`, `Switch`.

| Prop | Type | Default |
| --- | --- | --- |
| `detail` | `DirectorySkillDetail` | required |
| `onBack` | `(() => void) \| undefined` |  |
| `onInstall` | `() => void` |  |
| `onUninstall` | `() => void` |  |
| `onDelete` | `() => void` |  |
| `onOpenSettings` | `() => void` |  |
| `onCopyLink` | `() => void` |  |
| `onCopyContent` | `(content: string) => void` |  |
| `onDownloadFile` | `(skillId: string, path: string) => Promise<void> \| void` |  |
| `onSetEnabled` | `(enabled: boolean) => Promise<void> \| void` |  |
| `onTryInChat` | `() => void` |  |
| `onOpenConnector` | `(connectorId: string) => void` |  |
| `renderMarkdown` | `((content: string) => ReactNode) \| undefined` |  |
| `busy` | `boolean` |  |

### CodeBlock

File: [`SkillFileViewer.tsx`](../../../packages/ui/ui/src/directory/SkillFileViewer.tsx). Imported by no other file. Tested in `__tests__/SkillFileViewer.test.tsx`.

Described in: [components.md](../../../docs/architecture/web-frontend/components.md).

| Prop | Type | Default |
| --- | --- | --- |
| `content` | `string` | required |

### RenderedBody

File: [`SkillFileViewer.tsx`](../../../packages/ui/ui/src/directory/SkillFileViewer.tsx). Imported by no other file. No test imports it.

| Prop | Type | Default |
| --- | --- | --- |
| `content` | `string` | required |

### SkillFileBody

File: [`SkillFileViewer.tsx`](../../../packages/ui/ui/src/directory/SkillFileViewer.tsx). Imported by 0 files of the web app and 1 file elsewhere. Tested in `__tests__/SkillFileViewer.test.tsx`.

Used in: `packages/ui/ui/src/directory/SkillDetailView.tsx`.

Shown on: 98 pages (66 account, 27 chat, 5 public).

Built from: `CodeBlock`, `RenderedBody`.

| Prop | Type | Default |
| --- | --- | --- |
| `path` | `string` | required |
| `content` | `string \| undefined` | required |
| `previewable` | `boolean` | required |
| `onCopy` | `(content: string) => void` |  |
| `onDownload` | `() => void` |  |
| `renderMarkdown` | `((content: string) => ReactNode) \| undefined` |  |

### SkillFileTree

File: [`SkillFileViewer.tsx`](../../../packages/ui/ui/src/directory/SkillFileViewer.tsx). Imported by 0 files of the web app and 1 file elsewhere. Tested in `__tests__/SkillFileViewer.test.tsx`.

Used in: `packages/ui/ui/src/directory/SkillDetailView.tsx`.

Shown on: 98 pages (66 account, 27 chat, 5 public).

| Prop | Type | Default |
| --- | --- | --- |
| `files` | `readonly DirectoryDetailFile[]` | required |
| `selectedPath` | `string \| undefined` | required |
| `onSelect` | `(path: string) => void` | required |

### UploadFileDialog

File: [`UploadFileDialog.tsx`](../../../packages/ui/ui/src/directory/UploadFileDialog.tsx). Imported by 1 file of the web app and 1 file elsewhere. Tested in `__tests__/UploadFileDialog.test.tsx`.

Used in: `features/directory/components/PluginsPane.tsx`, `packages/ui/ui/src/directory/DirectoryPanel.tsx`.

Shown on: 98 pages (66 account, 27 chat, 5 public).

Built from: `Alert`, `AlertDescription`, `AlertTitle`, `Dialog`, `DialogContent`, `DialogDescription`, `DialogFooter`, `DialogHeader` and 2 more.

| Prop | Type | Default |
| --- | --- | --- |
| `open` | `boolean` | required |
| `title` | `string` | required |
| `description` | `string` | required |
| `accept` | `string` | required |
| `failureCopy` | `string` | required |
| `trustNotice` | `string` |  |
| `onClose` | `() => void` | required |
| `onSubmit` | `(file: File, acknowledgedScans?: readonly string[]) => Promise<DirectoryUploadResult>` | required |

## `packages/ui/ui/src/primitives`

### Alert

File: [`Alert.tsx`](../../../packages/ui/ui/src/primitives/Alert.tsx). Imported by 3 files of the web app and 1 file elsewhere. Tested in `__tests__/Alert.test.tsx`.

Used in: `features/account-security/components/AdvancedAccountSecurityPanel.tsx`, `features/chat/components/artifacts/ArtifactPreview.tsx`, `features/settings/components/Settings/TwoFactorEnrollment.tsx`, `packages/ui/ui/src/directory/UploadFileDialog.tsx`.

Shown on: 100 pages (66 account, 27 chat, 7 public).

Described in: [components.md](../../../docs/architecture/web-frontend/components.md).

| Prop | Type | Default |
| --- | --- | --- |
| `variant` | `'default' \| 'destructive' \| 'success' \| 'warning'` | `'default'` |
| `ref` | `React.Ref<HTMLDivElement>` |  |

Also takes: `React.HTMLAttributes<HTMLDivElement>`.

Set when you leave it out: `aria-atomic` to `true`.

### AlertDescription

File: [`Alert.tsx`](../../../packages/ui/ui/src/primitives/Alert.tsx). Imported by 3 files of the web app and 1 file elsewhere. No test imports it.

Used in: `features/account-security/components/AdvancedAccountSecurityPanel.tsx`, `features/chat/components/artifacts/ArtifactPreview.tsx`, `features/settings/components/Settings/TwoFactorEnrollment.tsx`, `packages/ui/ui/src/directory/UploadFileDialog.tsx`.

Shown on: 100 pages (66 account, 27 chat, 7 public).

| Prop | Type | Default |
| --- | --- | --- |
| `ref` | `React.Ref<HTMLParagraphElement>` |  |

Also takes: `React.HTMLAttributes<HTMLParagraphElement>`.

### AlertTitle

File: [`Alert.tsx`](../../../packages/ui/ui/src/primitives/Alert.tsx). Imported by 0 files of the web app and 1 file elsewhere. No test imports it.

Used in: `packages/ui/ui/src/directory/UploadFileDialog.tsx`.

Shown on: 98 pages (66 account, 27 chat, 5 public).

| Prop | Type | Default |
| --- | --- | --- |
| `ref` | `React.Ref<HTMLParagraphElement>` |  |

Also takes: `React.HTMLAttributes<HTMLHeadingElement>`.

### AlertDialog

File: [`AlertDialog.tsx`](../../../packages/ui/ui/src/primitives/AlertDialog.tsx). Imported by 7 files of the web app and 3 files elsewhere. Tested in `__tests__/AlertDialog.openedByPointer.test.tsx`.

Used in: `features/connectors/components/ConnectorConsentDialog.tsx`, `features/schedules/components/SchedulesPage.tsx`, `features/settings/components/Settings/ApiKeys.tsx`, `features/settings/sections/AccountSection.tsx` and 6 more.

Shown on: every page.

Props: those of `AlertDialogPrimitive.Root`.

### AlertDialogAction

File: [`AlertDialog.tsx`](../../../packages/ui/ui/src/primitives/AlertDialog.tsx). Imported by 7 files of the web app and 3 files elsewhere. No test imports it.

Used in: `features/connectors/components/ConnectorConsentDialog.tsx`, `features/schedules/components/SchedulesPage.tsx`, `features/settings/components/Settings/ApiKeys.tsx`, `features/settings/sections/AccountSection.tsx` and 6 more.

Shown on: every page.

Built from: the package `@radix-ui/react-alert-dialog`.

| Prop | Type | Default |
| --- | --- | --- |
| `ref` | `React.Ref<React.ElementRef<typeof AlertDialogPrimitive.Action>>` |  |

Also takes: `React.ComponentPropsWithoutRef<typeof AlertDialogPrimitive.Action>`.

### AlertDialogCancel

File: [`AlertDialog.tsx`](../../../packages/ui/ui/src/primitives/AlertDialog.tsx). Imported by 6 files of the web app and 3 files elsewhere. Tested in `__tests__/AlertDialog.openedByPointer.test.tsx`, `__tests__/LongWordInWindow.test.tsx`.

Used in: `features/connectors/components/ConnectorConsentDialog.tsx`, `features/schedules/components/SchedulesPage.tsx`, `features/settings/sections/AccountSection.tsx`, `features/settings/sections/SharedLinksSection.tsx` and 5 more.

Shown on: every page.

Built from: the package `@radix-ui/react-alert-dialog`.

| Prop | Type | Default |
| --- | --- | --- |
| `ref` | `React.Ref<React.ElementRef<typeof AlertDialogPrimitive.Cancel>>` |  |

Also takes: `React.ComponentPropsWithoutRef<typeof AlertDialogPrimitive.Cancel>`.

### AlertDialogContent

File: [`AlertDialog.tsx`](../../../packages/ui/ui/src/primitives/AlertDialog.tsx). Imported by 7 files of the web app and 3 files elsewhere. Tested in `__tests__/AlertDialog.openedByPointer.test.tsx`, `__tests__/Dialog.test.tsx`, `__tests__/FocusReturn.test.tsx`, `__tests__/LongWordInWindow.test.tsx`.

Used in: `features/connectors/components/ConnectorConsentDialog.tsx`, `features/schedules/components/SchedulesPage.tsx`, `features/settings/components/Settings/ApiKeys.tsx`, `features/settings/sections/AccountSection.tsx` and 6 more.

Shown on: every page.

Built from: `AlertDialogOverlay`, `AlertDialogPortal`; the hook `useFocusReturn`; the package `@radix-ui/react-alert-dialog`.

Described in: [design-system.md](../../../docs/architecture/web-frontend/design-system.md).

| Prop | Type | Default |
| --- | --- | --- |
| `ref` | `React.Ref<React.ElementRef<typeof AlertDialogPrimitive.Content>>` |  |
| `opener` | `HTMLElement \| null` |  |
| `getRestoreTarget` | `() => HTMLElement \| null` |  |

Also takes: `React.ComponentPropsWithoutRef<typeof AlertDialogPrimitive.Content>`.

### AlertDialogDescription

File: [`AlertDialog.tsx`](../../../packages/ui/ui/src/primitives/AlertDialog.tsx). Imported by 7 files of the web app and 3 files elsewhere. Tested in `__tests__/AlertDialog.openedByPointer.test.tsx`, `__tests__/LongWordInWindow.test.tsx`.

Used in: `features/connectors/components/ConnectorConsentDialog.tsx`, `features/schedules/components/SchedulesPage.tsx`, `features/settings/components/Settings/ApiKeys.tsx`, `features/settings/sections/AccountSection.tsx` and 6 more.

Shown on: every page.

Built from: the package `@radix-ui/react-alert-dialog`.

| Prop | Type | Default |
| --- | --- | --- |
| `ref` | `React.Ref<React.ElementRef<typeof AlertDialogPrimitive.Description>>` |  |

Also takes: `React.ComponentPropsWithoutRef<typeof AlertDialogPrimitive.Description>`.

### AlertDialogFooter

File: [`AlertDialog.tsx`](../../../packages/ui/ui/src/primitives/AlertDialog.tsx). Imported by 7 files of the web app and 3 files elsewhere. No test imports it.

Used in: `features/connectors/components/ConnectorConsentDialog.tsx`, `features/schedules/components/SchedulesPage.tsx`, `features/settings/components/Settings/ApiKeys.tsx`, `features/settings/sections/AccountSection.tsx` and 6 more.

Shown on: every page.

Props: `React.HTMLAttributes<HTMLDivElement>`.

### AlertDialogHeader

File: [`AlertDialog.tsx`](../../../packages/ui/ui/src/primitives/AlertDialog.tsx). Imported by 7 files of the web app and 3 files elsewhere. No test imports it.

Used in: `features/connectors/components/ConnectorConsentDialog.tsx`, `features/schedules/components/SchedulesPage.tsx`, `features/settings/components/Settings/ApiKeys.tsx`, `features/settings/sections/AccountSection.tsx` and 6 more.

Shown on: every page.

Props: `React.HTMLAttributes<HTMLDivElement>`.

### AlertDialogOverlay

File: [`AlertDialog.tsx`](../../../packages/ui/ui/src/primitives/AlertDialog.tsx). Imported by no other file. Tested in `__tests__/OverlayScrim.test.tsx`.

Built from: the package `@radix-ui/react-alert-dialog`.

| Prop | Type | Default |
| --- | --- | --- |
| `ref` | `React.Ref<React.ElementRef<typeof AlertDialogPrimitive.Overlay>>` |  |

Also takes: `React.ComponentPropsWithoutRef<typeof AlertDialogPrimitive.Overlay>`.

### AlertDialogPortal

File: [`AlertDialog.tsx`](../../../packages/ui/ui/src/primitives/AlertDialog.tsx). Imported by no other file. No test imports it.

Props: those of `AlertDialogPrimitive.Portal`.

### AlertDialogTitle

File: [`AlertDialog.tsx`](../../../packages/ui/ui/src/primitives/AlertDialog.tsx). Imported by 7 files of the web app and 3 files elsewhere. Tested in `__tests__/AlertDialog.openedByPointer.test.tsx`, `__tests__/Dialog.test.tsx`, `__tests__/FocusReturn.test.tsx`, `__tests__/LongWordInWindow.test.tsx`.

Used in: `features/connectors/components/ConnectorConsentDialog.tsx`, `features/schedules/components/SchedulesPage.tsx`, `features/settings/components/Settings/ApiKeys.tsx`, `features/settings/sections/AccountSection.tsx` and 6 more.

Shown on: every page.

Built from: the package `@radix-ui/react-alert-dialog`.

| Prop | Type | Default |
| --- | --- | --- |
| `ref` | `React.Ref<React.ElementRef<typeof AlertDialogPrimitive.Title>>` |  |

Also takes: `React.ComponentPropsWithoutRef<typeof AlertDialogPrimitive.Title>`.

### AlertDialogTrigger

File: [`AlertDialog.tsx`](../../../packages/ui/ui/src/primitives/AlertDialog.tsx). Imported by no other file. No test imports it.

Props: those of `AlertDialogPrimitive.Trigger`.

### ApprovalCard

File: [`ApprovalCard.tsx`](../../../packages/ui/ui/src/primitives/ApprovalCard.tsx). Imported by 1 file of the web app and 2 files elsewhere. Tested in `__tests__/ApprovalCard.test.tsx`.

Used in: `features/schedules/components/ScheduleRunHistory.tsx`, `apps/desktop/src/features/schedules/DesktopCloudSchedules.tsx`, `packages/ui/unified-chat/src/components/tasks/TasksPage.tsx`.

Shown on: 6 pages (1 account, 5 chat).

Built from: `ApprovalAnswers`.

Described in: [components.md](../../../docs/architecture/web-frontend/components.md).

| Prop | Type | Default |
| --- | --- | --- |
| `title` | `string` | required |
| `requests` | `readonly ApprovalCardRequest[]` | required |
| `approveLabel` | `string` | required |
| `denyLabel` | `string` | required |
| `onApprove` | `() => void` | required |
| `onDeny` | `() => void` | required |
| `pending` | `boolean` | `false` |
| `meta` | `React.ReactNode` |  |
| `children` | `React.ReactNode` |  |

Also takes: `Omit<React.HTMLAttributes<HTMLDivElement>, 'title'>`.

### ApprovalAnswers

Two answers in sight, Deny and Allow; every other answer sits behind one button.

File: [`ApprovalQuestion.tsx`](../../../packages/ui/ui/src/primitives/ApprovalQuestion.tsx). Imported by 2 files of the web app and 2 files elsewhere. No test imports it.

Used in: `features/chat/components/approvals/ToolApprovalCard.tsx`, `features/code/components/ApprovalPrompt.tsx`, `packages/ui/ui/src/primitives/ApprovalCard.tsx`, `packages/ui/unified-chat/src/components/ToolCallCard.tsx`.

Shown on: 102 pages (67 account, 28 chat, 7 public).

Built from: `Button`, `DropdownMenu`, `DropdownMenuContent`, `DropdownMenuItem`, `DropdownMenuTrigger`, `Spinner`; the hook `useUiTranslation`.

Described in: [components.md](../../../docs/architecture/web-frontend/components.md), [design-system.md](../../../docs/architecture/web-frontend/design-system.md).

| Prop | Type | Default |
| --- | --- | --- |
| `allow` | `ApprovalAnswer` | required |
| `deny` | `ApprovalAnswer` | required |
| `more` | `readonly ApprovalFurtherAnswer[] \| undefined` | `[]` |
| `pending` | `boolean \| undefined` | `false` |

Also takes: `React.HTMLAttributes<HTMLDivElement>`.

### Avatar

File: [`Avatar.tsx`](../../../packages/ui/ui/src/primitives/Avatar.tsx). Imported by 1 file of the web app. Tested in `__tests__/Avatar.test.tsx`.

Used in: `shared/components/people/MemberPicker.tsx`.

Shown on: `/chat/projects`, `/chat/projects/[id]`, `/workspace/data`, `/workspace/sharing`.

Built from: the package `@radix-ui/react-avatar`.

| Prop | Type | Default |
| --- | --- | --- |
| `ref` | `React.Ref<React.ElementRef<typeof AvatarPrimitive.Root>>` |  |

Also takes: `React.ComponentPropsWithoutRef<typeof AvatarPrimitive.Root>`.

### AvatarFallback

File: [`Avatar.tsx`](../../../packages/ui/ui/src/primitives/Avatar.tsx). Imported by 1 file of the web app. Tested in `__tests__/Avatar.test.tsx`.

Used in: `shared/components/people/MemberPicker.tsx`.

Shown on: `/chat/projects`, `/chat/projects/[id]`, `/workspace/data`, `/workspace/sharing`.

Built from: the package `@radix-ui/react-avatar`.

| Prop | Type | Default |
| --- | --- | --- |
| `ref` | `React.Ref<React.ElementRef<typeof AvatarPrimitive.Fallback>>` |  |

Also takes: `React.ComponentPropsWithoutRef<typeof AvatarPrimitive.Fallback>`.

### AvatarImage

File: [`Avatar.tsx`](../../../packages/ui/ui/src/primitives/Avatar.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `shared/components/people/MemberPicker.tsx`.

Shown on: `/chat/projects`, `/chat/projects/[id]`, `/workspace/data`, `/workspace/sharing`.

Built from: the package `@radix-ui/react-avatar`.

| Prop | Type | Default |
| --- | --- | --- |
| `ref` | `React.Ref<React.ElementRef<typeof AvatarPrimitive.Image>>` |  |

Also takes: `React.ComponentPropsWithoutRef<typeof AvatarPrimitive.Image>`.

### Badge

File: [`Badge.tsx`](../../../packages/ui/ui/src/primitives/Badge.tsx). Imported by 13 files of the web app and 2 files elsewhere. No test imports it.

Used in: `app/upgrade/UpgradeChooser.tsx`, `features/agents/components/AgentDeploymentsPanel.tsx`, `features/agents/components/AgentEditorPage.tsx`, `features/chat/components/InlinePaywallCard.tsx` and 11 more.

Shown on: 100 pages (66 account, 27 chat, 7 public).

Described in: [components.md](../../../docs/architecture/web-frontend/components.md).

| Prop | Type | Default |
| --- | --- | --- |
| `variant` | `'default' \| 'secondary' \| 'destructive' \| 'outline'` | `'default'` |

Also takes: `React.HTMLAttributes<HTMLDivElement>`.

### Button

File: [`Button.tsx`](../../../packages/ui/ui/src/primitives/Button.tsx). Imported by 154 files of the web app and 37 files elsewhere. Tested in `__tests__/Button.test.tsx`.

Used in: `app/chat/from-share/[token]/ContinueSharedSession.tsx`, `app/chat/live-artifacts/LiveArtifactControls.tsx`, `app/chat/live-artifacts/LiveArtifactsView.tsx`, `app/chat/projects/[id]/page.tsx` and 187 more.

Shown on: every page.

Described in: [components.md](../../../docs/architecture/web-frontend/components.md), [design-system.md](../../../docs/architecture/web-frontend/design-system.md), [responsive-and-accessibility.md](../../../docs/architecture/web-frontend/responsive-and-accessibility.md).

| Prop | Type | Default |
| --- | --- | --- |
| `asChild` | `boolean` | `false` |
| `isLoading` | `boolean` | `false` |
| `ref` | `React.Ref<HTMLButtonElement>` |  |
| `variant` | `'default' \| 'destructive' \| 'outline' \| 'secondary' \| 'ghost' \| 'link'` | `'default'` |
| `size` | `'default' \| 'xs' \| 'sm' \| 'lg' \| 'icon'` | `'default'` |

Also takes: `React.ButtonHTMLAttributes<HTMLButtonElement>`.

### Calendar

File: [`Calendar.tsx`](../../../packages/ui/ui/src/primitives/Calendar.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/chat/components/dialogs/GlobalSearchDialog.tsx`.

Shown on: 35 pages (10 account, 25 chat).

Built from: the package `react-day-picker`.

Props: `React.ComponentProps<typeof DayPicker>`.

Set when you leave it out: `showOutsideDays` to `true`.

### Card

File: [`Card.tsx`](../../../packages/ui/ui/src/primitives/Card.tsx). Imported by 17 files of the web app. Tested in `__tests__/Card.test.tsx`.

Used in: `features/account-security/components/AdvancedAccountSecurityPanel.tsx`, `features/chat/components/InlinePaywallCard.tsx`, `features/chat/components/cards/CalculationCard.tsx`, `features/chat/components/cards/ComparisonCard.tsx` and 13 more.

Shown on: 98 pages (66 account, 27 chat, 5 public).

Described in: [components.md](../../../docs/architecture/web-frontend/components.md).

| Prop | Type | Default |
| --- | --- | --- |
| `as` | `'article' \| 'section' \| 'div'` | `'div'` |
| `ref` | `React.Ref<HTMLDivElement>` |  |

Also takes: `React.HTMLAttributes<HTMLDivElement>`.

### CardContent

File: [`Card.tsx`](../../../packages/ui/ui/src/primitives/Card.tsx). Imported by 17 files of the web app. No test imports it.

Used in: `features/account-security/components/AdvancedAccountSecurityPanel.tsx`, `features/chat/components/InlinePaywallCard.tsx`, `features/chat/components/cards/CalculationCard.tsx`, `features/chat/components/cards/ComparisonCard.tsx` and 13 more.

Shown on: 98 pages (66 account, 27 chat, 5 public).

| Prop | Type | Default |
| --- | --- | --- |
| `ref` | `React.Ref<HTMLDivElement>` |  |

Also takes: `React.HTMLAttributes<HTMLDivElement>`.

### CardDescription

File: [`Card.tsx`](../../../packages/ui/ui/src/primitives/Card.tsx). Imported by 11 files of the web app. No test imports it.

Used in: `features/account-security/components/AdvancedAccountSecurityPanel.tsx`, `features/developers/components/ProjectsPanel.tsx`, `features/developers/components/PromptsPanel.tsx`, `features/developers/components/RateLimitsPanel.tsx` and 7 more.

Shown on: 98 pages (66 account, 27 chat, 5 public).

| Prop | Type | Default |
| --- | --- | --- |
| `ref` | `React.Ref<HTMLParagraphElement>` |  |

Also takes: `React.HTMLAttributes<HTMLParagraphElement>`.

### CardFooter

File: [`Card.tsx`](../../../packages/ui/ui/src/primitives/Card.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/chat/components/InlinePaywallCard.tsx`.

Shown on: 25 chat pages, such as `/chat`, `/chat/[sessionId]`.

| Prop | Type | Default |
| --- | --- | --- |
| `ref` | `React.Ref<HTMLDivElement>` |  |

Also takes: `React.HTMLAttributes<HTMLDivElement>`.

### CardHeader

File: [`Card.tsx`](../../../packages/ui/ui/src/primitives/Card.tsx). Imported by 16 files of the web app. No test imports it.

Used in: `features/account-security/components/AdvancedAccountSecurityPanel.tsx`, `features/chat/components/InlinePaywallCard.tsx`, `features/chat/components/cards/CalculationCard.tsx`, `features/chat/components/cards/ComparisonCard.tsx` and 12 more.

Shown on: 98 pages (66 account, 27 chat, 5 public).

| Prop | Type | Default |
| --- | --- | --- |
| `ref` | `React.Ref<HTMLDivElement>` |  |

Also takes: `React.HTMLAttributes<HTMLDivElement>`.

### CardTitle

File: [`Card.tsx`](../../../packages/ui/ui/src/primitives/Card.tsx). Imported by 13 files of the web app. Tested in `__tests__/Card.test.tsx`.

Used in: `features/account-security/components/AdvancedAccountSecurityPanel.tsx`, `features/chat/components/InlinePaywallCard.tsx`, `features/developers/components/DeveloperConsolePage.tsx`, `features/developers/components/ProjectsPanel.tsx` and 9 more.

Shown on: 98 pages (66 account, 27 chat, 5 public).

| Prop | Type | Default |
| --- | --- | --- |
| `as` | `'h1' \| 'h2' \| 'h3' \| 'h4' \| 'h5' \| 'h6'` | `'h3'` |
| `ref` | `React.Ref<HTMLHeadingElement>` |  |

Also takes: `React.HTMLAttributes<HTMLHeadingElement>`.

### Checkbox

File: [`Checkbox.tsx`](../../../packages/ui/ui/src/primitives/Checkbox.tsx). Imported by 11 files of the web app and 2 files elsewhere. No test imports it.

Used in: `app/shared-artifact/[token]/ArtifactConnectorConsent.tsx`, `features/agents/components/AgentConfigForm.tsx`, `features/agents/components/AgentPublishPanel.tsx`, `features/chat/components/cards/RecipeCard.tsx` and 9 more.

Shown on: 103 pages (67 account, 29 chat, 7 public).

Built from: the package `@radix-ui/react-checkbox`.

Described in: [components.md](../../../docs/architecture/web-frontend/components.md).

| Prop | Type | Default |
| --- | --- | --- |
| `ref` | `React.Ref<React.ElementRef<typeof CheckboxPrimitive.Root>>` |  |

Also takes: `React.ComponentPropsWithoutRef<typeof CheckboxPrimitive.Root>`.

### ChipInput

File: [`ChipInput.tsx`](../../../packages/ui/ui/src/primitives/ChipInput.tsx). Imported by 2 files of the web app. Tested in `__tests__/ChipInput.imeComposition.test.tsx`.

Used in: `features/settings/sections/WorkspacePolicySection.tsx`, `features/workspace-console/components/WorkspaceConnectorPolicy.tsx`.

Shown on: `/workspace/connectors`, `/workspace/policy`.

Built from: the hook `useUiTranslation`.

Described in: [components.md](../../../docs/architecture/web-frontend/components.md).

| Prop | Type | Default |
| --- | --- | --- |
| `values` | `readonly string[]` | required |
| `onChange` | `(next: string[]) => void` | required |
| `label` | `string` | required |
| `listLabel` | `string` |  |
| `removeLabel` | `(value: string) => string` |  |
| `id` | `string` |  |
| `placeholder` | `string` |  |
| `disabled` | `boolean` | `false` |
| `maxItems` | `number` |  |
| `normalize` | `(raw: string) => string` | `(raw) => raw.trim()` |
| `validate` | `(value: string) => string \| null` |  |
| `className` | `string` |  |
| `chipClassName` | `string` |  |

### Collapsible

File: [`Collapsible.tsx`](../../../packages/ui/ui/src/primitives/Collapsible.tsx). Imported by 6 files of the web app. No test imports it.

Used in: `features/chat/components/cards/CalculationCard.tsx`, `features/chat/components/cards/StepsCard.tsx`, `features/chat/components/messages/MessageBubble.tsx`, `features/council/components/CouncilAgentsView.tsx` and 2 more.

Shown on: 98 pages (66 account, 27 chat, 5 public).

Props: those of `CollapsiblePrimitive.Root`.

### CollapsibleContent

File: [`Collapsible.tsx`](../../../packages/ui/ui/src/primitives/Collapsible.tsx). Imported by 6 files of the web app. No test imports it.

Used in: `features/chat/components/cards/CalculationCard.tsx`, `features/chat/components/cards/StepsCard.tsx`, `features/chat/components/messages/MessageBubble.tsx`, `features/council/components/CouncilAgentsView.tsx` and 2 more.

Shown on: 98 pages (66 account, 27 chat, 5 public).

Props: those of `CollapsiblePrimitive.CollapsibleContent`.

### CollapsibleTrigger

File: [`Collapsible.tsx`](../../../packages/ui/ui/src/primitives/Collapsible.tsx). Imported by 6 files of the web app. No test imports it.

Used in: `features/chat/components/cards/CalculationCard.tsx`, `features/chat/components/cards/StepsCard.tsx`, `features/chat/components/messages/MessageBubble.tsx`, `features/council/components/CouncilAgentsView.tsx` and 2 more.

Shown on: 98 pages (66 account, 27 chat, 5 public).

Props: those of `CollapsiblePrimitive.CollapsibleTrigger`.

### ConfirmDialog

File: [`ConfirmDialog.tsx`](../../../packages/ui/ui/src/primitives/ConfirmDialog.tsx). Imported by 2 files of the web app and 1 file elsewhere. No test imports it.

Used in: `features/settings/components/BulkConversationControls.tsx`, `features/settings/sections/ArchivedChatsSection.tsx`, `packages/ui/unified-chat/src/components/AgentControl.tsx`.

Shown on: 98 pages (66 account, 27 chat, 5 public).

Built from: `AlertDialog`, `AlertDialogAction`, `AlertDialogCancel`, `AlertDialogContent`, `AlertDialogDescription`, `AlertDialogFooter`, `AlertDialogHeader`, `AlertDialogTitle`.

Described in: [components.md](../../../docs/architecture/web-frontend/components.md), [pages-account-settings.md](../../../docs/architecture/web-frontend/pages-account-settings.md).

| Prop | Type | Default |
| --- | --- | --- |
| `open` | `boolean` | required |
| `onOpenChange` | `(open: boolean) => void` | required |
| `title` | `string` | required |
| `description` | `string` | required |
| `confirmText` | `string` | `'Confirm'` |
| `cancelText` | `string` | `'Cancel'` |
| `variant` | `'default' \| 'destructive'` | `'default'` |
| `onConfirm` | `() => void` | required |
| `onCancel` | `() => void` |  |
| `lang` | `string` |  |
| `dir` | `string` |  |

### Dialog

File: [`Dialog.tsx`](../../../packages/ui/ui/src/primitives/Dialog.tsx). Imported by 55 files of the web app and 14 files elsewhere. Tested in `__tests__/Dialog.test.tsx`.

Used in: `features/auth/StepUpDialog.tsx`, `features/billing/components/DowngradeReviewDialog.tsx`, `features/billing/components/UpgradeConfirmDialog.tsx`, `features/billing/components/UpgradeWaitlistDialog.tsx` and 65 more.

Shown on: every page.

Described in: [components.md](../../../docs/architecture/web-frontend/components.md).

Props: those of `DialogPrimitive.Root`.

### DialogClose

File: [`Dialog.tsx`](../../../packages/ui/ui/src/primitives/Dialog.tsx). Imported by 0 files of the web app and 6 files elsewhere. Tested in `apps/web/shared/ui/Dialog.test.tsx`.

Used in: `packages/ui/ui/src/settings-modal/SettingsModal.tsx`, `packages/ui/unified-chat/src/components/WebImageStrip.tsx`, `packages/ui/unified-chat/src/components/markdown/CodeBlock.tsx`, `packages/ui/unified-chat/src/components/markdown/MarkdownTable.tsx` and 2 more.

Shown on: 103 pages (67 account, 29 chat, 7 public).

Props: those of `DialogPrimitive.Close`.

### DialogContent

File: [`Dialog.tsx`](../../../packages/ui/ui/src/primitives/Dialog.tsx). Imported by 55 files of the web app and 14 files elsewhere. Tested in `__tests__/Dialog.test.tsx`, `__tests__/FocusReturn.test.tsx`, `__tests__/LongWordInWindow.test.tsx`.

Used in: `features/auth/StepUpDialog.tsx`, `features/billing/components/DowngradeReviewDialog.tsx`, `features/billing/components/UpgradeConfirmDialog.tsx`, `features/billing/components/UpgradeWaitlistDialog.tsx` and 65 more.

Shown on: every page.

Built from: `DialogOverlay`, `DialogPortal`; the hook `useFocusReturn`; the package `@radix-ui/react-dialog`.

Described in: [design-system.md](../../../docs/architecture/web-frontend/design-system.md).

| Prop | Type | Default |
| --- | --- | --- |
| `ref` | `React.Ref<React.ElementRef<typeof DialogPrimitive.Content>>` |  |
| `closeLabel` | `string` | `'Close dialog'` |
| `hideCloseButton` | `boolean` | `false` |
| `disableAnimation` | `boolean` | `false` |
| `overlayProps` | `React.ComponentPropsWithoutRef<typeof DialogPrimitive.Overlay> & React.HTMLAttributes<HTMLDivElement> & { [key...` |  |

Also takes: `React.ComponentPropsWithoutRef<typeof DialogPrimitive.Content>`.

### DialogDescription

File: [`Dialog.tsx`](../../../packages/ui/ui/src/primitives/Dialog.tsx). Imported by 49 files of the web app and 9 files elsewhere. Tested in `__tests__/LongWordInWindow.test.tsx`.

Used in: `features/auth/StepUpDialog.tsx`, `features/billing/components/DowngradeReviewDialog.tsx`, `features/billing/components/UpgradeConfirmDialog.tsx`, `features/billing/components/UpgradeWaitlistDialog.tsx` and 54 more.

Shown on: every page.

Built from: the package `@radix-ui/react-dialog`.

| Prop | Type | Default |
| --- | --- | --- |
| `ref` | `React.Ref<React.ElementRef<typeof DialogPrimitive.Description>>` |  |

Also takes: `React.ComponentPropsWithoutRef<typeof DialogPrimitive.Description>`.

### DialogFooter

File: [`Dialog.tsx`](../../../packages/ui/ui/src/primitives/Dialog.tsx). Imported by 16 files of the web app and 7 files elsewhere. Tested in `apps/web/shared/ui/Dialog.test.tsx`.

Used in: `features/auth/StepUpDialog.tsx`, `features/billing/components/DowngradeReviewDialog.tsx`, `features/billing/components/UpgradeConfirmDialog.tsx`, `features/chat/components/Composer/ImageMaskDialog.tsx` and 19 more.

Shown on: every page.

Described in: [components.md](../../../docs/architecture/web-frontend/components.md).

Props: `React.HTMLAttributes<HTMLDivElement>`.

### DialogHeader

File: [`Dialog.tsx`](../../../packages/ui/ui/src/primitives/Dialog.tsx). Imported by 46 files of the web app and 8 files elsewhere. Tested in `apps/web/shared/ui/Dialog.test.tsx`.

Used in: `features/auth/StepUpDialog.tsx`, `features/billing/components/DowngradeReviewDialog.tsx`, `features/billing/components/UpgradeConfirmDialog.tsx`, `features/billing/components/UpgradeWaitlistDialog.tsx` and 50 more.

Shown on: every page.

Described in: [components.md](../../../docs/architecture/web-frontend/components.md).

Props: `React.HTMLAttributes<HTMLDivElement>`.

### DialogOverlay

File: [`Dialog.tsx`](../../../packages/ui/ui/src/primitives/Dialog.tsx). Imported by no other file. Tested in `__tests__/OverlayScrim.test.tsx`.

Built from: the package `@radix-ui/react-dialog`.

| Prop | Type | Default |
| --- | --- | --- |
| `ref` | `React.Ref<React.ElementRef<typeof DialogPrimitive.Overlay>>` |  |
| `disableAnimation` | `boolean` | `false` |

Also takes: `React.ComponentPropsWithoutRef<typeof DialogPrimitive.Overlay>`.

### DialogPortal

File: [`Dialog.tsx`](../../../packages/ui/ui/src/primitives/Dialog.tsx). Imported by no other file. No test imports it.

Props: those of `DialogPrimitive.Portal`.

### DialogTitle

File: [`Dialog.tsx`](../../../packages/ui/ui/src/primitives/Dialog.tsx). Imported by 55 files of the web app and 14 files elsewhere. Tested in `__tests__/Dialog.test.tsx`, `__tests__/FocusReturn.test.tsx`, `__tests__/LongWordInWindow.test.tsx`.

Used in: `features/auth/StepUpDialog.tsx`, `features/billing/components/DowngradeReviewDialog.tsx`, `features/billing/components/UpgradeConfirmDialog.tsx`, `features/billing/components/UpgradeWaitlistDialog.tsx` and 65 more.

Shown on: every page.

Built from: the package `@radix-ui/react-dialog`.

Described in: [components.md](../../../docs/architecture/web-frontend/components.md), [design-system.md](../../../docs/architecture/web-frontend/design-system.md).

| Prop | Type | Default |
| --- | --- | --- |
| `ref` | `React.Ref<React.ElementRef<typeof DialogPrimitive.Title>>` |  |

Also takes: `React.ComponentPropsWithoutRef<typeof DialogPrimitive.Title>`.

### DialogTrigger

File: [`Dialog.tsx`](../../../packages/ui/ui/src/primitives/Dialog.tsx). Imported by 2 files of the web app and 1 file elsewhere. Tested in `apps/web/shared/ui/Dialog.test.tsx`.

Used in: `features/code/CloudCodePage.tsx`, `features/desktop-host/components/DesktopBrowserSignIn.tsx`, `packages/ui/unified-chat/src/components/markdown/MermaidDiagram.tsx`.

Shown on: 106 pages (70 account, 29 chat, 7 public).

Props: those of `DialogPrimitive.Trigger`.

### Drawer

File: [`Drawer.tsx`](../../../packages/ui/ui/src/primitives/Drawer.tsx). Imported by 1 file of the web app. Tested in `__tests__/Drawer.test.tsx`.

Used in: `features/chat/components/Composer/ComposerFooter.tsx`.

Shown on: 25 chat pages, such as `/chat`, `/chat/[sessionId]`.

Built from: the package `vaul`.

Described in: [components.md](../../../docs/architecture/web-frontend/components.md).

Props: `React.ComponentProps<typeof DrawerPrimitive.Root>`.

Set when you leave it out: `shouldScaleBackground` to `true`.

### DrawerClose

File: [`Drawer.tsx`](../../../packages/ui/ui/src/primitives/Drawer.tsx). Imported by no other file. No test imports it.

Props: those of `DrawerPrimitive.Close`.

### DrawerContent

File: [`Drawer.tsx`](../../../packages/ui/ui/src/primitives/Drawer.tsx). Imported by 1 file of the web app. Tested in `__tests__/Drawer.test.tsx`.

Used in: `features/chat/components/Composer/ComposerFooter.tsx`.

Shown on: 25 chat pages, such as `/chat`, `/chat/[sessionId]`.

Built from: `DrawerOverlay`, `DrawerPortal`; the package `vaul`.

| Prop | Type | Default |
| --- | --- | --- |
| `ref` | `React.Ref<HTMLDivElement>` |  |

Also takes: `React.ComponentPropsWithoutRef<typeof DrawerPrimitive.Content>`.

### DrawerDescription

File: [`Drawer.tsx`](../../../packages/ui/ui/src/primitives/Drawer.tsx). Imported by no other file. Tested in `__tests__/Drawer.test.tsx`.

Built from: the package `vaul`.

| Prop | Type | Default |
| --- | --- | --- |
| `ref` | `React.Ref<HTMLParagraphElement>` |  |

Also takes: `React.ComponentPropsWithoutRef<typeof DrawerPrimitive.Description>`.

### DrawerFooter

File: [`Drawer.tsx`](../../../packages/ui/ui/src/primitives/Drawer.tsx). Imported by no other file. No test imports it.

Props: `React.HTMLAttributes<HTMLDivElement>`.

### DrawerHeader

File: [`Drawer.tsx`](../../../packages/ui/ui/src/primitives/Drawer.tsx). Imported by no other file. No test imports it.

Props: `React.HTMLAttributes<HTMLDivElement>`.

### DrawerOverlay

File: [`Drawer.tsx`](../../../packages/ui/ui/src/primitives/Drawer.tsx). Imported by no other file. Tested in `__tests__/OverlayScrim.test.tsx`.

Built from: the package `vaul`.

| Prop | Type | Default |
| --- | --- | --- |
| `ref` | `React.Ref<HTMLDivElement>` |  |

Also takes: `React.ComponentPropsWithoutRef<typeof DrawerPrimitive.Overlay>`.

### DrawerPortal

File: [`Drawer.tsx`](../../../packages/ui/ui/src/primitives/Drawer.tsx). Imported by no other file. No test imports it.

Props: those of `DrawerPrimitive.Portal`.

### DrawerTitle

File: [`Drawer.tsx`](../../../packages/ui/ui/src/primitives/Drawer.tsx). Imported by 1 file of the web app. Tested in `__tests__/Drawer.test.tsx`.

Used in: `features/chat/components/Composer/ComposerFooter.tsx`.

Shown on: 25 chat pages, such as `/chat`, `/chat/[sessionId]`.

Built from: the package `vaul`.

| Prop | Type | Default |
| --- | --- | --- |
| `ref` | `React.Ref<HTMLHeadingElement>` |  |

Also takes: `React.ComponentPropsWithoutRef<typeof DrawerPrimitive.Title>`.

### DrawerTrigger

File: [`Drawer.tsx`](../../../packages/ui/ui/src/primitives/Drawer.tsx). Imported by no other file. No test imports it.

Props: those of `DrawerPrimitive.Trigger`.

### DropdownMenu

File: [`DropdownMenu.tsx`](../../../packages/ui/ui/src/primitives/DropdownMenu.tsx). Imported by 28 files of the web app and 3 files elsewhere. Tested in `__tests__/DropdownMenu.test.tsx`.

Used in: `app/chat/live-artifacts/LiveArtifactControls.tsx`, `app/chat/live-artifacts/LiveArtifactsView.tsx`, `app/chat/projects/page.tsx`, `app/gallery/GalleryClient.tsx` and 27 more.

Shown on: 102 pages (67 account, 28 chat, 7 public).

Described in: [components.md](../../../docs/architecture/web-frontend/components.md).

Props: those of `DropdownMenuPrimitive.Root`.

### DropdownMenuCheckboxItem

File: [`DropdownMenu.tsx`](../../../packages/ui/ui/src/primitives/DropdownMenu.tsx). Imported by 2 files of the web app. No test imports it.

Used in: `features/code/components/CodeChangesPanel.tsx`, `features/code/components/LocalSessionsSection.tsx`.

Shown on: `/code`, `/code/[sessionId]`.

Built from: the package `@radix-ui/react-dropdown-menu`.

| Prop | Type | Default |
| --- | --- | --- |
| `ref` | `React.Ref<React.ElementRef<typeof DropdownMenuPrimitive.CheckboxItem>>` |  |

Also takes: `React.ComponentPropsWithoutRef<typeof DropdownMenuPrimitive.CheckboxItem>`.

### DropdownMenuContent

File: [`DropdownMenu.tsx`](../../../packages/ui/ui/src/primitives/DropdownMenu.tsx). Imported by 27 files of the web app and 3 files elsewhere. Tested in `__tests__/DropdownMenu.test.tsx`, `__tests__/FocusReturn.test.tsx`.

Used in: `app/chat/live-artifacts/LiveArtifactControls.tsx`, `app/chat/live-artifacts/LiveArtifactsView.tsx`, `app/chat/projects/page.tsx`, `app/gallery/GalleryClient.tsx` and 26 more.

Shown on: 102 pages (67 account, 28 chat, 7 public).

Built from: the hooks `usePortalContainer`, `useRememberMenuButton`; the package `@radix-ui/react-dropdown-menu`.

| Prop | Type | Default |
| --- | --- | --- |
| `ref` | `React.Ref<React.ElementRef<typeof DropdownMenuPrimitive.Content>>` |  |

Also takes: `React.ComponentPropsWithoutRef<typeof DropdownMenuPrimitive.Content>`.

Set when you leave it out: `sideOffset` to `4`, `collisionPadding` to `8`.

### DropdownMenuGroup

File: [`DropdownMenu.tsx`](../../../packages/ui/ui/src/primitives/DropdownMenu.tsx). Imported by no other file. No test imports it.

Props: those of `DropdownMenuPrimitive.Group`.

### DropdownMenuItem

File: [`DropdownMenu.tsx`](../../../packages/ui/ui/src/primitives/DropdownMenu.tsx). Imported by 25 files of the web app and 3 files elsewhere. Tested in `__tests__/DropdownMenu.test.tsx`, `__tests__/FocusReturn.test.tsx`.

Used in: `app/chat/live-artifacts/LiveArtifactControls.tsx`, `app/chat/live-artifacts/LiveArtifactsView.tsx`, `app/chat/projects/page.tsx`, `features/chat/components/ChatsAndTasksList.tsx` and 24 more.

Shown on: 102 pages (67 account, 28 chat, 7 public).

Built from: the package `@radix-ui/react-dropdown-menu`.

| Prop | Type | Default |
| --- | --- | --- |
| `inset` | `boolean` |  |
| `ref` | `React.Ref<React.ElementRef<typeof DropdownMenuPrimitive.Item>>` |  |

Also takes: `React.ComponentPropsWithoutRef<typeof DropdownMenuPrimitive.Item>`.

### DropdownMenuLabel

File: [`DropdownMenu.tsx`](../../../packages/ui/ui/src/primitives/DropdownMenu.tsx). Imported by 11 files of the web app and 1 file elsewhere. No test imports it.

Used in: `app/gallery/GalleryClient.tsx`, `features/chat/components/Composer/PermissionMenu.tsx`, `features/chat/components/messages/MessageBubble.tsx`, `features/code/components/CodeChangesPanel.tsx` and 8 more.

Shown on: 38 pages (11 account, 25 chat, 2 public).

Built from: the package `@radix-ui/react-dropdown-menu`.

| Prop | Type | Default |
| --- | --- | --- |
| `inset` | `boolean` |  |
| `ref` | `React.Ref<React.ElementRef<typeof DropdownMenuPrimitive.Label>>` |  |

Also takes: `React.ComponentPropsWithoutRef<typeof DropdownMenuPrimitive.Label>`.

### DropdownMenuPortal

File: [`DropdownMenu.tsx`](../../../packages/ui/ui/src/primitives/DropdownMenu.tsx). Imported by no other file. No test imports it.

Props: those of `DropdownMenuPrimitive.Portal`.

### DropdownMenuRadioGroup

File: [`DropdownMenu.tsx`](../../../packages/ui/ui/src/primitives/DropdownMenu.tsx). Imported by 11 files of the web app. Tested in `__tests__/DropdownMenu.test.tsx`.

Used in: `app/gallery/GalleryClient.tsx`, `features/chat/components/ChatsAndTasksList.tsx`, `features/chat/components/Composer/PermissionMenu.tsx`, `features/chat/components/artifacts/RenderedPages.tsx` and 7 more.

Shown on: 38 pages (10 account, 26 chat, 2 public).

Props: those of `DropdownMenuPrimitive.RadioGroup`.

### DropdownMenuRadioItem

File: [`DropdownMenu.tsx`](../../../packages/ui/ui/src/primitives/DropdownMenu.tsx). Imported by 11 files of the web app. Tested in `__tests__/DropdownMenu.test.tsx`.

Used in: `app/gallery/GalleryClient.tsx`, `features/chat/components/ChatsAndTasksList.tsx`, `features/chat/components/Composer/PermissionMenu.tsx`, `features/chat/components/artifacts/RenderedPages.tsx` and 7 more.

Shown on: 38 pages (10 account, 26 chat, 2 public).

Built from: the package `@radix-ui/react-dropdown-menu`.

| Prop | Type | Default |
| --- | --- | --- |
| `ref` | `React.Ref<React.ElementRef<typeof DropdownMenuPrimitive.RadioItem>>` |  |

Also takes: `React.ComponentPropsWithoutRef<typeof DropdownMenuPrimitive.RadioItem>`.

### DropdownMenuSeparator

File: [`DropdownMenu.tsx`](../../../packages/ui/ui/src/primitives/DropdownMenu.tsx). Imported by 13 files of the web app and 1 file elsewhere. No test imports it.

Used in: `app/gallery/GalleryClient.tsx`, `features/chat/components/Composer/PermissionMenu.tsx`, `features/chat/components/ConversationTitleMenu.tsx`, `features/chat/components/messages/MessageBubble.tsx` and 10 more.

Shown on: 38 pages (11 account, 25 chat, 2 public).

Built from: the package `@radix-ui/react-dropdown-menu`.

| Prop | Type | Default |
| --- | --- | --- |
| `ref` | `React.Ref<React.ElementRef<typeof DropdownMenuPrimitive.Separator>>` |  |

Also takes: `React.ComponentPropsWithoutRef<typeof DropdownMenuPrimitive.Separator>`.

### DropdownMenuShortcut

File: [`DropdownMenu.tsx`](../../../packages/ui/ui/src/primitives/DropdownMenu.tsx). Imported by 2 files of the web app. Tested in `__tests__/DropdownMenu.test.tsx`.

Used in: `features/chat/components/Composer/PermissionMenu.tsx`, `features/code/components/CodeSendMenu.tsx`.

Shown on: 27 pages (2 account, 25 chat).

Described in: [components.md](../../../docs/architecture/web-frontend/components.md).

Props: `React.HTMLAttributes<HTMLSpanElement>`.

### DropdownMenuSub

File: [`DropdownMenu.tsx`](../../../packages/ui/ui/src/primitives/DropdownMenu.tsx). Imported by 3 files of the web app. Tested in `__tests__/DropdownMenu.test.tsx`, `__tests__/FocusReturn.test.tsx`.

Used in: `features/chat/components/ConversationTitleMenu.tsx`, `features/code/components/CodeSessionMenu.tsx`, `shared/components/layout/AccountMenuItems.tsx`.

Shown on: 35 pages (10 account, 25 chat).

Props: those of `DropdownMenuPrimitive.Sub`.

### DropdownMenuSubContent

File: [`DropdownMenu.tsx`](../../../packages/ui/ui/src/primitives/DropdownMenu.tsx). Imported by 3 files of the web app. Tested in `__tests__/DropdownMenu.test.tsx`, `__tests__/FocusReturn.test.tsx`.

Used in: `features/chat/components/ConversationTitleMenu.tsx`, `features/code/components/CodeSessionMenu.tsx`, `shared/components/layout/AccountMenuItems.tsx`.

Shown on: 35 pages (10 account, 25 chat).

Built from: the package `@radix-ui/react-dropdown-menu`.

| Prop | Type | Default |
| --- | --- | --- |
| `ref` | `React.Ref<React.ElementRef<typeof DropdownMenuPrimitive.SubContent>>` |  |

Also takes: `React.ComponentPropsWithoutRef<typeof DropdownMenuPrimitive.SubContent>`.

### DropdownMenuSubTrigger

File: [`DropdownMenu.tsx`](../../../packages/ui/ui/src/primitives/DropdownMenu.tsx). Imported by 3 files of the web app. Tested in `__tests__/DropdownMenu.test.tsx`, `__tests__/FocusReturn.test.tsx`.

Used in: `features/chat/components/ConversationTitleMenu.tsx`, `features/code/components/CodeSessionMenu.tsx`, `shared/components/layout/AccountMenuItems.tsx`.

Shown on: 35 pages (10 account, 25 chat).

Built from: the package `@radix-ui/react-dropdown-menu`.

| Prop | Type | Default |
| --- | --- | --- |
| `inset` | `boolean` |  |
| `ref` | `React.Ref<React.ElementRef<typeof DropdownMenuPrimitive.SubTrigger>>` |  |

Also takes: `React.ComponentPropsWithoutRef<typeof DropdownMenuPrimitive.SubTrigger>`.

### DropdownMenuTrigger

File: [`DropdownMenu.tsx`](../../../packages/ui/ui/src/primitives/DropdownMenu.tsx). Imported by 28 files of the web app and 3 files elsewhere. Tested in `__tests__/DropdownMenu.test.tsx`, `__tests__/FocusReturn.test.tsx`.

Used in: `app/chat/live-artifacts/LiveArtifactControls.tsx`, `app/chat/live-artifacts/LiveArtifactsView.tsx`, `app/chat/projects/page.tsx`, `app/gallery/GalleryClient.tsx` and 27 more.

Shown on: 102 pages (67 account, 28 chat, 7 public).

Props: those of `DropdownMenuPrimitive.Trigger`.

### EmptyState

A place with nothing in it yet: one title, one sentence, one button.

File: [`EmptyState.tsx`](../../../packages/ui/ui/src/primitives/EmptyState.tsx). Imported by 17 files of the web app and 4 files elsewhere. Tested in `__tests__/PageFrame.test.tsx`.

Used in: `features/admin/components/SupportTicketQueuePanel.tsx`, `features/agents/components/AgentsPage.tsx`, `features/chat/components/ChatsAndTasksList.tsx`, `features/chat/components/artifacts/ArtifactsPanel.tsx` and 17 more.

Shown on: 100 pages (66 account, 27 chat, 7 public).

Built from: `Button`.

Described in: [components.md](../../../docs/architecture/web-frontend/components.md).

| Prop | Type | Default |
| --- | --- | --- |
| `icon` | `React.ElementType` |  |
| `title` | `string` | required |
| `description` | `React.ReactNode` |  |
| `action` | `EmptyStateAction \| React.ReactElement \| null \| undefined` |  |

Also takes: `Omit<React.ComponentPropsWithoutRef<'div'>, 'title'>`.

### Input

File: [`Input.tsx`](../../../packages/ui/ui/src/primitives/Input.tsx). Imported by 34 files of the web app and 3 files elsewhere. Tested in `__tests__/Input.test.tsx`.

Used in: `features/account-security/components/AdvancedAccountSecurityPanel.tsx`, `features/agents/components/AgentConfigForm.tsx`, `features/agents/components/AgentPublishPanel.tsx`, `features/agents/components/AgentSkillSelection.tsx` and 33 more.

Shown on: every page.

Described in: [components.md](../../../docs/architecture/web-frontend/components.md).

| Prop | Type | Default |
| --- | --- | --- |
| `hasError` | `boolean` |  |
| `errorMessageId` | `string` |  |
| `ref` | `React.Ref<HTMLInputElement>` |  |

Also takes: `React.InputHTMLAttributes<HTMLInputElement>`.

### Label

File: [`Label.tsx`](../../../packages/ui/ui/src/primitives/Label.tsx). Imported by 35 files of the web app and 2 files elsewhere. No test imports it.

Used in: `features/agents/components/AgentConfigForm.tsx`, `features/agents/components/AgentManagePanel.tsx`, `features/agents/components/AgentPublishPanel.tsx`, `features/agents/components/AgentSkillSelection.tsx` and 33 more.

Shown on: every page.

Built from: the package `@radix-ui/react-label`.

Described in: [components.md](../../../docs/architecture/web-frontend/components.md).

| Prop | Type | Default |
| --- | --- | --- |
| `ref` | `React.Ref<React.ElementRef<typeof LabelPrimitive.Root>>` |  |

Also takes: `React.ComponentPropsWithoutRef<typeof LabelPrimitive.Root>`, `VariantProps<typeof labelVariants>`.

### ModelBadge

File: [`ModelBadge.tsx`](../../../packages/ui/ui/src/primitives/ModelBadge.tsx). Imported by 1 file of the web app. Tested in `__tests__/ModelBadge.test.tsx`.

Used in: `features/chat/components/share/SharedSessionViewer.tsx`.

Shown on: `/share/[token]`.

Described in: [components.md](../../../docs/architecture/web-frontend/components.md).

| Prop | Type | Default |
| --- | --- | --- |
| `label` | `string` | required |

Also takes: `React.HTMLAttributes<HTMLSpanElement>`.

### NoticeCard

File: [`NoticeCard.tsx`](../../../packages/ui/ui/src/primitives/NoticeCard.tsx). Imported by 10 files of the web app and 2 files elsewhere. Tested in `__tests__/NoticeCard.test.tsx`.

Used in: `features/chat/components/Composer/ChatComposerNew.tsx`, `features/chat/components/ImageTranscriptRecoveryNotice.tsx`, `features/chat/components/UnavailableModelNotice.tsx`, `features/chat/components/work-session/AgiWorkAutonomyNotice.tsx` and 8 more.

Shown on: 99 pages (66 account, 27 chat, 6 public).

Built from: the hook `useUiTranslation`.

Described in: [components.md](../../../docs/architecture/web-frontend/components.md), [pages-chat-message-box.md](../../../docs/architecture/web-frontend/pages-chat-message-box.md), [responsive-and-accessibility.md](../../../docs/architecture/web-frontend/responsive-and-accessibility.md).

| Prop | Type | Default |
| --- | --- | --- |
| `role` | `'status' \| 'alert' \| undefined` |  |
| `icon` | `React.ComponentType<{ className?: string; 'aria-hidden'?: boolean \| 'true' \| 'false' }>` | required |
| `title` | `React.ReactNode` | required |
| `detail` | `React.ReactNode` |  |
| `failed` | `boolean` | `false` |
| `actions` | `readonly NoticeCardAction[]` | `[]` |
| `actionSlot` | `React.ReactNode` |  |
| `onDismiss` | `(() => void) \| undefined` |  |
| `dismissLabel` | `string \| undefined` |  |

Also takes: `Omit<React.HTMLAttributes<HTMLDivElement>, 'title' \| 'role'>`.

### PageFrame

File: [`PageFrame.tsx`](../../../packages/ui/ui/src/primitives/PageFrame.tsx). Imported by 12 files of the web app. Tested in `__tests__/PageFrame.test.tsx`.

Used in: `app/chat/projects/page.tsx`, `features/agents/components/AgentsPage.tsx`, `features/chat/components/ChatsAndTasksList.tsx`, `features/developers/components/DeveloperConsolePage.tsx` and 8 more.

Shown on: 36 pages (10 account, 26 chat).

Described in: [components.md](../../../docs/architecture/web-frontend/components.md), [design-system.md](../../../docs/architecture/web-frontend/design-system.md), [implementation.md](../../../docs/architecture/web-frontend/implementation.md), [pages-account-work.md](../../../docs/architecture/web-frontend/pages-account-work.md), [pages-chat-other-views.md](../../../docs/architecture/web-frontend/pages-chat-other-views.md), [responsive-and-accessibility.md](../../../docs/architecture/web-frontend/responsive-and-accessibility.md).

Props: `React.ComponentPropsWithoutRef<'div'>`.

### PageHeader

File: [`PageFrame.tsx`](../../../packages/ui/ui/src/primitives/PageFrame.tsx). Imported by 14 files of the web app and 2 files elsewhere. Tested in `__tests__/PageFrame.test.tsx`.

Used in: `app/chat/live-artifacts/LiveArtifactsView.tsx`, `app/chat/projects/page.tsx`, `features/agents/components/AgentsPage.tsx`, `features/chat/components/ChatsAndTasksList.tsx` and 12 more.

Shown on: 39 pages (11 account, 26 chat, 2 public).

Described in: [components.md](../../../docs/architecture/web-frontend/components.md), [design-system.md](../../../docs/architecture/web-frontend/design-system.md), [implementation.md](../../../docs/architecture/web-frontend/implementation.md).

| Prop | Type | Default |
| --- | --- | --- |
| `title` | `React.ReactNode` | required |
| `description` | `React.ReactNode` |  |
| `actions` | `React.ReactNode` |  |

### Pagination

File: [`Pagination.tsx`](../../../packages/ui/ui/src/primitives/Pagination.tsx). Imported by no other file. Tested in `__tests__/Pagination.i18nCatalogue.test.tsx`, `__tests__/Pagination.test.tsx`.

Built from: the hook `useUiTranslation`.

Described in: [components.md](../../../docs/architecture/web-frontend/components.md).

Props: `React.ComponentProps<'nav'>`.

### PaginationContent

File: [`Pagination.tsx`](../../../packages/ui/ui/src/primitives/Pagination.tsx). Imported by no other file. Tested in `__tests__/Pagination.i18nCatalogue.test.tsx`, `__tests__/Pagination.test.tsx`.

| Prop | Type | Default |
| --- | --- | --- |
| `ref` | `React.Ref<HTMLUListElement>` |  |

Also takes: `React.ComponentProps<'ul'>`.

### PaginationEllipsis

File: [`Pagination.tsx`](../../../packages/ui/ui/src/primitives/Pagination.tsx). Imported by no other file. No test imports it.

Props: `React.ComponentProps<'span'>`.

### PaginationItem

File: [`Pagination.tsx`](../../../packages/ui/ui/src/primitives/Pagination.tsx). Imported by no other file. Tested in `__tests__/Pagination.i18nCatalogue.test.tsx`, `__tests__/Pagination.test.tsx`.

| Prop | Type | Default |
| --- | --- | --- |
| `ref` | `React.Ref<HTMLLIElement>` |  |

Also takes: `React.ComponentProps<'li'>`.

### PaginationLink

File: [`Pagination.tsx`](../../../packages/ui/ui/src/primitives/Pagination.tsx). Imported by no other file. Tested in `__tests__/Pagination.test.tsx`.

| Prop | Type | Default |
| --- | --- | --- |
| `isActive` | `boolean` |  |
| `size` | `'default' \| 'xs' \| 'sm' \| 'lg' \| 'icon'` | `'icon'` |

Also takes: `Pick<ButtonProps, 'size'>`, `React.ComponentProps<'a'>`.

### PaginationNext

File: [`Pagination.tsx`](../../../packages/ui/ui/src/primitives/Pagination.tsx). Imported by no other file. Tested in `__tests__/Pagination.test.tsx`.

Built from: `PaginationLink`; the hook `useUiTranslation`.

Props: `React.ComponentProps<typeof PaginationLink>`.

### PaginationPrevious

File: [`Pagination.tsx`](../../../packages/ui/ui/src/primitives/Pagination.tsx). Imported by no other file. Tested in `__tests__/Pagination.i18nCatalogue.test.tsx`, `__tests__/Pagination.test.tsx`.

Built from: `PaginationLink`; the hook `useUiTranslation`.

Props: `React.ComponentProps<typeof PaginationLink>`.

### Popover

File: [`Popover.tsx`](../../../packages/ui/ui/src/primitives/Popover.tsx). Imported by 14 files of the web app. Tested in `__tests__/Popover.test.tsx`.

Used in: `features/chat/components/Composer/ComposerFooter.tsx`, `features/chat/components/TemporaryChatState.tsx`, `features/chat/components/dialogs/GlobalSearchDialog.tsx`, `features/chat/components/side-panel/Overview.tsx` and 10 more.

Shown on: 98 pages (66 account, 27 chat, 5 public).

Described in: [components.md](../../../docs/architecture/web-frontend/components.md).

Props: those of `PopoverPrimitive.Root`.

### PopoverAnchor

File: [`Popover.tsx`](../../../packages/ui/ui/src/primitives/Popover.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/notifications/components/NotificationBell.tsx`.

Shown on: 35 pages (10 account, 25 chat).

Props: those of `PopoverPrimitive.Anchor`.

### PopoverContent

File: [`Popover.tsx`](../../../packages/ui/ui/src/primitives/Popover.tsx). Imported by 14 files of the web app. Tested in `__tests__/Popover.test.tsx`.

Used in: `features/chat/components/Composer/ComposerFooter.tsx`, `features/chat/components/TemporaryChatState.tsx`, `features/chat/components/dialogs/GlobalSearchDialog.tsx`, `features/chat/components/side-panel/Overview.tsx` and 10 more.

Shown on: 98 pages (66 account, 27 chat, 5 public).

Built from: the package `@radix-ui/react-popover`.

| Prop | Type | Default |
| --- | --- | --- |
| `ref` | `React.Ref<React.ElementRef<typeof PopoverPrimitive.Content>>` |  |

Also takes: `React.ComponentPropsWithoutRef<typeof PopoverPrimitive.Content>`.

Set when you leave it out: `align` to `'center'`, `sideOffset` to `4`, `collisionPadding` to `8`.

### PopoverTrigger

File: [`Popover.tsx`](../../../packages/ui/ui/src/primitives/Popover.tsx). Imported by 13 files of the web app. Tested in `__tests__/Popover.test.tsx`.

Used in: `features/chat/components/Composer/ComposerFooter.tsx`, `features/chat/components/TemporaryChatState.tsx`, `features/chat/components/dialogs/GlobalSearchDialog.tsx`, `features/chat/components/side-panel/Overview.tsx` and 9 more.

Shown on: 98 pages (66 account, 27 chat, 5 public).

Props: those of `PopoverPrimitive.Trigger`.

### PortalContainerProvider

File: [`PortalContainer.tsx`](../../../packages/ui/ui/src/primitives/PortalContainer.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/desktop-host/components/PanelWindow.tsx`.

Shown on: 26 pages (1 account, 25 chat).

Built from: `PortalContainerContext`.

| Prop | Type | Default |
| --- | --- | --- |
| `container` | `HTMLElement \| null` | required |
| `children` | `React.ReactNode` | required |

### Progress

File: [`Progress.tsx`](../../../packages/ui/ui/src/primitives/Progress.tsx). Imported by 4 files of the web app. No test imports it.

Used in: `app/upgrade/UpgradeChooser.tsx`, `features/chat/components/cards/StepsCard.tsx`, `features/council/components/CouncilUsageView.tsx`, `features/settings/sections/UsageSection.tsx`.

Shown on: 98 pages (66 account, 27 chat, 5 public).

Described in: [components.md](../../../docs/architecture/web-frontend/components.md).

| Prop | Type | Default |
| --- | --- | --- |
| `value` | `number` | `0` |
| `max` | `number` | `100` |
| `indicatorClassName` | `string` |  |
| `ref` | `React.Ref<HTMLDivElement>` |  |

Also takes: `React.HTMLAttributes<HTMLDivElement>`.

### PromptDialog

File: [`PromptDialog.tsx`](../../../packages/ui/ui/src/primitives/PromptDialog.tsx). Imported by no other file. Tested in `__tests__/Dialog.test.tsx`.

Built from: `Button`, `Dialog`, `DialogContent`, `DialogDescription`, `DialogFooter`, `DialogHeader`, `DialogTitle`, `Input` and 1 more.

Described in: [components.md](../../../docs/architecture/web-frontend/components.md).

| Prop | Type | Default |
| --- | --- | --- |
| `open` | `boolean` | required |
| `onOpenChange` | `(open: boolean) => void` | required |
| `title` | `string` | required |
| `description` | `string` |  |
| `label` | `string` |  |
| `placeholder` | `string` |  |
| `defaultValue` | `string` | `''` |
| `confirmText` | `string` | `'OK'` |
| `cancelText` | `string` | `'Cancel'` |
| `onConfirm` | `(value: string) => void` | required |
| `onCancel` | `() => void` |  |

### RadioGroup

File: [`RadioGroup.tsx`](../../../packages/ui/ui/src/primitives/RadioGroup.tsx). Imported by 6 files of the web app. Tested in `__tests__/RadioGroup.test.tsx`.

Used in: `features/agents/components/AgentSkillSelection.tsx`, `features/chat/components/messages/ReportResponseDialog.tsx`, `features/code/components/CodeShareDialog.tsx`, `features/code/components/LocalMemoryControl.tsx` and 2 more.

Shown on: 29 pages (4 account, 25 chat).

Built from: the package `@radix-ui/react-radio-group`.

Described in: [components.md](../../../docs/architecture/web-frontend/components.md).

| Prop | Type | Default |
| --- | --- | --- |
| `ref` | `React.Ref<React.ElementRef<typeof RadioGroupPrimitive.Root>>` |  |

Also takes: `React.ComponentPropsWithoutRef<typeof RadioGroupPrimitive.Root>`.

### RadioGroupItem

File: [`RadioGroup.tsx`](../../../packages/ui/ui/src/primitives/RadioGroup.tsx). Imported by 6 files of the web app. Tested in `__tests__/RadioGroup.test.tsx`.

Used in: `features/agents/components/AgentSkillSelection.tsx`, `features/chat/components/messages/ReportResponseDialog.tsx`, `features/code/components/CodeShareDialog.tsx`, `features/code/components/LocalMemoryControl.tsx` and 2 more.

Shown on: 29 pages (4 account, 25 chat).

Built from: the package `@radix-ui/react-radio-group`.

| Prop | Type | Default |
| --- | --- | --- |
| `ref` | `React.Ref<React.ElementRef<typeof RadioGroupPrimitive.Item>>` |  |

Also takes: `React.ComponentPropsWithoutRef<typeof RadioGroupPrimitive.Item>`.

### ResizeHandle

File: [`ResizeHandle.tsx`](../../../packages/ui/ui/src/primitives/ResizeHandle.tsx). Imported by no other file. No test imports it.

Described in: [components.md](../../../docs/architecture/web-frontend/components.md).

| Prop | Type | Default |
| --- | --- | --- |
| `onResize` | `(newWidth: number) => void` | required |
| `width` | `number` | required |
| `minWidth` | `number` | `200` |
| `maxWidth` | `number` | `800` |
| `direction` | `'left' \| 'right'` | `'right'` |
| `className` | `string` |  |
| `isResizing` | `(resizing: boolean) => void` |  |

### RunningRing

The one mark for work in progress, drawn beside the words that name it.

File: [`RunningRing.tsx`](../../../packages/ui/ui/src/primitives/RunningRing.tsx). Imported by 5 files of the web app and 2 files elsewhere. No test imports it.

Used in: `features/chat/components/messages/MessageBubble.tsx`, `features/chat/components/messages/ToolTimeline.tsx`, `features/code/components/CodeLiveLine.tsx`, `features/code/components/CodeRailRow.tsx` and 3 more.

Shown on: 101 pages (66 account, 28 chat, 7 public).

Described in: [components.md](../../../docs/architecture/web-frontend/components.md).

| Prop | Type | Default |
| --- | --- | --- |
| `className` | `string` |  |

### ScrollArea

File: [`ScrollArea.tsx`](../../../packages/ui/ui/src/primitives/ScrollArea.tsx). Imported by 2 files of the web app. No test imports it.

Used in: `features/chat/components/artifacts/ArtifactPreview.tsx`, `features/chat/components/dialogs/GlobalSearchDialog.tsx`.

Shown on: 37 pages (10 account, 25 chat, 2 public).

| Prop | Type | Default |
| --- | --- | --- |
| `ref` | `React.Ref<HTMLDivElement>` |  |

Also takes: `React.HTMLAttributes<HTMLDivElement>`.

### ScrollBar

File: [`ScrollArea.tsx`](../../../packages/ui/ui/src/primitives/ScrollArea.tsx). Imported by no other file. No test imports it.

| Prop | Type | Default |
| --- | --- | --- |
| `orientation` | `'vertical' \| 'horizontal'` |  |
| `ref` | `React.Ref<HTMLDivElement>` |  |

Also takes: `React.HTMLAttributes<HTMLDivElement>`.

### SearchInput

File: [`SearchInput.tsx`](../../../packages/ui/ui/src/primitives/SearchInput.tsx). Imported by 8 files of the web app and 5 files elsewhere. Tested in `__tests__/SearchInput.test.tsx`.

Used in: `features/chat/components/ChatsAndTasksList.tsx`, `features/chat/components/dialogs/KeyboardShortcutsDialog.tsx`, `features/directory/components/PluginsDirectoryOverview.tsx`, `features/directory/components/PluginsList.tsx` and 9 more.

Shown on: 100 pages (66 account, 27 chat, 7 public).

Described in: [components.md](../../../docs/architecture/web-frontend/components.md), [responsive-and-accessibility.md](../../../docs/architecture/web-frontend/responsive-and-accessibility.md).

| Prop | Type | Default |
| --- | --- | --- |
| `aria-label` | `string` | required |
| `containerClassName` | `string` |  |
| `ref` | `React.Ref<HTMLInputElement>` |  |
| `size` | `'sm' \| 'default'` | `'default'` |

Also takes: `Omit<React.InputHTMLAttributes<HTMLInputElement>, 'type' \| 'size'>`.

### SectionErrorBoundary

File: [`SectionErrorBoundary.tsx`](../../../packages/ui/ui/src/primitives/SectionErrorBoundary.tsx). Imported by 2 files of the web app. Tested in `apps/desktop/src/ui/__tests__/SectionErrorBoundary.test.tsx`, `apps/web/shared/components/__tests__/ErrorBoundaryHierarchy.test.tsx`.

Used in: `features/chat/components/ChatConversationBoundary.tsx`, `features/chat/components/dialogs/GlobalSearchDialog.tsx`.

Shown on: 35 pages (10 account, 25 chat).

Described in: [components.md](../../../docs/architecture/web-frontend/components.md).

| Prop | Type | Default |
| --- | --- | --- |
| `children` | `ReactNode` | required |
| `sectionName` | `string` |  |
| `fallback` | `ReactNode` |  |
| `fallbackRender` | `(props: { error: Error; errorInfo: ErrorInfo \| null; resetError: () => void; }) => ReactNode` |  |
| `onError` | `(error: Error, errorInfo: ErrorInfo) => void` |  |
| `compact` | `boolean` |  |
| `className` | `string` |  |

### SegmentedControl

File: [`SegmentedControl.tsx`](../../../packages/ui/ui/src/primitives/SegmentedControl.tsx). Imported by 3 files of the web app and 1 file elsewhere. Tested in `__tests__/SegmentedControl.test.tsx`.

Used in: `features/council/components/CouncilCustomize.tsx`, `features/settings/sections/GeneralSection.tsx`, `features/settings/sections/UsageSection.tsx`, `packages/ui/unified-chat/src/components/tasks/TasksPage.tsx`.

Shown on: 98 pages (66 account, 27 chat, 5 public).

Described in: [components.md](../../../docs/architecture/web-frontend/components.md).

| Prop | Type | Default |
| --- | --- | --- |
| `options` | `readonly SegmentedControlOption<T>[]` | required |
| `value` | `T` | required |
| `onValueChange` | `(value: T) => void` | required |
| `aria-label` | `string` | required |
| `className` | `string` |  |

### Select

File: [`Select.tsx`](../../../packages/ui/ui/src/primitives/Select.tsx). Imported by 6 files of the web app. Tested in `__tests__/Select.test.tsx`.

Used in: `features/chat/components/dialogs/GlobalSearchDialog.tsx`, `features/council/components/CouncilMessageBox.tsx`, `features/council/components/CouncilPresetBar.tsx`, `features/council/components/CouncilSeatGroup.tsx` and 2 more.

Shown on: 98 pages (66 account, 27 chat, 5 public).

Described in: [components.md](../../../docs/architecture/web-frontend/components.md).

Props: those of `SelectPrimitive.Root`.

### SelectContent

File: [`Select.tsx`](../../../packages/ui/ui/src/primitives/Select.tsx). Imported by 6 files of the web app. Tested in `__tests__/Select.test.tsx`.

Used in: `features/chat/components/dialogs/GlobalSearchDialog.tsx`, `features/council/components/CouncilMessageBox.tsx`, `features/council/components/CouncilPresetBar.tsx`, `features/council/components/CouncilSeatGroup.tsx` and 2 more.

Shown on: 98 pages (66 account, 27 chat, 5 public).

Built from: `SelectScrollDownButton`, `SelectScrollUpButton`; the package `@radix-ui/react-select`.

| Prop | Type | Default |
| --- | --- | --- |
| `ref` | `React.Ref<React.ElementRef<typeof SelectPrimitive.Content>>` |  |

Also takes: `React.ComponentPropsWithoutRef<typeof SelectPrimitive.Content>`.

Set when you leave it out: `position` to `'popper'`.

### SelectGroup

File: [`Select.tsx`](../../../packages/ui/ui/src/primitives/Select.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/council/components/CouncilPresetBar.tsx`.

Shown on: 25 chat pages, such as `/chat`, `/chat/[sessionId]`.

Props: those of `SelectPrimitive.Group`.

### SelectItem

File: [`Select.tsx`](../../../packages/ui/ui/src/primitives/Select.tsx). Imported by 6 files of the web app. Tested in `__tests__/Select.test.tsx`.

Used in: `features/chat/components/dialogs/GlobalSearchDialog.tsx`, `features/council/components/CouncilMessageBox.tsx`, `features/council/components/CouncilPresetBar.tsx`, `features/council/components/CouncilSeatGroup.tsx` and 2 more.

Shown on: 98 pages (66 account, 27 chat, 5 public).

Built from: the package `@radix-ui/react-select`.

| Prop | Type | Default |
| --- | --- | --- |
| `ref` | `React.Ref<React.ElementRef<typeof SelectPrimitive.Item>>` |  |

Also takes: `React.ComponentPropsWithoutRef<typeof SelectPrimitive.Item>`.

### SelectLabel

File: [`Select.tsx`](../../../packages/ui/ui/src/primitives/Select.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/council/components/CouncilPresetBar.tsx`.

Shown on: 25 chat pages, such as `/chat`, `/chat/[sessionId]`.

Built from: the package `@radix-ui/react-select`.

| Prop | Type | Default |
| --- | --- | --- |
| `ref` | `React.Ref<React.ElementRef<typeof SelectPrimitive.Label>>` |  |

Also takes: `React.ComponentPropsWithoutRef<typeof SelectPrimitive.Label>`.

### SelectScrollDownButton

File: [`Select.tsx`](../../../packages/ui/ui/src/primitives/Select.tsx). Imported by no other file. No test imports it.

Built from: the package `@radix-ui/react-select`.

| Prop | Type | Default |
| --- | --- | --- |
| `ref` | `React.Ref<React.ElementRef<typeof SelectPrimitive.ScrollDownButton>>` |  |

Also takes: `React.ComponentPropsWithoutRef<typeof SelectPrimitive.ScrollDownButton>`.

### SelectScrollUpButton

File: [`Select.tsx`](../../../packages/ui/ui/src/primitives/Select.tsx). Imported by no other file. No test imports it.

Built from: the package `@radix-ui/react-select`.

| Prop | Type | Default |
| --- | --- | --- |
| `ref` | `React.Ref<React.ElementRef<typeof SelectPrimitive.ScrollUpButton>>` |  |

Also takes: `React.ComponentPropsWithoutRef<typeof SelectPrimitive.ScrollUpButton>`.

### SelectSeparator

File: [`Select.tsx`](../../../packages/ui/ui/src/primitives/Select.tsx). Imported by no other file. No test imports it.

Built from: the package `@radix-ui/react-select`.

| Prop | Type | Default |
| --- | --- | --- |
| `ref` | `React.Ref<React.ElementRef<typeof SelectPrimitive.Separator>>` |  |

Also takes: `React.ComponentPropsWithoutRef<typeof SelectPrimitive.Separator>`.

### SelectTrigger

File: [`Select.tsx`](../../../packages/ui/ui/src/primitives/Select.tsx). Imported by 6 files of the web app. Tested in `__tests__/Select.test.tsx`.

Used in: `features/chat/components/dialogs/GlobalSearchDialog.tsx`, `features/council/components/CouncilMessageBox.tsx`, `features/council/components/CouncilPresetBar.tsx`, `features/council/components/CouncilSeatGroup.tsx` and 2 more.

Shown on: 98 pages (66 account, 27 chat, 5 public).

Built from: the package `@radix-ui/react-select`.

Described in: [components.md](../../../docs/architecture/web-frontend/components.md).

| Prop | Type | Default |
| --- | --- | --- |
| `ref` | `React.Ref<React.ElementRef<typeof SelectPrimitive.Trigger>>` |  |

Also takes: `React.ComponentPropsWithoutRef<typeof SelectPrimitive.Trigger>`.

### SelectValue

File: [`Select.tsx`](../../../packages/ui/ui/src/primitives/Select.tsx). Imported by 6 files of the web app. No test imports it.

Used in: `features/chat/components/dialogs/GlobalSearchDialog.tsx`, `features/council/components/CouncilMessageBox.tsx`, `features/council/components/CouncilPresetBar.tsx`, `features/council/components/CouncilSeatGroup.tsx` and 2 more.

Shown on: 98 pages (66 account, 27 chat, 5 public).

Props: those of `SelectPrimitive.Value`.

### Separator

File: [`Separator.tsx`](../../../packages/ui/ui/src/primitives/Separator.tsx). Imported by no other file. No test imports it.

Built from: the package `@radix-ui/react-separator`.

Described in: [components.md](../../../docs/architecture/web-frontend/components.md).

| Prop | Type | Default |
| --- | --- | --- |
| `ref` | `React.Ref<React.ElementRef<typeof SeparatorPrimitive.Root>>` |  |

Also takes: `React.ComponentPropsWithoutRef<typeof SeparatorPrimitive.Root>`.

Set when you leave it out: `orientation` to `'horizontal'`, `decorative` to `true`.

### Sheet

File: [`Sheet.tsx`](../../../packages/ui/ui/src/primitives/Sheet.tsx). Imported by 7 files of the web app. Tested in `__tests__/Sheet.test.tsx`.

Used in: `features/chat/pages/WebChatPage.tsx`, `features/code/CloudCodePage.tsx`, `features/council/components/CouncilSetup.tsx`, `features/docs/components/DocsNavigation.tsx` and 3 more.

Shown on: 229 pages (95 account, 28 chat, 106 public).

Described in: [components.md](../../../docs/architecture/web-frontend/components.md), [responsive-and-accessibility.md](../../../docs/architecture/web-frontend/responsive-and-accessibility.md).

Props: those of `SheetPrimitive.Root`.

### SheetClose

File: [`Sheet.tsx`](../../../packages/ui/ui/src/primitives/Sheet.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/council/components/CouncilSheetHeader.tsx`.

Shown on: 25 chat pages, such as `/chat`, `/chat/[sessionId]`.

Props: those of `SheetPrimitive.Close`.

### SheetContent

File: [`Sheet.tsx`](../../../packages/ui/ui/src/primitives/Sheet.tsx). Imported by 7 files of the web app. Tested in `__tests__/FocusReturn.test.tsx`, `__tests__/Sheet.test.tsx`.

Used in: `features/chat/pages/WebChatPage.tsx`, `features/code/CloudCodePage.tsx`, `features/council/components/CouncilSetup.tsx`, `features/docs/components/DocsNavigation.tsx` and 3 more.

Shown on: 229 pages (95 account, 28 chat, 106 public).

Built from: `SheetOverlay`, `SheetPortal`; the hook `useFocusReturn`; the package `@radix-ui/react-dialog`.

| Prop | Type | Default |
| --- | --- | --- |
| `ref` | `React.Ref<React.ElementRef<typeof SheetPrimitive.Content>>` |  |
| `hideCloseButton` | `boolean` | `false` |
| `side` | `'top' \| 'bottom' \| 'left' \| 'right'` | `'right'` |

Also takes: `React.ComponentPropsWithoutRef<typeof SheetPrimitive.Content>`.

### SheetDescription

File: [`Sheet.tsx`](../../../packages/ui/ui/src/primitives/Sheet.tsx). Imported by 2 files of the web app. Tested in `__tests__/Sheet.test.tsx`.

Used in: `features/council/components/CouncilSetup.tsx`, `features/schedules/components/SchedulesPage.tsx`.

Shown on: 26 chat pages, such as `/chat`, `/chat/[sessionId]`.

Built from: the package `@radix-ui/react-dialog`.

| Prop | Type | Default |
| --- | --- | --- |
| `ref` | `React.Ref<React.ElementRef<typeof SheetPrimitive.Description>>` |  |

Also takes: `React.ComponentPropsWithoutRef<typeof SheetPrimitive.Description>`.

### SheetFooter

File: [`Sheet.tsx`](../../../packages/ui/ui/src/primitives/Sheet.tsx). Imported by no other file. No test imports it.

Props: `React.HTMLAttributes<HTMLDivElement>`.

### SheetHeader

File: [`Sheet.tsx`](../../../packages/ui/ui/src/primitives/Sheet.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/schedules/components/SchedulesPage.tsx`.

Shown on: `/chat/projects/[id]`, `/chat/schedules`, `/share/schedules/[token]`.

Props: `React.HTMLAttributes<HTMLDivElement>`.

### SheetOverlay

File: [`Sheet.tsx`](../../../packages/ui/ui/src/primitives/Sheet.tsx). Imported by no other file. Tested in `__tests__/OverlayScrim.test.tsx`.

Built from: the package `@radix-ui/react-dialog`.

| Prop | Type | Default |
| --- | --- | --- |
| `ref` | `React.Ref<React.ElementRef<typeof SheetPrimitive.Overlay>>` |  |

Also takes: `React.ComponentPropsWithoutRef<typeof SheetPrimitive.Overlay>`.

### SheetPortal

File: [`Sheet.tsx`](../../../packages/ui/ui/src/primitives/Sheet.tsx). Imported by no other file. No test imports it.

Props: those of `SheetPrimitive.Portal`.

### SheetTitle

File: [`Sheet.tsx`](../../../packages/ui/ui/src/primitives/Sheet.tsx). Imported by 7 files of the web app. Tested in `__tests__/FocusReturn.test.tsx`, `__tests__/Sheet.test.tsx`.

Used in: `features/chat/pages/WebChatPage.tsx`, `features/code/CloudCodePage.tsx`, `features/council/components/CouncilSetup.tsx`, `features/docs/components/DocsNavigation.tsx` and 3 more.

Shown on: 229 pages (95 account, 28 chat, 106 public).

Built from: the package `@radix-ui/react-dialog`.

| Prop | Type | Default |
| --- | --- | --- |
| `ref` | `React.Ref<React.ElementRef<typeof SheetPrimitive.Title>>` |  |

Also takes: `React.ComponentPropsWithoutRef<typeof SheetPrimitive.Title>`.

### SheetTrigger

File: [`Sheet.tsx`](../../../packages/ui/ui/src/primitives/Sheet.tsx). Imported by 2 files of the web app. No test imports it.

Used in: `features/docs/components/DocsNavigation.tsx`, `features/site/components/SiteMenu.tsx`.

Shown on: 205 pages (95 account, 4 chat, 106 public).

Props: those of `SheetPrimitive.Trigger`.

### Skeleton

File: [`Skeleton.tsx`](../../../packages/ui/ui/src/primitives/Skeleton.tsx). Imported by 16 files of the web app. No test imports it.

Used in: `features/agent-computer/components/AgentComputerPage.tsx`, `features/agents/components/AgentDeploymentsPanel.tsx`, `features/agents/components/AgentEditorPage.tsx`, `features/agents/components/AgentsPage.tsx` and 12 more.

Shown on: 27 pages (1 account, 26 chat).

Described in: [components.md](../../../docs/architecture/web-frontend/components.md).

| Prop | Type | Default |
| --- | --- | --- |
| `animation` | `'pulse' \| 'wave' \| 'none'` | `'pulse'` |

Also takes: `React.HTMLAttributes<HTMLDivElement>`.

### SkeletonCard

File: [`Skeleton.tsx`](../../../packages/ui/ui/src/primitives/Skeleton.tsx). Imported by no other file. No test imports it.

Built from: `Skeleton`, `SkeletonText`; the hook `useUiTranslation`.

| Prop | Type | Default |
| --- | --- | --- |
| `showImage` | `boolean` | `true` |
| `showActions` | `boolean` | `false` |
| `textLines` | `number` | `2` |
| `animation` | `'pulse' \| 'wave' \| 'none'` | `'pulse'` |

Also takes: `React.HTMLAttributes<HTMLDivElement>`.

### SkeletonChatMessage

File: [`Skeleton.tsx`](../../../packages/ui/ui/src/primitives/Skeleton.tsx). Imported by no other file. No test imports it.

Built from: `Skeleton`; the hook `useUiTranslation`.

| Prop | Type | Default |
| --- | --- | --- |
| `isUser` | `boolean` | `false` |
| `lines` | `number` | `2` |
| `animation` | `'pulse' \| 'wave' \| 'none'` | `'pulse'` |

Also takes: `React.HTMLAttributes<HTMLDivElement>`.

### SkeletonFormField

File: [`Skeleton.tsx`](../../../packages/ui/ui/src/primitives/Skeleton.tsx). Imported by no other file. No test imports it.

Built from: `Skeleton`; the hook `useUiTranslation`.

| Prop | Type | Default |
| --- | --- | --- |
| `showLabel` | `boolean` | `true` |
| `showHelper` | `boolean` | `false` |
| `animation` | `'pulse' \| 'wave' \| 'none'` | `'pulse'` |

Also takes: `React.HTMLAttributes<HTMLDivElement>`.

### SkeletonListItem

File: [`Skeleton.tsx`](../../../packages/ui/ui/src/primitives/Skeleton.tsx). Imported by no other file. No test imports it.

Built from: `Skeleton`, `SkeletonText`; the hook `useUiTranslation`.

Described in: [components.md](../../../docs/architecture/web-frontend/components.md).

| Prop | Type | Default |
| --- | --- | --- |
| `showAvatar` | `boolean` | `true` |
| `avatarShape` | `'circle' \| 'square'` | `'circle'` |
| `textLines` | `number` | `2` |
| `animation` | `'pulse' \| 'wave' \| 'none'` | `'pulse'` |

Also takes: `React.HTMLAttributes<HTMLDivElement>`.

### SkeletonTableRow

File: [`Skeleton.tsx`](../../../packages/ui/ui/src/primitives/Skeleton.tsx). Imported by no other file. No test imports it.

Built from: `Skeleton`; the hook `useUiTranslation`.

| Prop | Type | Default |
| --- | --- | --- |
| `columns` | `number` | `4` |
| `animation` | `'pulse' \| 'wave' \| 'none'` | `'pulse'` |

Also takes: `React.HTMLAttributes<HTMLTableRowElement>`.

### SkeletonText

File: [`Skeleton.tsx`](../../../packages/ui/ui/src/primitives/Skeleton.tsx). Imported by no other file. No test imports it.

Built from: `Skeleton`; the hook `useUiTranslation`.

| Prop | Type | Default |
| --- | --- | --- |
| `lines` | `number` | `3` |
| `lastLineWidth` | `'full' \| 'three-quarters' \| 'half'` | `'three-quarters'` |
| `gap` | `'sm' \| 'md' \| 'lg'` | `'md'` |
| `animation` | `'pulse' \| 'wave' \| 'none'` | `'pulse'` |

Also takes: `React.HTMLAttributes<HTMLDivElement>`.

### Slider

File: [`Slider.tsx`](../../../packages/ui/ui/src/primitives/Slider.tsx). Imported by 1 file of the web app and 1 file elsewhere. Tested in `__tests__/Slider.test.tsx`.

Used in: `features/chat/components/Composer/ComposerFooter.tsx`, `packages/ui/unified-chat/src/components/AgentControl.tsx`.

Shown on: 25 chat pages, such as `/chat`, `/chat/[sessionId]`.

Built from: the package `@radix-ui/react-slider`.

Described in: [components.md](../../../docs/architecture/web-frontend/components.md).

| Prop | Type | Default |
| --- | --- | --- |
| `valueLabel` | `string` |  |
| `thumbAriaLabel` | `string` | `'Slider thumb'` |
| `thumbAriaDescribedBy` | `string` |  |
| `trackClassName` | `string` |  |
| `rangeClassName` | `string` |  |
| `thumbClassName` | `string` |  |
| `markClassName` | `string` |  |
| `marks` | `number[]` |  |
| `markInset` | `string` |  |
| `ref` | `React.Ref<React.ElementRef<typeof SliderPrimitive.Root>>` |  |

Also takes: `React.ComponentPropsWithoutRef<typeof SliderPrimitive.Root>`.

Set when you leave it out: `min` to `0`, `max` to `100`.

### SonnerToaster

File: [`SonnerToaster.tsx`](../../../packages/ui/ui/src/primitives/SonnerToaster.tsx). Imported by 1 file of the web app. Tested in `__tests__/SonnerToaster.test.tsx`.

Used in: `app/Providers.tsx`.

Shown on: every page.

Built from: the package `sonner`.

Described in: [components.md](../../../docs/architecture/web-frontend/components.md), [responsive-and-accessibility.md](../../../docs/architecture/web-frontend/responsive-and-accessibility.md).

| Prop | Type | Default |
| --- | --- | --- |
| `theme` | `SonnerProps['theme']` | `'system'` |

Also takes: `Omit<SonnerProps, 'theme'>`.

### Spinner

File: [`Spinner.tsx`](../../../packages/ui/ui/src/primitives/Spinner.tsx). Imported by 251 files of the web app and 23 files elsewhere. Tested in `__tests__/Spinner.test.tsx`.

Used in: `app/auth/desktop/DesktopSignInHandoff.tsx`, `app/auth/desktop/complete/DesktopSignInComplete.tsx`, `app/auth/sso-callback/page.tsx`, `app/billing/UpgradeWelcome.tsx` and 270 more.

Shown on: every page.

Built from: `AgiMark`.

Described in: [components.md](../../../docs/architecture/web-frontend/components.md), [responsive-and-accessibility.md](../../../docs/architecture/web-frontend/responsive-and-accessibility.md).

| Prop | Type | Default |
| --- | --- | --- |
| `size` | `'sm' \| 'default' \| 'lg' \| 'xl'` | `'default'` |

Also takes: `React.HTMLAttributes<HTMLSpanElement>`.

### Switch

File: [`Switch.tsx`](../../../packages/ui/ui/src/primitives/Switch.tsx). Imported by 38 files of the web app and 5 files elsewhere. Tested in `__tests__/TouchTarget.test.tsx`.

Used in: `features/agents/components/AgentConfigForm.tsx`, `features/billing/components/AutoReloadPanel.tsx`, `features/chat/components/Composer/ComposerFooter.tsx`, `features/chat/components/TemporaryChatState.tsx` and 39 more.

Shown on: every page.

Built from: the package `@radix-ui/react-switch`.

Described in: [components.md](../../../docs/architecture/web-frontend/components.md), [responsive-and-accessibility.md](../../../docs/architecture/web-frontend/responsive-and-accessibility.md).

| Prop | Type | Default |
| --- | --- | --- |
| `ref` | `React.Ref<React.ElementRef<typeof SwitchPrimitives.Root>>` |  |

Also takes: `React.ComponentPropsWithoutRef<typeof SwitchPrimitives.Root>`.

### Tabs

File: [`Tabs.tsx`](../../../packages/ui/ui/src/primitives/Tabs.tsx). Imported by 6 files of the web app and 1 file elsewhere. Tested in `__tests__/Tabs.test.tsx`.

Used in: `features/agents/components/AgentEditorPage.tsx`, `features/chat/components/artifacts/ArtifactPreview.tsx`, `features/chat/components/messages/cards/StockQuoteCard.tsx`, `features/council/components/CouncilPanel.tsx` and 3 more.

Shown on: 101 pages (66 account, 28 chat, 7 public).

Described in: [components.md](../../../docs/architecture/web-frontend/components.md).

Props: those of `TabsPrimitive.Root`.

### TabsContent

File: [`Tabs.tsx`](../../../packages/ui/ui/src/primitives/Tabs.tsx). Imported by 6 files of the web app and 1 file elsewhere. No test imports it.

Used in: `features/agents/components/AgentEditorPage.tsx`, `features/chat/components/artifacts/ArtifactPreview.tsx`, `features/chat/components/messages/cards/StockQuoteCard.tsx`, `features/council/components/CouncilPanel.tsx` and 3 more.

Shown on: 101 pages (66 account, 28 chat, 7 public).

Built from: the package `@radix-ui/react-tabs`.

| Prop | Type | Default |
| --- | --- | --- |
| `ref` | `React.Ref<React.ElementRef<typeof TabsPrimitive.Content>>` |  |

Also takes: `React.ComponentPropsWithoutRef<typeof TabsPrimitive.Content>`.

### TabsList

File: [`Tabs.tsx`](../../../packages/ui/ui/src/primitives/Tabs.tsx). Imported by 6 files of the web app and 1 file elsewhere. Tested in `__tests__/PageFrame.test.tsx`, `__tests__/Tabs.test.tsx`.

Used in: `features/agents/components/AgentEditorPage.tsx`, `features/chat/components/artifacts/ArtifactPreview.tsx`, `features/chat/components/messages/cards/StockQuoteCard.tsx`, `features/council/components/CouncilPanel.tsx` and 3 more.

Shown on: 101 pages (66 account, 28 chat, 7 public).

Built from: the package `@radix-ui/react-tabs`.

| Prop | Type | Default |
| --- | --- | --- |
| `ref` | `React.Ref<React.ElementRef<typeof TabsPrimitive.List>>` |  |

Also takes: `React.ComponentPropsWithoutRef<typeof TabsPrimitive.List>`.

### TabsTrigger

File: [`Tabs.tsx`](../../../packages/ui/ui/src/primitives/Tabs.tsx). Imported by 6 files of the web app and 1 file elsewhere. Tested in `__tests__/PageFrame.test.tsx`, `__tests__/Tabs.test.tsx`.

Used in: `features/agents/components/AgentEditorPage.tsx`, `features/chat/components/artifacts/ArtifactPreview.tsx`, `features/chat/components/messages/cards/StockQuoteCard.tsx`, `features/council/components/CouncilPanel.tsx` and 3 more.

Shown on: 101 pages (66 account, 28 chat, 7 public).

Built from: the package `@radix-ui/react-tabs`.

| Prop | Type | Default |
| --- | --- | --- |
| `ref` | `React.Ref<React.ElementRef<typeof TabsPrimitive.Trigger>>` |  |

Also takes: `React.ComponentPropsWithoutRef<typeof TabsPrimitive.Trigger>`.

### Textarea

File: [`Textarea.tsx`](../../../packages/ui/ui/src/primitives/Textarea.tsx). Imported by 17 files of the web app and 3 files elsewhere. Tested in `__tests__/Textarea.test.tsx`.

Used in: `features/agents/components/AgentConfigForm.tsx`, `features/chat/components/dialogs/ConversationInstructionsDialog.tsx`, `features/chat/components/dialogs/CreateProjectDialog.tsx`, `features/chat/components/messages/ReportResponseDialog.tsx` and 16 more.

Shown on: 104 pages (67 account, 29 chat, 8 public).

Described in: [components.md](../../../docs/architecture/web-frontend/components.md).

| Prop | Type | Default |
| --- | --- | --- |
| `hasError` | `boolean` |  |
| `errorMessageId` | `string` |  |
| `ref` | `React.Ref<HTMLTextAreaElement>` |  |

Also takes: `React.TextareaHTMLAttributes<HTMLTextAreaElement>`.

### ThemeToggle

File: [`ThemeToggle.tsx`](../../../packages/ui/ui/src/primitives/ThemeToggle.tsx). Imported by no other file. Tested in `__tests__/ThemeToggle.test.tsx`.

Built from: `Button`; the package `next-themes`.

Described in: [components.md](../../../docs/architecture/web-frontend/components.md).

No props.

### Tooltip

File: [`Tooltip.tsx`](../../../packages/ui/ui/src/primitives/Tooltip.tsx). Imported by 6 files of the web app and 5 files elsewhere. Tested in `packages/ui/ui/src/__tests__/Tooltip.focus.test.tsx`.

Used in: `features/chat/components/Composer/ComposerFooter.tsx`, `features/chat/components/Composer/ComposerPlusMenu.tsx`, `features/chat/components/messages/MessageBubble.tsx`, `features/chat/components/tokens/TokenUsageDisplay.tsx` and 7 more.

Shown on: 97 pages (66 account, 26 chat, 5 public).

Described in: [components.md](../../../docs/architecture/web-frontend/components.md).

Props: those of `TooltipPrimitive.Root`.

### TooltipContent

File: [`Tooltip.tsx`](../../../packages/ui/ui/src/primitives/Tooltip.tsx). Imported by 6 files of the web app and 5 files elsewhere. Tested in `packages/ui/ui/src/__tests__/Tooltip.focus.test.tsx`.

Used in: `features/chat/components/Composer/ComposerFooter.tsx`, `features/chat/components/Composer/ComposerPlusMenu.tsx`, `features/chat/components/messages/MessageBubble.tsx`, `features/chat/components/tokens/TokenUsageDisplay.tsx` and 7 more.

Shown on: 97 pages (66 account, 26 chat, 5 public).

Built from: the package `@radix-ui/react-tooltip`.

| Prop | Type | Default |
| --- | --- | --- |
| `ref` | `React.Ref<React.ElementRef<typeof TooltipPrimitive.Content>>` |  |

Also takes: `React.ComponentPropsWithoutRef<typeof TooltipPrimitive.Content>`.

Set when you leave it out: `sideOffset` to `4`.

### TooltipProvider

File: [`Tooltip.tsx`](../../../packages/ui/ui/src/primitives/Tooltip.tsx). Imported by 6 files of the web app and 7 files elsewhere. Tested in `apps/desktop/src/features/settings/__tests__/SettingsPanel.render.test.tsx`, `packages/ui/ui/src/__tests__/Tooltip.focus.test.tsx`.

Used in: `features/chat/components/Composer/ComposerFooter.tsx`, `features/chat/components/Composer/ComposerPlusMenu.tsx`, `features/chat/components/messages/MessageBubble.tsx`, `features/chat/components/tokens/TokenUsageDisplay.tsx` and 9 more.

Shown on: 97 pages (66 account, 26 chat, 5 public).

Props: those of `TooltipPrimitive.Provider`.

### TooltipTrigger

Focus from the keyboard opens the hint.

File: [`Tooltip.tsx`](../../../packages/ui/ui/src/primitives/Tooltip.tsx). Imported by 6 files of the web app and 5 files elsewhere. Tested in `packages/ui/ui/src/__tests__/Tooltip.focus.test.tsx`.

Used in: `features/chat/components/Composer/ComposerFooter.tsx`, `features/chat/components/Composer/ComposerPlusMenu.tsx`, `features/chat/components/messages/MessageBubble.tsx`, `features/chat/components/tokens/TokenUsageDisplay.tsx` and 7 more.

Shown on: 97 pages (66 account, 26 chat, 5 public).

Built from: the package `@radix-ui/react-tooltip`.

Props: `React.ComponentPropsWithRef<typeof TooltipPrimitive.Trigger>`.

### TrustBadge

File: [`TrustBadge.tsx`](../../../packages/ui/ui/src/primitives/TrustBadge.tsx). Imported by 0 files of the web app and 1 file elsewhere. Tested in `__tests__/TrustBadge.test.tsx`.

Used in: `packages/ui/unified-chat/src/components/ProjectHeader.tsx`.

Shown on: `/chat/projects/[id]`.

Described in: [components.md](../../../docs/architecture/web-frontend/components.md), [design-system.md](../../../docs/architecture/web-frontend/design-system.md).

| Prop | Type | Default |
| --- | --- | --- |
| `boundary` | `TrustBadgeBoundary` | required |
| `label` | `string` | required |
| `showIcon` | `boolean` | `true` |

Also takes: `React.HTMLAttributes<HTMLSpanElement>`.

## `packages/ui/ui/src/settings-modal`

### ConnectorLogo

File: [`ConnectorLogo.tsx`](../../../packages/ui/ui/src/settings-modal/ConnectorLogo.tsx). Imported by 1 file of the web app and 3 files elsewhere. Tested in `__tests__/ConnectorLogo.test.tsx`.

Used in: `features/directory/components/PluginEntryIcon.tsx`, `packages/ui/ui/src/directory/ConnectorDetailView.tsx`, `packages/ui/ui/src/directory/DirectoryGrid.tsx`, `packages/ui/ui/src/settings-modal/SettingsModal.tsx`.

Shown on: 98 pages (66 account, 27 chat, 5 public).

Described in: [components.md](../../../docs/architecture/web-frontend/components.md), [design-system.md](../../../docs/architecture/web-frontend/design-system.md), [pages-account-work.md](../../../docs/architecture/web-frontend/pages-account-work.md).

| Prop | Type | Default |
| --- | --- | --- |
| `connectorId` | `string` | required |
| `fallbackGradient` | `string` | `'bg-muted text-foreground'` |
| `fallbackText` | `string` |  |
| `size` | `ConnectorLogoSize` | `'md'` |
| `className` | `string` |  |

### SettingsModal

File: [`SettingsModal.tsx`](../../../packages/ui/ui/src/settings-modal/SettingsModal.tsx). Imported by 1 file of the web app and 1 file elsewhere. Tested in `__tests__/SettingsModal.destructive-confirm.test.tsx`, `__tests__/SettingsModal.test.tsx`.

Used in: `features/settings/components/WebSettingsModal.tsx`, `apps/desktop/src/features/settings/DesktopCloudSettingsModal.tsx`.

Shown on: 98 pages (66 account, 27 chat, 5 public).

Built from: `AddCustomConnectorForm`, `ConnectorsPanel`, `Dialog`, `DialogClose`, `DialogContent`, `DialogDescription`, `DialogTitle`, `DirectoryPanel` and 6 more; the hooks `useNavScrollEdges`, `useUiTranslation`.

Described in: [components.md](../../../docs/architecture/web-frontend/components.md), [design-system.md](../../../docs/architecture/web-frontend/design-system.md), [pages-account-settings.md](../../../docs/architecture/web-frontend/pages-account-settings.md).

| Prop | Type | Default |
| --- | --- | --- |
| `open` | `boolean` | required |
| `onClose` | `() => void` | required |
| `activeSection` | `string` | required |
| `onSectionChange` | `(key: string) => void` | required |
| `sectionContent` | `Partial<Record<string, React.ReactNode>>` | required |
| `activeKeys` | `string[]` |  |
| `navGroups` | `SettingsNavGroupResolved[]` |  |
| `adapter` | `SettingsDataAdapter` |  |
| `directoryAdapter` | `DirectoryAdapter` |  |
| `directoryHeaderActions` | `Partial<Record<string, React.ReactNode>>` |  |
| `connectorDisclosure` | `React.ReactNode` |  |
| `workRole` | `string \| null` |  |
| `renderConnectorToolPermissions` | `(connectorId: string) => React.ReactNode` |  |
| `renderConnectorCapabilities` | `(connectorId: string) => React.ReactNode` |  |
| `renderConnectorScopes` | `(connectorId: string) => React.ReactNode` |  |
| `navBadges` | `Partial<Record<string, SettingsNavBadge>>` |  |
| `title` | `string` |  |
| `openCustomConnector` | `boolean` |  |
| `onCustomConnectorOpenChange` | `(open: boolean) => void` |  |
| `customConnectorSection` | `string` | `'connectors'` |
| `size` | `SettingsModalSize` | `'default'` |
| `disableAnimation` | `boolean` | `false` |
| `navFooter` | `React.ReactNode` |  |

## `packages/ui/ui/src/sidebar`

### Menu

File: [`Menu.tsx`](../../../packages/ui/ui/src/sidebar/Menu.tsx). Imported by 2 files of the web app and 6 files elsewhere. Tested in `__tests__/Menu.drawerEscape.test.tsx`, `__tests__/Menu.flyoutPointer.test.tsx`, `__tests__/Menu.keyboard.test.tsx`, `__tests__/Menu.placement.test.tsx`, `__tests__/Menu.semantics.test.tsx`.

Used in: `features/directory/components/PluginRow.tsx`, `features/directory/components/PluginsPane.tsx`, `packages/ui/ui/src/directory/DirectoryManageView.tsx`, `packages/ui/ui/src/directory/DirectoryToolbar.tsx` and 4 more.

Shown on: 98 pages (66 account, 27 chat, 5 public).

Built from: `NestedPanelContext`; the hooks `useIsomorphicLayoutEffect`, `useMenuKeyboard`.

Described in: [components.md](../../../docs/architecture/web-frontend/components.md).

| Prop | Type | Default |
| --- | --- | --- |
| `trigger` | `(args: { open: boolean; toggle: () => void }) => ReactNode` | required |
| `children` | `(args: { close: () => void }) => ReactNode` | required |
| `align` | `'start' \| 'end'` | `'start'` |
| `side` | `'top' \| 'bottom'` | `'bottom'` |
| `className` | `string` |  |
| `menuClassName` | `string` |  |
| `portalled` | `boolean` | `true` |
| `onOpenChange` | `(open: boolean) => void` |  |

### MenuItem

File: [`Menu.tsx`](../../../packages/ui/ui/src/sidebar/Menu.tsx). Imported by 2 files of the web app and 6 files elsewhere. Tested in `__tests__/Menu.drawerEscape.test.tsx`, `__tests__/Menu.flyoutPointer.test.tsx`, `__tests__/Menu.keyboard.test.tsx`, `__tests__/Menu.placement.test.tsx`.

Used in: `features/directory/components/PluginRow.tsx`, `features/directory/components/PluginsPane.tsx`, `packages/ui/ui/src/directory/DirectoryManageView.tsx`, `packages/ui/ui/src/directory/DirectoryToolbar.tsx` and 4 more.

Shown on: 98 pages (66 account, 27 chat, 5 public).

Described in: [components.md](../../../docs/architecture/web-frontend/components.md).

| Prop | Type | Default |
| --- | --- | --- |
| `onSelect` | `() => void` | required |
| `close` | `() => void` | required |
| `icon` | `ReactNode` |  |
| `children` | `ReactNode` | required |
| `trailing` | `ReactNode` |  |
| `destructive` | `boolean` |  |
| `active` | `boolean` |  |
| `className` | `string` |  |

### MenuSeparator

File: [`Menu.tsx`](../../../packages/ui/ui/src/sidebar/Menu.tsx). Imported by 0 files of the web app and 3 files elsewhere. No test imports it.

Used in: `packages/ui/ui/src/directory/DirectoryToolbar.tsx`, `packages/ui/ui/src/sidebar/SessionItem.tsx`, `packages/ui/ui/src/sidebar/SidebarSections.tsx`.

Shown on: 98 pages (66 account, 27 chat, 5 public).

No props.

### MenuSubmenu

A flyout, not the drill-down the model sub-menu elsewhere in this package uses: the trigger stays visible and the panel opens beside it, the shape both leaders use for "Move to project" so the row menu's height stays fixed instead of growing by one line per project (which was also, it turned out, why that menu mispositioned itself: `computePosition` sized against a panel taller than the viewport).

File: [`Menu.tsx`](../../../packages/ui/ui/src/sidebar/Menu.tsx). Imported by 0 files of the web app and 1 file elsewhere. Tested in `__tests__/Menu.flyoutPointer.test.tsx`, `__tests__/Menu.keyboard.test.tsx`, `__tests__/Menu.placement.test.tsx`.

Used in: `packages/ui/ui/src/sidebar/SessionItem.tsx`.

Shown on: 35 pages (10 account, 25 chat).

Built from: the hooks `useIsomorphicLayoutEffect`, `useMenuKeyboard`.

| Prop | Type | Default |
| --- | --- | --- |
| `label` | `ReactNode` | required |
| `icon` | `ReactNode` |  |
| `children` | `ReactNode` | required |

### RowLink

A row of the list that leads to a page: a plain press goes there the way the host goes.

File: [`RowLink.tsx`](../../../packages/ui/ui/src/sidebar/RowLink.tsx). Imported by 0 files of the web app and 2 files elsewhere. No test imports it.

Used in: `packages/ui/ui/src/sidebar/SessionItem.tsx`, `packages/ui/ui/src/sidebar/Sidebar.tsx`.

Shown on: 35 pages (10 account, 25 chat).

Described in: [information-architecture.md](../../../docs/architecture/web-frontend/information-architecture.md).

| Prop | Type | Default |
| --- | --- | --- |
| `href` | `string` | required |
| `onOpen` | `(event: MouseEvent) => void` | required |

Also takes: `ComponentProps<'a'>`.

### RunningState

File: [`SessionItem.tsx`](../../../packages/ui/ui/src/sidebar/SessionItem.tsx). Imported by 0 files of the web app and 1 file elsewhere. No test imports it.

Used in: `packages/ui/ui/src/sidebar/SidebarSections.tsx`.

Shown on: 35 pages (10 account, 25 chat).

Built from: `RunningRing`; the hook `useUiTranslation`.

| Prop | Type | Default |
| --- | --- | --- |
| `className` | `string` |  |
| `testId` | `string` |  |

### SessionItem

File: [`SessionItem.tsx`](../../../packages/ui/ui/src/sidebar/SessionItem.tsx). Imported by 0 files of the web app and 1 file elsewhere. Tested in `__tests__/SessionItem.doublePress.test.tsx`, `__tests__/SessionItem.renameAcrossPages.test.tsx`, `__tests__/SessionItem.renameEnd.test.tsx`, `__tests__/SessionItem.renameEscape.test.tsx`, `__tests__/SessionItem.renameWhileOpening.test.tsx`, `__tests__/SessionItem.rowMenu.test.tsx`, `__tests__/SessionItem.rowState.test.tsx`.

Used in: `packages/ui/ui/src/sidebar/Sidebar.tsx`.

Shown on: 35 pages (10 account, 25 chat).

Built from: `Menu`, `MenuItem`, `MenuSeparator`, `MenuSubmenu`, `ProjectFlyoutIcon`, `RowLink`, `RunningState`, `Tooltip` and 3 more; the hook `useUiTranslation`.

Described in: [components.md](../../../docs/architecture/web-frontend/components.md), [pages-chat.md](../../../docs/architecture/web-frontend/pages-chat.md).

| Prop | Type | Default |
| --- | --- | --- |
| `session` | `SidebarSession` | required |
| `isActive` | `boolean` | required |
| `projectName` | `string` |  |
| `projects` | `SidebarProject[]` |  |
| `simple` | `boolean` | `false` |
| `href` | `string` |  |
| `underProject` | `boolean` | `false` |
| `onSelect` | `(id: string) => void` | required |
| `onRename` | `(id: string, title: string) => void` | required |
| `onDelete` | `(id: string) => void` | required |
| `onTogglePin` | `(id: string) => void` |  |
| `onArchive` | `(id: string) => void` |  |
| `onRestore` | `(id: string) => void` |  |
| `onShare` | `(id: string) => void` |  |
| `onMoveToProject` | `(id: string, projectId: string \| null) => void` |  |
| `onMarkUnread` | `(id: string) => void` |  |

### Sidebar

File: [`Sidebar.tsx`](../../../packages/ui/ui/src/sidebar/Sidebar.tsx). Imported by 2 files of the web app. Tested in `__tests__/Sidebar.agiWorkBadge.test.tsx`, `__tests__/Sidebar.behaviour.test.tsx`, `__tests__/Sidebar.codeAction.test.tsx`, `__tests__/Sidebar.collapse.test.tsx`, `__tests__/Sidebar.emptyState.test.tsx`, `__tests__/Sidebar.focus.test.tsx`, `__tests__/Sidebar.folded.test.tsx`, `__tests__/Sidebar.hydration.test.tsx`, `__tests__/Sidebar.i18nCatalogue.test.tsx`, `__tests__/Sidebar.layout.test.tsx`, `__tests__/Sidebar.list.test.tsx`, `__tests__/Sidebar.listKeys.test.tsx`, `__tests__/Sidebar.loadFailure.test.tsx`, `__tests__/Sidebar.loadMore.test.tsx`, `__tests__/Sidebar.navLinks.test.tsx`, `__tests__/Sidebar.navMore.test.tsx`, `__tests__/Sidebar.pinnedAndSearch.test.tsx`, `__tests__/Sidebar.projectTooltip.test.tsx`, `__tests__/Sidebar.projects.test.tsx`, `__tests__/Sidebar.recentsHeader.test.tsx`, `__tests__/Sidebar.recentsReconciliation.test.tsx`, `__tests__/Sidebar.resetCatalogue.test.tsx`, `__tests__/Sidebar.rowTabStops.test.tsx`, `__tests__/Sidebar.runState.test.tsx`, `__tests__/Sidebar.scroll.test.tsx`, `__tests__/Sidebar.searchShortcut.test.tsx`, `__tests__/Sidebar.sections.test.tsx`, `__tests__/Sidebar.shortViewport.test.tsx`, `__tests__/Sidebar.toggleTooltip.test.tsx`, `__tests__/Sidebar.usageWidget.test.tsx`.

Used in: `features/chat/pages/WebChatPage.tsx`, `shared/components/layout/WebAppShell.tsx`.

Shown on: 35 pages (10 account, 25 chat).

Built from: `AllChatsLink`, `FoldedListRow`, `ListSection`, `Menu`, `MenuItem`, `ProjectRows`, `RowLink`, `SessionItem` and 5 more; the hooks `useApplePlatform`, `useSectionMoves`, `useShortViewport`, `useUiTranslation`, `useWaitingRename`.

Described in: [components.md](../../../docs/architecture/web-frontend/components.md), [design-system.md](../../../docs/architecture/web-frontend/design-system.md), [information-architecture.md](../../../docs/architecture/web-frontend/information-architecture.md), [overview.md](../../../docs/architecture/web-frontend/overview.md), [pages-chat.md](../../../docs/architecture/web-frontend/pages-chat.md), [responsive-and-accessibility.md](../../../docs/architecture/web-frontend/responsive-and-accessibility.md).

| Prop | Type | Default |
| --- | --- | --- |
| `sessions` | `SidebarSession[]` | required |
| `activeSessionId` | `string` |  |
| `projects` | `SidebarProject[]` | `[]` |
| `isLoading` | `boolean` | `false` |
| `isLoadingProjects` | `boolean` | `false` |
| `error` | `string \| null` | `null` |
| `onRetryLoad` | `() => void` |  |
| `hasMoreSessions` | `boolean` | `false` |
| `isLoadingMoreSessions` | `boolean` | `false` |
| `onLoadMoreSessions` | `() => void` |  |
| `className` | `string` |  |
| `collapsed` | `boolean` | `false` |
| `width` | `number` | `SIDEBAR_EXPANDED_WIDTH` |
| `narrowest` | `number` | `SIDEBAR_MIN_WIDTH` |
| `onWidthChange` | `(width: number) => void` |  |
| `isSimpleMode` | `boolean` | `false` |
| `mode` | `SidebarMode` |  |
| `budgetPercent` | `number` | `0` |
| `budgetWindowLabel` | `string \| undefined` |  |
| `budgetWindow` | `SidebarBudgetWindow \| undefined` |  |
| `budgetResetLabel` | `SidebarBudgetReset \| null \| undefined` |  |
| `showUsageWidget` | `boolean` | `false` |
| `onNewChat` | `() => void` | required |
| `newChatShortcut` | `string \| undefined` |  |
| `onOpenCode` | `() => void` |  |
| `onOpenAllChats` | `() => void` |  |
| `allChatsHref` | `string` |  |
| `onToggleCollapse` | `() => void` |  |
| `sheet` | `{ open: boolean; id: string } \| undefined` |  |
| `onOpenSearch` | `() => void` | required |
| `onOpenUsage` | `() => void` |  |
| `onProjectOpen` | `(projectId: string) => void` |  |
| `onProjectNewChat` | `(projectId: string) => void` |  |
| `onProjectRename` | `(projectId: string) => void` |  |
| `onProjectShare` | `(projectId: string) => void` |  |
| `onProjectSettings` | `(projectId: string) => void` |  |
| `onProjectPin` | `(projectId: string) => void` |  |
| `onProjectDelete` | `(projectId: string) => void` |  |
| `onProjectCreate` | `() => void` |  |
| `getSessionHref` | `(session: SidebarSession) => string` |  |
| `navItems` | `SidebarNavItem[]` |  |
| `pinnedNavIds` | `readonly string[]` |  |
| `onToggleNavPin` | `(id: string, pinned: boolean) => void` |  |
| `navMoreOpen` | `boolean` |  |
| `onNavMoreOpenChange` | `(open: boolean) => void` |  |
| `renderNavLink` | `(item: SidebarNavItem) => React.ReactNode` |  |
| `sectionOrder` | `readonly string[]` |  |
| `onSectionOrderChange` | `(order: SidebarSectionId[]) => void` |  |
| `navExtraSlot` | `React.ReactNode` |  |
| `footerSlot` | `React.ReactNode` |  |
| `headerSlot` | `React.ReactNode` |  |
| `onSelect` | `(id: string) => void` | required |
| `onRename` | `(id: string, title: string) => void` | required |
| `onDelete` | `(id: string) => void` | required |
| `onTogglePin` | `(id: string) => void` |  |
| `onArchive` | `(id: string) => void` |  |
| `onRestore` | `(id: string) => void` |  |
| `onShare` | `(id: string) => void` |  |
| `onMoveToProject` | `(id: string, projectId: string \| null) => void` |  |
| `onMarkUnread` | `(id: string) => void` |  |

### SidebarPageRow

A row of the column that leads to a page.

File: [`Sidebar.tsx`](../../../packages/ui/ui/src/sidebar/Sidebar.tsx). Imported by 1 file of the web app. Tested in `__tests__/Sidebar.navLinks.test.tsx`.

Used in: `features/code/components/CodeRail.tsx`.

Shown on: 5 account pages, such as `/code`, `/code/[sessionId]`.

Built from: `RowLink`.

Described in: [components.md](../../../docs/architecture/web-frontend/components.md).

| Prop | Type | Default |
| --- | --- | --- |
| `icon` | `SidebarIconComponent` | required |
| `label` | `string` | required |

Also takes: `Omit<React.ComponentProps<typeof RowLink>, 'children'>`.

### SidebarRow

One row of the column, an icon and a word.

File: [`Sidebar.tsx`](../../../packages/ui/ui/src/sidebar/Sidebar.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/code/components/CodeRail.tsx`.

Shown on: 35 pages (10 account, 25 chat).

Described in: [components.md](../../../docs/architecture/web-frontend/components.md).

| Prop | Type | Default |
| --- | --- | --- |
| `icon` | `SidebarIconComponent` | required |
| `label` | `string` | required |
| `shortcut` | `string` |  |

Also takes: `React.ComponentProps<'button'>`.

### SidebarUsage

The ring at the foot of the list, for a list a surface draws itself.

File: [`Sidebar.tsx`](../../../packages/ui/ui/src/sidebar/Sidebar.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `shared/components/layout/WebAppShell.tsx`.

Shown on: 35 pages (10 account, 25 chat).

Built from: `Tooltip`, `TooltipContent`, `TooltipProvider`, `TooltipTrigger`, `UsageRing`; the hook `useUiTranslation`.

Described in: [components.md](../../../docs/architecture/web-frontend/components.md).

| Prop | Type | Default |
| --- | --- | --- |
| `budgetPercent` | `number` | `0` |
| `budgetWindowLabel` | `string \| undefined` |  |
| `budgetWindow` | `SidebarBudgetWindow \| undefined` |  |
| `budgetResetLabel` | `SidebarBudgetReset \| null \| undefined` |  |
| `onOpenUsage` | `() => void` |  |

### FoldedListRow

What stays of a folded list: the same button in the same place, then New chat.

File: [`SidebarHead.tsx`](../../../packages/ui/ui/src/sidebar/SidebarHead.tsx). Imported by 3 files of the web app and 1 file elsewhere. Tested in `__tests__/SessionItem.doublePress.test.tsx`, `__tests__/SessionItem.renameEnd.test.tsx`.

Used in: `features/code/CloudCodePage.tsx`, `features/code/components/CodeLoadingFrame.tsx`, `shared/components/layout/ServedListRow.tsx`, `packages/ui/ui/src/sidebar/Sidebar.tsx`.

Shown on: 35 pages (10 account, 25 chat).

Built from: `FoldButton`, `Tooltip`, `TooltipContent`, `TooltipProvider`, `TooltipTrigger`; the hook `useUiTranslation`.

Described in: [components.md](../../../docs/architecture/web-frontend/components.md), [design-system.md](../../../docs/architecture/web-frontend/design-system.md), [pages-chat.md](../../../docs/architecture/web-frontend/pages-chat.md).

| Prop | Type | Default |
| --- | --- | --- |
| `onOpen` | `(event: MouseEvent) => void` | required |
| `openRef` | `Ref<HTMLButtonElement> \| undefined` |  |
| `waiting` | `number` | `0` |
| `onNewChat` | `(() => void) \| undefined` |  |
| `expanded` | `boolean` | `false` |
| `controls` | `string` |  |

### SidebarTopRow

The first row of the open list on Home and on Code: fold, name, and the switch between the two.

File: [`SidebarHead.tsx`](../../../packages/ui/ui/src/sidebar/SidebarHead.tsx). Imported by 1 file of the web app and 1 file elsewhere. No test imports it.

Used in: `features/code/components/CodeRail.tsx`, `packages/ui/ui/src/sidebar/Sidebar.tsx`.

Shown on: 35 pages (10 account, 25 chat).

Built from: `FoldButton`, `SurfaceSwitch`, `TooltipProvider`; the hook `useUiTranslation`.

Described in: [components.md](../../../docs/architecture/web-frontend/components.md), [pages-chat.md](../../../docs/architecture/web-frontend/pages-chat.md).

| Prop | Type | Default |
| --- | --- | --- |
| `brand` | `ReactNode` |  |
| `onFold` | `(event: MouseEvent) => void` |  |
| `foldRef` | `Ref<HTMLButtonElement> \| undefined` |  |
| `surface` | `ProductSurface` |  |
| `onHome` | `() => void` |  |
| `onCode` | `() => void` |  |

### TooltipLabel

File: [`SidebarHead.tsx`](../../../packages/ui/ui/src/sidebar/SidebarHead.tsx). Imported by no other file. No test imports it.

| Prop | Type | Default |
| --- | --- | --- |
| `label` | `string` | required |
| `shortcut` | `string` |  |

### ListSection

File: [`SidebarSections.tsx`](../../../packages/ui/ui/src/sidebar/SidebarSections.tsx). Imported by 0 files of the web app and 1 file elsewhere. No test imports it.

Used in: `packages/ui/ui/src/sidebar/Sidebar.tsx`.

Shown on: 35 pages (10 account, 25 chat).

Built from: the hook `useUiTranslation`.

Described in: [design-system.md](../../../docs/architecture/web-frontend/design-system.md), [responsive-and-accessibility.md](../../../docs/architecture/web-frontend/responsive-and-accessibility.md).

| Prop | Type | Default |
| --- | --- | --- |
| `id` | `SidebarSectionId` | required |
| `label` | `string` | required |
| `open` | `boolean` | required |
| `onToggle` | `() => void` | required |
| `moves` | `SectionMoves` | required |
| `actions` | `(setMenuOpen: (open: boolean) => void) => React.ReactNode` |  |
| `children` | `React.ReactNode` |  |

### ProjectRows

A project is a row that opens: its folder and name, then its chats under the name.

File: [`SidebarSections.tsx`](../../../packages/ui/ui/src/sidebar/SidebarSections.tsx). Imported by 0 files of the web app and 1 file elsewhere. No test imports it.

Used in: `packages/ui/ui/src/sidebar/Sidebar.tsx`.

Shown on: 35 pages (10 account, 25 chat).

Built from: `HiddenChatsState`, `Menu`, `MenuItem`, `MenuSeparator`, `Tooltip`, `TooltipContent`, `TooltipProvider`, `TooltipTrigger`; the hooks `useTruncated`, `useUiTranslation`.

| Prop | Type | Default |
| --- | --- | --- |
| `project` | `SidebarProject` | required |
| `sessions` | `SidebarSession[]` | required |
| `activeSessionId` | `string \| null` |  |
| `open` | `boolean` | required |
| `onOpenChange` | `(projectId: string, open: boolean) => void` | required |
| `showsAllChats` | `boolean` | required |
| `onToggleAllChats` | `(projectId: string) => void` | required |
| `onOpen` | `(id: string) => void` |  |
| `onNewChat` | `(id: string) => void` |  |
| `onRename` | `(id: string) => void` |  |
| `onShare` | `(id: string) => void` |  |
| `onSettings` | `(id: string) => void` |  |
| `onPin` | `(id: string) => void` |  |
| `onDelete` | `(id: string) => void` |  |
| `renderSession` | `(session: SidebarSession) => React.ReactNode` | required |

### SurfaceSwitch

Home and Code, two halves of one control at the right end of the list's first row.

File: [`SurfaceSwitch.tsx`](../../../packages/ui/ui/src/sidebar/SurfaceSwitch.tsx). Imported by 1 file of the web app and 1 file elsewhere. No test imports it.

Used in: `features/code/components/AgiCodeSurface.tsx`, `packages/ui/ui/src/sidebar/SidebarHead.tsx`.

Shown on: 35 pages (10 account, 25 chat).

Built from: `Half`, `TooltipProvider`; the hook `useUiTranslation`.

Described in: [components.md](../../../docs/architecture/web-frontend/components.md).

| Prop | Type | Default |
| --- | --- | --- |
| `current` | `ProductSurface` | required |
| `onHome` | `() => void` | required |
| `onCode` | `() => void` | required |
| `className` | `string` |  |
