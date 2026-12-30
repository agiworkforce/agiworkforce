<!-- GENERATED FILE, do not edit.
     Source: apps/web/app/
     Render: pnpm generate:web-frontend-docs
     Verify: pnpm check:web-frontend-docs -->

# Components beside a page

Parts that stand in the folder of the page they were made for, under `apps/web/app`, and the providers around the pages. Pages, layouts and loading, error and not-found screens are in the lists of pages. How to read an entry, and the other lists, are in [components.md](components.md).

## `apps/web/app`

### AccountPageProviders

For a page outside the product that names the signed-in account, shows something of it or acts for it: the inactivity limit holds there as well, and a log out that failed is tried again.

File: [`AccountPageProviders.tsx`](../../../apps/web/app/AccountPageProviders.tsx). The default export. Imported by 17 files of the web app. Tested in `AccountPageProviders.test.tsx`.

Used in: `app/appeal/layout.tsx`, `app/auth/chrome-extension/layout.tsx`, `app/auth/desktop/page.tsx`, `app/auth/device/layout.tsx` and 13 more.

Shown on: 19 pages (9 account, 2 chat, 8 public).

Built from: `AccountCoverScript`, `QueryProvider`, `SessionTimeoutGuard`.

Described in: [overview.md](../../../docs/architecture/web-frontend/overview.md).

| Prop | Type | Default |
| --- | --- | --- |
| `children` | `ReactNode` | required |

### AppRuntimeMounts

File: [`AppRuntimeMounts.tsx`](../../../apps/web/app/AppRuntimeMounts.tsx). The default export. Imported by 1 file of the web app. Tested in `Providers.test.tsx`, `__tests__/public-root-bundle-boundary.test.ts`.

Used in: `app/ProductRuntimeProviders.tsx`.

Shown on: 96 pages (65 account, 26 chat, 5 public).

Built from: `AppearancePreferences`, `CloudSettingsSync`, `CommandPaletteProvider`, `ConnectorOutcomeAnnouncer`, `DesktopHostMount`, `OfflineIndicator`, `PendingCheckoutConfirmation`, `ProductNotices` and 3 more; the hook `useAccountReadRetry`.

Described in: [overview.md](../../../docs/architecture/web-frontend/overview.md).

No props.

### BrowserIdentityBoundary

The server half of the identity boundary.

File: [`BrowserIdentityBoundary.tsx`](../../../apps/web/app/BrowserIdentityBoundary.tsx). Imported by 1 file of the web app. Tested in `BrowserIdentityBoundary.test.tsx`.

Used in: `app/layout.tsx`.

Shown on: every page.

Built from: `BrowserIdentityBoundaryClient`.

| Prop | Type | Default |
| --- | --- | --- |
| `children` | `React.ReactNode` | required |

### BrowserIdentityBoundaryClient

File: [`BrowserIdentityBoundaryClient.tsx`](../../../apps/web/app/BrowserIdentityBoundaryClient.tsx). Imported by 1 file of the web app. Tested in `BrowserIdentityBoundary.test.tsx`.

Used in: `app/BrowserIdentityBoundary.tsx`.

Shown on: every page.

Built from: `BrowserIdentityProvider`; the package `next/navigation`.

| Prop | Type | Default |
| --- | --- | --- |
| `children` | `React.ReactNode` | required |
| `nonce` | `string` | required |

### ProductRuntimeProviders

File: [`ProductRuntimeProviders.tsx`](../../../apps/web/app/ProductRuntimeProviders.tsx). The default export. Imported by 17 files of the web app. Tested in `Providers.test.tsx`, `__tests__/ProtectedTermsLayouts.test.tsx`, `__tests__/layout.telemetry-consent.test.tsx`, `__tests__/public-root-bundle-boundary.test.ts`.

Used in: `app/admin/layout.tsx`, `app/apps/layout.tsx`, `app/billing/layout.tsx`, `app/chat/layout.tsx` and 13 more.

Shown on: 96 pages (65 account, 26 chat, 5 public).

Built from: `AccountCoverScript`, `AccountStandingGate`, `AppRuntimeMounts`, `CapabilityProvider`, `LogoutConfirmation`, `QueryProvider`, `SettingsModalProvider`; the hook `useBillingStore`.

Described in: [overview.md](../../../docs/architecture/web-frontend/overview.md).

| Prop | Type | Default |
| --- | --- | --- |
| `children` | `ReactNode` | required |

### Providers

File: [`Providers.tsx`](../../../apps/web/app/Providers.tsx). The default export. Imported by 1 file of the web app. Tested in `Providers.test.tsx`.

Used in: `app/layout.tsx`.

Shown on: every page.

Built from: `AppToaster`, `ScriptNonceProvider`, `ThemeProvider`, `WaitlistModalProvider`; the package `react-i18next`.

Described in: [components.md](../../../docs/architecture/web-frontend/components.md), [overview.md](../../../docs/architecture/web-frontend/overview.md).

| Prop | Type | Default |
| --- | --- | --- |
| `children` | `React.ReactNode` | required |
| `nonce` | `string` |  |

## `apps/web/app/accessibility`

### ScanScope

