<!-- GENERATED FILE, do not edit.
     Source: apps/web/shared/components/
     Render: pnpm generate:web-frontend-docs
     Verify: pnpm check:web-frontend-docs -->

# Shared components of the web app

Used by more than one area of the web app, imported from `@shared/components`. How to read an entry, and the other lists, are in [components.md](components.md).

## `apps/web/shared/components`

### AccountCoverScript

Stands before everything of the account, wherever `SessionTimeoutGuard` is mounted to take over from it.

File: [`AccountCoverScript.tsx`](../../../apps/web/shared/components/AccountCoverScript.tsx). Imported by 3 files of the web app. Tested in `__tests__/AccountCoverScript.test.tsx`.

Used in: `app/AccountPageProviders.tsx`, `app/ProductRuntimeProviders.tsx`, `app/settings/SettingsRuntimeProviders.tsx`.

Shown on: 115 pages (74 account, 28 chat, 13 public).

Built from: the hook `useScriptNonce`.

No props.

### ScriptNonceProvider

File: [`AccountCoverScript.tsx`](../../../apps/web/shared/components/AccountCoverScript.tsx). Imported by 1 file of the web app. Tested in `__tests__/AccountCoverScript.test.tsx`.

Used in: `app/Providers.tsx`.

Shown on: every page.

Built from: `ScriptNonce`.

| Prop | Type | Default |
| --- | --- | --- |
| `nonce` | `string` |  |
| `children` | `ReactNode` | required |

### AnalyticsConsentGate

File: [`AnalyticsConsentGate.tsx`](../../../apps/web/shared/components/AnalyticsConsentGate.tsx). Imported by 1 file of the web app. Tested in `__tests__/AnalyticsConsentGate.test.tsx`.

Used in: `app/layout.tsx`.

Shown on: every page.

Built from: `GoogleAnalytics`.

Described in: [overview.md](../../../docs/architecture/web-frontend/overview.md).

| Prop | Type | Default |
| --- | --- | --- |
| `trackingId` | `string \| undefined` |  |
| `nonce` | `string` |  |

### AppearancePreferences

File: [`AppearancePreferences.tsx`](../../../apps/web/shared/components/AppearancePreferences.tsx). Imported by 2 files of the web app. Tested in `AppearancePreferences.test.tsx`.

Used in: `app/AppRuntimeMounts.tsx`, `app/settings/SettingsRuntimeProviders.tsx`.

Shown on: 96 pages (65 account, 26 chat, 5 public).

Built from: the hook `useSettingsStore`.

Described in: [design-system.md](../../../docs/architecture/web-frontend/design-system.md), [responsive-and-accessibility.md](../../../docs/architecture/web-frontend/responsive-and-accessibility.md).

No props.

### BackToChatRow

File: [`BackToChatRow.tsx`](../../../apps/web/shared/components/BackToChatRow.tsx). Imported by 2 files of the web app. Tested in `apps/web/app/admin/__tests__/layout.account-status.test.tsx`, `apps/web/app/admin/__tests__/page.platform-admin.test.tsx`.

Used in: `app/admin/layout.tsx`, `features/workspace-console/components/WorkspaceConsoleShell.tsx`.

Shown on: 26 account pages, such as `/admin`, `/admin/directory-sync`.

Described in: [overview.md](../../../docs/architecture/web-frontend/overview.md), [pages-account-consoles.md](../../../docs/architecture/web-frontend/pages-account-consoles.md).

No props.

### CookieConsent

File: [`CookieConsent.tsx`](../../../apps/web/shared/components/CookieConsent.tsx). Imported by 1 file of the web app. Tested in `__tests__/CookieConsent.test.tsx`.

Used in: `app/layout.tsx`.

Shown on: every page.

Built from: `Button`, `Dialog`, `DialogContent`, `DialogDescription`, `DialogHeader`, `DialogTitle`, `Label`, `PageLink` and 1 more; the package `framer-motion`.

Described in: [components.md](../../../docs/architecture/web-frontend/components.md), [pages-public.md](../../../docs/architecture/web-frontend/pages-public.md).

No props.

### CookiePreferencesTrigger

File: [`CookiePreferencesTrigger.tsx`](../../../apps/web/shared/components/CookiePreferencesTrigger.tsx). Imported by 2 files of the web app. No test imports it.

Used in: `app/cookies/CookiePreferencesButton.tsx`, `features/site/components/SiteFooter.tsx`.

Shown on: 205 pages (95 account, 4 chat, 106 public).

