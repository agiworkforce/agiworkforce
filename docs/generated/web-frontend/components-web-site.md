<!-- GENERATED FILE, do not edit.
     Source: apps/web/features/site/, apps/web/features/marketing/, apps/web/features/docs/
     Render: pnpm generate:web-frontend-docs
     Verify: pnpm check:web-frontend-docs -->

# Components of the public site

The public pages, their parts and their scenes. How to read an entry, and the other lists, are in [components.md](components.md).

## `apps/web/features/docs/components`

### ArticleFeedback

File: [`ArticleFeedback.tsx`](../../../apps/web/features/docs/components/ArticleFeedback.tsx). Imported by 1 file of the web app. Tested in `ArticleFeedback.test.tsx`.

Used in: `app/help/[slug]/page.tsx`.

Shown on: `/help/[slug]`.

Built from: `Button`, `Textarea`.

Described in: [pages-public-reading.md](../../../docs/architecture/web-frontend/pages-public-reading.md).

| Prop | Type | Default |
| --- | --- | --- |
| `articleId` | `string` | required |
| `articleTitle` | `string` | required |
| `path` | `string` | required |

### ArticleSupportCards

File: [`ArticleSupportCards.tsx`](../../../apps/web/features/docs/components/ArticleSupportCards.tsx). Imported by 1 file of the web app. Tested in `ArticleSupportCards.test.tsx`.

Used in: `app/help/[slug]/page.tsx`.

Shown on: `/help/[slug]`.

Built from: `MessageSupportLink`, `PageLink`.

| Prop | Type | Default |
| --- | --- | --- |
| `related` | `readonly DocsNavLink[]` | required |

### CopyPageButton

File: [`CopyPageButton.tsx`](../../../apps/web/features/docs/components/CopyPageButton.tsx). Imported by 2 files of the web app. Tested in `CopyPageButton.test.tsx`.

Used in: `app/help/[slug]/page.tsx`, `features/docs/components/DocsSitePage.tsx`.

Shown on: `/docs/[...slug]`, `/help/[slug]`.

Built from: `CopyTextButton`.

| Prop | Type | Default |
| --- | --- | --- |
| `markdown` | `string` | required |
| `label` | `string` | `'Copy page'` |

### CopyTextButton

File: [`CopyPageButton.tsx`](../../../apps/web/features/docs/components/CopyPageButton.tsx). Imported by 1 file of the web app. Tested in `CopyPageButton.test.tsx`.

Used in: `features/docs/components/DocsCodeBlock.tsx`.

Shown on: `/docs/[...slug]`, `/docs/byok-env`, `/help/[slug]`.

Built from: `Button`.

| Prop | Type | Default |
| --- | --- | --- |
| `text` | `string` | required |
| `label` | `string` | required |
| `copiedLabel` | `string` | required |

### DocsArticleBody

File: [`DocsArticleBody.tsx`](../../../apps/web/features/docs/components/DocsArticleBody.tsx). Imported by 2 files of the web app. Tested in `DocsArticleBody.test.tsx`.

Used in: `app/help/[slug]/page.tsx`, `features/docs/components/DocsSitePage.tsx`.

Shown on: `/docs/[...slug]`, `/help/[slug]`.

Built from: the package `react-markdown`.

| Prop | Type | Default |
| --- | --- | --- |
| `sections` | `readonly DocsArticleSection[]` | required |

### DocsCodeBlock

File: [`DocsCodeBlock.tsx`](../../../apps/web/features/docs/components/DocsCodeBlock.tsx). Imported by 2 files of the web app. No test imports it.

Used in: `app/docs/byok-env/page.tsx`, `features/docs/components/DocsArticleBody.tsx`.

Shown on: `/docs/[...slug]`, `/docs/byok-env`, `/help/[slug]`.

Built from: `CopyTextButton`.

| Prop | Type | Default |
| --- | --- | --- |
| `code` | `string` | required |
| `language` | `string` |  |

### DocsNavigation

File: [`DocsNavigation.tsx`](../../../apps/web/features/docs/components/DocsNavigation.tsx). Imported by 1 file of the web app. Tested in `DocsNavigation.test.tsx`.

Used in: `features/docs/components/DocsShell.tsx`.

Shown on: `/docs`, `/docs/[...slug]`, `/docs/byok-env`, `/help/[slug]`.

Built from: `Dialog`, `DialogContent`, `DialogDescription`, `DialogHeader`, `DialogTitle`, `DocsSidebar`, `DocsSiteSearch`, `HelpSearch` and 4 more.

| Prop | Type | Default |
| --- | --- | --- |
| `groups` | `readonly DocsNavGroup[]` | required |
| `searchLinks` | `readonly DocsNavLink[]` | required |
| `label` | `string` | `'Documentation'` |
| `search` | `DocsSearchSource` | `'help'` |

### DocsShell

The manual's frame: the public site's own parts, with the list of pages outside the main region so that skipping to the content skips the list too.

File: [`DocsShell.tsx`](../../../apps/web/features/docs/components/DocsShell.tsx). Imported by 4 files of the web app. No test imports it.

Used in: `app/docs/byok-env/page.tsx`, `app/docs/page.tsx`, `app/help/[slug]/page.tsx`, `features/docs/components/DocsSitePage.tsx`.

Shown on: `/docs`, `/docs/[...slug]`, `/docs/byok-env`, `/help/[slug]`.

Built from: `ContactBand`, `DocsNavigation`, `DocsShellFrame`, `DocsToc`, `GreatName`, `Header`, `SiteFooter`, `Squares`.

Described in: [pages-public-reading.md](../../../docs/architecture/web-frontend/pages-public-reading.md), [pages-public.md](../../../docs/architecture/web-frontend/pages-public.md).

| Prop | Type | Default |
| --- | --- | --- |
| `children` | `ReactNode` | required |
| `toc` | `readonly DocsTocItem[]` |  |
| `navigation` | `DocsShellNavigation` |  |

### DocsShellFrame