File: [`ScanScope.tsx`](../../../apps/web/app/accessibility/ScanScope.tsx). Imported by 1 file of the web app. Tested in `ScanScope.test.tsx`.

Used in: `app/accessibility/page.tsx`.

Shown on: `/accessibility`.

No props.

## `apps/web/app/admin/staff`

### StaffRoleShell

The page a role lands on: the panels its role holds the capabilities for, read from `staff-role-panels` so the page cannot offer what the server would refuse.

File: [`StaffRoleShell.tsx`](../../../apps/web/app/admin/staff/StaffRoleShell.tsx). The default export. Imported by 1 file of the web app. Tested in `__tests__/StaffPages.test.tsx`, `__tests__/StaffRolePanels.test.tsx`.

Used in: `app/admin/staff/[role]/page.tsx`.

Shown on: `/admin/staff/[role]`.

Built from: `PageTitle`.

| Prop | Type | Default |
| --- | --- | --- |
| `role` | `StaffRole` | required |

## `apps/web/app/auth/desktop`

### DesktopSignInHandoff

File: [`DesktopSignInHandoff.tsx`](../../../apps/web/app/auth/desktop/DesktopSignInHandoff.tsx). Imported by 1 file of the web app. Tested in `__tests__/DesktopSignInHandoff.test.tsx`.

Used in: `app/auth/desktop/page.tsx`.

Shown on: `/auth/desktop`.

Built from: `AuthStepFrame`, `Spinner`; the hook `useSession`.

| Prop | Type | Default |
| --- | --- | --- |
| `challenge` | `string \| null` | required |

## `apps/web/app/auth/desktop/complete`

### DesktopSignInComplete

File: [`DesktopSignInComplete.tsx`](../../../apps/web/app/auth/desktop/complete/DesktopSignInComplete.tsx). Imported by 1 file of the web app. Tested in `DesktopSignInComplete.test.tsx`.

Used in: `app/auth/desktop/complete/page.tsx`.

Shown on: `/auth/desktop/complete`.

Built from: `AuthStepFrame`, `DesktopBrowserSignIn`, `Spinner`; the hook `useIdentityTicketSignIn`.

| Prop | Type | Default |
| --- | --- | --- |
| `completeUrl` | `string` | required |
| `loginUrl` | `string` | required |

## `apps/web/app/beta`

### BetaApplicationForm

File: [`BetaApplicationForm.tsx`](../../../apps/web/app/beta/BetaApplicationForm.tsx). Imported by 1 file of the web app. Tested in `BetaApplicationForm.test.tsx`.

Used in: `app/beta/page.tsx`.

Shown on: `/beta`.

Built from: `SuccessState`.

Described in: [pages-public.md](../../../docs/architecture/web-frontend/pages-public.md).

No props.

## `apps/web/app/billing`

### UpgradeMark

The brand mark with the landing's ribbon material circulating around its loop.