| Prop | Type | Default |
| --- | --- | --- |
| `className` | `string` |  |
| `children` | `ReactNode` | required |

### EndedSessionSignIn

For the pages for visitors at whose address a signed-in browser gets the product.

File: [`EndedSessionSignIn.tsx`](../../../apps/web/shared/components/EndedSessionSignIn.tsx). Imported by 3 files of the web app. Tested in `__tests__/EndedSessionSignIn.test.tsx`.

Used in: `app/agi-code/page.tsx`, `app/agi-work/page.tsx`, `app/page.tsx`.

Shown on: `/`, `/agi-code`, `/agi-work`.

Built from: the package `next/navigation`.

No props.

### GoogleAnalytics

File: [`GoogleAnalytics.tsx`](../../../apps/web/shared/components/GoogleAnalytics.tsx). Imported by 1 file of the web app. Tested in `__tests__/CookieConsent.test.tsx`.

Used in: `shared/components/AnalyticsConsentGate.tsx`.

Shown on: every page.

Built from: the packages `next/navigation`, `next/script`.

| Prop | Type | Default |
| --- | --- | --- |
| `trackingId` | `string` | required |
| `nonce` | `string` |  |

### AccountCover

What stands in place of the account while nobody may read it.

File: [`IdleAccountCover.tsx`](../../../apps/web/shared/components/IdleAccountCover.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `shared/components/SessionTimeoutGuard.tsx`.

Shown on: 115 pages (74 account, 28 chat, 13 public).

Built from: `Spinner`.

| Prop | Type | Default |
| --- | --- | --- |
| `title` | `string` | required |
| `reason` | `string` |  |
| `action` | `ReactNode` |  |
| `testId` | `string` | `'account-cover'` |

### IdleAccountCover

The cover from the moment the inactivity limit is up until the page that showed the account is gone: nobody is known to be watching, and whoever comes first need not be its owner.

File: [`IdleAccountCover.tsx`](../../../apps/web/shared/components/IdleAccountCover.tsx). Imported by 1 file of the web app. Tested in `__tests__/IdleAccountCover.test.tsx`.

Used in: `shared/components/SessionTimeoutGuard.tsx`.

Shown on: 115 pages (74 account, 28 chat, 13 public).

Built from: `AccountCover`, `Button`.

| Prop | Type | Default |
| --- | --- | --- |
| `failed` | `boolean` | required |
| `onRetry` | `() => void` | required |

### OfflineIndicator

File: [`OfflineIndicator.tsx`](../../../apps/web/shared/components/OfflineIndicator.tsx). Imported by 2 files of the web app. Tested in `OfflineIndicator.error.test.tsx`.

Used in: `app/AppRuntimeMounts.tsx`, `app/settings/SettingsRuntimeProviders.tsx`.

Shown on: 96 pages (65 account, 26 chat, 5 public).

Built from: `AgiMark`.

Described in: [implementation.md](../../../docs/architecture/web-frontend/implementation.md).

| Prop | Type | Default |
| --- | --- | --- |
| `className` | `string` | `''` |
| `alwaysShow` | `boolean` | `false` |

### OtherDevicesNotice

On the sign-in page: what "Sign out everywhere" could not confirm, until the person closes it or somebody signs in.

File: [`OtherDevicesNotice.tsx`](../../../apps/web/shared/components/OtherDevicesNotice.tsx). Imported by 1 file of the web app. Tested in `apps/web/features/settings/sections/SecuritySection.sessions.test.tsx`.

Used in: `app/login/AuthEntryScreen.tsx`.

Shown on: `/login`, `/signup`.

No props.

### PageTitle

File: [`PaneTitle.tsx`](../../../apps/web/shared/components/PaneTitle.tsx). Imported by 24 files of the web app. Tested in `__tests__/signed-in-look.test.ts`.

Used in: `app/admin/staff/StaffRoleShell.tsx`, `app/billing/invoices/page.tsx`, `app/chat/projects/[id]/page.tsx`, `app/upgrade/UpgradeChooser.tsx` and 20 more.

Shown on: 37 pages (30 account, 7 chat).

Described in: [components.md](../../../docs/architecture/web-frontend/components.md).

Props: `ComponentPropsWithoutRef<'h1'>`.

### PaneTitle

File: [`PaneTitle.tsx`](../../../apps/web/shared/components/PaneTitle.tsx). Imported by 18 files of the web app. Tested in `__tests__/PaneTitle.test.tsx`.

Used in: `features/settings/sections/AccountSection.tsx`, `features/settings/sections/ArchivedChatsSection.tsx`, `features/settings/sections/BillingSection.tsx`, `features/settings/sections/CapabilitiesSection.tsx` and 14 more.

Shown on: 98 pages (66 account, 27 chat, 5 public).

Described in: [components.md](../../../docs/architecture/web-frontend/components.md).

Props: `ComponentPropsWithoutRef<'h1'>`.

### ProductNoticeCard

File: [`ProductNotice.tsx`](../../../apps/web/shared/components/ProductNotice.tsx). Imported by 3 files of the web app. Tested in `__tests__/ProductNoticeCard.test.tsx`.

Used in: `features/settings/components/WorkspaceMfaNotice.tsx`, `shared/components/ReleaseNotice.tsx`, `shared/components/ServiceNotices.tsx`.

Shown on: 99 pages (66 account, 27 chat, 6 public).

Built from: `NoticeCard`.

Described in: [components.md](../../../docs/architecture/web-frontend/components.md), [responsive-and-accessibility.md](../../../docs/architecture/web-frontend/responsive-and-accessibility.md).

| Prop | Type | Default |
| --- | --- | --- |
| `icon` | `LucideIcon` | required |
| `tone` | `ProductNoticeTone` | required |
| `message` | `string` | required |
| `action` | `ReactNode` |  |
| `onDismiss` | `() => void` |  |

### ProductNoticeStack

File: [`ProductNotice.tsx`](../../../apps/web/shared/components/ProductNotice.tsx). Imported by 1 file of the web app. Tested in `__tests__/ProductNoticeHost.test.tsx`.

Used in: `shared/components/ProductNotices.tsx`.

Shown on: 96 pages (65 account, 26 chat, 5 public).

Built from: the hook `useProductNoticeHost`.

Described in: [components.md](../../../docs/architecture/web-frontend/components.md).

| Prop | Type | Default |
| --- | --- | --- |
| `children` | `ReactNode` | required |

### ProductNoticeHost

`inFlow` is for a column whose header and content follow one another: the notices take their own band between them.

File: [`ProductNoticeHost.tsx`](../../../apps/web/shared/components/ProductNoticeHost.tsx). Imported by 6 files of the web app. Tested in `__tests__/ProductNoticeHost.test.tsx`.

Used in: `features/ads/AdsControls.tsx`, `features/chat/pages/WebChatPage.tsx`, `features/code/CloudCodePage.tsx`, `features/code/components/AgiCodeSurface.tsx` and 2 more.

Shown on: 106 pages (75 account, 25 chat, 6 public).

Described in: [components.md](../../../docs/architecture/web-frontend/components.md), [pages-chat-message-box.md](../../../docs/architecture/web-frontend/pages-chat-message-box.md).

| Prop | Type | Default |
| --- | --- | --- |
| `inFlow` | `boolean` | `false` |
| `atTheBox` | `boolean` | `false` |
| `waiting` | `boolean` | `false` |

### ProductNotices

File: [`ProductNotices.tsx`](../../../apps/web/shared/components/ProductNotices.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `app/AppRuntimeMounts.tsx`.

Shown on: 96 pages (65 account, 26 chat, 5 public).

Built from: `ProductNoticeStack`, `ReleaseNotice`, `ServiceNotices`, `WorkspaceMfaNotice`.

No props.

### RelativeDate

A past date on a server-rendered page: "Today", "8 days ago", "1 month ago", counted again in the visitor's browser because the page itself may have been built days earlier.

File: [`RelativeDate.tsx`](../../../apps/web/shared/components/RelativeDate.tsx). Imported by 32 files of the web app. No test imports it.

Used in: `app/about/page.tsx`, `app/acceptable-use/page.tsx`, `app/accessibility/page.tsx`, `app/agent-permissions/page.tsx` and 28 more.

Shown on: 30 public pages, such as `/`, `/about`.

Built from: `RelativeDateText`.

| Prop | Type | Default |
| --- | --- | --- |
| `date` | `string` | required |
| `inline` | `boolean` |  |

### RelativeDateText

File: [`RelativeDateText.tsx`](../../../apps/web/shared/components/RelativeDateText.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `shared/components/RelativeDate.tsx`.

Shown on: 30 public pages, such as `/`, `/about`.

| Prop | Type | Default |
| --- | --- | --- |
| `date` | `string` | required |
| `initialNow` | `number` | required |
| `inline` | `boolean` | `false` |

### ReleaseNotice

File: [`ReleaseNotice.tsx`](../../../apps/web/shared/components/ReleaseNotice.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `shared/components/ProductNotices.tsx`.

Shown on: 96 pages (65 account, 26 chat, 5 public).

Built from: `ProductNoticeCard`.

No props.

### RouteLoading

The loading boundary a route segment renders while its server work is in flight.

File: [`RouteLoading.tsx`](../../../apps/web/shared/components/RouteLoading.tsx). Imported by 25 files of the web app. Tested in `__tests__/ProductNoticeHost.test.tsx`.

Used in: `app/403/loading.tsx`, `app/admin/loading.tsx`, `app/billing/invoices/loading.tsx`, `app/billing/loading.tsx` and 21 more.

Shown on: 104 pages (73 account, 25 chat, 6 public).

Built from: `ProductNoticeHost`, `Spinner`.

Described in: [components.md](../../../docs/architecture/web-frontend/components.md), [implementation.md](../../../docs/architecture/web-frontend/implementation.md), [responsive-and-accessibility.md](../../../docs/architecture/web-frontend/responsive-and-accessibility.md).

| Prop | Type | Default |
| --- | --- | --- |
| `label` | `string` | required |
| `inline` | `boolean` | `false` |

### ServiceNotices

File: [`ServiceNotices.tsx`](../../../apps/web/shared/components/ServiceNotices.tsx). Imported by 5 files of the web app. Tested in `__tests__/ServiceNotices.test.tsx`.

Used in: `app/pricing/page.tsx`, `features/billing/components/UpgradeOrderPanel.tsx`, `features/chat/components/dialogs/UpgradePlanDialog.tsx`, `features/settings/sections/BillingSection.tsx` and 1 more.

Shown on: 99 pages (66 account, 27 chat, 6 public).

Built from: `ProductNoticeCard`; the package `@tanstack/react-query`.

| Prop | Type | Default |
| --- | --- | --- |
| `scope` | `ServiceNoticeScope` | required |

### SessionTimeoutGuard

Keeps the account from being read on a page whose session is over, or is only waiting to be: after the inactivity limit, after a log out, and when the session was ended elsewhere.

File: [`SessionTimeoutGuard.tsx`](../../../apps/web/shared/components/SessionTimeoutGuard.tsx). Imported by 3 files of the web app. Tested in `__tests__/SessionTimeoutGuard.test.tsx`.

Used in: `app/AccountPageProviders.tsx`, `app/AppRuntimeMounts.tsx`, `app/settings/SettingsRuntimeProviders.tsx`.

Shown on: 115 pages (74 account, 28 chat, 13 public).

Built from: `AccountCover`, `IdleAccountCover`; the hooks `useAuthStore`, `useNextPage`, `usePageWithoutAccount`, `useSessionTimeout`, `useSignedOutNotice`.

No props.

### SignedOutNotice

For the pages a sign-out leads to, where `SessionTimeoutGuard` is not mounted.

File: [`SignedOutNotice.tsx`](../../../apps/web/shared/components/SignedOutNotice.tsx). Imported by 2 files of the web app. Tested in `__tests__/SessionTimeoutGuard.test.tsx`.

Used in: `app/login/AuthEntryScreen.tsx`, `app/page.tsx`.

Shown on: `/`, `/login`, `/signup`.

Built from: the hook `useSignedOutNotice`.

No props.

### SuccessState

The settled counterpart to {

File: [`SuccessState.tsx`](../../../apps/web/shared/components/SuccessState.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `app/beta/BetaApplicationForm.tsx`.

Shown on: `/beta`.

Described in: [components.md](../../../docs/architecture/web-frontend/components.md).

| Prop | Type | Default |
| --- | --- | --- |
| `icon` | `React.ElementType` | `Check` |
| `title` | `string` | required |
| `description` | `string` |  |
| `action` | `SuccessStateAction` |  |
| `className` | `string` |  |

### TelemetryConsentSync

Brings this device's telemetry-consent mirror in line with the account.

File: [`TelemetryConsentSync.tsx`](../../../apps/web/shared/components/TelemetryConsentSync.tsx). Imported by 2 files of the web app. Tested in `__tests__/TelemetryConsentSync.test.tsx`.

Used in: `app/AppRuntimeMounts.tsx`, `app/settings/SettingsRuntimeProviders.tsx`.

Shown on: 96 pages (65 account, 26 chat, 5 public).

Built from: the hooks `usePreferenceOwner`, `usePreferenceView`.

No props.

### ThemeProvider

File: [`ThemeProvider.tsx`](../../../apps/web/shared/components/ThemeProvider.tsx). Imported by 1 file of the web app. Tested in `__tests__/ThemeProvider.test.tsx`.

Used in: `app/Providers.tsx`.

Shown on: every page.

Built from: `ThemeContextBridge`; the package `next-themes`.

| Prop | Type | Default |
| --- | --- | --- |
| `children` | `React.ReactNode` | required |
| `nonce` | `string` |  |

## `apps/web/shared/components/CommandPalette`

### CommandPalette

File: [`CommandPalette.tsx`](../../../apps/web/shared/components/CommandPalette/CommandPalette.tsx). Imported by 1 file of the web app. Tested in `CommandPalette.legibility.test.tsx`, `CommandPalette.planAdmission.test.tsx`, `CommandPalette.shortcut-hints.test.tsx`, `CommandPalette.test.tsx`.

Used in: `shared/components/CommandPalette/CommandPaletteProvider.tsx`.

Shown on: 96 pages (65 account, 26 chat, 5 public).

Built from: `Dialog`, `DialogContent`, `DialogDescription`, `DialogTitle`; the hooks `useCombobox`, `useCommands`, `useModelStore`, `useSession`; the package `next/navigation`.

Described in: [components.md](../../../docs/architecture/web-frontend/components.md), [information-architecture.md](../../../docs/architecture/web-frontend/information-architecture.md), [pages-chat-other-views.md](../../../docs/architecture/web-frontend/pages-chat-other-views.md).

| Prop | Type | Default |
| --- | --- | --- |
| `open` | `boolean` | required |
| `onOpenChange` | `(open: boolean) => void` | required |

### CommandPaletteProvider

File: [`CommandPaletteProvider.tsx`](../../../apps/web/shared/components/CommandPalette/CommandPaletteProvider.tsx). Imported by 1 file of the web app. Tested in `CommandPaletteProvider.test.tsx`.

Used in: `app/AppRuntimeMounts.tsx`.

Shown on: 96 pages (65 account, 26 chat, 5 public).

Built from: `CommandPalette`.

No props.

## `apps/web/shared/components/accessibility`

### SkipLinks

File: [`SkipLinks.tsx`](../../../apps/web/shared/components/accessibility/SkipLinks.tsx). Imported by 1 file of the web app. Tested in `SkipLinks.test.tsx`.

Used in: `app/layout.tsx`.

Shown on: every page.

Built from: the hook `useUiTranslation`.

| Prop | Type | Default |
| --- | --- | --- |
| `links` | `SkipLink[]` |  |

## `apps/web/shared/components/agi`

### SidebarWordmark

The name in the first row of the list.

File: [`SidebarWordmark.tsx`](../../../apps/web/shared/components/agi/SidebarWordmark.tsx). Imported by 3 files of the web app. Tested in `__tests__/SidebarWordmark.test.tsx`.

Used in: `features/chat/pages/WebChatPage.tsx`, `features/code/components/CodeRail.tsx`, `shared/components/layout/WebAppShell.tsx`.

Shown on: 35 pages (10 account, 25 chat).

Built from: the hook `useTranslation`.

| Prop | Type | Default |
| --- | --- | --- |
| `onPress` | `() => void` |  |

## `apps/web/shared/components/layout`

### AccountFooter

One row of one height, whether the account is there yet or not: the person, then one thing to do.

File: [`AccountFooter.tsx`](../../../apps/web/shared/components/layout/AccountFooter.tsx). Imported by 2 files of the web app. Tested in `AccountFooter.test.tsx`.

Used in: `features/chat/pages/WebChatPage.tsx`, `shared/components/layout/WebAppShell.tsx`.

Shown on: 35 pages (10 account, 25 chat).

Built from: `AccountMenu`, `AccountNotificationsProvider`; the hook `useUiTranslation`.

Described in: [components.md](../../../docs/architecture/web-frontend/components.md).

| Prop | Type | Default |
| --- | --- | --- |
| `loading` | `boolean` | required |
| `displayName` | `string` | required |
| `initial` | `string` | required |
| `tierLabel` | `string \| null` | required |
| `isFreeTier` | `boolean` | required |
| `menuItems` | `ReactNode` | required |
| `onFreePlanUpgrade` | `() => void` | required |

### AccountFooterProvider

File: [`AccountFooter.tsx`](../../../apps/web/shared/components/layout/AccountFooter.tsx). Imported by 1 file of the web app. Tested in `AccountFooter.test.tsx`.

Used in: `shared/components/layout/WebAppShell.tsx`.

Shown on: 35 pages (10 account, 25 chat).

Built from: `AccountFooterContext`.

| Prop | Type | Default |
| --- | --- | --- |
| `footer` | `ReactNode` | required |
| `children` | `ReactNode` | required |

### AccountMenuItems

The one account menu, shared by the foot of WebChatPage's and WebAppShell's lists: the single place its contents and order are decided.

File: [`AccountMenuItems.tsx`](../../../apps/web/shared/components/layout/AccountMenuItems.tsx). Imported by 2 files of the web app. Tested in `__tests__/AccountMenuItems.test.tsx`.

Used in: `features/chat/pages/WebChatPage.tsx`, `shared/components/layout/WebAppShell.tsx`.

Shown on: 35 pages (10 account, 25 chat).

Built from: `DropdownMenuItem`, `DropdownMenuLabel`, `DropdownMenuSeparator`, `DropdownMenuSub`, `DropdownMenuSubContent`, `DropdownMenuSubTrigger`, `NotificationsMenuItem`, `WorkspaceMenuItems`; the hooks `useDesktopHost`, `useTranslation`.

Described in: [components.md](../../../docs/architecture/web-frontend/components.md), [information-architecture.md](../../../docs/architecture/web-frontend/information-architecture.md).

| Prop | Type | Default |
| --- | --- | --- |
| `email` | `string \| null` |  |
| `onManageWorkspace` | `() => void` | required |
| `onOpenSettings` | `(section: WebSettingsContentSection) => void` | required |
| `onPrepareSettings` | `() => void` | required |
| `onOpenHelp` | `() => void` | required |
| `onOpenFeedback` | `() => void` | required |
| `onOpenKeyboardShortcuts` | `() => void` | required |
| `showUpgrade` | `boolean` | required |
| `onUpgrade` | `() => void` | required |
| `onLogout` | `() => void` | required |

### EmbeddedPageExclusions

File: [`EmbeddedPage.tsx`](../../../apps/web/shared/components/layout/EmbeddedPage.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `app/help/layout.tsx`.

Shown on: `/help`, `/help/[slug]`, `/help/collections/[id]`.

Built from: `EmbeddedPageContext`.

| Prop | Type | Default |
| --- | --- | --- |
| `paths` | `readonly string[]` | required |
| `children` | `ReactNode` | required |

### EmbeddedPageProvider

File: [`EmbeddedPage.tsx`](../../../apps/web/shared/components/layout/EmbeddedPage.tsx). Imported by 1 file of the web app. Tested in `__tests__/EmbeddedAccountView.test.tsx`, `__tests__/EmbeddedPage.test.tsx`, `__tests__/EmbeddedPhonePages.test.tsx`, `__tests__/EmbeddedRecoveryPages.test.tsx`.

Used in: `app/layout.tsx`.

Shown on: every page.

Built from: `EmbeddedPageContext`; the package `next/navigation`.

Described in: [information-architecture.md](../../../docs/architecture/web-frontend/information-architecture.md), [pages-public.md](../../../docs/architecture/web-frontend/pages-public.md).

| Prop | Type | Default |
| --- | --- | --- |
| `children` | `ReactNode` | required |

### PageAnchor

File: [`EmbeddedPage.tsx`](../../../apps/web/shared/components/layout/EmbeddedPage.tsx). Imported by 4 files of the web app. No test imports it.

Used in: `app/release-notes/ReleaseNotesPage.tsx`, `features/docs/components/DocsArticleBody.tsx`, `features/support/components/HelpArticleLink.tsx`, `features/support/components/MessageSupportLink.tsx`.

Shown on: 106 pages (66 account, 27 chat, 13 public).

Built from: the hook `usePageHref`.

| Prop | Type | Default |
| --- | --- | --- |
| `href` | `string` | required |

Also takes: `Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'href'>`.

### PageLink

File: [`EmbeddedPage.tsx`](../../../apps/web/shared/components/layout/EmbeddedPage.tsx). Imported by 45 files of the web app. No test imports it.

Used in: `app/acceptable-use/page.tsx`, `app/cookies/page.tsx`, `app/data-use/page.tsx`, `app/error.tsx` and 41 more.

Shown on: every page.

Built from: the hook `usePageHref`.

| Prop | Type | Default |
| --- | --- | --- |
| `href` | `string` | required |
| `omitWhenEmbedded` | `boolean` | `false` |

Also takes: `Omit<ComponentProps<typeof Link>, 'href'>`.

### UnlessEmbedded

File: [`EmbeddedPage.tsx`](../../../apps/web/shared/components/layout/EmbeddedPage.tsx). Imported by 6 files of the web app. No test imports it.

Used in: `app/login/error.tsx`, `app/signup/complete/RecordTermsAcceptance.tsx`, `app/signup/error.tsx`, `features/site/components/ContactBand.tsx` and 2 more.

Shown on: 205 pages (95 account, 4 chat, 106 public).

Built from: the hook `useEmbeddedPage`.

| Prop | Type | Default |
| --- | --- | --- |
| `children` | `ReactNode` | required |

### Header

Reachable from both server and client module graphs, so it cannot call next/headers: the sign-in state is read from document.cookie after mount, and followed while the page is open.

File: [`Header.tsx`](../../../apps/web/shared/components/layout/Header.tsx). Imported by 3 files of the web app. Tested in `Header.test.tsx`.

Used in: `features/docs/components/DocsShell.tsx`, `features/site/components/SitePage.tsx`, `features/site/entry/EntryPage.tsx`.

Shown on: 205 pages (95 account, 4 chat, 106 public).

Built from: `SiteHeader`; the hook `useEmbeddedPage`.

Described in: [information-architecture.md](../../../docs/architecture/web-frontend/information-architecture.md).

| Prop | Type | Default |
| --- | --- | --- |
| `minimal` | `boolean` | `false` |

### LogoutConfirmation

Mounted once for the app: the account menu that asks has closed by the time the answer comes.

File: [`LogoutConfirmation.tsx`](../../../apps/web/shared/components/layout/LogoutConfirmation.tsx). Imported by 2 files of the web app. Tested in `__tests__/LogoutConfirmation.slow-check.test.tsx`, `__tests__/LogoutConfirmation.test.tsx`.

Used in: `app/ProductRuntimeProviders.tsx`, `app/login/complete/TermsReviewSignOut.tsx`.

Shown on: 98 pages (67 account, 26 chat, 5 public).

Built from: the hook `useConfirmAction`.

No props.

### ServedListRow

The folded form of the list beside the open one in the page the server sends.

File: [`ServedListRow.tsx`](../../../apps/web/shared/components/layout/ServedListRow.tsx). Imported by 3 files of the web app. Tested in `__tests__/ServedList.test.tsx`.

Used in: `features/code/CloudCodePage.tsx`, `features/code/components/CodeLoadingFrame.tsx`, `shared/components/layout/WebAppShell.tsx`.

Shown on: 35 pages (10 account, 25 chat).

Built from: `FoldedListRow`; the hook `useScriptNonce`.

Described in: [components.md](../../../docs/architecture/web-frontend/components.md), [responsive-and-accessibility.md](../../../docs/architecture/web-frontend/responsive-and-accessibility.md).

No props.

### WebAppShell

File: [`WebAppShell.tsx`](../../../apps/web/shared/components/layout/WebAppShell.tsx). Imported by 27 files of the web app. Tested in `WebAppShell.test.tsx`.

Used in: `app/chat/agents/[id]/edit/page.tsx`, `app/chat/agents/[id]/page.tsx`, `app/chat/agents/new/page.tsx`, `app/chat/agents/page.tsx` and 23 more.

Shown on: 35 pages (10 account, 25 chat).

Built from: `AccountFooter`, `AccountFooterProvider`, `AccountMenuItems`, `ComposerFeedbackDialog`, `CreateProjectDialog`, `DesktopUpdateReadyRow`, `GlobalSearchDialog`, `KeyboardShortcutsDialog` and 8 more; the hooks `useAgentNavPins`, `useAuthStore`, `useBillingStore`, `useBoundedWait`, `useChatStore`, `useConfirmAction` and 23 more; the package `next/navigation`.

Described in: [components.md](../../../docs/architecture/web-frontend/components.md), [implementation.md](../../../docs/architecture/web-frontend/implementation.md), [overview.md](../../../docs/architecture/web-frontend/overview.md), [pages-account-work.md](../../../docs/architecture/web-frontend/pages-account-work.md), [pages-chat.md](../../../docs/architecture/web-frontend/pages-chat.md).

| Prop | Type | Default |
| --- | --- | --- |
| `children` | `React.ReactNode` | required |
| `rail` | `boolean` | `true` |
| `onNewChat` | `(() => void) \| undefined` |  |
| `onToggleSidebar` | `(() => void) \| undefined` |  |

## `apps/web/shared/components/legal`

### ArchivedPolicyBody

File: [`ArchivedPolicyBody.tsx`](../../../apps/web/shared/components/legal/ArchivedPolicyBody.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `app/legal/archive/[policy]/[date]/page.tsx`.

Shown on: `/legal/archive/[policy]/[date]`.

Built from: `ArchivedBlock`.

| Prop | Type | Default |
| --- | --- | --- |
| `blocks` | `readonly PolicyBlock[]` | required |

### PolicyVersionsLink

File: [`PolicyVersionsLink.tsx`](../../../apps/web/shared/components/legal/PolicyVersionsLink.tsx). Imported by 23 files of the web app. Tested in `apps/web/app/legal/archive/__tests__/ArchivePages.test.tsx`.

Used in: `app/acceptable-use/page.tsx`, `app/accessibility/page.tsx`, `app/agent-permissions/page.tsx`, `app/cookies/page.tsx` and 19 more.

Shown on: 23 public pages, such as `/acceptable-use`, `/accessibility`.

Built from: `PageLink`.

| Prop | Type | Default |
| --- | --- | --- |
| `policy` | `keyof typeof POLICY_LAST_UPDATED` | required |

## `apps/web/shared/components/marketing`

### SignedOutSurface

A public, indexed route that happens to need an account.

File: [`SignedOutSurface.tsx`](../../../apps/web/shared/components/marketing/SignedOutSurface.tsx). Imported by 2 files of the web app. No test imports it.

Used in: `app/apps/page.tsx`, `app/settings/connections/page.tsx`.

Shown on: `/apps`, `/settings/connections`.

Built from: `PageLink`, `SitePage`.

| Prop | Type | Default |
| --- | --- | --- |
| `eyebrow` | `string` |  |
| `heading` | `string` | required |
| `children` | `ReactNode` | required |
| `redirectTo` | `string` | required |
| `signInLabel` | `string` | required |
| `secondary` | `{ href: string; label: string }` |  |
| `after` | `ReactNode` |  |

## `apps/web/shared/components/people`

### MemberAvatar

File: [`MemberPicker.tsx`](../../../apps/web/shared/components/people/MemberPicker.tsx). Imported by no other file. No test imports it.

Built from: `Avatar`, `AvatarFallback`, `AvatarImage`.

| Prop | Type | Default |
| --- | --- | --- |
| `member` | `PickerMember` | required |
| `size` | `number` | `24` |

### MemberIdentity

File: [`MemberPicker.tsx`](../../../apps/web/shared/components/people/MemberPicker.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/projects/components/ProjectSharingControls.tsx`.

Shown on: `/chat/projects`, `/chat/projects/[id]`, `/workspace/data`, `/workspace/sharing`.

Built from: `MemberAvatar`.

| Prop | Type | Default |
| --- | --- | --- |
| `member` | `PickerMember` | required |
| `detail` | `string` |  |

### MemberPicker

File: [`MemberPicker.tsx`](../../../apps/web/shared/components/people/MemberPicker.tsx). Imported by 2 files of the web app. No test imports it.

Used in: `features/projects/components/ProjectSharingControls.tsx`, `features/workspace-console/components/WorkspaceDataControls.tsx`.

Shown on: `/chat/projects`, `/chat/projects/[id]`, `/workspace/data`, `/workspace/sharing`.

Built from: `MemberAvatar`, `MemberIdentity`.

| Prop | Type | Default |
| --- | --- | --- |
| `members` | `readonly PickerMember[]` | required |
| `selectedIds` | `readonly string[]` | required |
| `onChange` | `(userIds: string[]) => void` | required |
| `label` | `string` | required |
| `placeholder` | `string` | `'Search by name or email'` |
| `multiple` | `boolean` | `true` |
| `disabled` | `boolean` | `false` |

## `apps/web/shared/components/seo`

### JsonLd

File: [`JsonLd.tsx`](../../../apps/web/shared/components/seo/JsonLd.tsx). Imported by 6 files of the web app. No test imports it.

Used in: `app/blog/[slug]/layout.tsx`, `app/blog/multi-model-ai-vs-separate-subscriptions/layout.tsx`, `app/compare/[slug]/layout.tsx`, `app/docs/[...slug]/layout.tsx` and 2 more.

Shown on: every page.

| Prop | Type | Default |
| --- | --- | --- |
| `data` | `Record<string, unknown> \| Record<string, unknown>[]` | required |

### OrphanedHeadMetadata

Removes the first page's metadata when a client navigation leaves it orphaned in \<head\>.

File: [`OrphanedHeadMetadata.tsx`](../../../apps/web/shared/components/seo/OrphanedHeadMetadata.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `app/layout.tsx`.

Shown on: every page.

Built from: the package `next/navigation`.

No props.