File: [`DocsShellFrame.tsx`](../../../apps/web/features/docs/components/DocsShellFrame.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/docs/components/DocsShell.tsx`.

Shown on: `/docs`, `/docs/[...slug]`, `/docs/byok-env`, `/help/[slug]`.

Built from: the hook `useEmbeddedPage`.

| Prop | Type | Default |
| --- | --- | --- |
| `navigation` | `ReactNode` | required |
| `children` | `ReactNode` | required |

### DocsSidebar

File: [`DocsSidebar.tsx`](../../../apps/web/features/docs/components/DocsSidebar.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/docs/components/DocsNavigation.tsx`.

Shown on: `/docs`, `/docs/[...slug]`, `/docs/byok-env`, `/help/[slug]`.

Built from: the package `next/navigation`.

Described in: [pages-public-reading.md](../../../docs/architecture/web-frontend/pages-public-reading.md).

| Prop | Type | Default |
| --- | --- | --- |
| `groups` | `readonly DocsNavGroup[]` | required |
| `onSearch` | `() => void` | required |
| `label` | `string` | `'Documentation'` |

### DocsSitePage

File: [`DocsSitePage.tsx`](../../../apps/web/features/docs/components/DocsSitePage.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `app/docs/[...slug]/page.tsx`.

Shown on: `/docs/[...slug]`.

Built from: `CopyPageButton`, `DocsArticleBody`, `DocsShell`, `PageLink`, `UpdatedLabel`.

| Prop | Type | Default |
| --- | --- | --- |
| `page` | `DocsPage` | required |

### DocsSiteSearch

File: [`DocsSiteSearch.tsx`](../../../apps/web/features/docs/components/DocsSiteSearch.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/docs/components/DocsNavigation.tsx`.

Shown on: `/docs`, `/docs/[...slug]`, `/docs/byok-env`, `/help/[slug]`.

Built from: `SearchDesk`, `Spinner`.

No props.

### DocsToc

File: [`DocsToc.tsx`](../../../apps/web/features/docs/components/DocsToc.tsx). Imported by 1 file of the web app. Tested in `DocsToc.test.tsx`.

Used in: `features/docs/components/DocsShell.tsx`.

Shown on: `/docs`, `/docs/[...slug]`, `/docs/byok-env`, `/help/[slug]`.

Described in: [pages-public-reading.md](../../../docs/architecture/web-frontend/pages-public-reading.md).

| Prop | Type | Default |
| --- | --- | --- |
| `items` | `readonly DocsTocItem[]` | required |

### UpdatedLabel

File: [`UpdatedLabel.tsx`](../../../apps/web/features/docs/components/UpdatedLabel.tsx). Imported by 3 files of the web app. No test imports it.

Used in: `app/docs/page.tsx`, `app/help/[slug]/page.tsx`, `features/docs/components/DocsSitePage.tsx`.

Shown on: `/docs`, `/docs/[...slug]`, `/help/[slug]`.

Described in: [pages-public-reading.md](../../../docs/architecture/web-frontend/pages-public-reading.md).

| Prop | Type | Default |
| --- | --- | --- |
| `date` | `string` | required |
| `initialNow` | `number` | required |

## `apps/web/features/marketing/components`

### ConsentCheckboxes

File: [`ConsentCheckboxes.tsx`](../../../apps/web/features/marketing/components/ConsentCheckboxes.tsx). Imported by 2 files of the web app. No test imports it.

Used in: `features/marketing/components/PublicWaitlistForm.tsx`, `features/marketing/components/WaitlistDialog.tsx`.

Shown on: every page.

| Prop | Type | Default |
| --- | --- | --- |
| `purposes` | `readonly ConsentPurpose[]` | required |
| `value` | `readonly string[]` | required |
| `onChange` | `(next: string[]) => void` | required |
| `disabled` | `boolean` | `false` |
| `onPage` | `boolean` | `false` |

### AgentRunWindow

File: [`FeatureScenes.tsx`](../../../apps/web/features/marketing/components/FeatureScenes.tsx). Imported by 4 files of the web app. No test imports it.

Used in: `app/features/agents/page.tsx`, `app/use-cases/[slug]/page.tsx`, `app/use-cases/page.tsx`, `app/web/page.tsx`.

Shown on: `/features/agents`, `/use-cases`, `/use-cases/[slug]`, `/web`.

Built from: `ApprovalScenePreview`.

No props.

### MemoryWindow

File: [`FeatureScenes.tsx`](../../../apps/web/features/marketing/components/FeatureScenes.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `app/web/page.tsx`.

Shown on: `/web`.

Built from: `MemoryScenePreview`.

No props.

### ProjectWindow

File: [`FeatureScenes.tsx`](../../../apps/web/features/marketing/components/FeatureScenes.tsx). Imported by 3 files of the web app. No test imports it.

Used in: `app/use-cases/[slug]/page.tsx`, `app/use-cases/page.tsx`, `app/web/page.tsx`.

Shown on: `/use-cases`, `/use-cases/[slug]`, `/web`.

Built from: `ProjectScenePreview`.

No props.

### ResearchWindow

File: [`FeatureScenes.tsx`](../../../apps/web/features/marketing/components/FeatureScenes.tsx). Imported by 3 files of the web app. No test imports it.

Used in: `app/use-cases/[slug]/page.tsx`, `app/use-cases/page.tsx`, `app/web/page.tsx`.

Shown on: `/use-cases`, `/use-cases/[slug]`, `/web`.

Built from: `ResearchScenePreview`.

No props.

### MarketingLanding

File: [`MarketingLanding.tsx`](../../../apps/web/features/marketing/components/MarketingLanding.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `app/page.tsx`.

Shown on: `/`.

Built from: `AgentRunScenePreview`, `ApiBox`, `AppsBox`, `ArtifactScenePreview`, `ChromeAppPreview`, `CodeBox`, `DesktopAppPreview`, `EditorAppPreview` and 18 more.

Described in: [pages-public.md](../../../docs/architecture/web-frontend/pages-public.md).

No props.

### PublicWaitlistForm

File: [`PublicWaitlistForm.tsx`](../../../apps/web/features/marketing/components/PublicWaitlistForm.tsx). Imported by 2 files of the web app. Tested in `PublicWaitlistForm.test.tsx`.

Used in: `app/download/DownloadSurfaces.tsx`, `app/waitlist/page.tsx`.

Shown on: `/download`, `/waitlist`.

Built from: `ConsentCheckboxes`.

Described in: [pages-public.md](../../../docs/architecture/web-frontend/pages-public.md).

| Prop | Type | Default |
| --- | --- | --- |
| `source` | `WaitlistSource` | `'website'` |
| `ctaLabel` | `string` | `isEnterpriseWaitlistSource(source) ? ENTERPRISE_ENQUIRY_SUBM...` |
| `successMessage` | `string` | `isEnterpriseWaitlistSource(source) ? ENTERPRISE_SUCCESS_MESS...` |

### WaitlistDialog

File: [`WaitlistDialog.tsx`](../../../apps/web/features/marketing/components/WaitlistDialog.tsx). Imported by 1 file of the web app. Tested in `WaitlistModal.test.tsx`, `WaitlistModal.withdrawal.test.tsx`.

Used in: `features/marketing/components/WaitlistModal.tsx`.

Shown on: every page.

Built from: `ConsentCheckboxes`, `Dialog`, `DialogContent`, `DialogDescription`, `DialogTitle`.

Described in: [pages-public.md](../../../docs/architecture/web-frontend/pages-public.md).

| Prop | Type | Default |
| --- | --- | --- |
| `source` | `WaitlistModalSource` | required |
| `onOpenChange` | `(open: boolean) => void` | required |

### WaitlistModalProvider

File: [`WaitlistModal.tsx`](../../../apps/web/features/marketing/components/WaitlistModal.tsx). Imported by 1 file of the web app. Tested in `WaitlistModal.test.tsx`, `WaitlistModal.withdrawal.test.tsx`.

Used in: `app/Providers.tsx`.

Shown on: every page.

Built from: `WaitlistDialog`, `WaitlistModalContext`.

| Prop | Type | Default |
| --- | --- | --- |
| `children` | `ReactNode` | required |

### WaitlistTrigger

File: [`WaitlistModal.tsx`](../../../apps/web/features/marketing/components/WaitlistModal.tsx). Imported by 3 files of the web app. Tested in `WaitlistModal.test.tsx`, `WaitlistModal.withdrawal.test.tsx`.

Used in: `features/site/apps/desktop/DesktopSections.tsx`, `features/site/apps/mobile/MobileSections.tsx`, `features/site/developers/Parts.tsx`.

Shown on: 5 public pages, such as `/agi-code`, `/cli`.

Built from: the hook `useWaitlistModal`.

Described in: [pages-public.md](../../../docs/architecture/web-frontend/pages-public.md).

| Prop | Type | Default |
| --- | --- | --- |
| `label` | `string` | `'Discuss Enterprise access'` |
| `source` | `WaitlistModalSource` | `'website'` |
| `className` | `string` |  |

## `apps/web/features/marketing/components/app-preview`

### AppComposer

The message box with the row under it: one row at rest, two on the start page or with text.

File: [`AppPreviews.tsx`](../../../apps/web/features/marketing/components/app-preview/AppPreviews.tsx). Imported by 3 files of the web app. No test imports it.

Used in: `features/marketing/components/app-preview/ScenePreviews.tsx`, `features/marketing/components/app-preview/WorkScenePreviews.tsx`, `features/site/apps/desktop/Pieces.tsx`.

Shown on: 29 pages (1 account, 28 public).

Built from: `ComposerStop`, `Marked`.

| Prop | Type | Default |
| --- | --- | --- |
| `placeholder` | `string` |  |
| `draft` | `string` |  |
| `markModel` | `number` |  |
| `turnActive` | `boolean` | `false` |
| `startPage` | `boolean` | `false` |
| `children` | `ReactNode` |  |

### AppSidebar

File: [`AppPreviews.tsx`](../../../apps/web/features/marketing/components/app-preview/AppPreviews.tsx). Imported by 6 files of the web app. No test imports it.

Used in: `features/marketing/components/app-preview/ScenePreviews.tsx`, `features/marketing/components/app-preview/WorkScenePreviews.tsx`, `features/marketing/components/scenes/ImageScene.tsx`, `features/marketing/components/scenes/VideoScene.tsx` and 2 more.

Shown on: 29 pages (1 account, 28 public).

Built from: `SidebarRow`, `TrafficLights`.

| Prop | Type | Default |
| --- | --- | --- |
| `chats` | `readonly string[]` | required |
| `macChrome` | `boolean` | `false` |
| `activeId` | `string` |  |
| `sessionActive` | `boolean` | `true` |

### ChromeAppPreview

File: [`AppPreviews.tsx`](../../../apps/web/features/marketing/components/app-preview/AppPreviews.tsx). Imported by 4 files of the web app. Tested in `AppPreviews.test.tsx`.

Used in: `app/dev/mockup-fidelity/page.tsx`, `app/download/page.tsx`, `app/integrations/page.tsx`, `features/marketing/components/MarketingLanding.tsx`.

Shown on: `/`, `/dev/mockup-fidelity`, `/download`, `/integrations`.

Built from: `AgiMark`, `PreviewRoot`, `SidePanel`, `TrafficLights`.

Described in: [pages-public.md](../../../docs/architecture/web-frontend/pages-public.md).

| Prop | Type | Default |
| --- | --- | --- |
| `className` | `string` |  |

### ComposerStop

File: [`AppPreviews.tsx`](../../../apps/web/features/marketing/components/app-preview/AppPreviews.tsx). Imported by no other file. No test imports it.

No props.

### DesktopAppPreview

File: [`AppPreviews.tsx`](../../../apps/web/features/marketing/components/app-preview/AppPreviews.tsx). Imported by 4 files of the web app. Tested in `AppPreviews.test.tsx`.

Used in: `app/desktop/page.tsx`, `app/dev/mockup-fidelity/page.tsx`, `app/download/page.tsx`, `features/marketing/components/MarketingLanding.tsx`.

Shown on: `/`, `/desktop`, `/dev/mockup-fidelity`, `/download`.

Built from: `AppShell`, `DesktopThread`.

Described in: [pages-public.md](../../../docs/architecture/web-frontend/pages-public.md).

| Prop | Type | Default |
| --- | --- | --- |
| `className` | `string` |  |
| `view` | `AppPreviewView` | `'thread'` |

### EditorAppPreview

File: [`AppPreviews.tsx`](../../../apps/web/features/marketing/components/app-preview/AppPreviews.tsx). Imported by 3 files of the web app. Tested in `AppPreviews.test.tsx`.

Used in: `app/dev/mockup-fidelity/page.tsx`, `app/download/page.tsx`, `features/marketing/components/MarketingLanding.tsx`.

Shown on: `/`, `/dev/mockup-fidelity`, `/download`.

Built from: `AgiMark`, `EditorPanel`, `PreviewRoot`, `TrafficLights`.

Described in: [pages-public.md](../../../docs/architecture/web-frontend/pages-public.md).

| Prop | Type | Default |
| --- | --- | --- |
| `className` | `string` |  |

### NewChatGreeting

File: [`AppPreviews.tsx`](../../../apps/web/features/marketing/components/app-preview/AppPreviews.tsx). Imported by 2 files of the web app. No test imports it.

Used in: `features/marketing/components/app-preview/ScenePreviews.tsx`, `features/site/home/LiveWindow.tsx`.

Shown on: 29 pages (1 account, 28 public).

No props.

### PhoneAppPreview

File: [`AppPreviews.tsx`](../../../apps/web/features/marketing/components/app-preview/AppPreviews.tsx). Imported by 4 files of the web app. Tested in `AppPreviews.test.tsx`.

Used in: `app/dev/mockup-fidelity/page.tsx`, `app/download/page.tsx`, `features/marketing/components/MarketingLanding.tsx`, `features/site/apps/mobile/PhoneTour.tsx`.

Shown on: `/`, `/dev/mockup-fidelity`, `/download`, `/mobile`.

Built from: `AgiMark`, `PhoneDrawer`, `PreviewRoot`.

Described in: [pages-public.md](../../../docs/architecture/web-frontend/pages-public.md).

| Prop | Type | Default |
| --- | --- | --- |
| `className` | `string` |  |
| `label` | `string` | `` `Authored example of the ${PRODUCT_NAMES.mobile} chat screen... `` |
| `drawerOpen` | `boolean` | `false` |
| `mode` | `'local' \| 'cloud'` | `'local'` |
| `children` | `ReactNode` |  |

### PreviewMarker

File: [`AppPreviews.tsx`](../../../apps/web/features/marketing/components/app-preview/AppPreviews.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/marketing/components/app-preview/ScenePreviews.tsx`.

Shown on: 29 pages (1 account, 28 public).

| Prop | Type | Default |
| --- | --- | --- |
| `n` | `number` | required |
| `block` | `boolean` | `false` |
| `children` | `ReactNode` | required |

### PreviewRoot

File: [`AppPreviews.tsx`](../../../apps/web/features/marketing/components/app-preview/AppPreviews.tsx). Imported by 8 files of the web app. No test imports it.

Used in: `features/marketing/components/app-preview/ScenePreviews.tsx`, `features/marketing/components/app-preview/WorkScenePreviews.tsx`, `features/marketing/components/scenes/ImageScene.tsx`, `features/marketing/components/scenes/VideoScene.tsx` and 4 more.

Shown on: 29 pages (1 account, 28 public).

| Prop | Type | Default |
| --- | --- | --- |
| `kind` | `PreviewKind` | required |
| `label` | `string` | required |
| `className` | `string` |  |
| `scene` | `string` |  |
| `operable` | `boolean` | `false` |
| `children` | `ReactNode` | required |

### ReplyActions

File: [`AppPreviews.tsx`](../../../apps/web/features/marketing/components/app-preview/AppPreviews.tsx). Imported by 2 files of the web app. No test imports it.

Used in: `features/marketing/components/app-preview/ScenePreviews.tsx`, `features/marketing/components/scenes/VoiceScene.tsx`.

Shown on: 29 pages (1 account, 28 public).

Built from: `Marked`.

| Prop | Type | Default |
| --- | --- | --- |
| `markMore` | `number` |  |

### SidePanelPreview

File: [`AppPreviews.tsx`](../../../apps/web/features/marketing/components/app-preview/AppPreviews.tsx). Imported by 1 file of the web app. Tested in `AppPreviews.test.tsx`.

Used in: `app/dev/mockup-fidelity/page.tsx`.

Shown on: `/dev/mockup-fidelity`.

Built from: `PreviewRoot`, `SidePanel`.

| Prop | Type | Default |
| --- | --- | --- |
| `className` | `string` |  |

### TerminalAppPreview

File: [`AppPreviews.tsx`](../../../apps/web/features/marketing/components/app-preview/AppPreviews.tsx). Imported by 5 files of the web app. Tested in `AppPreviews.test.tsx`.

Used in: `app/dev/mockup-fidelity/page.tsx`, `app/download/page.tsx`, `app/use-cases/[slug]/page.tsx`, `app/use-cases/page.tsx` and 1 more.

Shown on: 5 pages (1 account, 4 public).

Built from: `AgiMark`, `PreviewRoot`, `TrafficLights`.

Described in: [pages-public.md](../../../docs/architecture/web-frontend/pages-public.md).

| Prop | Type | Default |
| --- | --- | --- |
| `className` | `string` |  |
| `routeMode` | `TerminalRouteMode` | `'local'` |
| `view` | `TerminalView` | `'approval'` |

### TrafficLights

File: [`AppPreviews.tsx`](../../../apps/web/features/marketing/components/app-preview/AppPreviews.tsx). Imported by 8 files of the web app. No test imports it.

Used in: `features/marketing/components/app-preview/ScenePreviews.tsx`, `features/marketing/components/app-preview/WorkScenePreviews.tsx`, `features/marketing/components/scenes/ImageScene.tsx`, `features/marketing/components/scenes/VideoScene.tsx` and 4 more.

Shown on: 29 pages (1 account, 28 public).

No props.

### WebAppPreview

File: [`AppPreviews.tsx`](../../../apps/web/features/marketing/components/app-preview/AppPreviews.tsx). Imported by 7 files of the web app. Tested in `AppPreviews.test.tsx`.

Used in: `app/compare/[slug]/page.tsx`, `app/dev/mockup-fidelity/page.tsx`, `app/download/page.tsx`, `app/get-started/page.tsx` and 3 more.

Shown on: 7 pages (1 account, 6 public).

Built from: `AppShell`, `WebThread`.

Described in: [pages-public.md](../../../docs/architecture/web-frontend/pages-public.md).

| Prop | Type | Default |
| --- | --- | --- |
| `className` | `string` |  |
| `view` | `AppPreviewView` | `'thread'` |

### WebThread

File: [`AppPreviews.tsx`](../../../apps/web/features/marketing/components/app-preview/AppPreviews.tsx). Imported by 2 files of the web app. No test imports it.

Used in: `features/site/features/Boxes.tsx`, `features/site/home/LiveWindow.tsx`.

Shown on: 29 pages (1 account, 28 public).

Built from: `ReplyActions`.

No props.

### EditorPanel

The extension's own panel while it waits for an answer to a file change.

File: [`EditorPanel.tsx`](../../../apps/web/features/marketing/components/app-preview/EditorPanel.tsx). Imported by 2 files of the web app. No test imports it.

Used in: `features/marketing/components/app-preview/AppPreviews.tsx`, `features/site/developers/EditorScene.tsx`.

Shown on: 29 pages (1 account, 28 public).

Built from: `AgiMark`, `Question`.

| Prop | Type | Default |
| --- | --- | --- |
| `children` | `ReactNode` | required |
| `change` | `EditorPanelChange` | required |
| `hidden` | `true` |  |

### ApprovalScenePreview

File: [`ScenePreviews.tsx`](../../../apps/web/features/marketing/components/app-preview/ScenePreviews.tsx). Imported by 5 files of the web app. Tested in `ScenePreviews.test.tsx`.

Used in: `app/connectors/ConnectorsOverview.tsx`, `app/dev/mockup-fidelity/page.tsx`, `features/marketing/components/FeatureScenes.tsx`, `features/site/features/Agents.tsx` and 1 more.

Shown on: 7 pages (1 account, 6 public).

Built from: `AppComposer`, `Drawn`, `SceneQuestion`, `SceneShell`, `SceneWaitingStep`.

| Prop | Type | Default |
| --- | --- | --- |
| `children` | `ReactNode` |  |

### ArtifactScenePreview

File: [`ScenePreviews.tsx`](../../../apps/web/features/marketing/components/app-preview/ScenePreviews.tsx). Imported by 4 files of the web app. Tested in `ArtifactScenePreview.test.tsx`.

Used in: `app/dev/mockup-fidelity/page.tsx`, `app/web/page.tsx`, `features/marketing/components/MarketingLanding.tsx`, `features/site/features/Artifacts.tsx`.

Shown on: `/`, `/dev/mockup-fidelity`, `/features/artifacts`, `/web`.

Built from: `AppComposer`, `BrowserChrome`, `PreviewRoot`, `ReplyActions`, `SceneArtifactFrame`.

| Prop | Type | Default |
| --- | --- | --- |
| `className` | `string` |  |
| `example` | `ArtifactSceneExample` | `'notes'` |

### ComposerScenePreview

File: [`ScenePreviews.tsx`](../../../apps/web/features/marketing/components/app-preview/ScenePreviews.tsx). Imported by 2 files of the web app. Tested in `ScenePreviews.test.tsx`.

Used in: `app/dev/mockup-fidelity/page.tsx`, `features/site/features/AiChat.tsx`.

Shown on: `/dev/mockup-fidelity`, `/features/ai-chat`.

Built from: `AppComposer`, `ReplyActions`, `SceneShell`.

| Prop | Type | Default |
| --- | --- | --- |
| `className` | `string` |  |
| `view` | `ComposerSceneView` | `'commands'` |

### ConsoleScenePreview

File: [`ScenePreviews.tsx`](../../../apps/web/features/marketing/components/app-preview/ScenePreviews.tsx). Imported by 3 files of the web app. Tested in `ScenePreviews.test.tsx`.

Used in: `app/dev/mockup-fidelity/page.tsx`, `app/enterprise/page.tsx`, `app/teams/page.tsx`.

Shown on: `/dev/mockup-fidelity`, `/enterprise`, `/teams`.

Built from: `BrowserChrome`, `ConsoleAudit`, `ConsoleMembers`, `ConsolePolicy`, `Drawn`, `PreviewRoot`.

| Prop | Type | Default |
| --- | --- | --- |
| `className` | `string` |  |
| `view` | `ConsoleSceneView` | `'members'` |
| `children` | `ReactNode` |  |

### MemoryScenePreview

File: [`ScenePreviews.tsx`](../../../apps/web/features/marketing/components/app-preview/ScenePreviews.tsx). Imported by 4 files of the web app. Tested in `ScenePreviews.test.tsx`.

Used in: `app/dev/mockup-fidelity/page.tsx`, `features/marketing/components/FeatureScenes.tsx`, `features/marketing/components/MarketingLanding.tsx`, `features/site/features/Memory.tsx`.

Shown on: 7 pages (1 account, 6 public).

Built from: `AppComposer`, `MemoryControls`, `MemoryFacts`, `NewChatGreeting`, `SceneShell`.

| Prop | Type | Default |
| --- | --- | --- |
| `className` | `string` |  |
| `view` | `MemorySceneView` | `'controls'` |

### ProjectScenePreview

File: [`ScenePreviews.tsx`](../../../apps/web/features/marketing/components/app-preview/ScenePreviews.tsx). Imported by 4 files of the web app. Tested in `ScenePreviews.test.tsx`.

Used in: `app/dev/mockup-fidelity/page.tsx`, `features/marketing/components/FeatureScenes.tsx`, `features/marketing/components/MarketingLanding.tsx`, `features/site/features/Projects.tsx`.

Shown on: 7 pages (1 account, 6 public).

Built from: `AppComposer`, `ProjectSettingsDialog`, `SceneShell`.

| Prop | Type | Default |
| --- | --- | --- |
| `className` | `string` |  |

### ResearchAskPreview

File: [`ScenePreviews.tsx`](../../../apps/web/features/marketing/components/app-preview/ScenePreviews.tsx). Imported by 1 file of the web app. Tested in `ScenePreviews.test.tsx`.

Used in: `app/web/page.tsx`.

Shown on: `/web`.

Built from: `DeepResearchComposer`, `NewChatGreeting`, `PreviewRoot`.

No props.

### ResearchPlanStepPreview

File: [`ScenePreviews.tsx`](../../../apps/web/features/marketing/components/app-preview/ScenePreviews.tsx). Imported by 1 file of the web app. Tested in `ScenePreviews.test.tsx`.

Used in: `app/web/page.tsx`.

Shown on: `/web`.

Built from: `PreviewRoot`, `ResearchPlanBlock`.

No props.

### ResearchReportPreview

File: [`ScenePreviews.tsx`](../../../apps/web/features/marketing/components/app-preview/ScenePreviews.tsx). Imported by 1 file of the web app. Tested in `ScenePreviews.test.tsx`.

Used in: `app/web/page.tsx`.

Shown on: `/web`.

Built from: `PreviewRoot`, `ReplyActions`.

No props.

### ResearchScenePreview

File: [`ScenePreviews.tsx`](../../../apps/web/features/marketing/components/app-preview/ScenePreviews.tsx). Imported by 4 files of the web app. Tested in `ScenePreviews.test.tsx`.

Used in: `app/dev/mockup-fidelity/page.tsx`, `features/marketing/components/FeatureScenes.tsx`, `features/marketing/components/MarketingLanding.tsx`, `features/site/features/DeepResearch.tsx`.

Shown on: 7 pages (1 account, 6 public).

Built from: `DeepResearchComposer`, `ResearchPlanBlock`, `SceneShell`.

| Prop | Type | Default |
| --- | --- | --- |
| `className` | `string` |  |

### WebProofPreview

File: [`ScenePreviews.tsx`](../../../apps/web/features/marketing/components/app-preview/ScenePreviews.tsx). Imported by 1 file of the web app. Tested in `ScenePreviews.test.tsx`.

Used in: `app/web/page.tsx`.

Shown on: `/web`.

Built from: `AppComposer`, `PreviewMarker`, `PreviewRoot`, `ReplyActions`, `SceneArtifactFrame`.

No props.

### SceneQuestion

The question AGI asks where the message box is.

File: [`SceneQuestion.tsx`](../../../apps/web/features/marketing/components/app-preview/SceneQuestion.tsx). Imported by 2 files of the web app. No test imports it.

Used in: `features/marketing/components/app-preview/ScenePreviews.tsx`, `features/site/organisations/ConnectorThread.tsx`.

Shown on: 17 pages (1 account, 16 public).

| Prop | Type | Default |
| --- | --- | --- |
| `question` | `string` | required |
| `change` | `Readonly<Record<string, string>>` | required |
| `answers` | `ReactNode` |  |

### SceneWaitingStep

The step in the reply that waits for an answer.

File: [`SceneQuestion.tsx`](../../../apps/web/features/marketing/components/app-preview/SceneQuestion.tsx). Imported by 2 files of the web app. No test imports it.

Used in: `features/marketing/components/app-preview/ScenePreviews.tsx`, `features/site/organisations/ConnectorThread.tsx`.

Shown on: 17 pages (1 account, 16 public).

No props.

### AgentRunScenePreview

File: [`WorkScenePreviews.tsx`](../../../apps/web/features/marketing/components/app-preview/WorkScenePreviews.tsx). Imported by 2 files of the web app. Tested in `WorkScenePreviews.test.tsx`.

Used in: `features/marketing/components/MarketingLanding.tsx`, `features/site/features/AgiWork.tsx`.

Shown on: `/`, `/agi-work`.

Built from: `AppComposer`, `ToolBar`, `WorkShell`.

| Prop | Type | Default |
| --- | --- | --- |
| `className` | `string` |  |

## `apps/web/features/marketing/components/scenes`

### ImageScene

File: [`ImageScene.tsx`](../../../apps/web/features/marketing/components/scenes/ImageScene.tsx). Imported by 1 file of the web app. Tested in `apps/web/app/features/images/page.test.tsx`.

Used in: `features/site/features/Images.tsx`.

Shown on: `/features/images`.

Built from: `AppSidebar`, `ImageCard`, `ImageComposer`, `PreviewRoot`, `TrafficLights`.

No props.

### VideoWindow

File: [`VideoScene.tsx`](../../../apps/web/features/marketing/components/scenes/VideoScene.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/site/features/VideoPage.tsx`.

Shown on: `/features/video`.

Built from: `AppSidebar`, `GeneratingReply`, `PreviewRoot`, `ReadyReply`, `TrafficLights`, `VideoComposer`.

| Prop | Type | Default |
| --- | --- | --- |
| `view` | `VideoSceneView` | `'generating'` |

### VoiceScenePreview

File: [`VoiceScene.tsx`](../../../apps/web/features/marketing/components/scenes/VoiceScene.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/site/features/VoicePage.tsx`.

Shown on: `/features/voice`.

Built from: `AppSidebar`, `DictationRecording`, `PreviewRoot`, `TrafficLights`, `VoiceSession`.

| Prop | Type | Default |
| --- | --- | --- |
| `view` | `VoiceSceneView` | `'session'` |

## `apps/web/features/site/apps/chrome`

### ChromeAccess

File: [`ChromeSections.tsx`](../../../apps/web/features/site/apps/chrome/ChromeSections.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `app/chrome-extension/page.tsx`.

Shown on: `/chrome-extension`.

| Prop | Type | Default |
| --- | --- | --- |
| `id` | `string` | required |
| `title` | `string` | required |
| `lede` | `string` | required |
| `notes` | `readonly (Named & { meta: string })[]` | required |

### ChromeData

File: [`ChromeSections.tsx`](../../../apps/web/features/site/apps/chrome/ChromeSections.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `app/chrome-extension/page.tsx`.

Shown on: `/chrome-extension`.

| Prop | Type | Default |
| --- | --- | --- |
| `id` | `string` | required |
| `title` | `string` | required |
| `lede` | `ReactNode` | required |
| `rows` | `readonly { k: string; v: string }[]` | required |

### ChromeHelp

File: [`ChromeSections.tsx`](../../../apps/web/features/site/apps/chrome/ChromeSections.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `app/chrome-extension/page.tsx`.

Shown on: `/chrome-extension`.

| Prop | Type | Default |
| --- | --- | --- |
| `id` | `string` | required |
| `title` | `string` | required |
| `lede` | `string` | required |
| `alsoTitle` | `string` | required |
| `also` | `readonly Named[]` | required |
| `children` | `ReactNode` | required |

### ChromeHero

File: [`ChromeSections.tsx`](../../../apps/web/features/site/apps/chrome/ChromeSections.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `app/chrome-extension/page.tsx`.

Shown on: `/chrome-extension`.

Built from: `Action`, `ChromeWindow`, `Slate`, `Window`.

| Prop | Type | Default |
| --- | --- | --- |
| `id` | `string` | required |
| `status` | `string` | required |
| `title` | `string` | required |
| `lede` | `string` | required |
| `ctas` | `readonly [PageLink, PageLink]` | required |
| `windowLabel` | `string` | required |
| `slate` | `string` | required |

### ChromeInstall

File: [`ChromeSections.tsx`](../../../apps/web/features/site/apps/chrome/ChromeSections.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `app/chrome-extension/page.tsx`.

Shown on: `/chrome-extension`.

Built from: `Toolbar`.

| Prop | Type | Default |
| --- | --- | --- |
| `id` | `string` | required |
| `title` | `string` | required |
| `name` | `string` | required |
| `install` | `string` | required |
| `steps` | `readonly Named[]` | required |

### ChromeRoad

File: [`ChromeSections.tsx`](../../../apps/web/features/site/apps/chrome/ChromeSections.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `app/chrome-extension/page.tsx`.

Shown on: `/chrome-extension`.

| Prop | Type | Default |
| --- | --- | --- |
| `id` | `string` | required |
| `title` | `string` | required |
| `lede` | `string` | required |
| `steps` | `readonly Named[]` | required |

### ChromeWindow

Chrome with a page open and the side panel beside it.

File: [`ChromeWindow.tsx`](../../../apps/web/features/site/apps/chrome/ChromeWindow.tsx). Imported by 1 file of the web app. Tested in `apps/web/features/site/apps/__tests__/AppControls.test.tsx`.

Used in: `features/site/apps/chrome/ChromeSections.tsx`.

Shown on: `/chrome-extension`.

Built from: `AgiMark`, `PreviewRoot`, `StaysPage`, `TrafficLights`; the hook `useSeen`.

Described in: [pages-public-product.md](../../../docs/architecture/web-frontend/pages-public-product.md).

| Prop | Type | Default |
| --- | --- | --- |
| `label` | `string` | required |

### ShotShelf

The extension's own screens, large, side by side on one shelf.

File: [`ShotShelf.tsx`](../../../apps/web/features/site/apps/chrome/ShotShelf.tsx). Imported by 1 file of the web app. Tested in `apps/web/features/site/apps/__tests__/AppControls.test.tsx`.

Used in: `app/chrome-extension/page.tsx`.

Shown on: `/chrome-extension`.

Built from: the package `next/image`.

Described in: [pages-public-product.md](../../../docs/architecture/web-frontend/pages-public-product.md).

| Prop | Type | Default |
| --- | --- | --- |
| `label` | `string` | required |
| `shots` | `readonly Shot[]` | required |

## `apps/web/features/site/apps/desktop`

### AboutWindow

What the app is made of, in the window a Mac uses to say so.

File: [`DesktopSections.tsx`](../../../apps/web/features/site/apps/desktop/DesktopSections.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `app/desktop/page.tsx`.

Shown on: `/desktop`.

Built from: `AgiMark`.

| Prop | Type | Default |
| --- | --- | --- |
| `title` | `string` | required |
| `name` | `string` | required |
| `status` | `string` | required |
| `rows` | `readonly { k: string; v: string }[]` | required |

### DesktopAdds

File: [`DesktopSections.tsx`](../../../apps/web/features/site/apps/desktop/DesktopSections.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `app/desktop/page.tsx`.

Shown on: `/desktop`.

Built from: `Box`.

| Prop | Type | Default |
| --- | --- | --- |
| `title` | `string` | required |
| `items` | `readonly WindowAdds[]` | required |

### DesktopHero

File: [`DesktopSections.tsx`](../../../apps/web/features/site/apps/desktop/DesktopSections.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `app/desktop/page.tsx`.

Shown on: `/desktop`.

Built from: `Action`, `WaitlistTrigger`.

| Prop | Type | Default |
| --- | --- | --- |
| `id` | `string` | required |
| `status` | `string` | required |
| `product` | `string` | required |
| `title` | `string` | required |
| `lead` | `string` | required |
| `check` | `PageLink` | required |
| `chat` | `PageLink` | required |
| `enterprise` | `string` | required |
| `children` | `ReactNode` | required |

### DesktopSides

The account on one side, the Mac on the other, and what stands between them in the middle.

File: [`DesktopSections.tsx`](../../../apps/web/features/site/apps/desktop/DesktopSections.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `app/desktop/page.tsx`.

Shown on: `/desktop`.

Built from: `More`.

| Prop | Type | Default |
| --- | --- | --- |
| `title` | `string` | required |
| `lead` | `string` | required |
| `sides` | `readonly Side[]` | required |

### MacDesk

The app where it lives: a Mac's desktop, with the window, its menu bar icon and Quick Ask.

File: [`MacDesk.tsx`](../../../apps/web/features/site/apps/desktop/MacDesk.tsx). Imported by 1 file of the web app. Tested in `apps/web/features/site/apps/__tests__/AppControls.test.tsx`.

Used in: `app/desktop/page.tsx`.

Shown on: `/desktop`.

Built from: `AgiMark`, `Window`.

Described in: [pages-public-product.md](../../../docs/architecture/web-frontend/pages-public-product.md).

| Prop | Type | Default |
| --- | --- | --- |
| `windows` | `Record<View, ReactNode>` | required |
| `greeting` | `string` | required |
| `quickAsk` | `DeskShortcut` | required |
| `shortcuts` | `readonly DeskShortcut[]` | required |

### ComposerPiece

File: [`Pieces.tsx`](../../../apps/web/features/site/apps/desktop/Pieces.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `app/desktop/page.tsx`.

Shown on: `/desktop`.

Built from: `AppComposer`, `Piece`.

No props.

### FolderPiece

File: [`Pieces.tsx`](../../../apps/web/features/site/apps/desktop/Pieces.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `app/desktop/page.tsx`.

Shown on: `/desktop`.

Built from: `Piece`, `Prompt`.

No props.

### PairPiece

File: [`Pieces.tsx`](../../../apps/web/features/site/apps/desktop/Pieces.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `app/desktop/page.tsx`.

Shown on: `/desktop`.

Built from: `AgiMark`, `Piece`.

No props.

### SchedulePiece

File: [`Pieces.tsx`](../../../apps/web/features/site/apps/desktop/Pieces.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `app/desktop/page.tsx`.

Shown on: `/desktop`.

Built from: `Piece`.

No props.

### ScreenPiece

File: [`Pieces.tsx`](../../../apps/web/features/site/apps/desktop/Pieces.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `app/desktop/page.tsx`.

Shown on: `/desktop`.

Built from: `Piece`, `Prompt`.

No props.

### ShortcutPiece

File: [`Pieces.tsx`](../../../apps/web/features/site/apps/desktop/Pieces.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `app/desktop/page.tsx`.

Shown on: `/desktop`.

Built from: `Piece`.

| Prop | Type | Default |
| --- | --- | --- |
| `shortcuts` | `readonly DeskShortcut[]` | required |

## `apps/web/features/site/apps/download`

### AppBoard

Every app on one board, each with where it stands and what to do about it.

File: [`AppBoard.tsx`](../../../apps/web/features/site/apps/download/AppBoard.tsx). Imported by 1 file of the web app. Tested in `apps/web/features/site/apps/__tests__/AppControls.test.tsx`.

Used in: `app/download/DownloadSurfaces.tsx`.

Shown on: `/download`.

Built from: `More`, `Window`.

Described in: [pages-public.md](../../../docs/architecture/web-frontend/pages-public.md).

| Prop | Type | Default |
| --- | --- | --- |
| `id` | `string` | required |
| `title` | `string` | required |
| `lead` | `string` | required |
| `rows` | `readonly BoardRow[]` | required |
| `windows` | `Record<SurfaceId, ReactNode>` | required |
| `leading` | `SurfaceId` | required |

## `apps/web/features/site/apps/lists`

### Application

File: [`ListSections.tsx`](../../../apps/web/features/site/apps/lists/ListSections.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `app/beta/page.tsx`.

Shown on: `/beta`.

| Prop | Type | Default |
| --- | --- | --- |
| `id` | `string` | required |
| `title` | `string` | required |
| `lead` | `string` | required |
| `children` | `ReactNode` | required |

### ContractList

File: [`ListSections.tsx`](../../../apps/web/features/site/apps/lists/ListSections.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `app/waitlist/page.tsx`.

Shown on: `/waitlist`.

Described in: [pages-public.md](../../../docs/architecture/web-frontend/pages-public.md).

| Prop | Type | Default |
| --- | --- | --- |
| `id` | `string` | required |
| `title` | `string` | required |
| `letter` | `ReactNode` | required |
| `form` | `ReactNode` | required |
| `after` | `ReactNode` | required |

### OpenWays

File: [`ListSections.tsx`](../../../apps/web/features/site/apps/lists/ListSections.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `app/waitlist/page.tsx`.

Shown on: `/waitlist`.

Described in: [pages-public.md](../../../docs/architecture/web-frontend/pages-public.md).

| Prop | Type | Default |
| --- | --- | --- |
| `id` | `string` | required |
| `title` | `string` | required |
| `caption` | `string` | required |
| `standing` | `readonly { label: string; value: string; quiet: boolean }[]` | required |
| `ways` | `readonly OpenWay[]` | required |

## `apps/web/features/site/apps/mobile`

### HardLine

The phone's side above, the cloud's below, and between them the line that asks.

File: [`MobileSections.tsx`](../../../apps/web/features/site/apps/mobile/MobileSections.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `app/mobile/page.tsx`.

Shown on: `/mobile`.

Built from: `More`, `Territory`.

| Prop | Type | Default |
| --- | --- | --- |
| `title` | `string` | required |
| `lead` | `string` | required |
| `local` | `PhoneMode` | required |
| `line` | `PhoneMode` | required |
| `cloud` | `PhoneMode` | required |

### MobileWords

File: [`MobileSections.tsx`](../../../apps/web/features/site/apps/mobile/MobileSections.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `app/mobile/page.tsx`.

Shown on: `/mobile`.

Built from: `Action`, `WaitlistTrigger`.

| Prop | Type | Default |
| --- | --- | --- |
| `id` | `string` | required |
| `status` | `string` | required |
| `title` | `string` | required |
| `lead` | `string` | required |
| `notify` | `PageLink` | required |
| `enterprise` | `string` | required |
| `note` | `string` | required |

### PhoneFeatures

File: [`MobileSections.tsx`](../../../apps/web/features/site/apps/mobile/MobileSections.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `app/mobile/page.tsx`.

Shown on: `/mobile`.

Built from: `Box`.

| Prop | Type | Default |
| --- | --- | --- |
| `title` | `string` | required |
| `items` | `readonly PhoneFeature[]` | required |

### PhoneTour

The phone in the middle of its page.

File: [`PhoneTour.tsx`](../../../apps/web/features/site/apps/mobile/PhoneTour.tsx). Imported by 1 file of the web app. Tested in `apps/web/features/site/apps/__tests__/AppControls.test.tsx`.

Used in: `app/mobile/page.tsx`.

Shown on: `/mobile`.

Built from: `PhoneAppPreview`, `Window`.

Described in: [pages-public-product.md](../../../docs/architecture/web-frontend/pages-public-product.md).

| Prop | Type | Default |
| --- | --- | --- |
| `words` | `ReactNode` | required |
| `phoneLabel` | `string` | required |
| `title` | `string` | required |
| `lead` | `string` | required |
| `stories` | `readonly PhoneStory[]` | required |

### DrawerPiece

File: [`Pieces.tsx`](../../../apps/web/features/site/apps/mobile/Pieces.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `app/mobile/page.tsx`.

Shown on: `/mobile`.

Built from: `Piece`.

No props.

### LocalPiece

File: [`Pieces.tsx`](../../../apps/web/features/site/apps/mobile/Pieces.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `app/mobile/page.tsx`.

Shown on: `/mobile`.

Built from: `AgiMark`, `Piece`.

No props.

### ModelsPiece

File: [`Pieces.tsx`](../../../apps/web/features/site/apps/mobile/Pieces.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `app/mobile/page.tsx`.

Shown on: `/mobile`.

Built from: `Piece`.

No props.

### SettingsPiece

File: [`Pieces.tsx`](../../../apps/web/features/site/apps/mobile/Pieces.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `app/mobile/page.tsx`.

Shown on: `/mobile`.

Built from: `Piece`.

No props.

## `apps/web/features/site/apps/start`

### FirstMessage

The last step, done here: what is written goes along to the chat and waits there.

File: [`FirstMessage.tsx`](../../../apps/web/features/site/apps/start/FirstMessage.tsx). Imported by 1 file of the web app. Tested in `apps/web/features/site/apps/__tests__/AppControls.test.tsx`.

Used in: `app/get-started/page.tsx`.

Shown on: `/get-started`.

Described in: [pages-public.md](../../../docs/architecture/web-frontend/pages-public.md).

| Prop | Type | Default |
| --- | --- | --- |
| `label` | `string` | required |
| `send` | `string` | required |
| `after` | `string` | required |
| `examples` | `readonly string[]` | required |

### StartCli

One terminal split three ways, with what each way of running means under its own pane.

File: [`StartSections.tsx`](../../../apps/web/features/site/apps/start/StartSections.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `app/get-started/page.tsx`.

Shown on: `/get-started`.

Built from: `CopyLine`.

| Prop | Type | Default |
| --- | --- | --- |
| `id` | `string` | required |
| `title` | `string` | required |
| `modesId` | `string` | required |
| `modesTitle` | `string` | required |
| `label` | `string` | required |
| `lead` | `ReactNode` | required |
| `panes` | `readonly CliPane[]` | required |

### StartHero

File: [`StartSections.tsx`](../../../apps/web/features/site/apps/start/StartSections.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `app/get-started/page.tsx`.

Shown on: `/get-started`.

Built from: `Action`, `Slate`, `Window`.

| Prop | Type | Default |
| --- | --- | --- |
| `id` | `string` | required |
| `title` | `string` | required |
| `lede` | `string` | required |
| `ctas` | `readonly [PageLink, PageLink]` | required |
| `steps` | `readonly { lead: string; body: string }[]` | required |
| `answer` | `ReactNode` | required |
| `slate` | `string` | required |
| `children` | `ReactNode` | required |

### StartNext

File: [`StartSections.tsx`](../../../apps/web/features/site/apps/start/StartSections.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `app/get-started/page.tsx`.

Shown on: `/get-started`.

Built from: `Action`.

| Prop | Type | Default |
| --- | --- | --- |
| `id` | `string` | required |
| `title` | `string` | required |
| `body` | `string` | required |
| `links` | `readonly PageLink[]` | required |

### StartSurfaces

File: [`StartSections.tsx`](../../../apps/web/features/site/apps/start/StartSections.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `app/get-started/page.tsx`.

Shown on: `/get-started`.

Built from: `Action`.

| Prop | Type | Default |
| --- | --- | --- |
| `id` | `string` | required |
| `title` | `string` | required |
| `lead` | `string` | required |
| `surfaces` | `readonly StartSurface[]` | required |

## `apps/web/features/site/apps/web`

### BrowserTabs

The web app in the browser it runs in.

File: [`BrowserTabs.tsx`](../../../apps/web/features/site/apps/web/BrowserTabs.tsx). Imported by 1 file of the web app. Tested in `apps/web/features/site/apps/__tests__/AppControls.test.tsx`.

Used in: `features/site/apps/web/WebSections.tsx`.

Shown on: `/web`.

Built from: the hook `useTablistKeyboard`.

Described in: [pages-public-product.md](../../../docs/architecture/web-frontend/pages-public-product.md).

| Prop | Type | Default |
| --- | --- | --- |
| `label` | `string` | required |
| `tabs` | `readonly BrowserTab[]` | required |
| `newTab` | `{ href: string; label: string }` | required |

### WebElsewhere

File: [`WebSections.tsx`](../../../apps/web/features/site/apps/web/WebSections.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `app/web/page.tsx`.

Shown on: `/web`.

Built from: `Action`.

| Prop | Type | Default |
| --- | --- | --- |
| `title` | `string` | required |
| `body` | `string` | required |
| `links` | `readonly PageLink[]` | required |
| `children` | `ReactNode` | required |

### WebHero

File: [`WebSections.tsx`](../../../apps/web/features/site/apps/web/WebSections.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `app/web/page.tsx`.

Shown on: `/web`.

Built from: `Action`, `BrowserTabs`, `Window`.

| Prop | Type | Default |
| --- | --- | --- |
| `id` | `string` | required |
| `status` | `string` | required |
| `title` | `string` | required |
| `lead` | `string` | required |
| `start` | `PageLink` | required |
| `plans` | `PageLink` | required |
| `tabsLabel` | `string` | required |
| `tabs` | `readonly BrowserTab[]` | required |
| `newTab` | `PageLink` | required |

### WebParts

File: [`WebSections.tsx`](../../../apps/web/features/site/apps/web/WebSections.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `app/web/page.tsx`.

Shown on: `/web`.

| Prop | Type | Default |
| --- | --- | --- |
| `id` | `string` | required |
| `anchor` | `string` | required |
| `title` | `string` | required |
| `parts` | `readonly { name: string; title: string; body: string; href: string }[]` | required |

### WebReply

File: [`WebSections.tsx`](../../../apps/web/features/site/apps/web/WebSections.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `app/web/page.tsx`.

Shown on: `/web`.

Built from: `Window`.

| Prop | Type | Default |
| --- | --- | --- |
| `id` | `string` | required |
| `title` | `string` | required |
| `notes` | `readonly string[]` | required |
| `window` | `ReactNode` | required |
| `caption` | `string` | required |

### WebResearch

File: [`WebSections.tsx`](../../../apps/web/features/site/apps/web/WebSections.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `app/web/page.tsx`.

Shown on: `/web`.

Built from: `Window`.

| Prop | Type | Default |
| --- | --- | --- |
| `id` | `string` | required |
| `title` | `string` | required |
| `steps` | `readonly { title: string; body: string; visual: ReactNode }[]` | required |
| `note` | `string` | required |

## `apps/web/features/site/company`

### Article

A page for reading: one column at a book's measure, with its contents beside it.

File: [`Article.tsx`](../../../apps/web/features/site/company/Article.tsx). Imported by 2 files of the web app. No test imports it.

Used in: `app/blog/[slug]/page.tsx`, `app/blog/multi-model-ai-vs-separate-subscriptions/page.tsx`.

Shown on: `/blog/[slug]`, `/blog/multi-model-ai-vs-separate-subscriptions`.

Built from: `ArticleContents`, `SitePage`.

Described in: [pages-public-reading.md](../../../docs/architecture/web-frontend/pages-public-reading.md), [pages-public.md](../../../docs/architecture/web-frontend/pages-public.md).

| Prop | Type | Default |
| --- | --- | --- |
| `titleId` | `string` | required |
| `title` | `string` | required |
| `category` | `string` | required |
| `summary` | `string` | required |
| `about` | `ReactNode` | required |
| `parts` | `readonly ArticlePart[]` | required |
| `children` | `ReactNode` | required |

### ArticleTable

A table that may be wider than the column; on a phone it scrolls by itself, by touch or keys.

File: [`Article.tsx`](../../../apps/web/features/site/company/Article.tsx). Imported by 2 files of the web app. No test imports it.

Used in: `app/blog/[slug]/page.tsx`, `app/blog/multi-model-ai-vs-separate-subscriptions/page.tsx`.

Shown on: `/blog/[slug]`, `/blog/multi-model-ai-vs-separate-subscriptions`.

| Prop | Type | Default |
| --- | --- | --- |
| `caption` | `string` |  |
| `children` | `ReactNode` | required |

### ArticleContents

The sections of the article, with the one being read marked.

File: [`ArticleContents.tsx`](../../../apps/web/features/site/company/ArticleContents.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/site/company/Article.tsx`.

Shown on: `/blog/[slug]`, `/blog/multi-model-ai-vs-separate-subscriptions`.

| Prop | Type | Default |
| --- | --- | --- |
| `parts` | `readonly ArticlePart[]` | required |

### Boilerplate

The company described at the length an editor has room for.

File: [`Boilerplate.tsx`](../../../apps/web/features/site/company/Boilerplate.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `app/press/page.tsx`.

Shown on: `/press`.

Built from: `CopyText`.

Described in: [pages-public.md](../../../docs/architecture/web-frontend/pages-public.md).

| Prop | Type | Default |
| --- | --- | --- |
| `lengths` | `readonly { name: string; text: ReactNode }[]` | required |

### ContactDraft

An email written on the page and sent from the visitor's own mail app.

File: [`ContactDraft.tsx`](../../../apps/web/features/site/company/ContactDraft.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `app/contact/page.tsx`.

Shown on: `/contact`.

Described in: [pages-public.md](../../../docs/architecture/web-frontend/pages-public.md).

| Prop | Type | Default |
| --- | --- | --- |
| `titleId` | `string` | required |

### CopyText

Takes a passage as it is printed on the page, so what is pasted is what was read.

File: [`CopyText.tsx`](../../../apps/web/features/site/company/CopyText.tsx). Imported by 2 files of the web app. No test imports it.

Used in: `app/press/page.tsx`, `features/site/company/Boilerplate.tsx`.

Shown on: `/press`.

| Prop | Type | Default |
| --- | --- | --- |
| `label` | `string` | required |
| `text` | `string` |  |
| `from` | `RefObject<HTMLElement \| null>` |  |
| `quiet` | `boolean` | `false` |

### LostWindow

The app as it looks before a chat begins, standing in for a page that is not there.

File: [`LostWindow.tsx`](../../../apps/web/features/site/company/LostWindow.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `app/not-found.tsx`.

Shown on: 204 pages (95 account, 4 chat, 105 public).

Built from: the hook `useHomeHref`.

Described in: [pages-public-reading.md](../../../docs/architecture/web-frontend/pages-public-reading.md).

| Prop | Type | Default |
| --- | --- | --- |
| `title` | `string` | required |
| `children` | `ReactNode` | required |

### MakerBoard

The product in one picture: its own mark in the middle, and the companies whose models it runs.

File: [`MakerBoard.tsx`](../../../apps/web/features/site/company/MakerBoard.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `app/about/page.tsx`.

Shown on: `/about`.

Built from: `CompanyMark`.

Described in: [pages-public.md](../../../docs/architecture/web-frontend/pages-public.md).

No props.

### ReleaseLines

File: [`ReleaseLog.tsx`](../../../apps/web/features/site/company/ReleaseLog.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `app/release-notes/[slug]/page.tsx`.

Shown on: `/release-notes`, `/release-notes/[slug]`.

| Prop | Type | Default |
| --- | --- | --- |
| `entry` | `ReleaseEntry` | required |
| `as` | `'p' \| 'h2'` | `'p'` |

### ReleaseLog

Every release under its month.

File: [`ReleaseLog.tsx`](../../../apps/web/features/site/company/ReleaseLog.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `app/release-notes/ReleaseNotesPage.tsx`.

Shown on: `/release-notes`.

Built from: `Release`.

Described in: [pages-public-reading.md](../../../docs/architecture/web-frontend/pages-public-reading.md).

| Prop | Type | Default |
| --- | --- | --- |
| `entries` | `readonly LoggedRelease[]` | required |
| `name` | `string` | required |

### Rules

Three sentences the product answers to.

File: [`Rules.tsx`](../../../apps/web/features/site/company/Rules.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `app/about/page.tsx`.

Shown on: `/about`.

| Prop | Type | Default |
| --- | --- | --- |
| `rules` | `readonly { title: string; body: string }[]` | required |

### SavingsSum

The article's sum, with the reader's own numbers.

File: [`SavingsSum.tsx`](../../../apps/web/features/site/company/SavingsSum.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `app/blog/multi-model-ai-vs-separate-subscriptions/page.tsx`.

Shown on: `/blog/multi-model-ai-vs-separate-subscriptions`.

Described in: [pages-public-reading.md](../../../docs/architecture/web-frontend/pages-public-reading.md).

| Prop | Type | Default |
| --- | --- | --- |
| `count` | `number` | required |
| `price` | `number` | required |
| `replacement` | `number` | required |

### TellUs

A letter begun on the page and finished in the visitor's own mail app.

File: [`TellUs.tsx`](../../../apps/web/features/site/company/TellUs.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `app/careers/page.tsx`.

Shown on: `/careers`.

Described in: [pages-public.md](../../../docs/architecture/web-frontend/pages-public.md).

| Prop | Type | Default |
| --- | --- | --- |
| `subject` | `string` | required |
| `name` | `string` | required |
| `words` | `string` | required |

### WriteTo

Says what a message is about, then opens it in the visitor's own mail app.

File: [`WriteTo.tsx`](../../../apps/web/features/site/company/WriteTo.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `app/founder/page.tsx`.

Shown on: `/founder`.

Described in: [pages-public.md](../../../docs/architecture/web-frontend/pages-public.md).

| Prop | Type | Default |
| --- | --- | --- |
| `topics` | `readonly string[]` | required |

## `apps/web/features/site/components`

### Action

File: [`Action.tsx`](../../../apps/web/features/site/components/Action.tsx). Imported by 65 files of the web app. No test imports it.

Used in: `app/403/page.tsx`, `app/about/page.tsx`, `app/agi-code/page.tsx`, `app/ai-models/page.tsx` and 61 more.

Shown on: 205 pages (95 account, 4 chat, 106 public).

Described in: [components.md](../../../docs/architecture/web-frontend/components.md).

| Prop | Type | Default |
| --- | --- | --- |
| `href` | `string` | required |
| `kind` | `'solid' \| 'dark' \| 'line' \| 'text'` | `'solid'` |
| `size` | `'regular' \| 'small'` | `'regular'` |
| `children` | `ReactNode` | required |

### AppMark

File: [`AppMark.tsx`](../../../apps/web/features/site/components/AppMark.tsx). Imported by 6 files of the web app. No test imports it.

Used in: `app/agi-code/page.tsx`, `features/site/features/Boxes.tsx`, `features/site/home/HomeBoxes.tsx`, `features/site/organisations/ConnectBoard.tsx` and 2 more.

Shown on: 10 public pages, such as `/`, `/agi-code`.

Described in: [components.md](../../../docs/architecture/web-frontend/components.md), [design-system.md](../../../docs/architecture/web-frontend/design-system.md).

| Prop | Type | Default |
| --- | --- | --- |
| `mark` | `SimpleIcon` | required |
| `size` | `number` | `16` |

### Box

One thing the product has, shown rather than described: a real piece of its interface that fades into the box, then its name and one quieter sentence.

File: [`Box.tsx`](../../../apps/web/features/site/components/Box.tsx). Imported by 13 files of the web app. No test imports it.

Used in: `app/agi-code/page.tsx`, `app/careers/page.tsx`, `app/cli/page.tsx`, `app/compare/page.tsx` and 9 more.

Shown on: 13 public pages, such as `/`, `/agi-code`.

Described in: [components.md](../../../docs/architecture/web-frontend/components.md), [design-system.md](../../../docs/architecture/web-frontend/design-system.md), [pages-public.md](../../../docs/architecture/web-frontend/pages-public.md).

| Prop | Type | Default |
| --- | --- | --- |
| `name` | `string` | required |
| `href` | `string` |  |
| `children` | `ReactNode` |  |
| `words` | `ReactNode` |  |
| `whole` | `boolean` | `false` |
| `level` | `'h2' \| 'h3'` | `'h3'` |
| `className` | `string` |  |

### CompanyMark

The company's own logo in its own colour, always beside its name, so it is hidden from assistive technology.

File: [`CompanyMark.tsx`](../../../apps/web/features/site/components/CompanyMark.tsx). Imported by 19 files of the web app. No test imports it.

Used in: `app/ai-models/page.tsx`, `app/byok/page.tsx`, `app/compare/[slug]/page.tsx`, `app/compare/page.tsx` and 15 more.

Shown on: 13 public pages, such as `/`, `/about`.

Built from: `AgiMark`.

Described in: [components.md](../../../docs/architecture/web-frontend/components.md), [design-system.md](../../../docs/architecture/web-frontend/design-system.md).

| Prop | Type | Default |
| --- | --- | --- |
| `company` | `string` | required |
| `size` | `number` | `16` |
| `className` | `string` |  |

### ContactBand

The last word of a public page, on the same dark ground as the footer beneath it.

File: [`ContactBand.tsx`](../../../apps/web/features/site/components/ContactBand.tsx). Imported by 2 files of the web app. Tested in `__tests__/ContactBand.test.tsx`.

Used in: `features/docs/components/DocsShell.tsx`, `features/site/components/SitePage.tsx`.

Shown on: 205 pages (95 account, 4 chat, 106 public).

Built from: `AgiMark`, `ContactField`, `UnlessEmbedded`.

Described in: [components.md](../../../docs/architecture/web-frontend/components.md), [pages-public.md](../../../docs/architecture/web-frontend/pages-public.md).

No props.

### ContactField

One field that asks a person to write back.

File: [`ContactField.tsx`](../../../apps/web/features/site/components/ContactField.tsx). Imported by 3 files of the web app. No test imports it.

Used in: `app/contact-sales/page.tsx`, `app/contact/page.tsx`, `features/site/components/ContactBand.tsx`.

Shown on: 205 pages (95 account, 4 chat, 106 public).

Described in: [components.md](../../../docs/architecture/web-frontend/components.md), [pages-public.md](../../../docs/architecture/web-frontend/pages-public.md), [responsive-and-accessibility.md](../../../docs/architecture/web-frontend/responsive-and-accessibility.md).

| Prop | Type | Default |
| --- | --- | --- |
| `action` | `string` | required |

### CopyLine

A command to run.

File: [`CopyLine.tsx`](../../../apps/web/features/site/components/CopyLine.tsx). Imported by 11 files of the web app. Tested in `__tests__/CopyLine.test.tsx`.

Used in: `app/api-docs/page.tsx`, `app/byok/page.tsx`, `app/cli/CliInstallCommand.tsx`, `features/site/apps/start/StartSections.tsx` and 7 more.

Shown on: 10 public pages, such as `/agi-code`, `/api-docs`.

Built from: the hook `useCopy`.

Described in: [components.md](../../../docs/architecture/web-frontend/components.md), [pages-public.md](../../../docs/architecture/web-frontend/pages-public.md).

| Prop | Type | Default |
| --- | --- | --- |
| `command` | `string` | required |
| `label` | `string` |  |

### Fold

A question and its answer.

File: [`Fold.tsx`](../../../apps/web/features/site/components/Fold.tsx). Imported by 2 files of the web app. No test imports it.

Used in: `features/site/home/HomeSections.tsx`, `features/site/reading/QuestionDesk.tsx`.

Shown on: `/`, `/faq`.

Described in: [components.md](../../../docs/architecture/web-frontend/components.md), [pages-public.md](../../../docs/architecture/web-frontend/pages-public.md).

| Prop | Type | Default |
| --- | --- | --- |
| `title` | `ReactNode` | required |
| `as` | `'h2' \| 'h3' \| 'h4'` | `'h3'` |
| `open` | `boolean` | `false` |
| `id` | `string` |  |
| `children` | `ReactNode` | required |

### GreatName

The company's name at the full width of the page, fading into the footer's ground.

File: [`GreatName.tsx`](../../../apps/web/features/site/components/GreatName.tsx). Imported by 2 files of the web app. No test imports it.

Used in: `features/docs/components/DocsShell.tsx`, `features/site/components/SitePage.tsx`.

Shown on: 205 pages (95 account, 4 chat, 106 public).

Described in: [components.md](../../../docs/architecture/web-frontend/components.md), [pages-public.md](../../../docs/architecture/web-frontend/pages-public.md).

No props.

### ServiceNote

What is true beside a claim today, from the catalog.

File: [`ServiceNote.tsx`](../../../apps/web/features/site/components/ServiceNote.tsx). Imported by 3 files of the web app. No test imports it.

Used in: `features/site/features/Images.tsx`, `features/site/features/VideoPage.tsx`, `features/site/features/VoicePage.tsx`.

Shown on: `/features/images`, `/features/video`, `/features/voice`.

Described in: [components.md](../../../docs/architecture/web-frontend/components.md), [pages-public-product.md](../../../docs/architecture/web-frontend/pages-public-product.md).

| Prop | Type | Default |
| --- | --- | --- |
| `capability` | `ServedCapability` | required |

### SiteFind

One box for the whole site: type to go to a page, or send what was typed to a chat.

File: [`SiteFind.tsx`](../../../apps/web/features/site/components/SiteFind.tsx). Imported by 1 file of the web app. Tested in `__tests__/SiteFind.test.tsx`.

Used in: `features/site/components/SiteHeader.tsx`.

Shown on: 205 pages (95 account, 4 chat, 106 public).

Built from: the hook `useApplePlatform`.

Described in: [components.md](../../../docs/architecture/web-frontend/components.md), [information-architecture.md](../../../docs/architecture/web-frontend/information-architecture.md).

No props.

### SiteFooter

File: [`SiteFooter.tsx`](../../../apps/web/features/site/components/SiteFooter.tsx). Imported by 3 files of the web app. Tested in `__tests__/SiteShell.test.tsx`.

Used in: `features/docs/components/DocsShell.tsx`, `features/site/components/SitePage.tsx`, `features/site/entry/EntryPage.tsx`.

Shown on: 205 pages (95 account, 4 chat, 106 public).

Built from: `AgiMark`, `CookiePreferencesTrigger`, `PageLink`, `UnlessEmbedded`.

Described in: [components.md](../../../docs/architecture/web-frontend/components.md).

| Prop | Type | Default |
| --- | --- | --- |
| `condensed` | `boolean` | `false` |

### SiteHeader

File: [`SiteHeader.tsx`](../../../apps/web/features/site/components/SiteHeader.tsx). Imported by 1 file of the web app. Tested in `__tests__/SiteShell.test.tsx`.

Used in: `shared/components/layout/Header.tsx`.

Shown on: 205 pages (95 account, 4 chat, 106 public).

Built from: `Action`, `AgiMark`, `SiteFind`, `SiteMenu`, `SiteNav`, `ThemeSwitch`.

Described in: [components.md](../../../docs/architecture/web-frontend/components.md).

| Prop | Type | Default |
| --- | --- | --- |
| `minimal` | `boolean` | `false` |
| `signedIn` | `boolean` | `false` |

### SiteMenu

The phone menu: large names first, each opening in place, with the way in fixed at the foot.

File: [`SiteMenu.tsx`](../../../apps/web/features/site/components/SiteMenu.tsx). Imported by 1 file of the web app. Tested in `__tests__/SiteShell.test.tsx`.

Used in: `features/site/components/SiteHeader.tsx`.

Shown on: 205 pages (95 account, 4 chat, 106 public).

Built from: `Action`, `Sheet`, `SheetContent`, `SheetTitle`, `SheetTrigger`, `ThemeSwitch`; the package `next/navigation`.

Described in: [components.md](../../../docs/architecture/web-frontend/components.md), [information-architecture.md](../../../docs/architecture/web-frontend/information-architecture.md), [responsive-and-accessibility.md](../../../docs/architecture/web-frontend/responsive-and-accessibility.md).

| Prop | Type | Default |
| --- | --- | --- |
| `signedIn` | `boolean` | required |

### SiteNav

One panel serves every group, so moving along the bar slides its contents instead of reopening.

File: [`SiteNav.tsx`](../../../apps/web/features/site/components/SiteNav.tsx). Imported by 1 file of the web app. Tested in `__tests__/SiteShell.test.tsx`.

Used in: `features/site/components/SiteHeader.tsx`.

Shown on: 205 pages (95 account, 4 chat, 106 public).

Built from: `Group`; the package `next/navigation`.

Described in: [components.md](../../../docs/architecture/web-frontend/components.md).

No props.

### SitePage

The frame every public page stands in.

File: [`SitePage.tsx`](../../../apps/web/features/site/components/SitePage.tsx). Imported by 69 files of the web app. Tested in `__tests__/SiteShell.test.tsx`.

Used in: `app/about/page.tsx`, `app/agi-code/page.tsx`, `app/agi-work/page.tsx`, `app/ai-models/cost-calculator/page.tsx` and 65 more.

Shown on: 205 pages (95 account, 4 chat, 106 public).

Built from: `ContactBand`, `GreatName`, `Header`, `SiteFooter`, `Squares`, `ViewTransition`.

Described in: [components.md](../../../docs/architecture/web-frontend/components.md), [implementation.md](../../../docs/architecture/web-frontend/implementation.md), [information-architecture.md](../../../docs/architecture/web-frontend/information-architecture.md), [overview.md](../../../docs/architecture/web-frontend/overview.md), [pages-public.md](../../../docs/architecture/web-frontend/pages-public.md).

| Prop | Type | Default |
| --- | --- | --- |
| `children` | `ReactNode` | required |
| `minimal` | `boolean` | `false` |
| `contact` | `boolean` | `!minimal` |

### Slate

The one line under a window: what it shows, where the product stands, where the work runs.

File: [`Slate.tsx`](../../../apps/web/features/site/components/Slate.tsx). Imported by 19 files of the web app. No test imports it.

Used in: `app/cli/page.tsx`, `app/compare/[slug]/page.tsx`, `app/connectors/ConnectorsOverview.tsx`, `app/integrations/page.tsx` and 15 more.

Shown on: 19 public pages, such as `/`, `/agi-work`.

Described in: [components.md](../../../docs/architecture/web-frontend/components.md).

| Prop | Type | Default |
| --- | --- | --- |
| `children` | `ReactNode` | required |
| `end` | `ReactNode` |  |

### Squares

Squared paper behind a section.

File: [`Squares.tsx`](../../../apps/web/features/site/components/Squares.tsx). Imported by 6 files of the web app. No test imports it.

Used in: `features/auth/AuthShell.tsx`, `features/docs/components/DocsShell.tsx`, `features/marketing/components/MarketingLanding.tsx`, `features/site/components/SitePage.tsx` and 2 more.

Shown on: every page.

Described in: [components.md](../../../docs/architecture/web-frontend/components.md), [design-system.md](../../../docs/architecture/web-frontend/design-system.md), [pages-public.md](../../../docs/architecture/web-frontend/pages-public.md).

| Prop | Type | Default |
| --- | --- | --- |
| `className` | `string` |  |

### ThemeSwitch

File: [`ThemeSwitch.tsx`](../../../apps/web/features/site/components/ThemeSwitch.tsx). Imported by 3 files of the web app. No test imports it.

Used in: `features/site/components/SiteHeader.tsx`, `features/site/components/SiteMenu.tsx`, `features/site/entry/EntryBar.tsx`.

Shown on: 228 pages (95 account, 27 chat, 106 public).

Built from: the package `next-themes`.

Described in: [components.md](../../../docs/architecture/web-frontend/components.md).

| Prop | Type | Default |
| --- | --- | --- |
| `className` | `string` | required |

### Window

A product mock-up at full size.

File: [`Window.tsx`](../../../apps/web/features/site/components/Window.tsx). Imported by 33 files of the web app. No test imports it.

Used in: `app/compare/[slug]/page.tsx`, `app/connectors/ConnectorsOverview.tsx`, `app/dev/mockup-fidelity/page.tsx`, `app/enterprise/page.tsx` and 29 more.

Shown on: 34 pages (1 account, 33 public).

Built from: `ViewTransition`.

Described in: [components.md](../../../docs/architecture/web-frontend/components.md).

| Prop | Type | Default |
| --- | --- | --- |
| `children` | `ReactNode` | required |
| `shared` | `boolean` | `false` |
| `kind` | `'window' \| 'phone' \| 'panel'` | `'window'` |
| `className` | `string` |  |
| `style` | `CSSProperties` |  |

## `apps/web/features/site/developers`

### CodeLine

File: [`CodeTokens.tsx`](../../../apps/web/features/site/developers/CodeTokens.tsx). Imported by 3 files of the web app. No test imports it.

Used in: `features/site/developers/EditorScene.tsx`, `features/site/developers/docs/CodePanel.tsx`, `features/site/developers/vscode/DiffReview.tsx`.

Shown on: `/agi-code`, `/api-docs`, `/vscode-extension`.

| Prop | Type | Default |
| --- | --- | --- |
| `line` | `string` | required |
| `language` | `CodeLanguage` | required |

### EditorScene

The editor with the extension at work: the file, and beside it either the extension's own panel or the `

File: [`EditorScene.tsx`](../../../apps/web/features/site/developers/EditorScene.tsx). Imported by 2 files of the web app. No test imports it.

Used in: `app/vscode-extension/page.tsx`, `features/site/developers/code/RunFrames.tsx`.

Shown on: `/agi-code`, `/vscode-extension`.

Built from: `AgiMark`, `CodeLine`, `EditorPanel`, `PreviewRoot`, `TrafficLights`.

| Prop | Type | Default |
| --- | --- | --- |
| `file` | `string` | required |
| `symbol` | `string` |  |
| `lines` | `readonly EditorLine[]` | required |
| `change` | `Omit<EditorPanelChange, 'file'>` |  |
| `children` | `ReactNode` | required |
| `overlay` | `ReactNode` |  |
| `operable` | `boolean` | `false` |

### EnterpriseAccess

File: [`Parts.tsx`](../../../apps/web/features/site/developers/Parts.tsx). Imported by 2 files of the web app. No test imports it.

Used in: `app/cli/page.tsx`, `app/vscode-extension/page.tsx`.

Shown on: `/cli`, `/vscode-extension`.

Built from: `WaitlistTrigger`.

No props.

### More

File: [`Parts.tsx`](../../../apps/web/features/site/developers/Parts.tsx). Imported by 3 files of the web app. No test imports it.

Used in: `app/agi-code/page.tsx`, `app/cli/page.tsx`, `app/vscode-extension/page.tsx`.

Shown on: `/agi-code`, `/cli`, `/vscode-extension`.

Described in: [design-system.md](../../../docs/architecture/web-frontend/design-system.md).

| Prop | Type | Default |
| --- | --- | --- |
| `href` | `string` | required |
| `children` | `ReactNode` | required |

### AccessLine

File: [`Pieces.tsx`](../../../apps/web/features/site/developers/Pieces.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `app/agi-code/page.tsx`.

Shown on: `/agi-code`.

| Prop | Type | Default |
| --- | --- | --- |
| `access` | `Access` | required |
| `children` | `ReactNode` | required |

### Branch

One session and the one that left it, from the turn where they part.

File: [`Pieces.tsx`](../../../apps/web/features/site/developers/Pieces.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `app/agi-code/page.tsx`.

Shown on: `/agi-code`.

No props.

### Chips

File: [`Pieces.tsx`](../../../apps/web/features/site/developers/Pieces.tsx). Imported by 2 files of the web app. No test imports it.

Used in: `app/agi-code/page.tsx`, `app/cli/page.tsx`.

Shown on: `/agi-code`, `/cli`.

| Prop | Type | Default |
| --- | --- | --- |
| `items` | `readonly string[]` | required |
| `raised` | `string` |  |

### Cmd

File: [`Pieces.tsx`](../../../apps/web/features/site/developers/Pieces.tsx). Imported by 2 files of the web app. No test imports it.

Used in: `app/agi-code/page.tsx`, `app/cli/page.tsx`.

Shown on: `/agi-code`, `/cli`.

| Prop | Type | Default |
| --- | --- | --- |
| `children` | `ReactNode` | required |

### Finding

File: [`Pieces.tsx`](../../../apps/web/features/site/developers/Pieces.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `app/agi-code/page.tsx`.

Shown on: `/agi-code`.

| Prop | Type | Default |
| --- | --- | --- |
| `severity` | `'MAJOR' \| 'MINOR'` | required |
| `at` | `string` | required |
| `children` | `ReactNode` | required |

### JsonEvent

File: [`Pieces.tsx`](../../../apps/web/features/site/developers/Pieces.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `app/cli/page.tsx`.

Shown on: `/cli`.

| Prop | Type | Default |
| --- | --- | --- |
| `event` | `string` | required |
| `fields` | `readonly (readonly [string, string])[]` | `[]` |

### Lines

File: [`Pieces.tsx`](../../../apps/web/features/site/developers/Pieces.tsx). Imported by 2 files of the web app. No test imports it.

Used in: `app/agi-code/page.tsx`, `app/cli/page.tsx`.

Shown on: `/agi-code`, `/cli`.

Described in: [design-system.md](../../../docs/architecture/web-frontend/design-system.md).

| Prop | Type | Default |
| --- | --- | --- |
| `children` | `ReactNode` | required |

### Box

The bordered boxes of the full-screen interface, with the title set into the rule.

File: [`Term.tsx`](../../../apps/web/features/site/developers/Term.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/site/developers/cli/ApprovalSession.tsx`.

Shown on: 7 public pages, such as `/agi-code`, `/byok`.

Described in: [components.md](../../../docs/architecture/web-frontend/components.md), [design-system.md](../../../docs/architecture/web-frontend/design-system.md), [pages-public.md](../../../docs/architecture/web-frontend/pages-public.md).

| Prop | Type | Default |
| --- | --- | --- |
| `title` | `string` | required |
| `children` | `ReactNode` | required |

### Composer

The message box at the foot of an idle session.

File: [`Term.tsx`](../../../apps/web/features/site/developers/Term.tsx). Imported by 3 files of the web app. No test imports it.

Used in: `app/vscode-extension/page.tsx`, `features/site/developers/code/RunFrames.tsx`, `features/site/developers/local/LocalMachine.tsx`.

Shown on: `/agi-code`, `/local`, `/vscode-extension`.

Built from: `Box`, `Row`.

Described in: [components.md](../../../docs/architecture/web-frontend/components.md), [design-system.md](../../../docs/architecture/web-frontend/design-system.md), [overview.md](../../../docs/architecture/web-frontend/overview.md), [pages-chat-message-box.md](../../../docs/architecture/web-frontend/pages-chat-message-box.md), [pages-chat.md](../../../docs/architecture/web-frontend/pages-chat.md).

| Prop | Type | Default |
| --- | --- | --- |
| `mode` | `string` | `'Default'` |

### Row

One line of the terminal.

File: [`Term.tsx`](../../../apps/web/features/site/developers/Term.tsx). Imported by 9 files of the web app. No test imports it.

Used in: `app/cli/page.tsx`, `app/customers/page.tsx`, `app/plugins/page.tsx`, `app/vscode-extension/page.tsx` and 5 more.

Shown on: 7 public pages, such as `/agi-code`, `/byok`.

| Prop | Type | Default |
| --- | --- | --- |
| `kind` | `RowKind` | `'plain'` |
| `at` | `number` |  |
| `indent` | `number` | `0` |
| `children` | `ReactNode` | required |

### StatusLine

The footer line that always names the mode and where the active model runs.

File: [`Term.tsx`](../../../apps/web/features/site/developers/Term.tsx). Imported by 8 files of the web app. No test imports it.

Used in: `app/cli/page.tsx`, `app/customers/page.tsx`, `app/vscode-extension/page.tsx`, `features/site/developers/byok/KeyDesk.tsx` and 4 more.

Shown on: 6 public pages, such as `/agi-code`, `/byok`.

| Prop | Type | Default |
| --- | --- | --- |
| `access` | `Access` | required |
| `mode` | `string` | `'Default'` |
| `hints` | `boolean` | `true` |

### Term

A terminal window: dark in both themes, set in real text at reading size.

File: [`Term.tsx`](../../../apps/web/features/site/developers/Term.tsx). Imported by 10 files of the web app. No test imports it.

Used in: `app/cli/page.tsx`, `app/customers/page.tsx`, `app/plugins/page.tsx`, `app/vscode-extension/page.tsx` and 6 more.

Shown on: 7 public pages, such as `/agi-code`, `/byok`.

Built from: `Window`.

| Prop | Type | Default |
| --- | --- | --- |
| `label` | `string` | required |
| `title` | `string` | `'agi'` |
| `shared` | `boolean` | `false` |
| `fill` | `boolean` | `false` |
| `tools` | `ReactNode` |  |
| `status` | `ReactNode` |  |
| `children` | `ReactNode` | required |

### ToolRow

A tool call as the transcript prints it: state, icon, name, what it touched.

File: [`Term.tsx`](../../../apps/web/features/site/developers/Term.tsx). Imported by 3 files of the web app. No test imports it.

Used in: `app/vscode-extension/page.tsx`, `features/site/developers/cli/ApprovalSession.tsx`, `features/site/developers/code/RunFrames.tsx`.

Shown on: `/agi-code`, `/cli`, `/vscode-extension`.

Built from: `Row`.

| Prop | Type | Default |
| --- | --- | --- |
| `tool` | `string` | required |
| `target` | `string` | required |
| `tail` | `ReactNode` |  |
| `at` | `number` |  |
| `state` | `'done' \| 'refused'` | `'done'` |

## `apps/web/features/site/developers/byok`

### KeyDesk

Choose who holds the account.

File: [`KeyDesk.tsx`](../../../apps/web/features/site/developers/byok/KeyDesk.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `app/byok/page.tsx`.

Shown on: `/byok`.

Built from: `CopyLine`, `Row`, `StatusLine`, `Term`.

Described in: [pages-public-product.md](../../../docs/architecture/web-frontend/pages-public-product.md).

| Prop | Type | Default |
| --- | --- | --- |
| `providers` | `readonly KeyProvider[]` | required |

## `apps/web/features/site/developers/cli`

### ApprovalSession

A session stopped at the command line's own approval prompt.

File: [`ApprovalSession.tsx`](../../../apps/web/features/site/developers/cli/ApprovalSession.tsx). Imported by 1 file of the web app. Tested in `apps/web/features/site/developers/__tests__/DeveloperControls.test.tsx`.

Used in: `app/cli/page.tsx`.

Shown on: `/cli`.

Built from: `Box`, `Change`, `Row`, `StatusLine`, `Term`, `ToolRow`.

Described in: [pages-public-product.md](../../../docs/architecture/web-frontend/pages-public-product.md).

| Prop | Type | Default |
| --- | --- | --- |
| `label` | `string` | required |
| `home` | `string` | required |

### HelpDesk

The command's own help.

File: [`HelpDesk.tsx`](../../../apps/web/features/site/developers/cli/HelpDesk.tsx). Imported by 1 file of the web app. Tested in `apps/web/features/site/developers/__tests__/DeveloperControls.test.tsx`.

Used in: `app/cli/page.tsx`.

Shown on: `/cli`.

Built from: `Lines`, `Term`; the hook `useTablistKeyboard`.

Described in: [pages-public-product.md](../../../docs/architecture/web-frontend/pages-public-product.md).

| Prop | Type | Default |
| --- | --- | --- |
| `label` | `string` | required |

## `apps/web/features/site/developers/code`

### RunStrip

One run in the order it happens.

File: [`RunStrip.tsx`](../../../apps/web/features/site/developers/code/RunStrip.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `app/agi-code/page.tsx`.

Shown on: `/agi-code`.

Built from: the hook `useTablistKeyboard`.

Described in: [pages-public-product.md](../../../docs/architecture/web-frontend/pages-public-product.md).

| Prop | Type | Default |
| --- | --- | --- |
| `frames` | `readonly RunFrame[]` | required |
| `label` | `string` | required |

### StartCommand

Three choices become the command that starts the session.

File: [`StartCommand.tsx`](../../../apps/web/features/site/developers/code/StartCommand.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `app/agi-code/page.tsx`.

Shown on: `/agi-code`.

Built from: `CopyLine`.

Described in: [pages-public-product.md](../../../docs/architecture/web-frontend/pages-public-product.md).

| Prop | Type | Default |
| --- | --- | --- |
| `binary` | `string` | required |
| `questions` | `readonly StartQuestion[]` | required |

## `apps/web/features/site/developers/docs`

### CodeChoice

Choosing a language in one example chooses it in every example that has it.

File: [`CodePanel.tsx`](../../../apps/web/features/site/developers/docs/CodePanel.tsx). Imported by 1 file of the web app. Tested in `apps/web/features/site/developers/__tests__/DeveloperControls.test.tsx`.

Used in: `app/api-docs/page.tsx`.

Shown on: `/api-docs`.

Built from: `ChoiceContext`.

Described in: [pages-public-reading.md](../../../docs/architecture/web-frontend/pages-public-reading.md).

| Prop | Type | Default |
| --- | --- | --- |
| `children` | `ReactNode` | required |

### CodePanel

File: [`CodePanel.tsx`](../../../apps/web/features/site/developers/docs/CodePanel.tsx). Imported by 1 file of the web app. Tested in `apps/web/features/site/developers/__tests__/CodePanel.test.tsx`, `apps/web/features/site/developers/__tests__/DeveloperControls.test.tsx`.

Used in: `app/api-docs/page.tsx`.

Shown on: `/api-docs`.

Built from: `CodeLine`; the hook `useTablistKeyboard`.

Described in: [pages-public-reading.md](../../../docs/architecture/web-frontend/pages-public-reading.md).

| Prop | Type | Default |
| --- | --- | --- |
| `tabs` | `readonly CodeSample[]` | required |
| `title` | `string` | required |

### Contents

The parts of the document, with the one being read marked.

File: [`Contents.tsx`](../../../apps/web/features/site/developers/docs/Contents.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `app/api-docs/page.tsx`.

Shown on: `/api-docs`.

| Prop | Type | Default |
| --- | --- | --- |
| `parts` | `readonly DocsPart[]` | required |

### EndpointIndex

Every published operation, narrowed by whatever part of it you remember.

File: [`EndpointIndex.tsx`](../../../apps/web/features/site/developers/docs/EndpointIndex.tsx). Imported by 1 file of the web app. Tested in `apps/web/features/site/developers/__tests__/DeveloperControls.test.tsx`.

Used in: `app/api-docs/page.tsx`.

Shown on: `/api-docs`.

Described in: [pages-public-reading.md](../../../docs/architecture/web-frontend/pages-public-reading.md).

| Prop | Type | Default |
| --- | --- | --- |
| `groups` | `readonly EndpointGroup[]` | required |

## `apps/web/features/site/developers/local`

### Boundary

File: [`Boundary.tsx`](../../../apps/web/features/site/developers/local/Boundary.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `app/local/page.tsx`.

Shown on: `/local`.

Built from: `Row`, `StatusLine`, `Term`.

Described in: [pages-public-product.md](../../../docs/architecture/web-frontend/pages-public-product.md).

No props.

### LocalMachine

The visitor's own computer.

File: [`LocalMachine.tsx`](../../../apps/web/features/site/developers/local/LocalMachine.tsx). Imported by 1 file of the web app. Tested in `apps/web/features/site/developers/__tests__/DeveloperControls.test.tsx`.

Used in: `app/local/page.tsx`.

Shown on: `/local`.

Built from: `Composer`, `CopyLine`, `Row`, `StatusLine`, `Term`.

Described in: [pages-public-product.md](../../../docs/architecture/web-frontend/pages-public-product.md).

| Prop | Type | Default |
| --- | --- | --- |
| `runtimes` | `readonly LocalRuntime[]` | required |
| `opening` | `ReactNode` | required |
| `setupTitle` | `ReactNode` | required |

## `apps/web/features/site/developers/vscode`

### ContextChips

The composer with what it would send.

File: [`ContextChips.tsx`](../../../apps/web/features/site/developers/vscode/ContextChips.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `app/vscode-extension/page.tsx`.

Shown on: `/vscode-extension`.

Described in: [pages-public-product.md](../../../docs/architecture/web-frontend/pages-public-product.md).

No props.

### DiffReview

Two proposed changes in one file, and the comparison that holds the new code of one of them.

File: [`DiffReview.tsx`](../../../apps/web/features/site/developers/vscode/DiffReview.tsx). Imported by 1 file of the web app. Tested in `apps/web/features/site/developers/__tests__/DeveloperControls.test.tsx`.

Used in: `app/vscode-extension/page.tsx`.

Shown on: `/vscode-extension`.

Built from: `Lines`.

Described in: [pages-public-product.md](../../../docs/architecture/web-frontend/pages-public-product.md).

No props.

### ModelPick

VS Code's own picker over the file, with the first models of the catalog.

File: [`ModelPick.tsx`](../../../apps/web/features/site/developers/vscode/ModelPick.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `app/vscode-extension/page.tsx`.

Shown on: `/vscode-extension`.

Built from: `CompanyMark`.

No props.

### SlashStage

The editor, and the commands that change what it is doing.

File: [`SlashStage.tsx`](../../../apps/web/features/site/developers/vscode/SlashStage.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `app/vscode-extension/page.tsx`.

Shown on: `/vscode-extension`.

Built from: `Slate`, `Window`; the hook `useTablistKeyboard`.

| Prop | Type | Default |
| --- | --- | --- |
| `heading` | `ReactNode` | required |
| `label` | `string` | required |
| `commands` | `readonly SlashCommand[]` | required |
| `start` | `number` | required |
| `note` | `string` | required |

## `apps/web/features/site/entry`

### EntryBar

The site's floating bar with only the way home and the theme in it.

File: [`EntryBar.tsx`](../../../apps/web/features/site/entry/EntryBar.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/auth/AuthShell.tsx`.

Shown on: 107 pages (74 account, 26 chat, 7 public).

Built from: `ThemeSwitch`.

Described in: [pages-account.md](../../../docs/architecture/web-frontend/pages-account.md).

| Prop | Type | Default |
| --- | --- | --- |
| `home` | `ReactNode` | required |

### EntryCard

One white card in the middle of the page, for a page that only has a sentence or two to say.

File: [`EntryPage.tsx`](../../../apps/web/features/site/entry/EntryPage.tsx). Imported by 11 files of the web app. No test imports it.

Used in: `app/403/loading.tsx`, `app/auth/error/page.tsx`, `app/auth/reset-password/page.tsx`, `app/auth/update-password/page.tsx` and 7 more.

Shown on: 10 pages (8 account, 2 public).

Described in: [pages-account.md](../../../docs/architecture/web-frontend/pages-account.md).

| Prop | Type | Default |
| --- | --- | --- |
| `children` | `ReactNode` | required |
| `labelledBy` | `string` |  |
| `live` | `boolean` | `false` |

### EntryPage

A page that holds one thing: a card or a statement on squared paper, as tall as the screen, with the short bar over it and the legal line under it.

File: [`EntryPage.tsx`](../../../apps/web/features/site/entry/EntryPage.tsx). Imported by 26 files of the web app. No test imports it.

Used in: `app/403/loading.tsx`, `app/403/page.tsx`, `app/auth/chrome-extension/page.tsx`, `app/auth/device/page.tsx` and 22 more.

Shown on: 21 pages (15 account, 6 public).

Built from: `Header`, `SiteFooter`, `Squares`, `ViewTransition`.

Described in: [components.md](../../../docs/architecture/web-frontend/components.md), [information-architecture.md](../../../docs/architecture/web-frontend/information-architecture.md), [overview.md](../../../docs/architecture/web-frontend/overview.md), [pages-account.md](../../../docs/architecture/web-frontend/pages-account.md), [pages-public-reading.md](../../../docs/architecture/web-frontend/pages-public-reading.md), [pages-public.md](../../../docs/architecture/web-frontend/pages-public.md).

| Prop | Type | Default |
| --- | --- | --- |
| `children` | `ReactNode` | required |
| `framed` | `boolean` | `true` |

### Hours

The announced window laid out on a line of time, with where we are on it as the page is served.

File: [`Hours.tsx`](../../../apps/web/features/site/entry/Hours.tsx). Imported by 1 file of the web app. Tested in `__tests__/EntryParts.test.tsx`.

Used in: `app/maintenance/page.tsx`.

Shown on: `/maintenance`.

| Prop | Type | Default |
| --- | --- | --- |
| `window` | `MaintenanceWindow` | required |
| `start` | `string` | required |
| `end` | `string` | required |

### Ends

Two things and the line between them: dashed until it is decided, then whole or broken.

File: [`LinkedCard.tsx`](../../../apps/web/features/site/entry/LinkedCard.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `app/offline/OfflineStatus.tsx`.

Shown on: 10 pages (9 account, 1 public).

Described in: [pages-account.md](../../../docs/architecture/web-frontend/pages-account.md).

| Prop | Type | Default |
| --- | --- | --- |
| `from` | `ReactNode` | required |
| `to` | `ReactNode` | required |
| `state` | `LinkState` | required |
| `className` | `string` |  |

### LinkedCard

A card held between the two things it is about: the line runs along its top edge.

File: [`LinkedCard.tsx`](../../../apps/web/features/site/entry/LinkedCard.tsx). Imported by 8 files of the web app. Tested in `__tests__/EntryParts.test.tsx`.

Used in: `app/auth/chrome-extension/page.tsx`, `app/auth/device/page.tsx`, `app/connect/[deviceType]/page.tsx`, `app/github/connect/page.tsx` and 4 more.

Shown on: 9 account pages, such as `/auth/chrome-extension`, `/auth/device`.

Built from: `Ends`.

Described in: [pages-account.md](../../../docs/architecture/web-frontend/pages-account.md).

| Prop | Type | Default |
| --- | --- | --- |
| `from` | `ReactNode` | required |
| `to` | `ReactNode` | required |
| `state` | `LinkState` | required |
| `labelledBy` | `string` | required |
| `busy` | `boolean` |  |
| `children` | `ReactNode` | required |

### NameWall

A wall of customer names with nobody on it.

File: [`NameWall.tsx`](../../../apps/web/features/site/entry/NameWall.tsx). Imported by 1 file of the web app. Tested in `__tests__/EntryParts.test.tsx`.

Used in: `app/customers/page.tsx`.

Shown on: `/customers`.

Described in: [pages-public.md](../../../docs/architecture/web-frontend/pages-public.md).

| Prop | Type | Default |
| --- | --- | --- |
| `subject` | `string` | required |

### Settled

An outcome that already happened, announced once and left on the card for as long as it is read.

File: [`Settled.tsx`](../../../apps/web/features/site/entry/Settled.tsx). Imported by 2 files of the web app. No test imports it.

Used in: `app/auth/device/page.tsx`, `app/slack/link/page.tsx`.

Shown on: `/auth/device`, `/slack/link`.

| Prop | Type | Default |
| --- | --- | --- |
| `title` | `string` | required |
| `description` | `string` | required |
| `children` | `ReactNode` |  |

### Trouble

What an error boundary shows: what happened, what to do, and a reference if there is one.

File: [`Trouble.tsx`](../../../apps/web/features/site/entry/Trouble.tsx). Imported by 6 files of the web app. No test imports it.

Used in: `app/auth/error.tsx`, `app/device-auth/error.tsx`, `app/error.tsx`, `app/features/error.tsx` and 2 more.

Shown on: 200 pages (93 account, 6 chat, 101 public).

Built from: `AgiMark`, `Squares`.

Described in: [components.md](../../../docs/architecture/web-frontend/components.md), [pages-public-reading.md](../../../docs/architecture/web-frontend/pages-public-reading.md).

| Prop | Type | Default |
| --- | --- | --- |
| `title` | `string` | required |
| `children` | `ReactNode` | required |
| `actions` | `ReactNode` | required |
| `reference` | `string` |  |
| `foot` | `ReactNode` |  |
| `heading` | `'h1' \| 'h2'` | `'h1'` |
| `main` | `boolean` | `false` |

## `apps/web/features/site/features`

### Act

Lets the part inside perform once, when enough of it can be seen.

File: [`Act.tsx`](../../../apps/web/features/site/features/Act.tsx). Imported by 6 files of the web app. No test imports it.

Used in: `features/site/features/AgiWork.tsx`, `features/site/features/AiChat.tsx`, `features/site/features/Artifacts.tsx`, `features/site/features/DeepResearch.tsx` and 2 more.

Shown on: 6 public pages, such as `/agi-work`, `/features/ai-chat`.

Built from: the hook `useSeen`.

Described in: [pages-public-product.md](../../../docs/architecture/web-frontend/pages-public-product.md).

| Prop | Type | Default |
| --- | --- | --- |
| `share` | `number` | `0.35` |
| `className` | `string` |  |
| `children` | `ReactNode` | required |

### AgentFile

An agent file being written.

File: [`AgentFile.tsx`](../../../apps/web/features/site/features/AgentFile.tsx). Imported by 1 file of the web app. Tested in `__tests__/Desks.test.tsx`.

Used in: `features/site/features/Agents.tsx`.

Shown on: `/features/agents`.

Built from: the hook `useCopy`.

Described in: [pages-public-product.md](../../../docs/architecture/web-frontend/pages-public-product.md).

| Prop | Type | Default |
| --- | --- | --- |
| `tools` | `readonly string[]` | required |
| `modes` | `readonly string[]` | required |
| `first` | `{ name: string; description: string; allowed: readonly string[]; mode: string; body: string; }` | required |
| `label` | `string` | required |
| `words` | `{ name: string; tools: string; mode: string; copy: string; copied: string; run: string; }` | required |

### Agents

File: [`Agents.tsx`](../../../apps/web/features/site/features/Agents.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `app/features/agents/page.tsx`.

Shown on: `/features/agents`.

Built from: `Action`, `AgentFile`, `AgentFilePiece`, `ApprovalScenePreview`, `Box`, `HooksPiece`, `LanesPiece`, `More` and 1 more.

Described in: [pages-account-work.md](../../../docs/architecture/web-frontend/pages-account-work.md), [pages-public-product.md](../../../docs/architecture/web-frontend/pages-public-product.md).

| Prop | Type | Default |
| --- | --- | --- |
| `ids` | `Record<'hero' \| 'anatomy' \| 'defaults' \| 'containment' \| 'close', string>` | required |
| `title` | `string` | required |
| `lead` | `string` | required |
| `actions` | `readonly [PageAction, PageAction]` | required |
| `file` | `{ label: string; tools: readonly string[]; modes: readonly string[] }` | required |
| `preview` | `ReactNode` |  |
| `anatomy` | `{ title: string; body: ReactNode; items: readonly { title: string; body: string }[] }` | required |
| `defaults` | `{ title: string; list: string; rows: readonly { label: string; value: string }[] }` | required |
| `containment` | `{ title: string; body: ReactNode; modes: readonly string[]; action: PageAction }` | required |
| `close` | `{ body: ReactNode; actions: readonly [PageAction, PageAction] }` | required |

### AgiWork

File: [`AgiWork.tsx`](../../../apps/web/features/site/features/AgiWork.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `app/agi-work/page.tsx`.

Shown on: `/agi-work`.

Built from: `Act`, `Action`, `AgentRunScenePreview`, `Ask`, `More`, `Slate`, `Window`.

Described in: [pages-public-product.md](../../../docs/architecture/web-frontend/pages-public-product.md).

| Prop | Type | Default |
| --- | --- | --- |
| `ids` | `Record<'hero' \| 'how' \| 'asks' \| 'states' \| 'close', string>` | required |
| `title` | `string` | required |
| `lead` | `string` | required |
| `slate` | `string` | required |
| `goal` | `{ label: string; value: string }` | required |
| `actions` | `readonly [PageAction, PageAction]` | required |
| `how` | `{ title: string; steps: readonly { title: string; body: string }[] }` | required |
| `asks` | `{ title: string; alone: { title: string; items: readonly string[] }; first: { title: string; items: readonly s...` | required |
| `states` | `{ title: string; list: string; rows: readonly { id: TaskState; label: string; value: string }[]; }` | required |
| `close` | `{ title: string; body: ReactNode }` | required |

### AiChat

File: [`AiChat.tsx`](../../../apps/web/features/site/features/AiChat.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `app/features/ai-chat/page.tsx`.

Shown on: `/features/ai-chat`.

Built from: `Act`, `Action`, `Box`, `ChatAnatomy`, `ComposerScenePreview`, `SlashDeck`, `Slate`, `WebAppPreview` and 1 more.

Described in: [pages-public-product.md](../../../docs/architecture/web-frontend/pages-public-product.md).

| Prop | Type | Default |
| --- | --- | --- |
| `ids` | `{ hero: string; moment: string; commands: string; links: string; close: string }` | required |
| `title` | `string` | required |
| `lead` | `string` | required |
| `slate` | `string` | required |
| `start` | `PageAction` | required |
| `desktop` | `PageAction` | required |
| `anatomy` | `{ title: string; label: string; notes: readonly AnatomyNote[] }` | required |
| `commands` | `{ title: string; body: string; label: string; field: string; send: string; items: readonly SlashCommand[]; }` | required |
| `around` | `{ title: string; items: readonly { title: string; body: string; href: string }[]; }` | required |
| `close` | `ReactNode` | required |

### Artifacts

File: [`Artifacts.tsx`](../../../apps/web/features/site/features/Artifacts.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `app/features/artifacts/page.tsx`.

Shown on: `/features/artifacts`.

Built from: `Act`, `Action`, `ArtifactScenePreview`, `Ask`, `Preview`, `Slate`, `Source`, `SourceSplit` and 2 more.

Described in: [pages-public-product.md](../../../docs/architecture/web-frontend/pages-public-product.md).

| Prop | Type | Default |
| --- | --- | --- |
| `ids` | `Record<'hero' \| 'renderers' \| 'isolation' \| 'versions' \| 'exports' \| 'gallery' \| 'close', string>` | required |
| `title` | `string` | required |
| `lead` | `string` | required |
| `slate` | `string` | required |
| `actions` | `readonly [PageAction, PageAction]` | required |
| `renderers` | `{ title: string; body: string; slider: string; types: readonly { label: string; body: string }[]; }` | required |
| `isolation` | `{ title: string; body: string }` | required |
| `versions` | `{ title: string; body: string; rules: readonly VersionRule[] }` | required |
| `exports` | `{ title: string; body: string; items: readonly { meta: string; title: string; body: string }[]; }` | required |
| `gallery` | `{ title: string; body: readonly string[] }` | required |
| `close` | `{ title: string; body: string; field: string; open: PageAction }` | required |

### BoatPicture

The example picture: one flat scene drawn far beyond its frame, so a wider or taller shape shows more of the same lake instead of cropping or stretching it.

File: [`BoatPicture.tsx`](../../../apps/web/features/site/features/BoatPicture.tsx). Imported by 3 files of the web app. No test imports it.

Used in: `features/site/features/Boxes.tsx`, `features/site/features/ImageBench.tsx`, `features/site/features/Images.tsx`.

Shown on: 6 public pages, such as `/features`, `/features/agents`.

Described in: [pages-public-product.md](../../../docs/architecture/web-frontend/pages-public-product.md).

| Prop | Type | Default |
| --- | --- | --- |
| `scene` | `BoatScene` | required |
| `className` | `string` |  |
| `title` | `string` | required |

### AgentFilePiece

File: [`Boxes.tsx`](../../../apps/web/features/site/features/Boxes.tsx). Imported by 2 files of the web app. No test imports it.

Used in: `features/site/features/Agents.tsx`, `features/site/features/Hub.tsx`.

Shown on: `/features`, `/features/agents`.

No props.

### AppsPiece

File: [`Boxes.tsx`](../../../apps/web/features/site/features/Boxes.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/site/features/Hub.tsx`.

Shown on: `/features`.

Built from: `AppMark`.

No props.

### ChatPiece

File: [`Boxes.tsx`](../../../apps/web/features/site/features/Boxes.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/site/features/Hub.tsx`.

Shown on: `/features`.

Built from: `WebThread`.

No props.

### DocumentPiece

File: [`Boxes.tsx`](../../../apps/web/features/site/features/Boxes.tsx). Imported by 3 files of the web app. No test imports it.

Used in: `app/mobile/page.tsx`, `features/site/features/AiChat.tsx`, `features/site/features/Hub.tsx`.

Shown on: `/features`, `/features/ai-chat`, `/mobile`.

No props.

### FactsPiece

File: [`Boxes.tsx`](../../../apps/web/features/site/features/Boxes.tsx). Imported by 3 files of the web app. No test imports it.

Used in: `app/mobile/page.tsx`, `features/site/features/AiChat.tsx`, `features/site/features/Hub.tsx`.

Shown on: `/features`, `/features/ai-chat`, `/mobile`.

No props.

### FilmPiece

File: [`Boxes.tsx`](../../../apps/web/features/site/features/Boxes.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/site/features/Hub.tsx`.

Shown on: `/features`.

Built from: `Film`.

No props.

### PermissionsPiece

What each connected app's tool may do, in the three answers the product offers.

File: [`Boxes.tsx`](../../../apps/web/features/site/features/Boxes.tsx). Imported by 2 files of the web app. No test imports it.

Used in: `features/site/features/AiChat.tsx`, `features/site/features/Hub.tsx`.

Shown on: `/features`, `/features/ai-chat`.

Built from: `AppMark`.

No props.

### PicturePiece

File: [`Boxes.tsx`](../../../apps/web/features/site/features/Boxes.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/site/features/Hub.tsx`.

Shown on: `/features`.

Built from: `BoatPicture`.

No props.

### PlanPiece

File: [`Boxes.tsx`](../../../apps/web/features/site/features/Boxes.tsx). Imported by no other file. No test imports it.

No props.

### PluginPiece

File: [`Boxes.tsx`](../../../apps/web/features/site/features/Boxes.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/site/features/Hub.tsx`.

Shown on: `/features`.

No props.

### ProjectPiece

File: [`Boxes.tsx`](../../../apps/web/features/site/features/Boxes.tsx). Imported by 3 files of the web app. No test imports it.

Used in: `features/site/features/AiChat.tsx`, `features/site/features/Hub.tsx`, `features/site/use-cases/Evidence.tsx`.

Shown on: `/features`, `/features/ai-chat`, `/use-cases/[slug]`.

No props.

### ReportPiece

File: [`Boxes.tsx`](../../../apps/web/features/site/features/Boxes.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/site/features/Hub.tsx`.

Shown on: `/features`.

No props.

### SkillsPiece

File: [`Boxes.tsx`](../../../apps/web/features/site/features/Boxes.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/site/features/Hub.tsx`.

Shown on: `/features`.

| Prop | Type | Default |
| --- | --- | --- |
| `skills` | `readonly string[]` | required |

### VoicePiece

File: [`Boxes.tsx`](../../../apps/web/features/site/features/Boxes.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/site/features/Hub.tsx`.

Shown on: `/features`.

Built from: `Wave`.

No props.

### ChatAnatomy

The composer at reading size.

File: [`ChatAnatomy.tsx`](../../../apps/web/features/site/features/ChatAnatomy.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/site/features/AiChat.tsx`.

Shown on: `/features/ai-chat`.

Built from: `AgiMark`, `Piece`.

Described in: [pages-public-product.md](../../../docs/architecture/web-frontend/pages-public-product.md).

| Prop | Type | Default |
| --- | --- | --- |
| `notes` | `readonly AnatomyNote[]` | required |
| `label` | `string` | required |

### DeepResearch

File: [`DeepResearch.tsx`](../../../apps/web/features/site/features/DeepResearch.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `app/features/deep-research/page.tsx`.

Shown on: `/features/deep-research`.

Built from: `Act`, `Action`, `Ask`, `More`, `Notes`, `PlanDesk`, `ReportStage`, `ResearchRun` and 3 more.

Described in: [pages-public-product.md](../../../docs/architecture/web-frontend/pages-public-product.md).

| Prop | Type | Default |
| --- | --- | --- |
| `ids` | `Record<'hero' \| 'plan' \| 'run' \| 'bounds' \| 'close', string>` | required |
| `title` | `string` | required |
| `lead` | `string` | required |
| `slate` | `string` | required |
| `actions` | `readonly [PageAction, PageAction]` | required |
| `question` | `string` | required |
| `plan` | `{ title: string; body: string; label: string; stages: readonly Stage[] }` | required |
| `run` | `{ title: string; body: string; label: string; stages: readonly Stage[]; sources: readonly string[]; sourcesTit...` | required |
| `bounds` | `{ title: string; items: readonly string[] }` | required |
| `close` | `{ title: string; body: ReactNode; action: PageAction }` | required |

### Film

Drawn, not generated: a paper boat going down a rain gutter while the camera moves in.

File: [`Film.tsx`](../../../apps/web/features/site/features/Film.tsx). Imported by 2 files of the web app. No test imports it.

Used in: `features/site/features/Boxes.tsx`, `features/site/features/Reel.tsx`.

Shown on: 6 public pages, such as `/features`, `/features/agents`.

| Prop | Type | Default |
| --- | --- | --- |
| `along` | `number` | required |

### Hub

File: [`Hub.tsx`](../../../apps/web/features/site/features/Hub.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `app/features/page.tsx`.

Shown on: `/features`.

Built from: `Action`, `Group`, `More`, `StartDeck`.

Described in: [pages-public-product.md](../../../docs/architecture/web-frontend/pages-public-product.md).

| Prop | Type | Default |
| --- | --- | --- |
| `ids` | `Record<'hero' \| 'loop' \| 'media' \| 'extend' \| 'close', string>` | required |
| `title` | `readonly [string, string]` | required |
| `lead` | `string` | required |
| `actions` | `readonly [PageAction, PageAction]` | required |
| `start` | `{ label: string; field: string; starters: readonly Starter[] }` | required |
| `loop` | `{ title: string; body: string; entries: readonly HubEntry[] }` | required |
| `media` | `{ title: string; entries: readonly HubEntry[] }` | required |
| `extend` | `{ title: string; entries: readonly HubEntry[]; skills: readonly string[] }` | required |
| `close` | `{ title: string; label: string; ways: readonly { title: string; body: string; points: readonly string[]; actio...` | required |

### ImageBench

Each way of changing a picture, applied to a drawn example.

File: [`ImageBench.tsx`](../../../apps/web/features/site/features/ImageBench.tsx). Imported by 1 file of the web app. Tested in `__tests__/Desks.test.tsx`.

Used in: `features/site/features/Images.tsx`.

Shown on: `/features/images`.

Built from: `BoatPicture`.

Described in: [pages-public-product.md](../../../docs/architecture/web-frontend/pages-public-product.md).

| Prop | Type | Default |
| --- | --- | --- |
| `ways` | `readonly ReviseWay[]` | required |
| `title` | `string` | required |
| `list` | `string` | required |
| `words` | `{ previous: string; next: string }` | required |

### StylePrompt

A style is a phrase added to the prompt.

File: [`ImageBench.tsx`](../../../apps/web/features/site/features/ImageBench.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/site/features/Images.tsx`.

Shown on: `/features/images`.

Built from: `Ask`.

| Prop | Type | Default |
| --- | --- | --- |
| `subject` | `string` | required |
| `styles` | `readonly { id: string; label: string; phrase: string }[]` | required |
| `label` | `string` | required |
| `field` | `string` | required |

### Images

File: [`Images.tsx`](../../../apps/web/features/site/features/Images.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `app/features/images/page.tsx`.

Shown on: `/features/images`.

Built from: `Action`, `BoatPicture`, `ImageBench`, `ImageScene`, `More`, `ServiceNote`, `Slate`, `StylePrompt` and 1 more.

Described in: [pages-public-product.md](../../../docs/architecture/web-frontend/pages-public-product.md).

| Prop | Type | Default |
| --- | --- | --- |
| `ids` | `Record<'hero' \| 'create' \| 'bounds' \| 'revise' \| 'close', string>` | required |
| `title` | `string` | required |
| `lead` | `string` | required |
| `slate` | `string` | required |
| `actions` | `readonly [PageAction, PageAction]` | required |
| `picture` | `string` | required |
| `create` | `{ title: string; body: string; list: string; ways: readonly { label: string; body: ReactNode }[]; subject: str...` | required |
| `bounds` | `{ title: string; body: ReactNode }` | required |
| `revise` | `{ title: string; body: string; list: string; ways: readonly ReviseWay[] }` | required |
| `close` | `{ title: string; body: ReactNode; action: PageAction }` | required |

### Ask

The composer, working: what is typed here opens a chat with those words in it.

File: [`Kit.tsx`](../../../apps/web/features/site/features/Kit.tsx). Imported by 7 files of the web app. Tested in `__tests__/Desks.test.tsx`.

Used in: `features/site/features/AgiWork.tsx`, `features/site/features/Artifacts.tsx`, `features/site/features/DeepResearch.tsx`, `features/site/features/ImageBench.tsx` and 3 more.

Shown on: 7 public pages, such as `/agi-work`, `/features`.

Described in: [pages-public.md](../../../docs/architecture/web-frontend/pages-public.md).

| Prop | Type | Default |
| --- | --- | --- |
| `id` | `string` | required |
| `label` | `string` | required |
| `value` | `string` | required |
| `send` | `string` | `'Send in a chat'` |

### More

File: [`Kit.tsx`](../../../apps/web/features/site/features/Kit.tsx). Imported by 16 files of the web app. Tested in `__tests__/Desks.test.tsx`.

Used in: `app/get-started/page.tsx`, `features/site/apps/desktop/DesktopSections.tsx`, `features/site/apps/download/AppBoard.tsx`, `features/site/apps/mobile/MobileSections.tsx` and 12 more.

Shown on: 16 public pages, such as `/agi-work`, `/desktop`.

Described in: [design-system.md](../../../docs/architecture/web-frontend/design-system.md).

| Prop | Type | Default |
| --- | --- | --- |
| `href` | `string` | required |
| `children` | `ReactNode` | required |

### Piece

A part of the product lifted out of its window and set at reading size.

File: [`Kit.tsx`](../../../apps/web/features/site/features/Kit.tsx). Imported by 6 files of the web app. No test imports it.

Used in: `features/site/apps/desktop/Pieces.tsx`, `features/site/apps/mobile/Pieces.tsx`, `features/site/features/ChatAnatomy.tsx`, `features/site/features/ProjectDesk.tsx` and 2 more.

Shown on: 6 public pages, such as `/desktop`, `/features/ai-chat`.

| Prop | Type | Default |
| --- | --- | --- |
| `label` | `string` | required |
| `scale` | `number` | `1` |
| `operable` | `boolean` | `false` |
| `bare` | `boolean` | `false` |
| `className` | `string` |  |
| `children` | `ReactNode` | required |

### Memory

File: [`Memory.tsx`](../../../apps/web/features/site/features/Memory.tsx). Imported by 1 file of the web app. Tested in `__tests__/Desks.test.tsx`.

Used in: `app/features/memory/page.tsx`.

Shown on: `/features/memory`.

Built from: `MemoryList`, `MemoryScenePreview`, `More`, `Sentences`, `Slate`, `Window`.

Described in: [pages-public-product.md](../../../docs/architecture/web-frontend/pages-public-product.md).

| Prop | Type | Default |
| --- | --- | --- |
| `ids` | `Record<'hero' \| 'pane' \| 'origins' \| 'recall' \| 'close', string>` | required |
| `title` | `string` | required |
| `lead` | `string` | required |
| `slate` | `string` | required |
| `open` | `PageAction` | required |
| `list` | `{ facts: readonly string[]; limit: number; label: string; words: MemoryWords; note: string; }` | required |
| `pane` | `{ title: string; body: string; label: string; lines: readonly Line[] }` | required |
| `origins` | `{ title: string; body: string; items: readonly Origin[] }` | required |
| `recall` | `{ title: string; body: string; label: string; lines: readonly Line[]; more: PageAction; }` | required |
| `close` | `{ body: string; second: PageAction }` | required |

### MemoryList

A list to try the memory controls on.

File: [`MemoryList.tsx`](../../../apps/web/features/site/features/MemoryList.tsx). Imported by 1 file of the web app. Tested in `__tests__/Desks.test.tsx`.

Used in: `features/site/features/Memory.tsx`.

Shown on: `/features/memory`.

Described in: [pages-public-product.md](../../../docs/architecture/web-frontend/pages-public-product.md).

| Prop | Type | Default |
| --- | --- | --- |
| `facts` | `readonly string[]` | required |
| `limit` | `number` | required |
| `label` | `string` | required |
| `words` | `MemoryWords` | required |

### ContextStack

Ask something else and different passages are taken along; the rest stay where they are.

File: [`ProjectDesk.tsx`](../../../apps/web/features/site/features/ProjectDesk.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/site/features/Projects.tsx`.

Shown on: `/features/projects`.

Described in: [pages-public-product.md](../../../docs/architecture/web-frontend/pages-public-product.md).

| Prop | Type | Default |
| --- | --- | --- |
| `questions` | `readonly string[]` | required |
| `label` | `string` | required |
| `layers` | `readonly { label: string; value: string }[]` | required |
| `files` | `readonly ContextSource[]` | required |
| `threads` | `readonly ContextSource[]` | required |
| `project` | `{ name: string; instructions: string }` | required |

### PresetPicker

The app's own presets, filled in as the project dialog fills them in, and open to change.

File: [`ProjectDesk.tsx`](../../../apps/web/features/site/features/ProjectDesk.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/site/features/Projects.tsx`.

Shown on: `/features/projects`.

Built from: `Piece`; the hook `useCopy`.

Described in: [pages-public-product.md](../../../docs/architecture/web-frontend/pages-public-product.md).

| Prop | Type | Default |
| --- | --- | --- |
| `presets` | `readonly Preset[]` | required |
| `label` | `string` | required |
| `dialog` | `string` | required |
| `words` | `Record<\| 'name' \| 'nameHint' \| 'description' \| 'descriptionHint' \| 'instructions' \| 'instructionsHint' \| 'copy...` | required |

### Projects

File: [`Projects.tsx`](../../../apps/web/features/site/features/Projects.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `app/features/projects/page.tsx`.

Shown on: `/features/projects`.

Built from: `Action`, `ContextStack`, `More`, `PresetPicker`, `ProjectScenePreview`, `Slate`, `Window`.

Described in: [pages-account-work.md](../../../docs/architecture/web-frontend/pages-account-work.md), [pages-public-product.md](../../../docs/architecture/web-frontend/pages-public-product.md).

| Prop | Type | Default |
| --- | --- | --- |
| `ids` | `Record<'hero' \| 'templates' \| 'accumulate' \| 'assembly' \| 'budget' \| 'lifecycle' \| 'close', string>` | required |
| `title` | `string` | required |
| `lead` | `string` | required |
| `slate` | `string` | required |
| `open` | `PageAction` | required |
| `accumulate` | `{ title: string; items: readonly { title: string; body: string }[] }` | required |
| `templates` | `{ title: string; body: string; presets: readonly Preset[] }` | required |
| `assembly` | `{ title: string; body: string; ask: string; questions: readonly string[]; layers: readonly { label: string; va...` | required |
| `budget` | `{ title: string; facts: readonly string[] }` | required |
| `lifecycle` | `{ title: string; items: readonly { id: keyof typeof LIFE; label: string; value: string }[]; }` | required |
| `close` | `{ title: string; body: string; action: PageAction }` | required |

### Reel

One turn, from the prompt to the player, on one track.

File: [`Reel.tsx`](../../../apps/web/features/site/features/Reel.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/site/features/VideoPage.tsx`.

Shown on: `/features/video`.

Built from: `Film`; the hook `useSeen`.

Described in: [pages-public-product.md](../../../docs/architecture/web-frontend/pages-public-product.md).

| Prop | Type | Default |
| --- | --- | --- |
| `stages` | `readonly ReelStage[]` | required |
| `list` | `string` | required |
| `prompt` | `string` | required |
| `shape` | `readonly string[]` | required |
| `estimate` | `string \| null` | required |
| `seconds` | `number \| null` | required |
| `words` | `{ track: string; play: string; pause: string; creating: string; stop: string; ready: string; }` | required |

### PlanDesk

The plan, open for changes until it is started, as it is in the app.

File: [`ResearchRun.tsx`](../../../apps/web/features/site/features/ResearchRun.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/site/features/DeepResearch.tsx`.

Shown on: `/features/deep-research`.

Built from: `Piece`.

| Prop | Type | Default |
| --- | --- | --- |
| `label` | `string` | required |
| `steps` | `readonly string[]` | required |
| `words` | `{ title: string; step: string; add: string; remove: string; cancel: string; start: string; running: string; do...` | required |

### ReportStage

File: [`ResearchRun.tsx`](../../../apps/web/features/site/features/ResearchRun.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/site/features/DeepResearch.tsx`.

Shown on: `/features/deep-research`.

| Prop | Type | Default |
| --- | --- | --- |
| `children` | `ReactNode` | required |

### ResearchRun

File: [`ResearchRun.tsx`](../../../apps/web/features/site/features/ResearchRun.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/site/features/DeepResearch.tsx`.

Shown on: `/features/deep-research`.

Built from: `Run`.

Described in: [pages-public-product.md](../../../docs/architecture/web-frontend/pages-public-product.md).

| Prop | Type | Default |
| --- | --- | --- |
| `children` | `ReactNode` | required |

### SlashDeck

Pick a command and the composer has it typed.

File: [`SlashDeck.tsx`](../../../apps/web/features/site/features/SlashDeck.tsx). Imported by 1 file of the web app. Tested in `__tests__/Desks.test.tsx`.

Used in: `features/site/features/AiChat.tsx`.

Shown on: `/features/ai-chat`.

Built from: `Ask`.

Described in: [pages-public-product.md](../../../docs/architecture/web-frontend/pages-public-product.md).

| Prop | Type | Default |
| --- | --- | --- |
| `commands` | `readonly SlashCommand[]` | required |
| `label` | `string` | required |
| `field` | `string` | required |
| `send` | `string` | required |

### SourceSplit

One document, two readings.

File: [`SourceSplit.tsx`](../../../apps/web/features/site/features/SourceSplit.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/site/features/Artifacts.tsx`.

Shown on: `/features/artifacts`.

Described in: [pages-public-product.md](../../../docs/architecture/web-frontend/pages-public-product.md).

| Prop | Type | Default |
| --- | --- | --- |
| `label` | `string` | required |
| `preview` | `ReactNode` | required |
| `source` | `ReactNode` | required |

### StartDeck

Everything opens from one composer, so the page starts with it.

File: [`StartDeck.tsx`](../../../apps/web/features/site/features/StartDeck.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/site/features/Hub.tsx`.

Shown on: `/features`.

Built from: `Ask`.

Described in: [pages-public-product.md](../../../docs/architecture/web-frontend/pages-public-product.md).

| Prop | Type | Default |
| --- | --- | --- |
| `starters` | `readonly Starter[]` | required |
| `label` | `string` | required |
| `field` | `string` | required |

### ApprovalCard

One approval card.

File: [`ToolDesk.tsx`](../../../apps/web/features/site/features/ToolDesk.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/site/features/Tools.tsx`.

Shown on: `/features/tools`.

Built from: `Piece`.

Described in: [components.md](../../../docs/architecture/web-frontend/components.md).

| Prop | Type | Default |
| --- | --- | --- |
| `label` | `string` | required |
| `question` | `string` | required |
| `reason` | `string` |  |
| `change` | `Readonly<Record<string, string>>` | required |
| `deny` | `CardAnswer` | required |
| `allow` | `CardAnswer` | required |
| `further` | `readonly CardAnswer[]` | required |
| `words` | `{ more: string; again: string }` | required |

### GateRun

Send a call down the rules and see which one settles it.

File: [`ToolDesk.tsx`](../../../apps/web/features/site/features/ToolDesk.tsx). Imported by 1 file of the web app. Tested in `__tests__/Desks.test.tsx`.

Used in: `features/site/features/Tools.tsx`.

Shown on: `/features/tools`.

Described in: [pages-public-product.md](../../../docs/architecture/web-frontend/pages-public-product.md).

| Prop | Type | Default |
| --- | --- | --- |
| `cases` | `readonly GateCase[]` | required |
| `rules` | `readonly GateRule[]` | required |
| `label` | `string` | required |
| `list` | `string` | required |
| `words` | `Record<Verdict, string>` | required |

### PolicyWall

The account setting and every built-in tool it covers, from the table the server reads.

File: [`ToolDesk.tsx`](../../../apps/web/features/site/features/ToolDesk.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/site/features/Tools.tsx`.

Shown on: `/features/tools`.

| Prop | Type | Default |
| --- | --- | --- |
| `policies` | `readonly PolicyChoice[]` | required |
| `tools` | `readonly { label: string; runsUnder: readonly string[] }[]` | required |
| `label` | `string` | required |
| `words` | `{ default: string; runs: string; asks: string; list: string }` | required |

### Tools

File: [`Tools.tsx`](../../../apps/web/features/site/features/Tools.tsx). Imported by 1 file of the web app. Tested in `__tests__/Desks.test.tsx`.

Used in: `app/features/tools/page.tsx`.

Shown on: `/features/tools`.

Built from: `Act`, `Action`, `ApprovalCard`, `ApprovalScenePreview`, `GateRun`, `More`, `PolicyWall`, `Slate` and 1 more.

Described in: [pages-public-product.md](../../../docs/architecture/web-frontend/pages-public-product.md).

| Prop | Type | Default |
| --- | --- | --- |
| `ids` | `Record<'hero' \| 'gate' \| 'standing' \| 'saved' \| 'close', string>` | required |
| `status` | `string` |  |
| `title` | `string` | required |
| `lead` | `ReactNode` | required |
| `slate` | `string` | required |
| `actions` | `readonly [PageAction, PageAction]` | required |
| `policies` | `readonly PolicyChoice[]` | required |
| `tools` | `readonly { label: string; runsUnder: readonly string[] }[]` | required |
| `gate` | `{ title: string; body: ReactNode; ask: string; list: string; cases: readonly GateCase[]; rules: readonly GateR...` | required |
| `standing` | `{ title: string; body: ReactNode; also: ReactNode; leavesReason: string; deny: CardAnswer; allow: CardAnswer;...` | required |
| `saved` | `{ title: string; note: ReactNode; list: string; rows: readonly { label: string; value: ReactNode }[]; more: Pa...` | required |
| `close` | `{ title: string; body: string; actions: readonly [PageAction, PageAction] }` | required |

### VersionDesk

The version rules, running.

File: [`VersionDesk.tsx`](../../../apps/web/features/site/features/VersionDesk.tsx). Imported by 1 file of the web app. Tested in `__tests__/Desks.test.tsx`.

Used in: `features/site/features/Artifacts.tsx`.

Shown on: `/features/artifacts`.

Described in: [pages-public-product.md](../../../docs/architecture/web-frontend/pages-public-product.md).

| Prop | Type | Default |
| --- | --- | --- |
| `title` | `string` | required |
| `drafts` | `readonly (readonly string[])[]` | required |
| `rules` | `readonly VersionRule[]` | required |
| `labels` | `{ group: string; previous: string; next: string; unchanged: string; added: string }` | required |

### VideoPage

File: [`VideoPage.tsx`](../../../apps/web/features/site/features/VideoPage.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `app/features/video/page.tsx`.

Shown on: `/features/video`.

Built from: `Action`, `More`, `Reel`, `ServiceNote`, `Slate`, `VideoWindow`, `Window`.

Described in: [pages-public-product.md](../../../docs/architecture/web-frontend/pages-public-product.md).

| Prop | Type | Default |
| --- | --- | --- |
| `ids` | `Record<'hero' \| 'wait' \| 'turn' \| 'bounds' \| 'close', string>` | required |
| `title` | `string` | required |
| `lead` | `string` | required |
| `slate` | `string` | required |
| `actions` | `readonly [PageAction, PageAction]` | required |
| `turn` | `{ title: string; body: string; list: string; stages: readonly ReelStage[] }` | required |
| `wait` | `{ title: string; heading: string; body: string }` | required |
| `bounds` | `{ title: string; items: readonly string[] }` | required |
| `close` | `{ title: string; body: ReactNode; action: PageAction }` | required |

### VoiceDesk

The voice bar, working in miniature.

File: [`VoiceDesk.tsx`](../../../apps/web/features/site/features/VoiceDesk.tsx). Imported by 1 file of the web app. Tested in `__tests__/Desks.test.tsx`.

Used in: `features/site/features/VoicePage.tsx`.

Shown on: `/features/voice`.

Built from: `Wave`.

Described in: [pages-public-product.md](../../../docs/architecture/web-frontend/pages-public-product.md).

| Prop | Type | Default |
| --- | --- | --- |
| `lines` | `readonly { speaker: string; text: string }[]` | required |
| `controls` | `readonly { id: VoiceControl; label: string; value: string }[]` | required |
| `list` | `string` | required |
| `label` | `string` | required |
| `words` | `VoiceWords` | required |

### VoicePage

File: [`VoicePage.tsx`](../../../apps/web/features/site/features/VoicePage.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `app/features/voice/page.tsx`.

Shown on: `/features/voice`.

Built from: `Act`, `Action`, `More`, `ServiceNote`, `Slate`, `VoiceDesk`, `VoiceScenePreview`, `Wave` and 1 more.

Described in: [pages-public-product.md](../../../docs/architecture/web-frontend/pages-public-product.md).

| Prop | Type | Default |
| --- | --- | --- |
| `ids` | `Record<'hero' \| 'dictation' \| 'session' \| 'settings' \| 'close', string>` | required |
| `title` | `string` | required |
| `lead` | `string` | required |
| `slate` | `string` | required |
| `actions` | `readonly [PageAction, PageAction]` | required |
| `session` | `{ title: string; body: string; list: string; label: string; lines: readonly { speaker: string; text: string }[...` | required |
| `dictation` | `{ title: string; discard: string; stop: string; send: string; settings: string }` | required |
| `settings` | `{ title: string; lines: readonly ReactNode[]; voices: readonly { id: string; name: string; accent: string }[];...` | required |
| `close` | `{ title: string; body: ReactNode; action: PageAction }` | required |

### Wave

File: [`Wave.tsx`](../../../apps/web/features/site/features/Wave.tsx). Imported by 3 files of the web app. No test imports it.

Used in: `features/site/features/Boxes.tsx`, `features/site/features/VoiceDesk.tsx`, `features/site/features/VoicePage.tsx`.

Shown on: 6 public pages, such as `/features`, `/features/agents`.

| Prop | Type | Default |
| --- | --- | --- |
| `count` | `number` | required |
| `seed` | `number` |  |
| `className` | `string` |  |

## `apps/web/features/site/home`

### ApiBox

File: [`HomeBoxes.tsx`](../../../apps/web/features/site/home/HomeBoxes.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/marketing/components/MarketingLanding.tsx`.

Shown on: `/`.

Built from: `Box`.

Described in: [pages-public.md](../../../docs/architecture/web-frontend/pages-public.md).

| Prop | Type | Default |
| --- | --- | --- |
| `name` | `string` | required |
| `href` | `string` | required |
| `words` | `string` | required |

### AppsBox

File: [`HomeBoxes.tsx`](../../../apps/web/features/site/home/HomeBoxes.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/marketing/components/MarketingLanding.tsx`.

Shown on: `/`.

Built from: `AppMark`, `Box`.

Described in: [pages-public.md](../../../docs/architecture/web-frontend/pages-public.md).

| Prop | Type | Default |
| --- | --- | --- |
| `name` | `string` | required |
| `href` | `string` | required |
| `words` | `string` | required |

### CodeBox

File: [`HomeBoxes.tsx`](../../../apps/web/features/site/home/HomeBoxes.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/marketing/components/MarketingLanding.tsx`.

Shown on: `/`.

Built from: `Box`.

Described in: [pages-public.md](../../../docs/architecture/web-frontend/pages-public.md).

| Prop | Type | Default |
| --- | --- | --- |
| `name` | `string` | required |
| `href` | `string` | required |
| `words` | `string` | required |

### ServersBox

File: [`HomeBoxes.tsx`](../../../apps/web/features/site/home/HomeBoxes.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/marketing/components/MarketingLanding.tsx`.

Shown on: `/`.

Built from: `AppMark`, `Box`.

Described in: [pages-public.md](../../../docs/architecture/web-frontend/pages-public.md).

| Prop | Type | Default |
| --- | --- | --- |
| `name` | `string` | required |
| `href` | `string` | required |
| `words` | `string` | required |

### HomeHero

File: [`HomeHero.tsx`](../../../apps/web/features/site/home/HomeHero.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/marketing/components/MarketingLanding.tsx`.

Shown on: `/`.

Built from: `Action`, `LiveWindow`, `Slate`, `Window`.

Described in: [pages-public.md](../../../docs/architecture/web-frontend/pages-public.md).

| Prop | Type | Default |
| --- | --- | --- |
| `title` | `readonly string[]` | required |
| `lead` | `string` | required |
| `note` | `string` | required |
| `slate` | `string` | required |
| `start` | `{ href: string; label: string }` | required |
| `plans` | `{ href: string; label: string }` | required |
| `groups` | `readonly LiveModelGroup[]` | required |
| `tour` | `readonly string[]` | required |

### HomePlans

File: [`HomePlans.tsx`](../../../apps/web/features/site/home/HomePlans.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/marketing/components/MarketingLanding.tsx`.

Shown on: `/`.

Built from: `Action`.

Described in: [pages-public.md](../../../docs/architecture/web-frontend/pages-public.md).

| Prop | Type | Default |
| --- | --- | --- |
| `title` | `string` | required |
| `lead` | `string` | required |
| `plans` | `readonly HomePlan[]` | required |
| `links` | `readonly { href: string; label: string }[]` | required |
| `note` | `string` | required |

### HomeQuestions

File: [`HomeSections.tsx`](../../../apps/web/features/site/home/HomeSections.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/marketing/components/MarketingLanding.tsx`.

Shown on: `/`.

Built from: `Fold`.

Described in: [pages-public.md](../../../docs/architecture/web-frontend/pages-public.md).

| Prop | Type | Default |
| --- | --- | --- |
| `title` | `string` | required |
| `questions` | `readonly HomeQuestion[]` | required |
| `more` | `{ href: string; label: string }` | required |

### HomeReleases

File: [`HomeSections.tsx`](../../../apps/web/features/site/home/HomeSections.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/marketing/components/MarketingLanding.tsx`.

Shown on: `/`.

Built from: `RelativeDate`.

Described in: [pages-public.md](../../../docs/architecture/web-frontend/pages-public.md).

| Prop | Type | Default |
| --- | --- | --- |
| `title` | `string` | required |
| `releases` | `readonly { date: string; title: string; body: string; href: string }[]` | required |

### HomeStory

One window, held still while the page scrolls.

File: [`HomeStory.tsx`](../../../apps/web/features/site/home/HomeStory.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/marketing/components/MarketingLanding.tsx`.

Shown on: `/`.

Built from: `Window`.

Described in: [pages-public.md](../../../docs/architecture/web-frontend/pages-public.md).

| Prop | Type | Default |
| --- | --- | --- |
| `title` | `string` | required |
| `lead` | `string` | required |
| `steps` | `readonly StoryStep[]` | required |

### LiveWindow

The product window on the home page, working in miniature.

File: [`LiveWindow.tsx`](../../../apps/web/features/site/home/LiveWindow.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/site/home/HomeHero.tsx`.

Shown on: `/`.

Built from: `AppSidebar`, `CompanyMark`, `NewChatGreeting`, `PreviewRoot`, `TrafficLights`, `ViewTransition`, `WebThread`.

Described in: [pages-public.md](../../../docs/architecture/web-frontend/pages-public.md).

| Prop | Type | Default |
| --- | --- | --- |
| `groups` | `readonly LiveModelGroup[]` | required |
| `tour` | `readonly string[]` | required |
| `question` | `string` | required |
| `label` | `string` | required |

### ModelIndex

Every model, set as one running line of names.

File: [`ModelIndex.tsx`](../../../apps/web/features/site/home/ModelIndex.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/marketing/components/MarketingLanding.tsx`.

Shown on: `/`.

Built from: `CompanyMark`.

Described in: [pages-public.md](../../../docs/architecture/web-frontend/pages-public.md).

| Prop | Type | Default |
| --- | --- | --- |
| `models` | `readonly IndexedModel[]` | required |
| `initial` | `string` | required |

### ModelRibbon

A strip of paper laid across the page, pulled through by the scroll.

File: [`ModelRibbon.tsx`](../../../apps/web/features/site/home/ModelRibbon.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/marketing/components/MarketingLanding.tsx`.

Shown on: `/`.

Built from: `CompanyMark`.

Described in: [pages-public.md](../../../docs/architecture/web-frontend/pages-public.md).

| Prop | Type | Default |
| --- | --- | --- |
| `label` | `string` | required |
| `makers` | `readonly { id: string; name: string }[]` | required |

### RouteBench

Three places a request can run.

File: [`RouteBench.tsx`](../../../apps/web/features/site/home/RouteBench.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/marketing/components/MarketingLanding.tsx`.

Shown on: `/`.

Built from: `Window`.

Described in: [pages-public.md](../../../docs/architecture/web-frontend/pages-public.md).

| Prop | Type | Default |
| --- | --- | --- |
| `routes` | `readonly RouteChoice[]` | required |
| `legend` | `string` | required |

### SurfaceStage

One stage.

File: [`SurfaceStage.tsx`](../../../apps/web/features/site/home/SurfaceStage.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/marketing/components/MarketingLanding.tsx`.

Shown on: `/`.

Built from: `ViewTransition`, `Window`.

Described in: [pages-public.md](../../../docs/architecture/web-frontend/pages-public.md).

| Prop | Type | Default |
| --- | --- | --- |
| `surfaces` | `readonly Surface[]` | required |
| `label` | `string` | required |

## `apps/web/features/site/library`

### CopyCommand

File: [`CopyCommand.tsx`](../../../apps/web/features/site/library/CopyCommand.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `app/plugins/[id]/page.tsx`.

Shown on: `/plugins/[id]`.

| Prop | Type | Default |
| --- | --- | --- |
| `command` | `string` | required |

### PackConnectors

The apps a pack asks for, by their own logos.

File: [`PackConnectors.tsx`](../../../apps/web/features/site/library/PackConnectors.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `app/plugins/page.tsx`.

Shown on: `/plugins`.

Built from: `OfficialConnectorLogo`.

| Prop | Type | Default |
| --- | --- | --- |
| `connectorIds` | `readonly string[]` | required |

### SkillsDesk

The skills page: the words, the message box a skill is called from, and the whole index.

File: [`SkillsDesk.tsx`](../../../apps/web/features/site/library/SkillsDesk.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `app/skills/SignedOutSkills.tsx`.

Shown on: `/skills`.

Built from: `Picker`.

Described in: [pages-public-product.md](../../../docs/architecture/web-frontend/pages-public-product.md).

| Prop | Type | Default |
| --- | --- | --- |
| `skills` | `readonly PublicSkill[]` | required |
| `title` | `ReactNode` | required |
| `children` | `ReactNode` | required |

## `apps/web/features/site/models`

### CodeDeck

The same file as each reader loads it, one sheet at a time.

File: [`CodeDeck.tsx`](../../../apps/web/features/site/models/CodeDeck.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `app/providers/page.tsx`.

Shown on: `/providers`.

Built from: the hook `useTablistKeyboard`.

Described in: [pages-public-product.md](../../../docs/architecture/web-frontend/pages-public-product.md).

| Prop | Type | Default |
| --- | --- | --- |
| `label` | `string` | required |
| `sheets` | `readonly CodeSheet[]` | required |

### CompareMatrix

One question to a row, one app to a column, no cell marked as better.

File: [`CompareMatrix.tsx`](../../../apps/web/features/site/models/CompareMatrix.tsx). Imported by 1 file of the web app. Tested in `CompareParts.test.tsx`.

Used in: `app/compare/page.tsx`.

Shown on: `/compare`.

Built from: `CompanyMark`.

Described in: [pages-public.md](../../../docs/architecture/web-frontend/pages-public.md).

| Prop | Type | Default |
| --- | --- | --- |
| `labelledBy` | `string` | required |
| `ours` | `ComparedApp` | required |
| `others` | `readonly ComparedApp[]` | required |
| `questions` | `readonly { id: string; label: string }[]` | required |

### CostCalculator

File: [`CostCalculator.tsx`](../../../apps/web/features/site/models/CostCalculator.tsx). Imported by 1 file of the web app. Tested in `CostCalculator.test.tsx`.

Used in: `app/ai-models/cost-calculator/page.tsx`.

Shown on: `/ai-models/cost-calculator`.

Built from: `CompanyMark`; the hook `useRowTravel`.

Described in: [pages-public.md](../../../docs/architecture/web-frontend/pages-public.md).

| Prop | Type | Default |
| --- | --- | --- |
| `models` | `readonly CalculatorModel[]` | required |
| `plan` | `PlanLine` | required |

### FitBalance

The reasons to pick each app, as statements to tick.

File: [`FitBalance.tsx`](../../../apps/web/features/site/models/FitBalance.tsx). Imported by 1 file of the web app. Tested in `CompareParts.test.tsx`.

Used in: `app/compare/[slug]/page.tsx`.

Shown on: `/compare/[slug]`.

Built from: `CompanyMark`.

Described in: [pages-public.md](../../../docs/architecture/web-frontend/pages-public.md).

| Prop | Type | Default |
| --- | --- | --- |
| `sides` | `readonly [FitSide, FitSide]` | required |

### ModelTable

Every model in its plan's group, each row ruled to the length of its output price.

File: [`ModelTable.tsx`](../../../apps/web/features/site/models/ModelTable.tsx). Imported by 1 file of the web app. Tested in `ModelTable.test.tsx`.

Used in: `app/ai-models/page.tsx`.

Shown on: `/ai-models`.

Built from: `CompanyMark`, `Price`.

Described in: [pages-public.md](../../../docs/architecture/web-frontend/pages-public.md).

| Prop | Type | Default |
| --- | --- | --- |
| `groups` | `readonly ListedGroup[]` | required |

### ProviderRoster

Who takes a key, one to a line.

File: [`ProviderRoster.tsx`](../../../apps/web/features/site/models/ProviderRoster.tsx). Imported by 1 file of the web app. Tested in `apps/web/app/providers/__tests__/provider-catalog-claims.test.ts`.

Used in: `app/providers/page.tsx`.

Shown on: `/providers`.

Built from: `CompanyMark`, `CopyLine`.

Described in: [pages-public-product.md](../../../docs/architecture/web-frontend/pages-public-product.md).

| Prop | Type | Default |
| --- | --- | --- |
| `label` | `string` | required |
| `providers` | `readonly RosterProvider[]` | required |
| `group` | `string` | required |
| `open` | `string` |  |

## `apps/web/features/site/organisations`

### AuditBody

The audit page of the console.

File: [`AuditConsole.tsx`](../../../apps/web/features/site/organisations/AuditConsole.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `app/enterprise/page.tsx`.

Shown on: `/enterprise`.

Built from: `Filter`.

| Prop | Type | Default |
| --- | --- | --- |
| `exportHref` | `string` | required |

### BoundaryLanes

Three lanes that run from what each mode is down through every kind of data.

File: [`BoundaryLanes.tsx`](../../../apps/web/features/site/organisations/BoundaryLanes.tsx). Imported by 1 file of the web app. Tested in `__tests__/organisation-pages.test.ts`.

Used in: `app/security/page.tsx`.

Shown on: `/security`.

Described in: [pages-public-reading.md](../../../docs/architecture/web-frontend/pages-public-reading.md).

| Prop | Type | Default |
| --- | --- | --- |
| `lanes` | `readonly Lane[]` | required |
| `rows` | `readonly { label: string; value: string }[]` | required |
| `modes` | `ReactNode` | required |
| `data` | `ReactNode` | required |

### ClaimLedger

Every dated claim on one screen, found by word or by state, each opening on its reason.

File: [`ClaimLedger.tsx`](../../../apps/web/features/site/organisations/ClaimLedger.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `app/trust/page.tsx`.

Shown on: `/trust`.

Built from: `RelativeDate`.

Described in: [pages-public-reading.md](../../../docs/architecture/web-frontend/pages-public-reading.md).

| Prop | Type | Default |
| --- | --- | --- |
| `groups` | `readonly ClaimGroup[]` | required |

### ConnectBoard

One command per connection.

File: [`ConnectBoard.tsx`](../../../apps/web/features/site/organisations/ConnectBoard.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `app/integrations/page.tsx`.

Shown on: `/integrations`.

Built from: `AppMark`, `CompanyMark`, `CopyLine`.

Described in: [pages-public-product.md](../../../docs/architecture/web-frontend/pages-public-product.md).

| Prop | Type | Default |
| --- | --- | --- |
| `legend` | `string` | required |
| `connections` | `readonly Connection[]` | required |
| `notes` | `Readonly<Record<Connection['kind'], string>>` | required |
| `target` | `string` | required |

### ConnectorThread

A chat that has read from an app and wants to write to it.

File: [`ConnectorThread.tsx`](../../../apps/web/features/site/organisations/ConnectorThread.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `app/connectors/ConnectorsOverview.tsx`.

Shown on: `/connectors`.

Built from: `SceneQuestion`, `SceneWaitingStep`.

No props.

### Contents

The parts of a long page in one line, so a reader can go straight to the one they came for.

File: [`Contents.tsx`](../../../apps/web/features/site/organisations/Contents.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `app/trust/page.tsx`.

Shown on: `/trust`.

| Prop | Type | Default |
| --- | --- | --- |
| `sections` | `readonly { readonly label: string; readonly id: string }[]` | required |

### ControlBand

One part of the console on its own ground.

File: [`ControlBand.tsx`](../../../apps/web/features/site/organisations/ControlBand.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `app/enterprise/page.tsx`.

Shown on: `/enterprise`.

| Prop | Type | Default |
| --- | --- | --- |
| `control` | `'Identity' \| 'Policy and retention' \| 'Audit'` | required |
| `id` | `string` | required |
| `ground` | `keyof typeof GROUNDS` | required |
| `children` | `ReactNode` | required |

### ExportReader

The same two events three ways: field by field, as the raw lines of the file, and as the answer to a one-line query.

File: [`ExportReader.tsx`](../../../apps/web/features/site/organisations/ExportReader.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `app/enterprise/page.tsx`.

Shown on: `/enterprise`.

Built from: `CopyLine`.

| Prop | Type | Default |
| --- | --- | --- |
| `caption` | `string` | required |
| `lines` | `readonly string[]` | required |
| `filename` | `string` | required |
| `query` | `string` | required |
| `answer` | `readonly string[]` | required |

### ClaimRows

Three columns that line up: the name, its state, and why.

File: [`Facts.tsx`](../../../apps/web/features/site/organisations/Facts.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `app/enterprise/page.tsx`.

Shown on: `/enterprise`.

| Prop | Type | Default |
| --- | --- | --- |
| `caption` | `string` | required |
| `rows` | `readonly { label: string; value: string }[]` | required |

### Facts

Names on the left edge, what is true about each on the right.

File: [`Facts.tsx`](../../../apps/web/features/site/organisations/Facts.tsx). Imported by 6 files of the web app. No test imports it.

Used in: `app/connectors/mcp-directory/[...id]/page.tsx`, `app/contact-sales/page.tsx`, `app/enterprise/page.tsx`, `app/security/page.tsx` and 2 more.

Shown on: 6 public pages, such as `/connectors/mcp-directory/[...id]`, `/contact-sales`.

| Prop | Type | Default |
| --- | --- | --- |
| `caption` | `string` | required |
| `rows` | `readonly Fact[]` | required |
| `dense` | `boolean` | `false` |

### HeaderCheck

Asks this very page for its headers twice, from the visitor's browser, and prints what came back.

File: [`HeaderCheck.tsx`](../../../apps/web/features/site/organisations/HeaderCheck.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `app/trust/page.tsx`.

Shown on: `/trust`.

Described in: [pages-public-reading.md](../../../docs/architecture/web-frontend/pages-public-reading.md).

No props.

### MembersBody

The members page of the console.

File: [`InviteConsole.tsx`](../../../apps/web/features/site/organisations/InviteConsole.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `app/teams/page.tsx`.

Shown on: `/teams`.

Built from: the hook `useInvitations`.

No props.

### SeatStage

The heading's count and the window under it are one thing: a seat drawn is a seat held.

File: [`InviteConsole.tsx`](../../../apps/web/features/site/organisations/InviteConsole.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `app/teams/page.tsx`.

Shown on: `/teams`.

Built from: `InviteContext`, `Slate`.

| Prop | Type | Default |
| --- | --- | --- |
| `heading` | `ReactNode` | required |
| `window` | `ReactNode` | required |

### LitConsole

A window and the decisions it holds.

File: [`LitConsole.tsx`](../../../apps/web/features/site/organisations/LitConsole.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `app/enterprise/page.tsx`.

Shown on: `/enterprise`.

Built from: the hook `useSeen`.

Described in: [pages-public.md](../../../docs/architecture/web-frontend/pages-public.md).

| Prop | Type | Default |
| --- | --- | --- |
| `window` | `ReactNode` | required |
| `decisions` | `readonly Decision[]` | required |
| `label` | `string` | required |
| `children` | `ReactNode` | required |

### OfferedApps

One key per app, each with its own logo.

File: [`OfferedApps.tsx`](../../../apps/web/features/site/organisations/OfferedApps.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `app/connectors/ConnectorsOverview.tsx`.

Shown on: `/connectors`.

Built from: `AppMark`.

| Prop | Type | Default |
| --- | --- | --- |
| `names` | `readonly string[]` | required |

### PolicyBench

Puts the policy window beside what each setting means for a member, and lets it be sent on.

File: [`PolicyConsole.tsx`](../../../apps/web/features/site/organisations/PolicyConsole.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `app/enterprise/page.tsx`.

Shown on: `/enterprise`.

Built from: `PolicyContext`.

| Prop | Type | Default |
| --- | --- | --- |
| `children` | `ReactNode` | required |
| `window` | `ReactNode` | required |

### PolicyBody

The policy page of the console, with switches that switch.

File: [`PolicyConsole.tsx`](../../../apps/web/features/site/organisations/PolicyConsole.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `app/enterprise/page.tsx`.

Shown on: `/enterprise`.

Built from: `Choice`; the hook `usePolicy`.

No props.

### RelatedPage

File: [`RelatedPages.tsx`](../../../apps/web/features/site/organisations/RelatedPages.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `app/trust/page.tsx`.

Shown on: `/trust`.

Built from: `PageLink`.

| Prop | Type | Default |
| --- | --- | --- |
| `href` | `string` | required |
| `children` | `ReactNode` | required |

### RelatedPages

Where a reviewer goes next.

File: [`RelatedPages.tsx`](../../../apps/web/features/site/organisations/RelatedPages.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `app/trust/page.tsx`.

Shown on: `/trust`.

| Prop | Type | Default |
| --- | --- | --- |
| `title` | `string` | required |
| `titleId` | `string` | required |
| `children` | `ReactNode` | required |

### SalesLetter

Three questions on the left, the email they make on the right.

File: [`SalesLetter.tsx`](../../../apps/web/features/site/organisations/SalesLetter.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `app/contact-sales/page.tsx`.

Shown on: `/contact-sales`.

Built from: `Choices`.

Described in: [pages-public.md](../../../docs/architecture/web-frontend/pages-public.md).

| Prop | Type | Default |
| --- | --- | --- |
| `surfaces` | `readonly string[]` | required |
| `controls` | `readonly string[]` | required |
| `parts` | `readonly [LetterPart, LetterPart, LetterPart]` | required |

### SeatOrder

Seats of two kinds, what they come to a month, and the way to the plan with that count in it.

File: [`SeatOrder.tsx`](../../../apps/web/features/site/organisations/SeatOrder.tsx). Imported by 1 file of the web app. Tested in `SeatOrder.test.tsx`.

Used in: `app/teams/page.tsx`.

Shown on: `/teams`.

Built from: `Action`, `Digits`, `SeatCountInput`.

Described in: [pages-public.md](../../../docs/architecture/web-frontend/pages-public.md).

| Prop | Type | Default |
| --- | --- | --- |
| `caption` | `string` | required |
| `kinds` | `readonly SeatKind[]` | required |
| `min` | `number` | required |
| `max` | `number` | required |
| `plansPath` | `string` | required |
| `plansAnchor` | `string` | required |
| `children` | `ReactNode` | required |

### SecurityPart

File: [`SecurityPart.tsx`](../../../apps/web/features/site/organisations/SecurityPart.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `app/security/page.tsx`.

Shown on: `/security`.

| Prop | Type | Default |
| --- | --- | --- |
| `id` | `string` | required |
| `titleId` | `string` | required |
| `title` | `string` | required |
| `tone` | `string` |  |
| `children` | `ReactNode` | required |

### SideIndex

The contents of a long reference, held beside it, marking the part being read.

File: [`SideIndex.tsx`](../../../apps/web/features/site/organisations/SideIndex.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `app/security/page.tsx`.

Shown on: `/security`.

| Prop | Type | Default |
| --- | --- | --- |
| `sections` | `readonly { readonly label: string; readonly id: string }[]` | required |

### ConnectorsBox

File: [`TeamBoxes.tsx`](../../../apps/web/features/site/organisations/TeamBoxes.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `app/teams/page.tsx`.

Shown on: `/teams`.

Built from: `AppMark`, `Box`.

| Prop | Type | Default |
| --- | --- | --- |
| `name` | `string` | required |
| `words` | `string` | required |
| `href` | `string` |  |

### OwnKeysBox

File: [`TeamBoxes.tsx`](../../../apps/web/features/site/organisations/TeamBoxes.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `app/teams/page.tsx`.

Shown on: `/teams`.

Built from: `Box`.

| Prop | Type | Default |
| --- | --- | --- |
| `name` | `string` | required |
| `words` | `string` | required |
| `href` | `string` |  |
| `runtimes` | `readonly string[]` | required |

### PolicyBox

File: [`TeamBoxes.tsx`](../../../apps/web/features/site/organisations/TeamBoxes.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `app/teams/page.tsx`.

Shown on: `/teams`.

Built from: `Box`, `CompanyMark`.

| Prop | Type | Default |
| --- | --- | --- |
| `name` | `string` | required |
| `words` | `string` | required |
| `href` | `string` |  |
| `providers` | `readonly PolicyProvider[]` | required |

### ProjectBox

File: [`TeamBoxes.tsx`](../../../apps/web/features/site/organisations/TeamBoxes.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `app/teams/page.tsx`.

Shown on: `/teams`.

Built from: `Box`.

| Prop | Type | Default |
| --- | --- | --- |
| `name` | `string` | required |
| `words` | `string` | required |
| `href` | `string` |  |

### ResearchBox

File: [`TeamBoxes.tsx`](../../../apps/web/features/site/organisations/TeamBoxes.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `app/teams/page.tsx`.

Shown on: `/teams`.

Built from: `Box`.

| Prop | Type | Default |
| --- | --- | --- |
| `name` | `string` | required |
| `words` | `string` | required |
| `href` | `string` |  |

## `apps/web/features/site/pricing`

### PlanComparisonTable

Every plan side by side, or on a phone one picked plan read down.

File: [`PlanComparisonTable.tsx`](../../../apps/web/features/site/pricing/PlanComparisonTable.tsx). Imported by 1 file of the web app. Tested in `PlanComparisonTable.test.tsx`.

Used in: `app/pricing/page.tsx`.

Shown on: `/pricing`.

Built from: `PlanComparisonGrid`, `PlanComparisonList`.

Described in: [pages-public.md](../../../docs/architecture/web-frontend/pages-public.md).

| Prop | Type | Default |
| --- | --- | --- |
| `labelledBy` | `string` | required |
| `plans` | `ReadonlyArray<PlanComparisonPlan>` | required |
| `groups` | `ReadonlyArray<PlanComparisonGroup>` | required |
| `pickedPlanId` | `string \| null` | `null` |
| `onPick` | `(planId: string) => void` | required |

### PlanComparisonValue

File: [`PlanComparisonValue.tsx`](../../../apps/web/features/site/pricing/PlanComparisonValue.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/site/pricing/PlanComparisonTable.tsx`.

Shown on: `/pricing`.

Built from: the package `react-i18next`.

| Prop | Type | Default |
| --- | --- | --- |
| `cell` | `PlanComparisonCell` | `EXCLUDED_CELL` |

### Segmented

A few choices on one track, each a button that says whether it is pressed.

File: [`Segmented.tsx`](../../../apps/web/features/site/pricing/Segmented.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `app/pricing/page.tsx`.

Shown on: `/pricing`.

Described in: [components.md](../../../docs/architecture/web-frontend/components.md).

| Prop | Type | Default |
| --- | --- | --- |
| `label` | `string` | required |
| `segments` | `readonly Segment<Value>[]` | required |
| `value` | `Value` | required |
| `onChange` | `(value: Value) => void` | required |
| `part` | `string` |  |

## `apps/web/features/site/reading`

### BugDraft

A bug report written on the page and sent from the visitor's own mail app; nothing is kept here.

File: [`BugDraft.tsx`](../../../apps/web/features/site/reading/BugDraft.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `app/support/page.tsx`.

Shown on: `/support`.

Described in: [pages-public-reading.md](../../../docs/architecture/web-frontend/pages-public-reading.md).

| Prop | Type | Default |
| --- | --- | --- |
| `action` | `string` | required |

### DataPiece

File: [`FaqPieces.tsx`](../../../apps/web/features/site/reading/FaqPieces.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `app/faq/page.tsx`.

Shown on: `/faq`.

No props.

### MakersPiece

Small pieces of the product, one for each kind of question.

File: [`FaqPieces.tsx`](../../../apps/web/features/site/reading/FaqPieces.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `app/faq/page.tsx`.

Shown on: `/faq`.

Built from: `CompanyMark`.

| Prop | Type | Default |
| --- | --- | --- |
| `makers` | `readonly string[]` | required |

### PlansPiece

File: [`FaqPieces.tsx`](../../../apps/web/features/site/reading/FaqPieces.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `app/faq/page.tsx`.

Shown on: `/faq`.

| Prop | Type | Default |
| --- | --- | --- |
| `plans` | `readonly { readonly name: string; readonly price: string }[]` | required |

### WherePiece

File: [`FaqPieces.tsx`](../../../apps/web/features/site/reading/FaqPieces.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `app/faq/page.tsx`.

Shown on: `/faq`.

No props.

### PageIndex

Every address of the site.

File: [`PageIndex.tsx`](../../../apps/web/features/site/reading/PageIndex.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `app/sitemap-page/page.tsx`.

Shown on: `/sitemap-page`.

Described in: [pages-public-reading.md](../../../docs/architecture/web-frontend/pages-public-reading.md).

| Prop | Type | Default |
| --- | --- | --- |
| `sections` | `readonly IndexSection[]` | required |
| `children` | `ReactNode` | required |

### BasisTable

Purposes and the legal basis of each: the last line of a value is its basis.

File: [`Paper.tsx`](../../../apps/web/features/site/reading/Paper.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `app/privacy/page.tsx`.

Shown on: `/privacy`.

Built from: `Lines`.

Described in: [pages-public-reading.md](../../../docs/architecture/web-frontend/pages-public-reading.md).

| Prop | Type | Default |
| --- | --- | --- |
| `rows` | `readonly LedgerRow[]` | required |
| `caption` | `string` | required |
| `purposeHeading` | `string` | required |
| `basisHeading` | `string` | required |

### Clause

File: [`Paper.tsx`](../../../apps/web/features/site/reading/Paper.tsx). Imported by 28 files of the web app. Tested in `__tests__/Paper.test.tsx`.

Used in: `app/acceptable-use/page.tsx`, `app/accessibility/page.tsx`, `app/agent-permissions/page.tsx`, `app/cookies/page.tsx` and 24 more.

Shown on: 27 public pages, such as `/acceptable-use`, `/accessibility`.

| Prop | Type | Default |
| --- | --- | --- |
| `labelledBy` | `string` |  |

Also takes: `ComponentProps<'section'>`.

### ClauseLabel

File: [`Paper.tsx`](../../../apps/web/features/site/reading/Paper.tsx). Imported by 2 files of the web app. No test imports it.

Used in: `app/agent-permissions/page.tsx`, `shared/components/legal/ArchivedPolicyBody.tsx`.

Shown on: 31 public pages, such as `/acceptable-use`, `/accessibility`.

| Prop | Type | Default |
| --- | --- | --- |
| `children` | `ReactNode` | required |

### ClauseTitle

A leading section number hangs in the margin; it stays part of the heading's text.

File: [`Paper.tsx`](../../../apps/web/features/site/reading/Paper.tsx). Imported by 27 files of the web app. Tested in `__tests__/Paper.test.tsx`.

Used in: `app/acceptable-use/page.tsx`, `app/accessibility/page.tsx`, `app/agent-permissions/page.tsx`, `app/cookies/page.tsx` and 23 more.

Shown on: 31 public pages, such as `/acceptable-use`, `/accessibility`.

| Prop | Type | Default |
| --- | --- | --- |
| `id` | `string` |  |
| `children` | `ReactNode` | required |

### DocAction

File: [`Paper.tsx`](../../../apps/web/features/site/reading/Paper.tsx). Imported by 20 files of the web app. No test imports it.

Used in: `app/acceptable-use/page.tsx`, `app/accessibility/page.tsx`, `app/agent-permissions/page.tsx`, `app/cookies/page.tsx` and 16 more.

Shown on: 31 public pages, such as `/acceptable-use`, `/accessibility`.

Built from: `PageLink`.

| Prop | Type | Default |
| --- | --- | --- |
| `href` | `string` | required |
| `main` | `boolean` | `false` |
| `children` | `ReactNode` | required |

### DocActions

A row of ways on.

File: [`Paper.tsx`](../../../apps/web/features/site/reading/Paper.tsx). Imported by 20 files of the web app. No test imports it.

Used in: `app/acceptable-use/page.tsx`, `app/accessibility/page.tsx`, `app/agent-permissions/page.tsx`, `app/cookies/page.tsx` and 16 more.

Shown on: 31 public pages, such as `/acceptable-use`, `/accessibility`.

| Prop | Type | Default |
| --- | --- | --- |
| `label` | `string` |  |
| `children` | `ReactNode` | required |

### Inset

A passage set apart from the clause around it.

File: [`Paper.tsx`](../../../apps/web/features/site/reading/Paper.tsx). Imported by 2 files of the web app. No test imports it.

Used in: `app/dpa/page.tsx`, `app/privacy/page.tsx`.

Shown on: `/dpa`, `/privacy`.

Props: `ComponentProps<'div'>`.

### Notes

Short titled notes, one under the other.

File: [`Paper.tsx`](../../../apps/web/features/site/reading/Paper.tsx). Imported by 8 files of the web app. No test imports it.

Used in: `app/acceptable-use/page.tsx`, `app/accessibility/page.tsx`, `app/agent-permissions/page.tsx`, `app/cookies/page.tsx` and 4 more.

Shown on: 8 public pages, such as `/acceptable-use`, `/accessibility`.

Built from: `ClauseLabel`.

| Prop | Type | Default |
| --- | --- | --- |
| `items` | `readonly { meta?: string; title: string; body: ReactNode }[]` | required |

### Paper

A document to read, search and print: its contents beside a sheet of paper.

File: [`Paper.tsx`](../../../apps/web/features/site/reading/Paper.tsx). Imported by 28 files of the web app. Tested in `__tests__/Paper.test.tsx`.

Used in: `app/acceptable-use/page.tsx`, `app/accessibility/page.tsx`, `app/agent-permissions/page.tsx`, `app/cookies/page.tsx` and 24 more.

Shown on: 28 public pages, such as `/acceptable-use`, `/accessibility`.

Built from: `SitePage`.

Described in: [pages-public-reading.md](../../../docs/architecture/web-frontend/pages-public-reading.md), [pages-public.md](../../../docs/architecture/web-frontend/pages-public.md).

| Prop | Type | Default |
| --- | --- | --- |
| `children` | `ReactNode` | required |
| `contact` | `boolean` |  |

### PaperBody

The sheet and what stands beside it.

File: [`Paper.tsx`](../../../apps/web/features/site/reading/Paper.tsx). Imported by 27 files of the web app. Tested in `__tests__/Paper.test.tsx`.

Used in: `app/acceptable-use/page.tsx`, `app/accessibility/page.tsx`, `app/agent-permissions/page.tsx`, `app/cookies/page.tsx` and 23 more.

Shown on: 27 public pages, such as `/acceptable-use`, `/accessibility`.

Built from: `PaperContents`, `PaperTools`, `UnlessEmbedded`.

Described in: [pages-public-reading.md](../../../docs/architecture/web-frontend/pages-public-reading.md).

| Prop | Type | Default |
| --- | --- | --- |
| `sections` | `readonly PaperSection[]` |  |
| `intro` | `ReactNode` |  |
| `children` | `ReactNode` | required |

### PaperHead

File: [`Paper.tsx`](../../../apps/web/features/site/reading/Paper.tsx). Imported by 27 files of the web app. No test imports it.

Used in: `app/acceptable-use/page.tsx`, `app/accessibility/page.tsx`, `app/agent-permissions/page.tsx`, `app/cookies/page.tsx` and 23 more.

Shown on: 27 public pages, such as `/acceptable-use`, `/accessibility`.

Built from: `DocAction`, `DocActions`.

Described in: [pages-public-reading.md](../../../docs/architecture/web-frontend/pages-public-reading.md).

| Prop | Type | Default |
| --- | --- | --- |
| `id` | `string` | required |
| `anchor` | `string` |  |
| `eyebrow` | `ReactNode` |  |
| `title` | `string` | required |
| `lede` | `ReactNode` | required |
| `ctas` | `readonly PaperCta[]` | `[]` |
| `children` | `ReactNode` |  |

### Terms

A name and what is agreed about it, one row each.

File: [`Paper.tsx`](../../../apps/web/features/site/reading/Paper.tsx). Imported by 23 files of the web app. Tested in `__tests__/Paper.test.tsx`.

Used in: `app/acceptable-use/page.tsx`, `app/accessibility/page.tsx`, `app/agent-permissions/page.tsx`, `app/cookies/page.tsx` and 19 more.

Shown on: 22 public pages, such as `/acceptable-use`, `/accessibility`.

Described in: [pages-public-reading.md](../../../docs/architecture/web-frontend/pages-public-reading.md).

| Prop | Type | Default |
| --- | --- | --- |
| `rows` | `readonly LedgerRow[]` | required |
| `caption` | `string` |  |

### PaperContents

The contents of a long document.

File: [`PaperContents.tsx`](../../../apps/web/features/site/reading/PaperContents.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/site/reading/Paper.tsx`.

Shown on: 31 public pages, such as `/acceptable-use`, `/accessibility`.

Built from: `Label`.

| Prop | Type | Default |
| --- | --- | --- |
| `sections` | `readonly { label: string; id: string }[]` | required |
| `intro` | `ReactNode` |  |

### PaperTools

What a reader does with a document besides reading it: keep it, or send the place they are at.

File: [`PaperTools.tsx`](../../../apps/web/features/site/reading/PaperTools.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/site/reading/Paper.tsx`.

Shown on: 31 public pages, such as `/acceptable-use`, `/accessibility`.

No props.

### QuestionDesk

Every question on one page: a topic is chosen by its picture, or the words are typed.

File: [`QuestionDesk.tsx`](../../../apps/web/features/site/reading/QuestionDesk.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `app/faq/page.tsx`.

Shown on: `/faq`.

Built from: `Fold`.

Described in: [pages-public-reading.md](../../../docs/architecture/web-frontend/pages-public-reading.md).

| Prop | Type | Default |
| --- | --- | --- |
| `questions` | `readonly Question[]` | required |
| `topics` | `readonly Topic[]` | required |
| `children` | `ReactNode` | required |
| `about` | `ReactNode` | required |
| `after` | `ReactNode` | required |

### SearchDesk

One field, what it is doing, and what it found: the same desk for the help centre and the docs.

File: [`SearchDesk.tsx`](../../../apps/web/features/site/reading/SearchDesk.tsx). Imported by 2 files of the web app. No test imports it.

Used in: `features/docs/components/DocsSiteSearch.tsx`, `features/support/components/HelpSearch.tsx`.

Shown on: 5 public pages, such as `/docs`, `/docs/[...slug]`.

Built from: `PageLink`.

| Prop | Type | Default |
| --- | --- | --- |
| `id` | `string` | required |
| `statusId` | `string` | required |
| `label` | `string` | required |
| `placeholder` | `string` | required |
| `value` | `string` | required |
| `onChange` | `(value: string) => void` | required |
| `status` | `ReactNode` | required |
| `items` | `readonly FoundItem[]` | required |

### SupportPanel

The support messenger's first screen, laid open on the page: every control on it works.

File: [`SupportPanel.tsx`](../../../apps/web/features/site/reading/SupportPanel.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `app/support/page.tsx`.

Shown on: `/support`.

Built from: `AgiMark`, `MessageSupportLink`, `Window`.

Described in: [pages-public-reading.md](../../../docs/architecture/web-frontend/pages-public-reading.md).

No props.

## `apps/web/features/site/use-cases`

### UseCaseBrief

File: [`UseCaseBrief.tsx`](../../../apps/web/features/site/use-cases/UseCaseBrief.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `app/use-cases/[slug]/page.tsx`.

Shown on: `/use-cases/[slug]`.

Built from: `Ask`, `Box`, `CopyLine`, `Ctas`, `More`, `Window`.

Described in: [pages-public.md](../../../docs/architecture/web-frontend/pages-public.md).

| Prop | Type | Default |
| --- | --- | --- |
| `slug` | `string` | required |
| `ids` | `Record<'hero' \| 'facts' \| 'ledger' \| 'close', string>` | required |
| `opening` | `BriefOpening` | required |
| `title` | `string` | required |
| `lede` | `string` | required |
| `ctas` | `readonly BriefCta[]` | required |
| `start` | `BriefStart` | required |
| `window` | `ReactNode` | required |
| `facts` | `{ title: string; items: readonly { title: string; body: ReactNode }[] }` | required |
| `ledger` | `{ title: string; rows: readonly { label: ReactNode; value: ReactNode }[] }` | required |
| `close` | `{ title: string; body: string; ctas: readonly BriefCta[] }` | required |

### UseCaseRail

Four windows on one rail.

File: [`UseCaseRail.tsx`](../../../apps/web/features/site/use-cases/UseCaseRail.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/site/use-cases/UseCases.tsx`.

Shown on: `/use-cases`.

Described in: [pages-public.md](../../../docs/architecture/web-frontend/pages-public.md).

| Prop | Type | Default |
| --- | --- | --- |
| `panels` | `readonly RailPanel[]` | required |
| `label` | `string` | required |

### UseCases

File: [`UseCases.tsx`](../../../apps/web/features/site/use-cases/UseCases.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `app/use-cases/page.tsx`.

Shown on: `/use-cases`.

Built from: `Action`, `More`, `UseCaseRail`.

Described in: [pages-public.md](../../../docs/architecture/web-frontend/pages-public.md).

| Prop | Type | Default |
| --- | --- | --- |
| `ids` | `Record<'hero' \| 'index' \| 'cost', string>` | required |
| `title` | `string` | required |
| `lead` | `string` | required |
| `actions` | `readonly { href: string; label: string }[]` | required |
| `index` | `{ title: string; body: string; label: string; panels: readonly RailPanel[] }` | required |
| `facts` | `readonly { name: string; body: string }[]` | required |
| `cost` | `{ title: string; body: string; action: { href: string; label: string } }` | required |