File: [`UpgradeMark.tsx`](../../../apps/web/app/billing/UpgradeMark.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `app/billing/UpgradeWelcome.tsx`.

Shown on: `/billing`.

Built from: `AgiMark`; the hook `useReducedMotionFlag`.

| Prop | Type | Default |
| --- | --- | --- |
| `markRef` | `RefObject<HTMLButtonElement \| null>` | required |
| `layInAt` | `number \| null` | required |

### UpgradeWelcome

File: [`UpgradeWelcome.tsx`](../../../apps/web/app/billing/UpgradeWelcome.tsx). Imported by 1 file of the web app. Tested in `UpgradeWelcome.test.tsx`.

Used in: `app/billing/page.tsx`.

Shown on: `/billing`.

Built from: `AgiMark`, `MessageSupportLink`, `Spinner`, `UpgradeMark`; the hooks `useBillingStore`, `useConfettiBurst`, `useReducedMotionFlag`.

Described in: [pages-account-settings.md](../../../docs/architecture/web-frontend/pages-account-settings.md).

| Prop | Type | Default |
| --- | --- | --- |
| `checkoutState` | `'paid' \| 'confirmed' \| 'processing'` | required |
| `expectedPlan` | `SelfServePaidPlanTier` | required |
| `sessionId` | `string` | required |

## `apps/web/app/billing/invoices`

### InvoiceList

File: [`InvoiceList.tsx`](../../../apps/web/app/billing/invoices/InvoiceList.tsx). Imported by 1 file of the web app. Tested in `apps/web/app/billing/__tests__/InvoicesPage.test.tsx`.

Used in: `app/billing/invoices/page.tsx`.

Shown on: `/billing/invoices`.

Built from: `Spinner`.

No props.

## `apps/web/app/chat/from-share/[token]`

### ContinueSharedSession

File: [`ContinueSharedSession.tsx`](../../../apps/web/app/chat/from-share/[token]/ContinueSharedSession.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `app/chat/from-share/[token]/page.tsx`.

Shown on: `/chat/from-share/[token]`.

Built from: `Button`, `Spinner`; the package `next/navigation`.

No props.

## `apps/web/app/chat/live-artifacts`

### LiveArtifactControls

File: [`LiveArtifactControls.tsx`](../../../apps/web/app/chat/live-artifacts/LiveArtifactControls.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/chat/components/artifacts/ArtifactPreview.tsx`.

Shown on: 27 pages (25 chat, 2 public).

Built from: `ArtifactConnectorConsent`, `Button`, `DropdownMenu`, `DropdownMenuContent`, `DropdownMenuItem`, `DropdownMenuTrigger`; the hook `useConfirmAction`.

| Prop | Type | Default |
| --- | --- | --- |
| `live` | `LiveArtifactRuntime` | required |

### LiveArtifactsView

File: [`LiveArtifactsView.tsx`](../../../apps/web/app/chat/live-artifacts/LiveArtifactsView.tsx). Imported by 1 file of the web app. Tested in `__tests__/LiveArtifactsView.test.tsx`.

Used in: `app/chat/live-artifacts/page.tsx`.

Shown on: `/chat/live-artifacts`.

Built from: `Button`, `LiveArtifactCard`, `PageHeader`, `Spinner`; the hook `useSession`; the package `next/navigation`.

No props.

## `apps/web/app/cli`

### CliInstallCommand

File: [`CliInstallCommand.tsx`](../../../apps/web/app/cli/CliInstallCommand.tsx). Imported by 1 file of the web app. Tested in `CliInstallCommand.test.tsx`.

Used in: `app/cli/page.tsx`.

Shown on: `/cli`.

Built from: `CopyLine`, `Spinner`; the hook `useCliRelease`.

No props.

### CliReleaseProvider

File: [`CliInstallCommand.tsx`](../../../apps/web/app/cli/CliInstallCommand.tsx). Imported by 1 file of the web app. Tested in `CliInstallCommand.test.tsx`.

Used in: `app/cli/page.tsx`.

Shown on: `/cli`.

Built from: `CliReleaseContext`.

| Prop | Type | Default |
| --- | --- | --- |
| `children` | `ReactNode` | required |

### CliReleaseStatus

File: [`CliInstallCommand.tsx`](../../../apps/web/app/cli/CliInstallCommand.tsx). Imported by 1 file of the web app. Tested in `CliInstallCommand.test.tsx`.

Used in: `app/cli/page.tsx`.

Shown on: `/cli`.

Built from: the hook `useCliRelease`.

No props.

## `apps/web/app/connectors`

### ConnectorsOverview

File: [`ConnectorsOverview.tsx`](../../../apps/web/app/connectors/ConnectorsOverview.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `app/connectors/page.tsx`.

Shown on: `/connectors`.

Built from: `ApprovalScenePreview`, `ConnectorThread`, `OfferedApps`, `SitePage`, `Slate`, `Window`.

Described in: [pages-public-product.md](../../../docs/architecture/web-frontend/pages-public-product.md).

| Prop | Type | Default |
| --- | --- | --- |
| `heading` | `string` | required |
| `names` | `readonly string[]` | required |
| `actions` | `ReactNode` | required |
| `children` | `ReactNode` | required |

## `apps/web/app/connectors/mcp-directory`

### DirectoryCardIcon

File: [`DirectoryCardIcon.tsx`](../../../apps/web/app/connectors/mcp-directory/DirectoryCardIcon.tsx). Imported by 2 files of the web app. Tested in `__tests__/DirectoryCardIcon.test.tsx`.

Used in: `app/connectors/mcp-directory/DirectoryRecordCard.tsx`, `app/connectors/mcp-directory/[...id]/page.tsx`.

Shown on: `/connectors/mcp-directory`, `/connectors/mcp-directory/[...id]`.

Built from: `DirectoryMonogram`.

| Prop | Type | Default |
| --- | --- | --- |
| `src` | `string` | required |
| `monogram` | `string` | required |

### DirectoryMonogram

File: [`DirectoryCardIcon.tsx`](../../../apps/web/app/connectors/mcp-directory/DirectoryCardIcon.tsx). Imported by 2 files of the web app. No test imports it.

Used in: `app/connectors/mcp-directory/DirectoryRecordCard.tsx`, `app/connectors/mcp-directory/[...id]/page.tsx`.

Shown on: `/connectors/mcp-directory`, `/connectors/mcp-directory/[...id]`.

| Prop | Type | Default |
| --- | --- | --- |
| `children` | `string` | required |

### DirectoryRecordCard

File: [`DirectoryRecordCard.tsx`](../../../apps/web/app/connectors/mcp-directory/DirectoryRecordCard.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `app/connectors/mcp-directory/page.tsx`.

Shown on: `/connectors/mcp-directory`.

Built from: `DirectoryCardIcon`, `DirectoryMonogram`.

| Prop | Type | Default |
| --- | --- | --- |
| `record` | `DirectoryRecord` | required |

## `apps/web/app/cookies`

### CookiePreferencesButton

File: [`CookiePreferencesButton.tsx`](../../../apps/web/app/cookies/CookiePreferencesButton.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `app/cookies/page.tsx`.

Shown on: `/cookies`.

Built from: `CookiePreferencesTrigger`.

No props.

## `apps/web/app/copyright/report`

### CopyrightNoticeForm

File: [`CopyrightNoticeForm.tsx`](../../../apps/web/app/copyright/report/CopyrightNoticeForm.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `app/copyright/report/page.tsx`.

Shown on: `/copyright/report`.

Described in: [pages-public-reading.md](../../../docs/architecture/web-frontend/pages-public-reading.md).

| Prop | Type | Default |
| --- | --- | --- |
| `reportedUrl` | `string` | required |
| `initialType` | `NoticeType` | required |

### ReportContentLink

File: [`ReportContentLink.tsx`](../../../apps/web/app/copyright/report/ReportContentLink.tsx). Imported by 2 files of the web app. Tested in `__tests__/ReportEntryPoints.test.tsx`.

Used in: `app/share/[token]/page.tsx`, `app/shared-artifact/[token]/page.tsx`.

Shown on: `/share/[token]`, `/shared-artifact/[token]`.

| Prop | Type | Default |
| --- | --- | --- |
| `publicPath` | `string` | required |
| `className` | `string` |  |

## `apps/web/app/dev/agi-code-prompts`

### PromptsHarness

File: [`PromptsHarness.tsx`](../../../apps/web/app/dev/agi-code-prompts/PromptsHarness.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `app/dev/agi-code-prompts/page.tsx`.

Shown on: `/dev/agi-code-prompts`.

Built from: `CloudApprovalCard`, `LocalApprovalCard`, `LocalQuestionCard`.

| Prop | Type | Default |
| --- | --- | --- |
| `view` | `PromptView` | required |

## `apps/web/app/dev/renderer-probe`

### RendererProbe

File: [`RendererProbe.tsx`](../../../apps/web/app/dev/renderer-probe/RendererProbe.tsx). The default export. Imported by 1 file of the web app. No test imports it.

Used in: `app/dev/renderer-probe/page.tsx`.

Shown on: `/dev/renderer-probe`.

Built from: `RendererProbeCase`; the package `next/navigation`.

No props.

## `apps/web/app/download`

### DesktopDownloadAvailability

File: [`DesktopDownloadAvailability.tsx`](../../../apps/web/app/download/DesktopDownloadAvailability.tsx). Imported by 1 file of the web app. Tested in `__tests__/DesktopDownloadSurface.test.tsx`, `__tests__/DownloadReleaseChannel.test.tsx`.

Used in: `app/desktop/page.tsx`.

Shown on: `/desktop`.

Built from: `Alternatives`, `DownloadButton`; the hook `useDesktopRelease`.

Described in: [pages-public-product.md](../../../docs/architecture/web-frontend/pages-public-product.md).

| Prop | Type | Default |
| --- | --- | --- |
| `children` | `ReactNode` |  |

### DownloadSurfaces

File: [`DownloadSurfaces.tsx`](../../../apps/web/app/download/DownloadSurfaces.tsx). Imported by 1 file of the web app. Tested in `__tests__/DownloadPage.test.tsx`.

Used in: `app/download/page.tsx`.

Shown on: `/download`.

Built from: `AppBoard`, `CliArchives`, `MacHero`, `PublicWaitlistForm`, `RetryButton`, `WebHero`; the hooks `useCliRelease`, `useDesktopRelease`.

Described in: [pages-public.md](../../../docs/architecture/web-frontend/pages-public.md).

| Prop | Type | Default |
| --- | --- | --- |
| `windows` | `Record<SurfaceId, ReactNode>` | required |

### ScrollToHashTarget

File: [`ScrollToHashTarget.tsx`](../../../apps/web/app/download/ScrollToHashTarget.tsx). Imported by 1 file of the web app. Tested in `__tests__/ScrollToHashTarget.test.tsx`.

Used in: `app/download/page.tsx`.

Shown on: `/download`.

No props.

## `apps/web/app/gallery`

### GalleryClient

File: [`GalleryClient.tsx`](../../../apps/web/app/gallery/GalleryClient.tsx). Imported by 1 file of the web app. Tested in `GalleryClient.test.tsx`.

Used in: `app/gallery/page.tsx`.

Shown on: `/gallery`.

Built from: `ArtifactCard`, `ArtifactDrawer`, `CategoryPicker`, `CreationWizard`, `DropdownMenu`, `DropdownMenuContent`, `DropdownMenuLabel`, `DropdownMenuRadioGroup` and 9 more; the hooks `useArtifactIndex`, `useArtifactsStore`, `useSession`, `useSharedWithYou`; the package `next/navigation`.

Described in: [pages-public-product.md](../../../docs/architecture/web-frontend/pages-public-product.md).

| Prop | Type | Default |
| --- | --- | --- |
| `chrome` | `'marketing' \| 'app'` | `'marketing'` |

## `apps/web/app/gallery/[templateId]`

### TemplatePreview

File: [`TemplatePreview.tsx`](../../../apps/web/app/gallery/[templateId]/TemplatePreview.tsx). Imported by 1 file of the web app. Tested in `TemplatePreview.test.tsx`.

Used in: `app/gallery/[templateId]/page.tsx`.

Shown on: `/gallery/[templateId]`.

Built from: `ArtifactPreview`.

| Prop | Type | Default |
| --- | --- | --- |
| `template` | `InspirationCard` | required |

## `apps/web/app/github/installed`

### ForgetReturnedCode

File: [`ForgetReturnedCode.tsx`](../../../apps/web/app/github/installed/ForgetReturnedCode.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `app/github/installed/page.tsx`.

Shown on: `/github/installed`.

No props.

## `apps/web/app/help`

### HelpArticleUnavailableOnPhone

File: [`HelpUnavailableOnPhone.tsx`](../../../apps/web/app/help/HelpUnavailableOnPhone.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `app/help/[slug]/page.tsx`.

Shown on: `/help/[slug]`.

Built from: `PageLink`.

No props.

## `apps/web/app/legal/open-source`

### OpenSourceNotices

File: [`OpenSourceNotices.tsx`](../../../apps/web/app/legal/open-source/OpenSourceNotices.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `app/legal/open-source/page.tsx`.

Shown on: `/legal/open-source`.

Built from: `Clause`, `ClauseTitle`, `NoticeDetails`, `PackageRow`.

| Prop | Type | Default |
| --- | --- | --- |
| `summary` | `NoticesSummary` | required |
| `url` | `string` | required |

## `apps/web/app/login`

### AuthEntryScreen

File: [`AuthEntryScreen.tsx`](../../../apps/web/app/login/AuthEntryScreen.tsx). Imported by 2 files of the web app. Tested in `apps/web/app/__tests__/SignedOutNoticePages.test.tsx`.

Used in: `app/login/page.tsx`, `app/signup/page.tsx`.

Shown on: `/login`, `/signup`.

Built from: `AuthFlow`, `AuthLayout`, `DesktopBrowserSignIn`, `OtherDevicesNotice`, `SessionEndedNotice`, `SignedOutNotice`.

Described in: [information-architecture.md](../../../docs/architecture/web-frontend/information-architecture.md), [pages-account.md](../../../docs/architecture/web-frontend/pages-account.md).

| Prop | Type | Default |
| --- | --- | --- |
| `params` | `AuthEntryParams` | required |

## `apps/web/app/login/complete`

### StaleSessionRecovery

A browser session the server rejects makes /login and /login/complete hand off to each other forever.

File: [`StaleSessionRecovery.tsx`](../../../apps/web/app/login/complete/StaleSessionRecovery.tsx). Imported by 1 file of the web app. Tested in `StaleSessionRecovery.test.tsx`, `StaleSessionRecovery.unsent-work.test.tsx`.

Used in: `app/login/complete/page.tsx`.

Shown on: `/login/complete`.

Built from: `AuthProgress`, `AuthStepFrame`; the hook `useSignOut`.

| Prop | Type | Default |
| --- | --- | --- |
| `loginUrl` | `string` | required |
| `alreadyRetried` | `boolean` | required |

### TermsReviewSignOut

File: [`TermsReviewSignOut.tsx`](../../../apps/web/app/login/complete/TermsReviewSignOut.tsx). Imported by 3 files of the web app. Tested in `TermsReviewSignOut.lost-request.test.tsx`, `TermsReviewSignOut.test.tsx`.

Used in: `app/login/complete/page.tsx`, `app/signup/complete/page.tsx`, `features/auth/AccountAccessNotice.tsx`.

Shown on: 98 pages (67 account, 26 chat, 5 public).

Built from: `LogoutConfirmation`; the hooks `useAuthStore`, `useEmbeddedSignInPath`.

Described in: [pages-account.md](../../../docs/architecture/web-frontend/pages-account.md).

No props.

## `apps/web/app/offline`

### OfflineCaptivePortalHint

File: [`OfflineStatus.tsx`](../../../apps/web/app/offline/OfflineStatus.tsx). Imported by 1 file of the web app. Tested in `OfflineStatus.test.tsx`.

Used in: `app/offline/page.tsx`.

Shown on: `/offline`.

Built from: the hook `useOnlineStatus`.

No props.

### OfflineHeading

File: [`OfflineStatus.tsx`](../../../apps/web/app/offline/OfflineStatus.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `app/offline/page.tsx`.

Shown on: `/offline`.

Built from: the hook `useOnlineStatus`.

No props.

### OfflineLine

The line between this computer and AGI, whole or broken as the browser reports it.

File: [`OfflineStatus.tsx`](../../../apps/web/app/offline/OfflineStatus.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `app/offline/page.tsx`.

Shown on: `/offline`.

Built from: `Ends`; the hook `useOnlineStatus`.

No props.

### OfflineStatus

File: [`OfflineStatus.tsx`](../../../apps/web/app/offline/OfflineStatus.tsx). Imported by 1 file of the web app. Tested in `OfflineStatus.test.tsx`.

Used in: `app/offline/page.tsx`.

Shown on: `/offline`.

Built from: the hook `useOnlineStatus`.

No props.

### OfflineSummary

File: [`OfflineStatus.tsx`](../../../apps/web/app/offline/OfflineStatus.tsx). Imported by 1 file of the web app. Tested in `OfflineStatus.test.tsx`.

Used in: `app/offline/page.tsx`.

Shown on: `/offline`.

Built from: the hook `useOnlineStatus`.

No props.

## `apps/web/app/pair`

### PairBody

File: [`PairBody.tsx`](../../../apps/web/app/pair/PairBody.tsx). Imported by 2 files of the web app. Tested in `__tests__/PairBody.test.tsx`.

Used in: `app/pair/[code]/page.tsx`, `app/pair/page.tsx`.

Shown on: `/pair`, `/pair/[code]`.

Built from: `Action`, `LinkedCard`.

No props.

## `apps/web/app/partners`

### PartnerApplicationForm

File: [`PartnerApplicationForm.tsx`](../../../apps/web/app/partners/PartnerApplicationForm.tsx). Imported by 1 file of the web app. Tested in `PartnerApplicationForm.test.tsx`.

Used in: `app/partners/page.tsx`.

Shown on: `/partners`.

Described in: [pages-public.md](../../../docs/architecture/web-frontend/pages-public.md).

No props.

## `apps/web/app/plugins`

### PluginsCta

File: [`PluginsCta.tsx`](../../../apps/web/app/plugins/PluginsCta.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `app/plugins/page.tsx`.

Shown on: `/plugins`.

Built from: `Action`; the hook `useCurrentUser`.

No props.

## `apps/web/app/plugins/[id]`

### ConnectorChecklist

A connector the plugin needs is offered a Connect link once that connector is released, and shown as coming soon until then, so a plugin whose connectors are partly open says which.

File: [`ConnectorChecklist.tsx`](../../../apps/web/app/plugins/[id]/ConnectorChecklist.tsx). Imported by 1 file of the web app. Tested in `ConnectorChecklist.test.tsx`.

Used in: `app/plugins/[id]/page.tsx`.

Shown on: `/plugins/[id]`.

Built from: `LiveConnectorChecklist`, `LockedConnectorList`.

| Prop | Type | Default |
| --- | --- | --- |
| `connectorIds` | `string[]` | required |
| `releaseState` | `ConnectorReleaseState` | `CONNECTOR_RELEASE_STATE` |

## `apps/web/app/privacy/requests`

### ConsentCentre

File: [`ConsentCentre.tsx`](../../../apps/web/app/privacy/requests/ConsentCentre.tsx). Imported by 1 file of the web app. Tested in `ConsentCentre.marketing-email.test.tsx`.

Used in: `app/privacy/requests/page.tsx`.

Shown on: `/privacy/requests`.

Built from: `Terms`.

Described in: [pages-public-reading.md](../../../docs/architecture/web-frontend/pages-public-reading.md).

| Prop | Type | Default |
| --- | --- | --- |
| `optedOutBySignal` | `boolean` | required |

### RightsRequestForm

File: [`RightsRequestForm.tsx`](../../../apps/web/app/privacy/requests/RightsRequestForm.tsx). Imported by 1 file of the web app. Tested in `RightsRequestForm.test.tsx`.

Used in: `app/privacy/requests/RightsRequestsPortal.tsx`.

Shown on: `/privacy/requests`.

Described in: [pages-public-reading.md](../../../docs/architecture/web-frontend/pages-public-reading.md).

| Prop | Type | Default |
| --- | --- | --- |
| `onSubmitted` | `() => void` |  |

### RightsRequestsPortal

File: [`RightsRequestsPortal.tsx`](../../../apps/web/app/privacy/requests/RightsRequestsPortal.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `app/privacy/requests/page.tsx`.

Shown on: `/privacy/requests`.

Built from: `RightsRequestForm`, `YourRightsRequests`.

No props.

### YourRightsRequests

File: [`YourRightsRequests.tsx`](../../../apps/web/app/privacy/requests/YourRightsRequests.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `app/privacy/requests/RightsRequestsPortal.tsx`.

Shown on: `/privacy/requests`.

Built from: `Spinner`.

| Prop | Type | Default |
| --- | --- | --- |
| `refreshKey` | `number` | required |

## `apps/web/app/refund-policy`

### RefundRequestForm

File: [`RefundRequestForm.tsx`](../../../apps/web/app/refund-policy/RefundRequestForm.tsx). Imported by 1 file of the web app. Tested in `RefundRequestForm.test.tsx`.

Used in: `app/refund-policy/page.tsx`.

Shown on: `/refund-policy`.

Built from: `AccountRefundRequestForm`, `RefundRequestLoading`, `RefundRequestSignIn`; the hook `useSession`.

Described in: [pages-public-reading.md](../../../docs/architecture/web-frontend/pages-public-reading.md).

No props.

## `apps/web/app/release-notes`

### EmbeddedVariant

File: [`EmbeddedVariant.tsx`](../../../apps/web/app/release-notes/EmbeddedVariant.tsx). Imported by 2 files of the web app. No test imports it.

Used in: `app/release-notes/ReleaseNotesPage.tsx`, `app/release-notes/[slug]/page.tsx`.

Shown on: `/release-notes`, `/release-notes/[slug]`.

Built from: the hook `useEmbeddedPage`.

| Prop | Type | Default |
| --- | --- | --- |
| `standard` | `ReactNode` | required |
| `embedded` | `ReactNode` | required |

### ReleaseNotesPage

File: [`ReleaseNotesPage.tsx`](../../../apps/web/app/release-notes/ReleaseNotesPage.tsx). Imported by 1 file of the web app. Tested in `__tests__/ReleaseNotesPage.embedded.test.tsx`, `__tests__/ReleaseNotesPage.forthcoming-empty.test.tsx`, `__tests__/ReleaseNotesPage.touch-targets.test.tsx`.

Used in: `app/release-notes/page.tsx`.

Shown on: `/release-notes`.

Built from: `EmbeddedVariant`, `Facts`, `LogOf`, `PageAnchor`, `PageLink`, `RelativeDate`, `SitePage`.

Described in: [pages-public-reading.md](../../../docs/architecture/web-frontend/pages-public-reading.md).

| Prop | Type | Default |
| --- | --- | --- |
| `titleId` | `string` | required |

## `apps/web/app/session-expired`

### SessionExpiredActions

File: [`SessionExpiredActions.tsx`](../../../apps/web/app/session-expired/SessionExpiredActions.tsx). Imported by 1 file of the web app. Tested in `__tests__/SafeReturnPath.test.tsx`.

Used in: `app/session-expired/SessionRecovery.tsx`.

Shown on: `/session-expired`.

Built from: `Action`.

| Prop | Type | Default |
| --- | --- | --- |
| `returnPath` | `string \| null` | required |

### SessionRecovery

The token cookie goes stale on pages without the identity client, and only a full document load lets the proxy refresh it, so one such load is tried first.

File: [`SessionRecovery.tsx`](../../../apps/web/app/session-expired/SessionRecovery.tsx). Imported by 1 file of the web app. Tested in `__tests__/SessionRecovery.test.tsx`.

Used in: `app/session-expired/page.tsx`.

Shown on: `/session-expired`.

Built from: `SessionExpiredMessage`, `Spinner`.

| Prop | Type | Default |
| --- | --- | --- |
| `returnPath` | `string \| null` | required |

## `apps/web/app/settings`

### SettingsRuntimeProviders

File: [`SettingsRuntimeProviders.tsx`](../../../apps/web/app/settings/SettingsRuntimeProviders.tsx). Imported by 1 file of the web app. Tested in `apps/web/shared/components/layout/__tests__/EmbeddedAccountView.test.tsx`.

Used in: `app/settings/layout.tsx`.

Shown on: 23 account pages, such as `/settings`, `/settings/[section]`.

Built from: `EmbeddedAccountRuntimeProviders`, `ProductRuntimeProviders`; the hook `useEmbeddedAccountPage`.

| Prop | Type | Default |
| --- | --- | --- |
| `children` | `ReactNode` | required |

## `apps/web/app/shared-artifact/[token]`

### ArtifactConnectorConsent

File: [`ArtifactConnectorConsent.tsx`](../../../apps/web/app/shared-artifact/[token]/ArtifactConnectorConsent.tsx). Imported by 2 files of the web app. No test imports it.

Used in: `app/chat/live-artifacts/LiveArtifactControls.tsx`, `app/shared-artifact/[token]/PublishedArtifactView.tsx`.

Shown on: 28 pages (26 chat, 2 public).

Built from: `Button`, `Checkbox`, `Spinner`; the hook `useTranslation`.

| Prop | Type | Default |
| --- | --- | --- |
| `request` | `ArtifactConsentRequest` | required |
| `appNames` | `string` | required |
| `onAnswer` | `(answer: ArtifactConsentAnswer) => void` | required |

### InviteOnlyArtifact

File: [`InviteOnlyArtifact.tsx`](../../../apps/web/app/shared-artifact/[token]/InviteOnlyArtifact.tsx). Imported by 1 file of the web app. Tested in `page.test.tsx`.

Used in: `app/shared-artifact/[token]/page.tsx`.

Shown on: `/shared-artifact/[token]`.

| Prop | Type | Default |
| --- | --- | --- |
| `token` | `string` | required |
| `signedIn` | `boolean` | required |

### PublishedArtifactView

Untrusted content: the kind branch is the security boundary (publishedArtifactRender.ts).

File: [`PublishedArtifactView.tsx`](../../../apps/web/app/shared-artifact/[token]/PublishedArtifactView.tsx). Imported by 1 file of the web app. Tested in `PublishedArtifactView.images.test.tsx`, `PublishedArtifactView.test.tsx`.

Used in: `app/shared-artifact/[token]/page.tsx`.

Shown on: `/shared-artifact/[token]`.

Built from: `ArtifactConnectorConsent`, `Button`, `MarkdownContent`, `SandboxedIframe`; the hooks `usePublishedArtifactRuntime`, `useSession`, `useSessionSnapshot`, `useTranslation`; the package `next/navigation`.

| Prop | Type | Default |
| --- | --- | --- |
| `title` | `string` | required |
| `kind` | `PublishedArtifactKind` | required |
| `language` | `string \| null` | required |
| `content` | `string` | required |
| `publishedAt` | `string` | required |
| `audience` | `'public' \| 'organization' \| 'invited'` | `'public'` |
| `token` | `string` |  |
| `aiEnabled` | `boolean` | `false` |

### UnavailableArtifact

File: [`UnavailableArtifact.tsx`](../../../apps/web/app/shared-artifact/[token]/UnavailableArtifact.tsx). Imported by 1 file of the web app. Tested in `UnavailableArtifact.test.tsx`.

Used in: `app/shared-artifact/[token]/page.tsx`.

Shown on: `/shared-artifact/[token]`.

No props.

## `apps/web/app/signup`

### TermsGate

File: [`TermsGate.tsx`](../../../apps/web/app/signup/TermsGate.tsx). Imported by 1 file of the web app. Tested in `TermsGate.test.tsx`.

Used in: `app/login/complete/page.tsx`.

Shown on: `/login/complete`.

Built from: `AuthMarketingEmailConsent`, `MarketingEmailGrantProvider`, `PageLink`; the hook `useMarketingEmailChoice`.

| Prop | Type | Default |
| --- | --- | --- |
| `children` | `ReactNode` | required |
| `blockedMessage` | `ReactNode` | `'Accept the terms above to create an account. Local Mode sta...` |
| `restorePreAuthMarker` | `boolean` | `true` |
| `confirmationLabel` | `string` |  |
| `offerMarketingEmail` | `boolean` | `false` |
| `optedOutBySignal` | `boolean` | `false` |

## `apps/web/app/signup/complete`

### ContinueWithCurrentTerms

File: [`RecordTermsAcceptance.tsx`](../../../apps/web/app/signup/complete/RecordTermsAcceptance.tsx). Imported by 1 file of the web app. Tested in `TermsAcceptanceRecorder.test.tsx`.

Used in: `app/login/complete/page.tsx`.

Shown on: `/login/complete`.

Built from: `AuthProgress`, `AuthStepFrame`, `OpenWorkspace`; the hook `useWorkspaceHandoff`.

| Prop | Type | Default |
| --- | --- | --- |
| `redirectTo` | `string` | required |

### RecordTermsAcceptance

File: [`RecordTermsAcceptance.tsx`](../../../apps/web/app/signup/complete/RecordTermsAcceptance.tsx). Imported by 2 files of the web app. Tested in `TermsAcceptanceRecorder.test.tsx`.

Used in: `app/login/complete/page.tsx`, `app/signup/complete/page.tsx`.

Shown on: `/login/complete`, `/signup/complete`.

Built from: `AuthProgress`, `OpenWorkspace`, `TermsNotRecorded`; the hooks `useMarketingEmailGrant`, `useSession`, `useWorkspaceHandoff`; the package `next/navigation`.

| Prop | Type | Default |
| --- | --- | --- |
| `redirectTo` | `string` | required |
| `surface` | `'web-signup' \| 'web-login'` | `'web-signup'` |

## `apps/web/app/skills`

### SignedOutSkills

File: [`SignedOutSkills.tsx`](../../../apps/web/app/skills/SignedOutSkills.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `app/skills/page.tsx`.

Shown on: `/skills`.

Built from: `Action`, `SitePage`, `SkillsDesk`.

Described in: [pages-public-product.md](../../../docs/architecture/web-frontend/pages-public-product.md).

| Prop | Type | Default |
| --- | --- | --- |
| `skills` | `readonly PublicSkill[] \| null` | required |

## `apps/web/app/trial/cancel`

### TrialCancelControls

File: [`TrialCancelControls.tsx`](../../../apps/web/app/trial/cancel/TrialCancelControls.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `app/trial/cancel/page.tsx`.

Shown on: `/trial/cancel`.

Built from: `TrialCancelled`, `TrialCourse`.

| Prop | Type | Default |
| --- | --- | --- |
| `plan` | `string` | required |
| `endsOn` | `string` | required |
| `token` | `string` | required |

### TrialCancelled

File: [`TrialCancelControls.tsx`](../../../apps/web/app/trial/cancel/TrialCancelControls.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `app/trial/cancel/page.tsx`.

Shown on: `/trial/cancel`.

Built from: `TrialCourse`.

| Prop | Type | Default |
| --- | --- | --- |
| `plan` | `string` | required |
| `endsOn` | `string` | required |

## `apps/web/app/upgrade`

### UpgradeChooser

File: [`UpgradeChooser.tsx`](../../../apps/web/app/upgrade/UpgradeChooser.tsx). Imported by 1 file of the web app. Tested in `UpgradeChooser.test.tsx`.

Used in: `app/upgrade/page.tsx`.

Shown on: `/upgrade`.

Built from: `Badge`, `Button`, `PageTitle`, `PlanOwnerNotice`, `Progress`, `Spinner`; the hooks `useAuthStore`, `useBillingData`, `useBillingStore`, `useRecheckWhile`.

No props.

## `apps/web/app/upgrade/[plan]`

### UpgradeOrderScreen

File: [`UpgradeOrderScreen.tsx`](../../../apps/web/app/upgrade/[plan]/UpgradeOrderScreen.tsx). Imported by 1 file of the web app. Tested in `UpgradeOrderScreen.test.tsx`.

Used in: `app/upgrade/[plan]/page.tsx`.

Shown on: `/upgrade/[plan]`.

Built from: `PageTitle`, `PlanOwnerNotice`, `UpgradeOrderPanel`; the hooks `useBillingStore`, `useRecheckWhile`; the package `@tanstack/react-query`.

| Prop | Type | Default |
| --- | --- | --- |
| `plan` | `SelfServeIndividualPlanTier` | required |
