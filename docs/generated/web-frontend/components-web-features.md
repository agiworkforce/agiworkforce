<!-- GENERATED FILE, do not edit.
     Source: apps/web/features/
     Render: pnpm generate:web-frontend-docs
     Verify: pnpm check:web-frontend-docs -->

# Components of the other features

Accounts, settings, Code, projects, schedules, the workspace console and the rest, by folder. How to read an entry, and the other lists, are in [components.md](components.md).

## `apps/web/features/account-security/components`

### AccountSecurityHandoff

File: [`AccountSecurityHandoff.tsx`](../../../apps/web/features/account-security/components/AccountSecurityHandoff.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `app/login/verify/page.tsx`.

Shown on: `/login/verify`.

Built from: `Spinner`.

| Prop | Type | Default |
| --- | --- | --- |
| `handoff` | `string` | required |

### AccountSecurityUndo

File: [`AccountSecurityUndo.tsx`](../../../apps/web/features/account-security/components/AccountSecurityUndo.tsx). Imported by 1 file of the web app. Tested in `AccountSecurityUndo.test.tsx`.

Used in: `app/login/not-me/page.tsx`.

Shown on: `/login/not-me`.

Built from: `Spinner`; the hook `useConfirmAction`.

No props.

### AccountSecurityVerify

File: [`AccountSecurityVerify.tsx`](../../../apps/web/features/account-security/components/AccountSecurityVerify.tsx). Imported by 1 file of the web app. Tested in `AccountSecurityVerify.test.tsx`.

Used in: `app/login/verify/page.tsx`.

Shown on: `/login/verify`.

Built from: `Spinner`; the hooks `useConfirmAction`, `useElectronHost`, `useSignOut`.

| Prop | Type | Default |
| --- | --- | --- |
| `redirectTo` | `string` | required |

### AdvancedAccountSecurityPanel

File: [`AdvancedAccountSecurityPanel.tsx`](../../../apps/web/features/account-security/components/AdvancedAccountSecurityPanel.tsx). Imported by 1 file of the web app. Tested in `AdvancedAccountSecurityPanel.recovery-batch.test.tsx`, `AdvancedAccountSecurityPanel.step-up.test.tsx`.

Used in: `features/settings/sections/SecuritySection.tsx`.

Shown on: 98 pages (66 account, 27 chat, 5 public).

Built from: `OwnedAdvancedAccountSecurityPanel`; the hook `useSessionSnapshot`.

Described in: [pages-account-settings.md](../../../docs/architecture/web-frontend/pages-account-settings.md).

No props.

### RecoveryKeysSheet

File: [`RecoveryKeysSheet.tsx`](../../../apps/web/features/account-security/components/RecoveryKeysSheet.tsx). Imported by 1 file of the web app. Tested in `RecoveryKeysSheet.test.tsx`.

Used in: `features/account-security/components/AdvancedAccountSecurityPanel.tsx`.

Shown on: 98 pages (66 account, 27 chat, 5 public).

Built from: `Button`.

| Prop | Type | Default |
| --- | --- | --- |
| `keys` | `readonly string[]` | required |
| `saved` | `boolean` | required |
| `isCurrent` | `() => boolean` | required |
| `onSavedChange` | `(saved: boolean) => void` | required |

## `apps/web/features/admin/components`

### AccountLookupPanel

File: [`AccountLookupPanel.tsx`](../../../apps/web/features/admin/components/AccountLookupPanel.tsx). The default export. Imported by 2 files of the web app. Tested in `AccountLookupPanel.test.tsx`.

Used in: `app/admin/staff/StaffRoleShell.tsx`, `features/admin/pages/OperatorDashboardPage.tsx`.

Shown on: `/admin`, `/admin/staff/[role]`.

Built from: `ActionAnswer`, `CopyAccountId`, `Section`, `Spinner`; the hooks `useActionAnswer`, `useConfirmAction`, `useNow`, `useSession`, `useStepUp`.

No props.

### ActionAnswer

Stays mounted while empty: a screen reader reads a notice only in a region it already knows.

File: [`ActionAnswer.tsx`](../../../apps/web/features/admin/components/ActionAnswer.tsx). Imported by 2 files of the web app. No test imports it.

Used in: `features/admin/components/AccountLookupPanel.tsx`, `features/admin/pages/OperatorDashboardPage.tsx`.

Shown on: `/admin`, `/admin/staff/[role]`.

| Prop | Type | Default |
| --- | --- | --- |
| `answer` | `PlacedAnswer \| null` | required |
| `place` | `string` | required |

### AdsCatalogue

The house-ad catalogue: draft, review, approve, pause.

File: [`AdsCatalogue.tsx`](../../../apps/web/features/admin/components/AdsCatalogue.tsx). The default export. Imported by 1 file of the web app. No test imports it.

Used in: `features/admin/components/AdsPanel.tsx`.

Shown on: `/admin`.

Built from: `Spinner`; the hook `useConfirmAction`.

No props.

### AdsPanel

Ads in the founder console: the state of every ads switch, the kill switch, the house-ad catalogue, the caps and the daily totals.

File: [`AdsPanel.tsx`](../../../apps/web/features/admin/components/AdsPanel.tsx). The default export. Imported by 1 file of the web app. Tested in `AdsPanel.test.tsx`.

Used in: `features/admin/pages/OperatorDashboardPage.tsx`.

Shown on: `/admin`.

Built from: `AdsCatalogue`, `AdsStatistics`, `Spinner`; the hook `useConfirmAction`.

No props.

### AdsStatistics

Daily totals per arm for a chosen range.

File: [`AdsStatistics.tsx`](../../../apps/web/features/admin/components/AdsStatistics.tsx). The default export. Imported by 1 file of the web app. No test imports it.

Used in: `features/admin/components/AdsPanel.tsx`.

Shown on: `/admin`.

Built from: `Columns`, `DayRow`.

| Prop | Type | Default |
| --- | --- | --- |
| `range` | `{ from: string; to: string }` | required |
| `totals` | `AdMetricsReport \| null` | required |
| `busy` | `boolean` | required |
| `onRange` | `(range: { from: string; to: string }) => void` | required |

### BackgroundJobsPanel

File: [`BackgroundJobsPanel.tsx`](../../../apps/web/features/admin/components/BackgroundJobsPanel.tsx). The default export. Imported by 1 file of the web app. Tested in `ConsoleFailedReads.test.tsx`.

Used in: `features/admin/pages/OperatorDashboardPage.tsx`.

Shown on: `/admin`.

Built from: `Spinner`; the hook `useConfirmAction`.

No props.

### BreakerStateBadge

File: [`BreakerStateBadge.tsx`](../../../apps/web/features/admin/components/BreakerStateBadge.tsx). The default export. Imported by 2 files of the web app. No test imports it.

Used in: `features/admin/components/RouteEconomicsPanel.tsx`, `features/admin/components/RoutingHealthPanel.tsx`.

Shown on: `/admin`, `/admin/staff/[role]`.

| Prop | Type | Default |
| --- | --- | --- |
| `state` | `RouteBreakerState` | required |

### ContentReportQueuePanel

File: [`ContentReportQueuePanel.tsx`](../../../apps/web/features/admin/components/ContentReportQueuePanel.tsx). The default export. Imported by 1 file of the web app. Tested in `ContentReportQueuePanel.test.tsx`.

Used in: `features/admin/pages/OperatorDashboardPage.tsx`.

Shown on: `/admin`.

Built from: `AgiMark`; the hook `useSession`.

No props.

### ContentTakedownPanel

File: [`ContentTakedownPanel.tsx`](../../../apps/web/features/admin/components/ContentTakedownPanel.tsx). The default export. Imported by 1 file of the web app. Tested in `ContentTakedownPanel.test.tsx`.

Used in: `features/admin/pages/OperatorDashboardPage.tsx`.

Shown on: `/admin`.

Built from: `Spinner`; the hook `useConfirmAction`.

No props.

### CopyrightNoticeQueuePanel

File: [`CopyrightNoticeQueuePanel.tsx`](../../../apps/web/features/admin/components/CopyrightNoticeQueuePanel.tsx). The default export. Imported by 1 file of the web app. Tested in `CopyrightNoticeQueuePanel.test.tsx`.

Used in: `features/admin/pages/OperatorDashboardPage.tsx`.

Shown on: `/admin`.

Built from: `Spinner`; the hook `useConfirmAction`.

No props.

### CostOperationsPanel

What the managed inference cost, grouped by capability, workload, workspace or day, and the operations that look like a loop.

File: [`CostOperationsPanel.tsx`](../../../apps/web/features/admin/components/CostOperationsPanel.tsx). The default export. Imported by 2 files of the web app. Tested in `CostOperationsPanel.test.tsx`.

Used in: `app/admin/staff/StaffRoleShell.tsx`, `features/admin/pages/OperatorDashboardPage.tsx`.

Shown on: `/admin`, `/admin/staff/[role]`.

Built from: `Spinner`.

No props.

### CouncilOperationsPanel

How Council is doing across customer accounts.

File: [`CouncilOperationsPanel.tsx`](../../../apps/web/features/admin/components/CouncilOperationsPanel.tsx). The default export. Imported by 2 files of the web app. Tested in `CouncilOperationsPanel.test.tsx`.

Used in: `app/admin/staff/StaffRoleShell.tsx`, `features/admin/pages/OperatorDashboardPage.tsx`.

Shown on: `/admin`, `/admin/staff/[role]`.

Built from: `ControlLink`, `Report`, `Spinner`.

| Prop | Type | Default |
| --- | --- | --- |
| `links` | `CouncilControlLinks` | `CONSOLE_LINKS` |

### EconomicsSummaryPanel

File: [`EconomicsSummaryPanel.tsx`](../../../apps/web/features/admin/components/EconomicsSummaryPanel.tsx). The default export. Imported by 2 files of the web app. Tested in `EconomicsSummaryPanel.test.tsx`.

Used in: `app/admin/staff/StaffRoleShell.tsx`, `features/admin/pages/OperatorDashboardPage.tsx`.

Shown on: `/admin`, `/admin/staff/[role]`.

Built from: `GroupRow`, `Spinner`.

No props.

### FeatureFlagsPanel

File: [`FeatureFlagsPanel.tsx`](../../../apps/web/features/admin/components/FeatureFlagsPanel.tsx). The default export. Imported by 2 files of the web app. Tested in `FeatureFlagsPanel.test.tsx`.

Used in: `app/admin/staff/StaffRoleShell.tsx`, `features/admin/pages/OperatorDashboardPage.tsx`.

Shown on: `/admin`, `/admin/staff/[role]`.

Built from: `Spinner`; the hooks `useConfirmAction`, `useStepUp`.

No props.

### FeedbackInboxPanel

Everything users send through feedback.

File: [`FeedbackInboxPanel.tsx`](../../../apps/web/features/admin/components/FeedbackInboxPanel.tsx). The default export. Imported by 3 files of the web app. Tested in `FeedbackInboxPanel.test.tsx`.

Used in: `app/admin/staff/StaffRoleShell.tsx`, `features/admin/pages/OperatorDashboardPage.tsx`, `features/support-desk/components/SupportDesk.tsx`.

Shown on: `/admin`, `/admin/staff/[role]`, `/admin/support`.

Built from: `ReportContext`, `ScreenshotPreview`; the hook `useConfirmAction`.

| Prop | Type | Default |
| --- | --- | --- |
| `accounts` | `AccountsPage \| null` | required |
| `reportId` | `string \| null` | `null` |
| `onShowAll` | `() => void` |  |

### FlagMaintenancePanel

Archive the flags that have stopped deciding anything; kill switches are always kept.

File: [`FlagMaintenancePanel.tsx`](../../../apps/web/features/admin/components/FlagMaintenancePanel.tsx). The default export. Imported by 2 files of the web app. Tested in `StaffStepUpPanels.test.tsx`.

Used in: `app/admin/staff/StaffRoleShell.tsx`, `features/admin/pages/OperatorDashboardPage.tsx`.

Shown on: `/admin`, `/admin/staff/[role]`.

Built from: `Spinner`; the hooks `useConfirmAction`, `useStepUp`.

No props.

### FounderKpiRow

The numbers the founder checks every day; each says when it has no population or failed.

File: [`FounderKpiRow.tsx`](../../../apps/web/features/admin/components/FounderKpiRow.tsx). The default export. Imported by 1 file of the web app. Tested in `FounderKpiRow.test.tsx`.

Used in: `features/admin/pages/OperatorDashboardPage.tsx`.

Shown on: `/admin`.

Built from: `KpiCard`.

| Prop | Type | Default |
| --- | --- | --- |
| `kpis` | `FounderKpis` | required |

### FreeProgramPanel

The early-access Free cohort: who gets in, until when, and what Free usage may reach.

File: [`FreeProgramPanel.tsx`](../../../apps/web/features/admin/components/FreeProgramPanel.tsx). The default export. Imported by 2 files of the web app. Tested in `FreeProgramPanel.test.tsx`.

Used in: `app/admin/staff/StaffRoleShell.tsx`, `features/admin/pages/OperatorDashboardPage.tsx`.

Shown on: `/admin`, `/admin/staff/[role]`.

Built from: `ReadOnlyNote`, `Spinner`; the hooks `useConfirmAction`, `useStepUp`.

| Prop | Type | Default |
| --- | --- | --- |
| `readOnly` | `boolean` | `false` |

### FreeQuotaAttestationPanel

File: [`FreeQuotaAttestationPanel.tsx`](../../../apps/web/features/admin/components/FreeQuotaAttestationPanel.tsx). The default export. Imported by 1 file of the web app. Tested in `FreeQuotaAttestationPanel.test.tsx`.

Used in: `features/admin/pages/OperatorDashboardPage.tsx`.

Shown on: `/admin`.

Built from: `ConfiguredView`, `NoticeLine`, `Requirement`, `Spinner`; the hook `useConfirmAction`.

No props.

### ImprovementAttention

First on the founder's day: what needs them, from product improvement and from support.

File: [`ImprovementAttention.tsx`](../../../apps/web/features/admin/components/ImprovementAttention.tsx). The default export. Imported by 1 file of the web app. Tested in `apps/web/features/admin/pages/OperatorDashboardPage.tab-hash.test.tsx`.

Used in: `features/admin/pages/OperatorDashboardPage.tsx`.

Shown on: `/admin`.

Built from: `AttentionList`, `Spinner`; the hook `useImprovementOverview`.

No props.

### ImprovementSummaryPanel

The improvement console's entry on a console page: whether agents work, the last day in numbers and the way in.

File: [`ImprovementSummaryPanel.tsx`](../../../apps/web/features/admin/components/ImprovementSummaryPanel.tsx). The default export. Imported by 2 files of the web app. No test imports it.

Used in: `app/admin/staff/StaffRoleShell.tsx`, `features/admin/pages/OperatorDashboardPage.tsx`.

Shown on: `/admin`, `/admin/staff/[role]`.

Built from: `Spinner`; the hook `useImprovementOverview`.

No props.

### KillSwitchesPanel

Switch a capability, model, provider or route off for everyone, and back on.

File: [`KillSwitchesPanel.tsx`](../../../apps/web/features/admin/components/KillSwitchesPanel.tsx). The default export. Imported by 2 files of the web app. Tested in `KillSwitchesPanel.test.tsx`.

Used in: `app/admin/staff/StaffRoleShell.tsx`, `features/admin/pages/OperatorDashboardPage.tsx`.

Shown on: `/admin`, `/admin/staff/[role]`.

Built from: `Spinner`; the hooks `useConfirmAction`, `useStepUp`.

No props.

### MandatoryRestrictionsPanel

Holds on inference that no deploy rollback can reopen: imposing one stops every request to the subject at once; lifting it asks for a typed phrase.

File: [`MandatoryRestrictionsPanel.tsx`](../../../apps/web/features/admin/components/MandatoryRestrictionsPanel.tsx). The default export. Imported by 1 file of the web app. Tested in `MandatoryRestrictionsPanel.test.tsx`.

Used in: `features/admin/pages/OperatorDashboardPage.tsx`.

Shown on: `/admin`.

Built from: `Spinner`; the hooks `useConfirmAction`, `useStepUp`.

No props.

### ModelRolloutPanel

File: [`ModelRolloutPanel.tsx`](../../../apps/web/features/admin/components/ModelRolloutPanel.tsx). The default export. Imported by 2 files of the web app. No test imports it.

Used in: `app/admin/staff/StaffRoleShell.tsx`, `features/admin/pages/OperatorDashboardPage.tsx`.

Shown on: `/admin`, `/admin/staff/[role]`.

Built from: `Spinner`.

No props.

### OperationsControlsPanel

Finish a workspace's requested data region move, and announce a release note.

File: [`OperationsControlsPanel.tsx`](../../../apps/web/features/admin/components/OperationsControlsPanel.tsx). The default export. Imported by 1 file of the web app. No test imports it.

Used in: `features/admin/pages/OperatorDashboardPage.tsx`.

Shown on: `/admin`.

Built from: `Spinner`; the hook `useConfirmAction`.

No props.

### OperatorCostsPanel

File: [`OperatorCostsPanel.tsx`](../../../apps/web/features/admin/components/OperatorCostsPanel.tsx). The default export. Imported by 1 file of the web app. Tested in `OperatorCostsPanel.test.tsx`.

Used in: `features/admin/pages/OperatorDashboardPage.tsx`.

Shown on: `/admin`.

Built from: `CostWindowCard`, `OrganizationSpendTable`, `Spinner`.

No props.

### OverviewStatsPanel

The statistics the server opened to this role, one section each.

File: [`OverviewStatsPanel.tsx`](../../../apps/web/features/admin/components/OverviewStatsPanel.tsx). The default export. Imported by 2 files of the web app. Tested in `OverviewStatsPanel.test.tsx`.

Used in: `app/admin/staff/StaffRoleShell.tsx`, `features/admin/pages/OperatorDashboardPage.tsx`.

Shown on: `/admin`, `/admin/staff/[role]`.

Built from: `BrokenSection`, `MoneySection`, `PeopleSection`, `Spinner`, `UsageSection`.

| Prop | Type | Default |
| --- | --- | --- |
| `hide` | `readonly OverviewSection[]` | `[]` |

### PlatformLeversPanel

Switches that used to live only in deployment variables.

File: [`PlatformLeversPanel.tsx`](../../../apps/web/features/admin/components/PlatformLeversPanel.tsx). The default export. Imported by 2 files of the web app. Tested in `PlatformLeversPanel.test.tsx`.

Used in: `app/admin/staff/StaffRoleShell.tsx`, `features/admin/pages/OperatorDashboardPage.tsx`.

Shown on: `/admin`, `/admin/staff/[role]`.

Built from: `LeverCard`, `Spinner`; the hooks `useConfirmAction`, `useStepUp`.

No props.

### PrivacyRequestsPanel

File: [`PrivacyRequestsPanel.tsx`](../../../apps/web/features/admin/components/PrivacyRequestsPanel.tsx). The default export. Imported by 1 file of the web app. Tested in `PrivacyRequestsPanel.test.tsx`.

Used in: `features/admin/pages/OperatorDashboardPage.tsx`.

Shown on: `/admin`.

Built from: `Spinner`; the hook `useConfirmAction`.

No props.

### ProductMetricsPanel

File: [`ProductMetricsPanel.tsx`](../../../apps/web/features/admin/components/ProductMetricsPanel.tsx). The default export. Imported by 2 files of the web app. Tested in `ProductMetricsPanel.test.tsx`.

Used in: `app/admin/staff/StaffRoleShell.tsx`, `features/admin/pages/OperatorDashboardPage.tsx`.

Shown on: `/admin`, `/admin/staff/[role]`.

Built from: `MetricCard`, `Spinner`.

No props.

### ReadOnlyNote

Shown above a panel's controls when the signed-in role may read the setting but not change it.

File: [`ReadOnlyNote.tsx`](../../../apps/web/features/admin/components/ReadOnlyNote.tsx). The default export. Imported by 3 files of the web app. No test imports it.

Used in: `features/admin/components/FreeProgramPanel.tsx`, `features/admin/components/UpgradeAccessPanel.tsx`, `features/admin/components/UsagePromotionsPanel.tsx`.

Shown on: `/admin`, `/admin/staff/[role]`.

No props.

### RouteEconomicsPanel

File: [`RouteEconomicsPanel.tsx`](../../../apps/web/features/admin/components/RouteEconomicsPanel.tsx). The default export. Imported by 2 files of the web app. Tested in `RouteEconomicsPanel.test.tsx`.

Used in: `app/admin/staff/StaffRoleShell.tsx`, `features/admin/pages/OperatorDashboardPage.tsx`.

Shown on: `/admin`, `/admin/staff/[role]`.

Built from: `BreakerStateBadge`, `RouteDetails`, `Spinner`.

No props.

### RoutingControlPanel

Which managed route serves a model, changed at runtime and staged: the staff cohort first, then a percentage, then everyone, each step past the cohort held to the compiled route's health.

File: [`RoutingControlPanel.tsx`](../../../apps/web/features/admin/components/RoutingControlPanel.tsx). The default export. Imported by 2 files of the web app. Tested in `RoutingControlPanel.test.tsx`.

Used in: `app/admin/staff/StaffRoleShell.tsx`, `features/admin/pages/OperatorDashboardPage.tsx`.

Shown on: `/admin`, `/admin/staff/[role]`.

Built from: `OverrideCard`, `Spinner`; the hooks `useConfirmAction`, `useStepUp`.

No props.

### RoutingHealthPanel

File: [`RoutingHealthPanel.tsx`](../../../apps/web/features/admin/components/RoutingHealthPanel.tsx). The default export. Imported by 2 files of the web app. Tested in `RoutingHealthPanel.test.tsx`.

Used in: `app/admin/staff/StaffRoleShell.tsx`, `features/admin/pages/OperatorDashboardPage.tsx`.

Shown on: `/admin`, `/admin/staff/[role]`.

Built from: `BreakerStateBadge`, `Spinner`.

No props.

### SecurityOperationsPanel

File: [`SecurityOperationsPanel.tsx`](../../../apps/web/features/admin/components/SecurityOperationsPanel.tsx). The default export. Imported by 1 file of the web app. Tested in `SecurityOperationsPanel.test.tsx`.

Used in: `features/admin/pages/OperatorDashboardPage.tsx`.

Shown on: `/admin`.

Built from: `AgiMark`; the hooks `useConfirmAction`, `useSession`, `useStepUp`.

No props.

### ServiceDashboardsPanel

File: [`ServiceDashboardsPanel.tsx`](../../../apps/web/features/admin/components/ServiceDashboardsPanel.tsx). The default export. Imported by 2 files of the web app. Tested in `ServiceDashboardsPanel.test.tsx`.

Used in: `app/admin/staff/StaffRoleShell.tsx`, `features/admin/pages/OperatorDashboardPage.tsx`.

Shown on: `/admin`, `/admin/staff/[role]`.

Built from: `BackendNotice`, `Spinner`.

No props.

### ServiceHealthPanel

File: [`ServiceHealthPanel.tsx`](../../../apps/web/features/admin/components/ServiceHealthPanel.tsx). The default export. Imported by 2 files of the web app. Tested in `ServiceHealthPanel.test.tsx`.

Used in: `app/admin/staff/StaffRoleShell.tsx`, `features/admin/pages/OperatorDashboardPage.tsx`.

Shown on: `/admin`, `/admin/staff/[role]`.

Built from: `Metric`, `Section`, `Spinner`.

No props.

### ServicesPanel

Which service does each job, with what one use costs us.

File: [`SettingsRegistryPanel.tsx`](../../../apps/web/features/admin/components/SettingsRegistryPanel.tsx). Imported by 1 file of the web app. Tested in `SettingsRegistryPanel.test.tsx`.

Used in: `features/admin/pages/OperatorDashboardPage.tsx`.

Shown on: `/admin`.

Built from: `SettingsRegistryPanel`.

No props.

### SettingsRegistryPanel

Every tunable value of the platform in one place: its value, where that came from, its bounds and default, who changed it last, and a rollback to what it replaced.

File: [`SettingsRegistryPanel.tsx`](../../../apps/web/features/admin/components/SettingsRegistryPanel.tsx). The default export. Imported by 2 files of the web app. Tested in `SettingsRegistryPanel.test.tsx`.

Used in: `app/admin/staff/StaffRoleShell.tsx`, `features/admin/pages/OperatorDashboardPage.tsx`.

Shown on: `/admin`, `/admin/staff/[role]`.

Built from: `ServiceRow`, `SettingCard`, `Spinner`; the hooks `useConfirmAction`, `useStepUp`.

| Prop | Type | Default |
| --- | --- | --- |
| `title` | `string` | `'Settings'` |
| `intro` | `string` | `'Values you can change without a deploy. Every change is rec...` |
| `areas` | `readonly SettingArea[]` | `GENERAL_AREAS` |

### StaffAccessPanel

File: [`StaffAccessPanel.tsx`](../../../apps/web/features/admin/components/StaffAccessPanel.tsx). The default export. Imported by 1 file of the web app. Tested in `StaffAccessPanel.test.tsx`.

Used in: `app/admin/staff/page.tsx`.

Shown on: `/admin/staff`.

Built from: `PageTitle`, `Spinner`; the hooks `useConfirmAction`, `useStepUp`.

No props.

### SupportTicketQueuePanel

The support desk's entry on a console page: the live count of each work view, read from the same inbox route the desk uses, and the way in.

File: [`SupportTicketQueuePanel.tsx`](../../../apps/web/features/admin/components/SupportTicketQueuePanel.tsx). The default export. Imported by 2 files of the web app. Tested in `SupportTicketQueuePanel.test.tsx`.

Used in: `app/admin/staff/StaffRoleShell.tsx`, `features/admin/pages/OperatorDashboardPage.tsx`.

Shown on: `/admin`, `/admin/staff/[role]`.

Built from: `EmptyState`, `Spinner`.

No props.

### TestAccountsPanel

File: [`TestAccountsPanel.tsx`](../../../apps/web/features/admin/components/TestAccountsPanel.tsx). The default export. Imported by 2 files of the web app. Tested in `TestAccountsPanel.test.tsx`.

Used in: `app/admin/staff/StaffRoleShell.tsx`, `app/admin/staff/page.tsx`.

Shown on: `/admin/staff`, `/admin/staff/[role]`.

Built from: `Spinner`; the hooks `useConfirmAction`, `useStepUp`.

No props.

### UpgradeAccessPanel

`switchReadOnly` is for a role that reads whether upgrades are open but only manages the codes.

File: [`UpgradeAccessPanel.tsx`](../../../apps/web/features/admin/components/UpgradeAccessPanel.tsx). The default export. Imported by 2 files of the web app. Tested in `UpgradeAccessPanel.test.tsx`.

Used in: `app/admin/staff/StaffRoleShell.tsx`, `features/admin/pages/OperatorDashboardPage.tsx`.

Shown on: `/admin`, `/admin/staff/[role]`.

Built from: `AccessCodes`, `UpgradeSwitch`.

| Prop | Type | Default |
| --- | --- | --- |
| `switchReadOnly` | `boolean` | `false` |

### UsagePromotionsPanel

File: [`UsagePromotionsPanel.tsx`](../../../apps/web/features/admin/components/UsagePromotionsPanel.tsx). The default export. Imported by 2 files of the web app. Tested in `UsagePromotionsPanel.test.tsx`.

Used in: `app/admin/staff/StaffRoleShell.tsx`, `features/admin/pages/OperatorDashboardPage.tsx`.

Shown on: `/admin`, `/admin/staff/[role]`.

Built from: `ReadOnlyNote`, `Spinner`; the hooks `useConfirmAction`, `useStepUp`.

| Prop | Type | Default |
| --- | --- | --- |
| `readOnly` | `boolean` | `false` |

### WaitlistPanel

File: [`WaitlistPanel.tsx`](../../../apps/web/features/admin/components/WaitlistPanel.tsx). The default export. Imported by 1 file of the web app. Tested in `WaitlistPanel.test.tsx`.

Used in: `features/admin/pages/OperatorDashboardPage.tsx`.

Shown on: `/admin`.

Built from: `DemandTable`, `LoadingCard`.

No props.

## `apps/web/features/admin/pages`

### DirectorySyncAdminPage

File: [`DirectorySyncAdminPage.tsx`](../../../apps/web/features/admin/pages/DirectorySyncAdminPage.tsx). The default export. Imported by 2 files of the web app. Tested in `DirectorySyncAdminPage.step-up.test.tsx`, `DirectorySyncAdminPage.test.tsx`.

Used in: `app/admin/directory-sync/page.tsx`, `features/workspace-console/components/WorkspaceIdentityPanels.tsx`.

Shown on: `/admin/directory-sync`, `/workspace/identity`.

Built from: `PageTitle`; the hooks `useConfirmAction`, `useStepUp`, `useUiTranslation`.

| Prop | Type | Default |
| --- | --- | --- |
| `organizationId` | `string` |  |

### OperatorDashboardPage

File: [`OperatorDashboardPage.tsx`](../../../apps/web/features/admin/pages/OperatorDashboardPage.tsx). Imported by 1 file of the web app. Tested in `OperatorDashboardPage.accounts.test.tsx`, `OperatorDashboardPage.feedback.test.tsx`, `OperatorDashboardPage.overview.test.tsx`, `OperatorDashboardPage.tab-hash.test.tsx`.

Used in: `app/admin/page.tsx`.

Shown on: `/admin`.

Built from: `AccountLookupPanel`, `ActionAnswer`, `AdsPanel`, `BackgroundJobsPanel`, `Button`, `ContentReportQueuePanel`, `ContentTakedownPanel`, `CopyrightNoticeQueuePanel` and 35 more; the hooks `useActionAnswer`, `useConfirmAction`, `useStepUp`.

Described in: [pages-account-consoles.md](../../../docs/architecture/web-frontend/pages-account-consoles.md), [responsive-and-accessibility.md](../../../docs/architecture/web-frontend/responsive-and-accessibility.md).

No props.

### PluginModerationPage

File: [`PluginModerationPage.tsx`](../../../apps/web/features/admin/pages/PluginModerationPage.tsx). The default export. Imported by 1 file of the web app. No test imports it.

Used in: `app/admin/plugins/page.tsx`.

Shown on: `/admin/plugins`.

Built from: `LoadingLine`, `PageTitle`, `PluginReviewPanel`, `StatusBadge`, `SubmissionQueue`; the hook `useConfirmAction`.

No props.

### RefundOperationsPage

File: [`RefundOperationsPage.tsx`](../../../apps/web/features/admin/pages/RefundOperationsPage.tsx). The default export. Imported by 1 file of the web app. Tested in `RefundOperationsPage.step-up.test.tsx`, `RefundOperationsPage.test.tsx`.

Used in: `app/admin/refunds/page.tsx`.

Shown on: `/admin/refunds`.

Built from: `PageTitle`, `RequestRow`, `Spinner`; the hooks `useConfirmAction`, `useStepUp`.

No props.

### ReleaseDashboardPage

File: [`ReleaseDashboardPage.tsx`](../../../apps/web/features/admin/pages/ReleaseDashboardPage.tsx). The default export. Imported by 1 file of the web app. Tested in `ReleaseDashboardPage.test.tsx`.

Used in: `app/admin/releases/page.tsx`.

Shown on: `/admin/releases`.

Built from: `Claim`, `PageTitle`, `Spinner`.

No props.

### WorkspaceDeletionPage

File: [`WorkspaceDeletionPage.tsx`](../../../apps/web/features/admin/pages/WorkspaceDeletionPage.tsx). The default export. Imported by 1 file of the web app. Tested in `WorkspaceDeletionPage.test.tsx`.

Used in: `app/admin/workspace-deletion/page.tsx`.

Shown on: `/admin/workspace-deletion`.

Built from: `PageTitle`; the hook `useConfirmAction`.

No props.

## `apps/web/features/ads`

### AdsControls

The Ads controls page body: the last 30 days of ads shown with the reason, the ads the person hid, the topics they turned off, and "Delete ads data".

File: [`AdsControls.tsx`](../../../apps/web/features/ads/AdsControls.tsx). Imported by 1 file of the web app. Tested in `__tests__/AdsControls.test.tsx`.

Used in: `app/settings/ads/page.tsx`.

Shown on: `/settings/ads`.

Built from: `Button`, `PageTitle`, `ProductNoticeHost`; the hooks `useConfirmAction`, `useTranslation`.

Described in: [pages-account-settings.md](../../../docs/architecture/web-frontend/pages-account-settings.md).

| Prop | Type | Default |
| --- | --- | --- |
| `initial` | `AdControlsResponse` | required |
| `adsOn` | `boolean` | required |

### SponsoredSlot

One sponsored card under a freshly finished answer, when the server says so and not otherwise.

File: [`SponsoredSlot.tsx`](../../../apps/web/features/ads/SponsoredSlot.tsx). Imported by 1 file of the web app. Tested in `__tests__/SponsoredSlot.off.test.tsx`, `__tests__/SponsoredSlot.test.tsx`.

Used in: `features/chat/components/messages/MessageBubble.tsx`.

Shown on: 26 pages (1 account, 25 chat).

Built from: `LatestSlot`; the hook `useBillingStore`.

| Prop | Type | Default |
| --- | --- | --- |
| `message` | `SponsoredSlotMessage` | required |
| `isLatestTurn` | `boolean` | required |

## `apps/web/features/agent-computer/components`

### AgentComputerPage

The page the Take over link opens: one agent's computer, full width.

File: [`AgentComputerPage.tsx`](../../../apps/web/features/agent-computer/components/AgentComputerPage.tsx). Imported by 1 file of the web app. Tested in `apps/web/features/agent-computer/__tests__/AgentComputerPage.test.tsx`.

Used in: `app/chat/computer/[agentId]/page.tsx`.

Shown on: `/chat/computer/[agentId]`.

Built from: `Button`, `PageTitle`, `Skeleton`.

| Prop | Type | Default |
| --- | --- | --- |
| `agentId` | `string` | required |
| `agents` | `Pick<AgentsApi, 'get'>` | `agentsApi` |
| `api` | `() => AgentComputerApi` |  |
| `connect` | `ConnectRfb` |  |

### AgentComputerView

File: [`AgentComputerView.tsx`](../../../apps/web/features/agent-computer/components/AgentComputerView.tsx). Imported by 1 file of the web app. Tested in `apps/web/features/agent-computer/__tests__/AgentComputerView.test.tsx`.

Used in: `features/agent-computer/lib/AgentComputerTab.tsx`.

Shown on: 25 chat pages, such as `/chat`, `/chat/[sessionId]`.

Built from: `Button`, `Spinner`; the hook `useAgentComputer`.

Described in: [pages-account-work.md](../../../docs/architecture/web-frontend/pages-account-work.md).

| Prop | Type | Default |
| --- | --- | --- |
| `agentId` | `string` | required |
| `agentName` | `string` | required |
| `api` | `() => AgentComputerApi` |  |
| `connect` | `ConnectRfb` | `connectNoVnc` |
| `className` | `string` |  |

## `apps/web/features/agents/components`

### AgentAvatar

File: [`AgentAvatar.tsx`](../../../apps/web/features/agents/components/AgentAvatar.tsx). Imported by 4 files of the web app. No test imports it.

Used in: `features/agents/components/AgentEditorPage.tsx`, `features/agents/components/AgentThreadHeader.tsx`, `features/agents/components/AgentThreadIntro.tsx`, `features/agents/components/AgentsPage.tsx`.

Shown on: 25 chat pages, such as `/chat`, `/chat/[sessionId]`.

| Prop | Type | Default |
| --- | --- | --- |
| `icon` | `string` | required |
| `accentColor` | `string` |  |
| `size` | `keyof typeof FRAME` | `'md'` |

### AgentConfigForm

File: [`AgentConfigForm.tsx`](../../../apps/web/features/agents/components/AgentConfigForm.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/agents/components/AgentEditorPage.tsx`.

Shown on: `/chat/agents/[id]/edit`, `/chat/agents/new`.

Built from: `AgentSkillSelection`, `AgentWebsitesField`, `CapabilitySwitch`, `Input`, `Label`, `SelectionField`, `Textarea`.

Described in: [pages-account-work.md](../../../docs/architecture/web-frontend/pages-account-work.md).

| Prop | Type | Default |
| --- | --- | --- |
| `draft` | `AgentConfig` | required |
| `disabled` | `boolean` | required |
| `modelOptions` | `readonly ScheduleModelOption[]` | required |
| `connectors` | `AgentChoiceList` | required |
| `skills` | `AgentChoiceList` | required |
| `onChange` | `(patch: Partial<AgentConfig>) => void` | required |
| `environment` | `AgentEnvironment` | required |
| `showEnvironment` | `boolean` | required |
| `onEnvironmentChange` | `(environment: AgentEnvironment) => void` |  |

### AgentWebsitesField

File: [`AgentConfigForm.tsx`](../../../apps/web/features/agents/components/AgentConfigForm.tsx). Imported by no other file. No test imports it.

Built from: `Button`, `Input`, `WebsiteList`.

| Prop | Type | Default |
| --- | --- | --- |
| `allowed` | `readonly string[]` | required |
| `blocked` | `readonly string[]` | required |
| `disabled` | `boolean` | required |
| `onChange` | `(next: { allowedWebDomains: string[]; blockedWebDomains: string[] }) => void` | required |

### AgentDeploymentsPanel

File: [`AgentDeploymentsPanel.tsx`](../../../apps/web/features/agents/components/AgentDeploymentsPanel.tsx). Imported by 1 file of the web app. Tested in `apps/web/features/agents/__tests__/AgentDeploymentsPanel.test.tsx`.

Used in: `features/agents/components/AgentEditorPage.tsx`.

Shown on: `/chat/agents/[id]/edit`, `/chat/agents/new`.

Built from: `Button`, `DeploymentRow`, `Skeleton`.

| Prop | Type | Default |
| --- | --- | --- |
| `api` | `AgentsApi` | required |
| `agent` | `ManagedCloudAgent` | required |
| `schedules` | `ScheduleApi` | `scheduleApi` |

### AgentEditorPage

Mounts the editor afresh for each roster account, so a reset drops the previous account's agent and unsaved draft, and every reply the editor accepts is bound to the account it was asked for.

File: [`AgentEditorPage.tsx`](../../../apps/web/features/agents/components/AgentEditorPage.tsx). Imported by 2 files of the web app. Tested in `apps/web/features/agents/__tests__/AgentEditorPage.test.tsx`.

Used in: `app/chat/agents/[id]/edit/page.tsx`, `app/chat/agents/new/page.tsx`.

Shown on: `/chat/agents/[id]/edit`, `/chat/agents/new`.

Built from: `AgentEditor`; the hook `useRosterAccount`.

| Prop | Type | Default |
| --- | --- | --- |
| `agentId` | `string \| null` | required |
| `api` | `AgentsApi` | `agentsApi` |

### AgentKnowledgePanel

File: [`AgentKnowledgePanel.tsx`](../../../apps/web/features/agents/components/AgentKnowledgePanel.tsx). Imported by 1 file of the web app. Tested in `apps/web/features/agents/__tests__/AgentKnowledgePanel.test.tsx`.

Used in: `features/agents/components/AgentEditorPage.tsx`.

Shown on: `/chat/agents/[id]/edit`, `/chat/agents/new`.

Built from: `Button`, `Spinner`; the hook `useConfirmAction`.

| Prop | Type | Default |
| --- | --- | --- |
| `api` | `AgentsApi` | required |
| `agentId` | `string` | required |
| `editable` | `boolean` | required |

### AgentActivityPanel

File: [`AgentManagePanel.tsx`](../../../apps/web/features/agents/components/AgentManagePanel.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/agents/components/AgentEditorPage.tsx`.

Shown on: `/chat/agents/[id]/edit`, `/chat/agents/new`.

Built from: `Spinner`.

| Prop | Type | Default |
| --- | --- | --- |
| `api` | `AgentsApi` | required |
| `agent` | `ManagedCloudAgent` | required |

### AgentManagePanel

File: [`AgentManagePanel.tsx`](../../../apps/web/features/agents/components/AgentManagePanel.tsx). Imported by 1 file of the web app. Tested in `apps/web/features/agents/__tests__/AgentManagePanel.test.tsx`.

Used in: `features/agents/components/AgentEditorPage.tsx`.

Shown on: `/chat/agents/[id]/edit`, `/chat/agents/new`.

Built from: `AgentHeaderControls`, `Button`, `Label`; the hook `useConfirmAction`.

| Prop | Type | Default |
| --- | --- | --- |
| `api` | `AgentsApi` | required |
| `agent` | `ManagedCloudAgent` | required |
| `onAgentChange` | `(agent: ManagedCloudAgent) => void` | required |
| `onDeleted` | `() => void` | required |
| `onTransferred` | `() => void` | required |

### AgentPublishPanel

File: [`AgentPublishPanel.tsx`](../../../apps/web/features/agents/components/AgentPublishPanel.tsx). Imported by 1 file of the web app. Tested in `apps/web/features/agents/__tests__/AgentPublishPanel.test.tsx`.

Used in: `features/agents/components/AgentEditorPage.tsx`.

Shown on: `/chat/agents/[id]/edit`, `/chat/agents/new`.

Built from: `Button`, `Checkbox`, `Input`, `Label`, `Spinner`; the hook `useConfirmAction`.

| Prop | Type | Default |
| --- | --- | --- |
| `api` | `AgentsApi` | required |
| `agent` | `ManagedCloudAgent` | required |
| `dirty` | `boolean` | required |
| `onAgentChange` | `(agent: ManagedCloudAgent) => void` | required |
| `onVisibilityChange` | `(agentId: string, visibility: AgentVisibility) => void` | required |
| `onRestored` | `(agent: ManagedCloudAgent) => void` | required |

### AgentSkillSelection

File: [`AgentSkillSelection.tsx`](../../../apps/web/features/agents/components/AgentSkillSelection.tsx). Imported by 1 file of the web app. Tested in `apps/web/features/agents/__tests__/AgentSkillSelection.test.tsx`.

Used in: `features/agents/components/AgentConfigForm.tsx`.

Shown on: `/chat/agents/[id]/edit`, `/chat/agents/new`.

Built from: `Button`, `Input`, `Label`, `RadioGroup`, `RadioGroupItem`, `Spinner`; the hook `useCombobox`.

| Prop | Type | Default |
| --- | --- | --- |
| `list` | `AgentChoiceList` | required |
| `selected` | `string[] \| null` | required |
| `disabled` | `boolean` | required |
| `onChange` | `(next: string[] \| null) => void` | required |

### AgentThreadHeader

The agent's identity where a chat shows its title: avatar, name and status.

File: [`AgentThreadHeader.tsx`](../../../apps/web/features/agents/components/AgentThreadHeader.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/chat/pages/WebChatPage.tsx`.

Shown on: 25 chat pages, such as `/chat`, `/chat/[sessionId]`.

Built from: `AgentAvatar`, `AgentStatusPill`.

| Prop | Type | Default |
| --- | --- | --- |
| `agent` | `ManagedCloudAgent` | required |
| `panelOpen` | `boolean` | required |
| `onTogglePanel` | `() => void` | required |

### AgentThreadTakeOver

Taking over the computer of an agent that has one, from the header of its thread.

File: [`AgentThreadHeader.tsx`](../../../apps/web/features/agents/components/AgentThreadHeader.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/chat/pages/WebChatPage.tsx`.

Shown on: 25 chat pages, such as `/chat`, `/chat/[sessionId]`.

Built from: `AgentHeaderControls`.

| Prop | Type | Default |
| --- | --- | --- |
| `agent` | `ManagedCloudAgent` | required |

### AgentThreadIntro

What an agent's empty thread shows in place of the greeting: who it is and the starters its builder gave it, as a custom GPT's first screen does.

File: [`AgentThreadIntro.tsx`](../../../apps/web/features/agents/components/AgentThreadIntro.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/chat/pages/WebChatPage.tsx`.

Shown on: 25 chat pages, such as `/chat`, `/chat/[sessionId]`.

Built from: `AgentAvatar`.

Described in: [pages-chat.md](../../../docs/architecture/web-frontend/pages-chat.md).

| Prop | Type | Default |
| --- | --- | --- |
| `agent` | `ManagedCloudAgent` | required |
| `onStarter` | `(text: string) => void` | required |

### AgentThreadOpener

`/chat/agents/[id]`: opens the person's thread with the agent (creating it on the first visit) and replaces itself with the thread, so Back from the thread returns to wherever the person came from, not to this page.

File: [`AgentThreadOpener.tsx`](../../../apps/web/features/agents/components/AgentThreadOpener.tsx). Imported by 1 file of the web app. Tested in `apps/web/features/agents/__tests__/AgentThreadOpener.test.tsx`.

Used in: `app/chat/agents/[id]/page.tsx`.

Shown on: `/chat/agents/[id]`.

Built from: `Button`, `PageTitle`, `Spinner`; the hook `useRosterAccount`; the package `next/navigation`.

| Prop | Type | Default |
| --- | --- | --- |
| `agentId` | `string` | required |
| `api` | `AgentsApi` | `agentsApi` |

### AgentThreadPanel

The agent's page of the side panel in its thread: what it is doing, what is coming up, what it remembers, the files it made and, for an agent with one, its cloud computer.

File: [`AgentThreadPanel.tsx`](../../../apps/web/features/agents/components/AgentThreadPanel.tsx). Imported by 1 file of the web app. Tested in `apps/web/features/agents/__tests__/AgentThreadPanel.test.tsx`.

Used in: `features/chat/components/side-panel/ChatSidePanel.tsx`.

Shown on: 25 chat pages, such as `/chat`, `/chat/[sessionId]`.

Built from: `AgentPanelBody`, `Button`; the hook `useAgentRosterStore`.

Described in: [pages-chat-side-panel.md](../../../docs/architecture/web-frontend/pages-chat-side-panel.md).

| Prop | Type | Default |
| --- | --- | --- |
| `agentId` | `string` | required |
| `api` | `AgentsApi` | `agentsApi` |

### AgentsPage

File: [`AgentsPage.tsx`](../../../apps/web/features/agents/components/AgentsPage.tsx). Imported by 1 file of the web app. Tested in `apps/web/features/agents/__tests__/AgentsPage.account-reset.test.tsx`, `apps/web/features/agents/__tests__/AgentsPage.test.tsx`.

Used in: `app/chat/agents/page.tsx`.

Shown on: `/chat/agents`.

Built from: `AgentsSignInRequired`, `AssistantOffer`, `Button`, `PageFrame`, `PageHeader`, `RosterSection`, `Skeleton`, `Spinner` and 1 more; the hooks `useAgentRosterStore`, `useRosterSession`; the package `next/navigation`.

| Prop | Type | Default |
| --- | --- | --- |
| `api` | `AgentsApi` | `agentsApi` |

## `apps/web/features/auth`

### AccountAccessNotice

A suspended account stays signed in so it can appeal, so the way out is a sign-out on the notice itself rather than a sign-in link.

File: [`AccountAccessNotice.tsx`](../../../apps/web/features/auth/AccountAccessNotice.tsx). Imported by 2 files of the web app. No test imports it.

Used in: `app/login/complete/page.tsx`, `features/auth/AccountUnavailableScreen.tsx`.

Shown on: 97 pages (66 account, 26 chat, 5 public).

Built from: `AuthLegalFooter`, `AuthStepFrame`, `PageLink`, `SuspensionAppeal`, `TermsReviewSignOut`.

| Prop | Type | Default |
| --- | --- | --- |
| `denial` | `AccountUnavailableRefusal` | required |
| `signInHref` | `string` | required |

### AccountPolicyLinks

File: [`AccountPolicyLinks.tsx`](../../../apps/web/features/auth/AccountPolicyLinks.tsx). Imported by 1 file of the web app. Tested in `__tests__/AccountPolicyLinks.test.tsx`.

Used in: `app/login/complete/page.tsx`.

Shown on: `/login/complete`.

Built from: `PageLink`.

No props.

### AccountRecoveryForm

File: [`AccountRecoveryForm.tsx`](../../../apps/web/features/auth/AccountRecoveryForm.tsx). Imported by 1 file of the web app. Tested in `__tests__/AccountRecoveryForm.test.tsx`.

Used in: `app/recover/page.tsx`.

Shown on: `/recover`.

Built from: `ContactLink`, `Spinner`.

Described in: [pages-account.md](../../../docs/architecture/web-frontend/pages-account.md).

| Prop | Type | Default |
| --- | --- | --- |
| `initialLoss` | `RecoveryLoss` | required |
| `emailDeliverable` | `boolean` | required |

### AccountStandingGate

Replaces the whole product, runtime mounts included, while the account is refused.

File: [`AccountStandingGate.tsx`](../../../apps/web/features/auth/AccountStandingGate.tsx). Imported by 1 file of the web app. Tested in `AccountStandingGate.test.tsx`.

Used in: `app/ProductRuntimeProviders.tsx`.

Shown on: 96 pages (65 account, 26 chat, 5 public).

Built from: `AccountUnavailableScreen`; the hook `useBillingStore`.

Described in: [implementation.md](../../../docs/architecture/web-frontend/implementation.md), [information-architecture.md](../../../docs/architecture/web-frontend/information-architecture.md), [pages-account.md](../../../docs/architecture/web-frontend/pages-account.md).

| Prop | Type | Default |
| --- | --- | --- |
| `children` | `ReactNode` | required |

### AccountUnavailableScreen

File: [`AccountUnavailableScreen.tsx`](../../../apps/web/features/auth/AccountUnavailableScreen.tsx). Imported by 2 files of the web app. No test imports it.

Used in: `features/auth/AccountStandingGate.tsx`, `features/auth/RefusedAccountScreen.tsx`.

Shown on: 96 pages (65 account, 26 chat, 5 public).

Built from: `AccountAccessNotice`, `AuthLayout`.

| Prop | Type | Default |
| --- | --- | --- |
| `refusal` | `AccountUnavailableRefusal` | required |

### AgeConfirmationStep

The one place a signed-in account is asked its age.

File: [`AgeConfirmationStep.tsx`](../../../apps/web/features/auth/AgeConfirmationStep.tsx). Imported by 2 files of the web app. Tested in `__tests__/AgeConfirmationStep.test.tsx`.

Used in: `app/login/complete/page.tsx`, `app/signup/complete/page.tsx`.

Shown on: `/login/complete`, `/signup/complete`.

Built from: `AgeDataAccessLinks`, `AuthAgeField`, `AuthStepFrame`, `AuthSubmitButton`, `PageLink`; the hooks `useAuthCopy`, `useSignupAgeGate`; the package `next/navigation`.

Described in: [pages-account.md](../../../docs/architecture/web-frontend/pages-account.md).

| Prop | Type | Default |
| --- | --- | --- |
| `surface` | `Extract<AdultEligibilitySurface, 'web-login' \| 'web-signup'>` | `'web-login'` |
| `footer` | `ReactNode` |  |

### AgeDataAccessLinks

An account that cannot use the product still owns what it stored.

File: [`AgeDataAccessLinks.tsx`](../../../apps/web/features/auth/AgeDataAccessLinks.tsx). Imported by 2 files of the web app. No test imports it.

Used in: `features/auth/AgeConfirmationStep.tsx`, `features/auth/AgeIneligibleNotice.tsx`.

Shown on: `/login/complete`, `/signup/complete`.

Built from: `PageLink`.

No props.

### AgeIneligibleNotice

Shown to an account the server holds a refusal for.

File: [`AgeIneligibleNotice.tsx`](../../../apps/web/features/auth/AgeIneligibleNotice.tsx). Imported by 2 files of the web app. Tested in `__tests__/AgeIneligibleNotice.test.tsx`.

Used in: `app/login/complete/page.tsx`, `app/signup/complete/page.tsx`.

Shown on: `/login/complete`, `/signup/complete`.

Built from: `AgeDataAccessLinks`, `AuthStepFrame`, `PageLink`.

| Prop | Type | Default |
| --- | --- | --- |
| `footer` | `ReactNode` |  |

### AuthAgeField

File: [`AuthAgeField.tsx`](../../../apps/web/features/auth/AuthAgeField.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/auth/AgeConfirmationStep.tsx`.

Shown on: `/login/complete`, `/signup/complete`.

Built from: `AuthField`; the hook `useAuthCopy`.

| Prop | Type | Default |
| --- | --- | --- |
| `gate` | `SignupAgeGate` | required |
| `disabled` | `boolean` | required |
| `noticeId` | `string` | required |

### AuthBrand

In the bar the mark stands alone; inside an app window, which has no bar, it carries its name.

File: [`AuthBrand.tsx`](../../../apps/web/features/auth/AuthBrand.tsx). Imported by 1 file of the web app. Tested in `apps/web/shared/components/layout/__tests__/EmbeddedAccountView.test.tsx`, `apps/web/shared/components/layout/__tests__/EmbeddedRecoveryPages.test.tsx`.

Used in: `features/auth/AuthShell.tsx`.

Shown on: 107 pages (74 account, 26 chat, 7 public).

Built from: `AgiMark`; the hook `usePageHref`.

| Prop | Type | Default |
| --- | --- | --- |
| `inBar` | `boolean` | `false` |

### AuthCodeStep

File: [`AuthCodeStep.tsx`](../../../apps/web/features/auth/AuthCodeStep.tsx). Imported by 2 files of the web app. Tested in `__tests__/AuthCodeStep.test.tsx`.

Used in: `features/auth/AuthFlow.tsx`, `features/auth/ConfirmEmailStep.tsx`.

Shown on: `/login`, `/login/complete`, `/signup`.

Built from: `AuthField`, `AuthLegalFooter`, `AuthMethodPicker`, `AuthPhaseStatus`, `AuthStepFrame`, `AuthSubmitButton`; the hooks `useAuthCopy`, `useCountdown`.

| Prop | Type | Default |
| --- | --- | --- |
| `email` | `string` | required |
| `purpose` | `AuthCodeScreen` | `'sign_in'` |
| `phase` | `AuthPhase` | required |
| `error` | `string \| null` | required |
| `fieldError` | `string \| null` | required |
| `resendBlockedSeconds` | `number \| null` | `null` |
| `methods` | `readonly AuthMethodId[]` | `[]` |
| `onSubmit` | `(code: string) => void` | required |
| `onResend` | `() => void` | required |
| `onEditEmail` | `() => void` |  |
| `onChooseMethod` | `(method: AuthMethodId) => void` |  |
| `footer` | `ReactNode` |  |

### AuthDivider

File: [`AuthDivider.tsx`](../../../apps/web/features/auth/AuthDivider.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/auth/AuthEntryStep.tsx`.

Shown on: `/login`, `/signup`.

Built from: the hook `useAuthCopy`.

No props.

### AuthEmailStep

File: [`AuthEmailStep.tsx`](../../../apps/web/features/auth/AuthEmailStep.tsx). Imported by 1 file of the web app. Tested in `__tests__/AuthEmailStep.test.tsx`.

Used in: `features/auth/AuthFlow.tsx`.

Shown on: `/login`, `/signup`.

Built from: `AuthField`, `AuthLegalFooter`, `AuthPhaseStatus`, `AuthSignupAgreement`, `AuthStepFrame`, `AuthSubmitButton`; the hook `useAuthCopy`.

| Prop | Type | Default |
| --- | --- | --- |
| `entry` | `AuthEntry` | required |
| `ready` | `boolean` | required |
| `phase` | `AuthPhase` | required |
| `error` | `string \| null` | required |
| `fieldError` | `string \| null` | required |
| `retryOffered` | `boolean` | `false` |
| `onSubmit` | `(email: string) => void` | required |
| `onRetry` | `() => void` |  |
| `onBack` | `() => void` | required |

### AuthEntryStep

The first screen.

File: [`AuthEntryStep.tsx`](../../../apps/web/features/auth/AuthEntryStep.tsx). Imported by 1 file of the web app. Tested in `__tests__/AuthEntryStep.test.tsx`.

Used in: `features/auth/AuthFlow.tsx`.

Shown on: `/login`, `/signup`.

Built from: `AuthDivider`, `AuthLegalFooter`, `AuthPhaseStatus`, `AuthProviderButtons`, `AuthSignupAgreement`, `AuthStepFrame`, `Spinner`; the hook `useAuthCopy`.

| Prop | Type | Default |
| --- | --- | --- |
| `providers` | `readonly AuthProvider[]` | required |
| `hostWayIn` | `ReactNode` |  |
| `ready` | `boolean` | required |
| `phase` | `AuthPhase` | required |
| `error` | `string \| null` | required |
| `providerPending` | `AuthProviderId \| null` | required |
| `focusHeading` | `boolean` | `false` |
| `onChoose` | `(entry: AuthEntry) => void` | required |
| `onStartProvider` | `(provider: AuthProviderId) => void` | required |
| `passkeySignIn` | `boolean` | `false` |
| `onStartPasskey` | `() => void` |  |

### AuthField

File: [`AuthField.tsx`](../../../apps/web/features/auth/AuthField.tsx). Imported by 5 files of the web app. No test imports it.

Used in: `features/auth/AuthAgeField.tsx`, `features/auth/AuthCodeStep.tsx`, `features/auth/AuthEmailStep.tsx`, `features/auth/AuthPasswordField.tsx` and 1 more.

Shown on: `/login`, `/login/complete`, `/signup`, `/signup/complete`.

| Prop | Type | Default |
| --- | --- | --- |
| `label` | `string` | required |
| `ref` | `Ref<HTMLInputElement>` |  |
| `error` | `ReactNode` |  |
| `hint` | `ReactNode` |  |
| `description` | `ReactNode` |  |
| `trailing` | `ReactNode` |  |

Also takes: `InputHTMLAttributes<HTMLInputElement>`.

### AuthFlow

File: [`AuthFlow.tsx`](../../../apps/web/features/auth/AuthFlow.tsx). Imported by 1 file of the web app. Tested in `__tests__/AuthFlow.accessibility.test.tsx`, `__tests__/AuthFlow.attempt-markers.test.tsx`, `__tests__/AuthFlow.password.test.tsx`, `__tests__/AuthFlow.states.test.tsx`.

Used in: `app/login/AuthEntryScreen.tsx`.

Shown on: `/login`, `/signup`.

Built from: `AuthCodeStep`, `AuthEmailStep`, `AuthEntryStep`, `AuthNewPasswordStep`, `AuthNoticeStep`, `AuthPasswordStep`, `AuthSecondFactorStep`, `IdentityBotProtection`; the hooks `useAuthCopy`, `useBrowserSignInState`, `useIdentityAuthClient`.

Described in: [pages-account.md](../../../docs/architecture/web-frontend/pages-account.md).

| Prop | Type | Default |
| --- | --- | --- |
| `providers` | `readonly AuthProvider[]` | required |
| `passkeySignIn` | `boolean` | `false` |
| `mfaEmailFallback` | `boolean` | `false` |
| `redirects` | `AuthRedirects` | required |
| `hostWayIn` | `ReactNode` |  |

### AuthHiddenUsername

File: [`AuthHiddenUsername.tsx`](../../../apps/web/features/auth/AuthHiddenUsername.tsx). Imported by 2 files of the web app. No test imports it.

Used in: `features/auth/AuthNewPasswordStep.tsx`, `features/auth/AuthPasswordStep.tsx`.

Shown on: `/login`, `/signup`.

| Prop | Type | Default |
| --- | --- | --- |
| `email` | `string` | required |

### AuthLayout

File: [`AuthLayout.tsx`](../../../apps/web/features/auth/AuthLayout.tsx). Imported by 13 files of the web app. Tested in `__tests__/AuthScreens.contract.test.tsx`.

Used in: `app/appeal/page.tsx`, `app/auth/desktop/complete/page.tsx`, `app/auth/desktop/page.tsx`, `app/auth/sso-callback/page.tsx` and 9 more.

Shown on: 107 pages (74 account, 26 chat, 7 public).

Built from: `AuthShell`.

Described in: [overview.md](../../../docs/architecture/web-frontend/overview.md), [pages-account.md](../../../docs/architecture/web-frontend/pages-account.md).

| Prop | Type | Default |
| --- | --- | --- |
| `children` | `ReactNode` | required |
| `embedded` | `boolean` | `false` |

### AuthLegalFooter

File: [`AuthLegalFooter.tsx`](../../../apps/web/features/auth/AuthLegalFooter.tsx). Imported by 10 files of the web app. Tested in `__tests__/AccountPolicyLinks.test.tsx`.

Used in: `app/appeal/page.tsx`, `app/recover/page.tsx`, `features/auth/AccountAccessNotice.tsx`, `features/auth/AuthCodeStep.tsx` and 6 more.

Shown on: 102 pages (69 account, 26 chat, 7 public).

Built from: `PageLink`; the hooks `useAuthCopy`, `useEmbeddedPage`.

Described in: [pages-account.md](../../../docs/architecture/web-frontend/pages-account.md).

No props.

### AuthLongDetail

The line under a heading when it runs to several sentences, set from the left.

File: [`AuthLongDetail.tsx`](../../../apps/web/features/auth/AuthLongDetail.tsx). Imported by 3 files of the web app. No test imports it.

Used in: `app/appeal/page.tsx`, `app/login/not-me/page.tsx`, `app/recover/page.tsx`.

Shown on: `/appeal`, `/login/not-me`, `/recover`.

| Prop | Type | Default |
| --- | --- | --- |
| `children` | `ReactNode` | required |

### AuthMarketingEmailConsent

File: [`AuthMarketingEmailConsent.tsx`](../../../apps/web/features/auth/AuthMarketingEmailConsent.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `app/signup/TermsGate.tsx`.

Shown on: `/login/complete`.

Built from: the hook `useAuthCopy`.

| Prop | Type | Default |
| --- | --- | --- |
| `choice` | `MarketingEmailChoice` | required |
| `disabled` | `boolean` | required |
| `className` | `string` |  |
| `optionalTag` | `boolean` | `false` |

### AuthMethodPicker

File: [`AuthMethodPicker.tsx`](../../../apps/web/features/auth/AuthMethodPicker.tsx). Imported by 2 files of the web app. No test imports it.

Used in: `features/auth/AuthCodeStep.tsx`, `features/auth/AuthPasswordStep.tsx`.

Shown on: `/login`, `/login/complete`, `/signup`.

Built from: `ProviderMark`; the hook `useAuthCopy`.

| Prop | Type | Default |
| --- | --- | --- |
| `methods` | `readonly AuthMethodId[]` | required |
| `providers` | `readonly AuthProvider[]` | `[]` |
| `disabled` | `boolean` | `false` |
| `onChooseMethod` | `(method: AuthMethodId) => void` | required |
| `onChooseProvider` | `(provider: AuthProviderId) => void` |  |

### AuthNewPasswordStep

File: [`AuthNewPasswordStep.tsx`](../../../apps/web/features/auth/AuthNewPasswordStep.tsx). Imported by 1 file of the web app. Tested in `__tests__/AuthNewPasswordStep.test.tsx`.

Used in: `features/auth/AuthFlow.tsx`.

Shown on: `/login`, `/signup`.

Built from: `AuthHiddenUsername`, `AuthLegalFooter`, `AuthPasswordField`, `AuthPhaseStatus`, `AuthStepFrame`, `AuthSubmitButton`; the hook `useAuthCopy`.

| Prop | Type | Default |
| --- | --- | --- |
| `email` | `string` | required |
| `purpose` | `AuthPasswordPurpose` | `'reset'` |
| `phase` | `AuthPhase` | required |
| `error` | `string \| null` | required |
| `fieldError` | `string \| null` | required |
| `onSubmit` | `(password: string) => void` | required |
| `onEditEmail` | `() => void` |  |

### AuthNoticeStep

File: [`AuthNoticeStep.tsx`](../../../apps/web/features/auth/AuthNoticeStep.tsx). Imported by 2 files of the web app. No test imports it.

Used in: `features/auth/AuthFlow.tsx`, `features/auth/AuthProviderCallbackNotice.tsx`.

Shown on: `/auth/sso-callback`, `/login`, `/signup`.

Built from: `AuthLegalFooter`, `AuthStepFrame`, `PageLink`; the hooks `useAuthCopy`, `useCountdown`.

| Prop | Type | Default |
| --- | --- | --- |
| `notice` | `AuthNoticeKind` | required |
| `retryAfterSeconds` | `number \| null` | required |
| `onRestart` | `() => void` |  |
| `restartHref` | `string` |  |

### AuthPasswordField

File: [`AuthPasswordField.tsx`](../../../apps/web/features/auth/AuthPasswordField.tsx). Imported by 2 files of the web app. Tested in `__tests__/AuthCredentialHandling.contract.test.tsx`.

Used in: `features/auth/AuthNewPasswordStep.tsx`, `features/auth/AuthPasswordStep.tsx`.

Shown on: `/login`, `/signup`.

Built from: `AuthField`; the hook `useAuthCopy`.

| Prop | Type | Default |
| --- | --- | --- |
| `label` | `string` | required |
| `name` | `string` | `'password'` |
| `value` | `string` | required |
| `error` | `string \| null` |  |
| `description` | `string` |  |
| `disabled` | `boolean` |  |
| `autoComplete` | `string` | required |
| `autoFocus` | `boolean` | `true` |
| `required` | `boolean` | `true` |
| `onChange` | `(value: string) => void` | required |

### AuthPasswordStep

File: [`AuthPasswordStep.tsx`](../../../apps/web/features/auth/AuthPasswordStep.tsx). Imported by 1 file of the web app. Tested in `__tests__/AuthPasswordStep.test.tsx`.

Used in: `features/auth/AuthFlow.tsx`.

Shown on: `/login`, `/signup`.

Built from: `AuthHiddenUsername`, `AuthLegalFooter`, `AuthMethodPicker`, `AuthPasswordField`, `AuthPhaseStatus`, `AuthStepFrame`, `AuthSubmitButton`, `PageLink`; the hook `useAuthCopy`.

| Prop | Type | Default |
| --- | --- | --- |
| `email` | `string` | required |
| `phase` | `AuthPhase` | required |
| `error` | `string \| null` | required |
| `fieldError` | `string \| null` | required |
| `methods` | `readonly AuthMethodId[]` | `[]` |
| `onSubmit` | `(password: string) => void` | required |
| `onEditEmail` | `() => void` | required |
| `onForgotPassword` | `() => void` | required |
| `onChooseMethod` | `(method: AuthMethodId) => void` | required |

### AuthPhaseStatus

The region is always in the tree: an aria-live node added at the same moment as its text is not announced by most screen readers.

File: [`AuthPhaseStatus.tsx`](../../../apps/web/features/auth/AuthPhaseStatus.tsx). Imported by 7 files of the web app. No test imports it.

Used in: `features/auth/AuthCodeStep.tsx`, `features/auth/AuthEmailStep.tsx`, `features/auth/AuthEntryStep.tsx`, `features/auth/AuthNewPasswordStep.tsx` and 3 more.

Shown on: `/login`, `/login/complete`, `/signup`.

Built from: the hook `useAuthCopy`.

Described in: [pages-account.md](../../../docs/architecture/web-frontend/pages-account.md).

| Prop | Type | Default |
| --- | --- | --- |
| `phase` | `AuthPhase` | required |

### AuthProgress

File: [`AuthProgress.tsx`](../../../apps/web/features/auth/AuthProgress.tsx). Imported by 2 files of the web app. No test imports it.

Used in: `app/login/complete/StaleSessionRecovery.tsx`, `app/signup/complete/RecordTermsAcceptance.tsx`.

Shown on: `/login/complete`, `/signup/complete`.

Built from: `Spinner`.

| Prop | Type | Default |
| --- | --- | --- |
| `label` | `string` | required |

### AuthProviderButtons

File: [`AuthProviderButtons.tsx`](../../../apps/web/features/auth/AuthProviderButtons.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/auth/AuthEntryStep.tsx`.

Shown on: `/login`, `/signup`.

Built from: `ProviderMark`, `Spinner`; the hook `useAuthCopy`.

| Prop | Type | Default |
| --- | --- | --- |
| `providers` | `readonly AuthProvider[]` | required |
| `pending` | `AuthProviderId \| null` | required |
| `disabled` | `boolean` | `false` |
| `lastUsed` | `AuthProviderId \| null` | `null` |
| `lastUsedLabel` | `string` |  |
| `onStart` | `(provider: AuthProviderId) => void` | required |
| `describedBy` | `string` |  |

### AuthProviderCallbackNotice

File: [`AuthProviderCallbackNotice.tsx`](../../../apps/web/features/auth/AuthProviderCallbackNotice.tsx). Imported by 1 file of the web app. Tested in `__tests__/AuthProviderCallbackNotice.test.tsx`.

Used in: `app/auth/sso-callback/page.tsx`.

Shown on: `/auth/sso-callback`.

Built from: `AuthNoticeStep`.

| Prop | Type | Default |
| --- | --- | --- |
| `notice` | `AuthNoticeKind` | required |
| `retryHref` | `string` | required |

### AuthSecondFactorStep

File: [`AuthSecondFactorStep.tsx`](../../../apps/web/features/auth/AuthSecondFactorStep.tsx). Imported by 1 file of the web app. Tested in `__tests__/AuthSecondFactorStep.test.tsx`.

Used in: `features/auth/AuthFlow.tsx`.

Shown on: `/login`, `/signup`.

Built from: `AuthField`, `AuthLegalFooter`, `AuthPhaseStatus`, `AuthStepFrame`, `AuthSubmitButton`, `PageLink`; the hook `useAuthCopy`.

| Prop | Type | Default |
| --- | --- | --- |
| `factor` | `AuthSecondFactor` | required |
| `alternatives` | `readonly AuthSecondFactor[]` | `[]` |
| `phase` | `AuthPhase` | required |
| `error` | `string \| null` | required |
| `fieldError` | `string \| null` | required |
| `onSubmit` | `(code: string) => void` | required |
| `onUseFactor` | `(factor: AuthSecondFactor) => void` |  |
| `onEditEmail` | `() => void` | required |

### AuthShell

File: [`AuthShell.tsx`](../../../apps/web/features/auth/AuthShell.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/auth/AuthLayout.tsx`.

Shown on: 107 pages (74 account, 26 chat, 7 public).

Built from: `AuthBrand`, `EntryBar`, `Squares`; the hook `useEmbeddedPage`.

Described in: [components.md](../../../docs/architecture/web-frontend/components.md).

| Prop | Type | Default |
| --- | --- | --- |
| `children` | `ReactNode` | required |
| `embedded` | `boolean` | required |

### AuthSignupAgreement

File: [`AuthSignupAgreement.tsx`](../../../apps/web/features/auth/AuthSignupAgreement.tsx). Imported by 2 files of the web app. No test imports it.

Used in: `features/auth/AuthEmailStep.tsx`, `features/auth/AuthEntryStep.tsx`.

Shown on: `/login`, `/signup`.

Built from: `PageLink`; the hook `useAuthCopy`.

| Prop | Type | Default |
| --- | --- | --- |
| `id` | `string` |  |

### AuthStepFrame

File: [`AuthStepFrame.tsx`](../../../apps/web/features/auth/AuthStepFrame.tsx). Imported by 20 files of the web app. No test imports it.

Used in: `app/appeal/page.tsx`, `app/auth/desktop/DesktopSignInHandoff.tsx`, `app/auth/desktop/complete/DesktopSignInComplete.tsx`, `app/login/complete/StaleSessionRecovery.tsx` and 16 more.

Shown on: 107 pages (74 account, 26 chat, 7 public).

Described in: [pages-account.md](../../../docs/architecture/web-frontend/pages-account.md).

| Prop | Type | Default |
| --- | --- | --- |
| `heading` | `string` | required |
| `detail` | `ReactNode` |  |
| `children` | `ReactNode` | required |
| `footer` | `ReactNode` |  |
| `focusHeading` | `boolean` | `false` |

### AuthSubmitButton

File: [`AuthSubmitButton.tsx`](../../../apps/web/features/auth/AuthSubmitButton.tsx). Imported by 6 files of the web app. No test imports it.

Used in: `features/auth/AgeConfirmationStep.tsx`, `features/auth/AuthCodeStep.tsx`, `features/auth/AuthEmailStep.tsx`, `features/auth/AuthNewPasswordStep.tsx` and 2 more.

Shown on: `/login`, `/login/complete`, `/signup`, `/signup/complete`.

Built from: `Spinner`; the hook `useAuthCopy`.

| Prop | Type | Default |
| --- | --- | --- |
| `label` | `string` | required |
| `busy` | `boolean` | `false` |
| `disabled` | `boolean` | `false` |
| `describedBy` | `string` |  |

### ConfirmEmailStep

File: [`ConfirmEmailStep.tsx`](../../../apps/web/features/auth/ConfirmEmailStep.tsx). Imported by 1 file of the web app. Tested in `__tests__/ConfirmEmailStep.test.tsx`.

Used in: `app/login/complete/page.tsx`.

Shown on: `/login/complete`.

Built from: `AuthCodeStep`, `AuthPhaseStatus`, `AuthStepFrame`; the hooks `useAuthCopy`, `usePrimaryEmailConfirmation`; the package `next/navigation`.

| Prop | Type | Default |
| --- | --- | --- |
| `footer` | `ReactNode` | required |

### IdentityBotProtection

File: [`IdentityAuthAdapter.tsx`](../../../apps/web/features/auth/IdentityAuthAdapter.tsx). Imported by 2 files of the web app. Tested in `__tests__/AuthAccessibility.contract.test.tsx`, `__tests__/AuthFlow.accessibility.test.tsx`, `__tests__/AuthFlow.attempt-markers.test.tsx`, `__tests__/AuthFlow.password.test.tsx`, `__tests__/AuthFlow.states.test.tsx`.

Used in: `app/auth/sso-callback/page.tsx`, `features/auth/AuthFlow.tsx`.

Shown on: `/auth/sso-callback`, `/login`, `/signup`.

No props.

### IdentitySsoCallback

File: [`IdentityAuthAdapter.tsx`](../../../apps/web/features/auth/IdentityAuthAdapter.tsx). Imported by 1 file of the web app. Tested in `__tests__/AuthFlow.password.test.tsx`, `__tests__/IdentityAuthAdapter.test.tsx`.

Used in: `app/auth/sso-callback/page.tsx`.

Shown on: `/auth/sso-callback`.

Built from: the package `@clerk/nextjs`.

| Prop | Type | Default |
| --- | --- | --- |
| `loginUrl` | `string` | required |
| `signupUrl` | `string` | required |
| `loginCompleteUrl` | `string` | required |
| `signUpCompleteUrl` | `string` | required |

### ProviderMark

File: [`ProviderMark.tsx`](../../../apps/web/features/auth/ProviderMark.tsx). Imported by 2 files of the web app. No test imports it.

Used in: `features/auth/AuthMethodPicker.tsx`, `features/auth/AuthProviderButtons.tsx`.

Shown on: `/login`, `/login/complete`, `/signup`.

Described in: [components.md](../../../docs/architecture/web-frontend/components.md), [design-system.md](../../../docs/architecture/web-frontend/design-system.md).

| Prop | Type | Default |
| --- | --- | --- |
| `provider` | `AuthProviderId` | required |

### SessionEndedNotice

Why a page that was signed in a moment ago asks for a sign-in: its session was ended elsewhere.

File: [`SessionEndedNotice.tsx`](../../../apps/web/features/auth/SessionEndedNotice.tsx). Imported by 2 files of the web app. Tested in `__tests__/SessionEndedNotice.test.tsx`.

Used in: `app/login/AuthEntryScreen.tsx`, `features/chat/guest/GuestChat.tsx`.

Shown on: 25 pages (2 account, 23 chat).

Built from: the hook `useAuthCopy`.

| Prop | Type | Default |
| --- | --- | --- |
| `className` | `string` | required |

### StepUpDialog

File: [`StepUpDialog.tsx`](../../../apps/web/features/auth/StepUpDialog.tsx). Imported by 1 file of the web app. Tested in `__tests__/StepUpDialog.test.tsx`.

Used in: `features/settings/hooks/useStepUp.tsx`.

Shown on: every page.

Built from: `Button`, `Dialog`, `DialogContent`, `DialogDescription`, `DialogFooter`, `DialogHeader`, `DialogTitle`, `Input` and 1 more; the hooks `useAuthCopy`, `useSessionReverification`, `useSignOut`.

Described in: [pages-account-settings.md](../../../docs/architecture/web-frontend/pages-account-settings.md).

| Prop | Type | Default |
| --- | --- | --- |
| `open` | `boolean` | required |
| `authority` | `RequestAuthority` |  |
| `action` | `StepUpAction \| null` | required |
| `consequence` | `string` | required |
| `resourceId` | `string \| null` | `null` |
| `level` | `StepUpLevel \| null` | required |
| `onCancel` | `() => void` | required |
| `onSatisfied` | `(token: string) => void \| Promise<void>` | required |

### SuspensionAppeal

File: [`SuspensionAppeal.tsx`](../../../apps/web/features/auth/SuspensionAppeal.tsx). Imported by 2 files of the web app. Tested in `__tests__/SuspensionAppeal.test.tsx`.

Used in: `app/appeal/page.tsx`, `features/auth/AccountAccessNotice.tsx`.

Shown on: 98 pages (66 account, 26 chat, 6 public).

Built from: `AppealThread`, `ContactLink`, `Spinner`.

Described in: [pages-account.md](../../../docs/architecture/web-frontend/pages-account.md).

| Prop | Type | Default |
| --- | --- | --- |
| `signedIn` | `true \| false` | required |
| `emailDeliverable` | `never \| boolean` |  |

## `apps/web/features/billing/components`

### AutoReloadPanel

File: [`AutoReloadPanel.tsx`](../../../apps/web/features/billing/components/AutoReloadPanel.tsx). Imported by 1 file of the web app. Tested in `AutoReloadPanel.test.tsx`.

Used in: `features/settings/sections/BillingSection.tsx`.

Shown on: 98 pages (66 account, 27 chat, 5 public).

Built from: `Button`, `SettingName`, `Switch`; the hook `useConfirmAction`.

Described in: [pages-account-settings.md](../../../docs/architecture/web-frontend/pages-account-settings.md).

| Prop | Type | Default |
| --- | --- | --- |
| `onAddPaymentMethod` | `() => void` | required |
| `portalPending` | `boolean` | required |

### BillingPaymentHistory

File: [`BillingPaymentHistory.tsx`](../../../apps/web/features/billing/components/BillingPaymentHistory.tsx). Imported by 2 files of the web app. No test imports it.

Used in: `app/billing/invoices/page.tsx`, `features/settings/sections/BillingSection.tsx`.

Shown on: 98 pages (66 account, 27 chat, 5 public).

Built from: `Button`.

| Prop | Type | Default |
| --- | --- | --- |
| `refreshKey` | `number` | required |
| `onlyWithPurchases` | `boolean` | `false` |

### BillingPlanNotices

File: [`BillingPlanNotices.tsx`](../../../apps/web/features/billing/components/BillingPlanNotices.tsx). Imported by 2 files of the web app. Tested in `__tests__/BillingPlanNotices.past-due-link.test.tsx`.

Used in: `features/billing/components/OwnPlanPanel.tsx`, `features/settings/sections/BillingSection.tsx`.

Shown on: 98 pages (66 account, 27 chat, 5 public).

Built from: `Button`, `Notice`.

Described in: [pages-account-settings.md](../../../docs/architecture/web-frontend/pages-account-settings.md).

| Prop | Type | Default |
| --- | --- | --- |
| `planLabel` | `string` | required |
| `status` | `string` | required |
| `billingSource` | `string \| null` | required |
| `isEnterprise` | `boolean` | required |
| `periodEndSeconds` | `number \| null` | required |
| `cancelAtPeriodEnd` | `boolean` | required |
| `planState` | `PlanChangeState \| null` | required |
| `catalogPriceLabel` | `string \| null` | required |
| `paymentMethodLabel` | `string \| null` | required |
| `openInvoice` | `OpenInvoiceLink \| null` | required |
| `dispute` | `OpenDispute \| null` | `null` |
| `disputeUnknown` | `boolean` | `false` |
| `actionPending` | `boolean` | required |
| `actionError` | `string \| null` | required |
| `portalPending` | `boolean` | required |
| `onResume` | `() => void` | required |
| `onOpenPortal` | `() => void` | required |
| `onSwitchToMonthly` | `() => void` |  |

### DowngradeReviewDialog

File: [`DowngradeReviewDialog.tsx`](../../../apps/web/features/billing/components/DowngradeReviewDialog.tsx). Imported by 2 files of the web app. No test imports it.

Used in: `app/pricing/page.tsx`, `features/settings/sections/BillingSection.tsx`.

Shown on: 99 pages (66 account, 27 chat, 6 public).

Built from: `Button`, `ChangeRows`, `Dialog`, `DialogContent`, `DialogDescription`, `DialogFooter`, `DialogHeader`, `DialogTitle` and 1 more.

Described in: [pages-account-settings.md](../../../docs/architecture/web-frontend/pages-account-settings.md).

| Prop | Type | Default |
| --- | --- | --- |
| `open` | `boolean` | required |
| `initialPlan` | `SelfServeIndividualPlanTier \| null` | `null` |
| `onClose` | `() => void` | required |
| `onScheduled` | `(state: PlanChangeState) => void` | required |

### OwnPlanPanel

The plan a seat holder pays for themselves.

File: [`OwnPlanPanel.tsx`](../../../apps/web/features/billing/components/OwnPlanPanel.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/settings/sections/BillingSection.tsx`.

Shown on: 98 pages (66 account, 27 chat, 5 public).

Built from: `BillingPlanNotices`, `Button`.

| Prop | Type | Default |
| --- | --- | --- |
| `plan` | `MeOwnSubscription` | required |
| `statusLabel` | `string` | required |
| `openInvoice` | `OpenInvoiceLink \| null` | required |
| `disputed` | `boolean` | required |
| `disputeUnknown` | `boolean` | required |
| `portalPending` | `boolean` | required |
| `onOpenPortal` | `() => void` | required |
| `onCancel` | `() => void` | required |

### PendingCheckoutConfirmation

File: [`PendingCheckoutConfirmation.tsx`](../../../apps/web/features/billing/components/PendingCheckoutConfirmation.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `app/AppRuntimeMounts.tsx`.

Shown on: 96 pages (65 account, 26 chat, 5 public).

Built from: the hook `useBillingStore`; the package `next/navigation`.

No props.

### PlanOwnerNotice

Who looks after a plan that cannot be changed here, and where to go to change it.

File: [`PlanOwnerNotice.tsx`](../../../apps/web/features/billing/components/PlanOwnerNotice.tsx). Imported by 2 files of the web app. No test imports it.

Used in: `app/upgrade/UpgradeChooser.tsx`, `app/upgrade/[plan]/UpgradeOrderScreen.tsx`.

Shown on: `/upgrade`, `/upgrade/[plan]`.

Described in: [pages-account-settings.md](../../../docs/architecture/web-frontend/pages-account-settings.md).

| Prop | Type | Default |
| --- | --- | --- |
| `plan` | `VisibleBillingOwnership \| null` | required |

### SeatCountInput

A seat count that can be emptied and typed over.

File: [`SeatCountInput.tsx`](../../../apps/web/features/billing/components/SeatCountInput.tsx). Imported by 2 files of the web app. No test imports it.

Used in: `app/pricing/page.tsx`, `features/site/organisations/SeatOrder.tsx`.

Shown on: `/pricing`, `/teams`.

| Prop | Type | Default |
| --- | --- | --- |
| `id` | `string` | required |
| `className` | `string` |  |
| `min` | `number` | required |
| `max` | `number` | required |
| `value` | `number` | required |
| `onChange` | `(seats: number) => void` | required |

### TopUpPanel

File: [`TopUpPanel.tsx`](../../../apps/web/features/billing/components/TopUpPanel.tsx). Imported by 2 files of the web app. No test imports it.

Used in: `features/chat/components/WorkUsageCard.tsx`, `features/settings/sections/BillingSection.tsx`.

Shown on: 98 pages (66 account, 27 chat, 5 public).

Built from: `Button`, `UpgradePrompt`.

| Prop | Type | Default |
| --- | --- | --- |
| `tier` | `string` | required |
| `canBuy` | `boolean` | required |

### UpgradeConfirmDialog

File: [`UpgradeConfirmDialog.tsx`](../../../apps/web/features/billing/components/UpgradeConfirmDialog.tsx). Imported by 3 files of the web app. Tested in `UpgradeConfirmDialog.test.tsx`, `__tests__/UpgradeConfirmDialog.receipt.test.tsx`.

Used in: `app/pricing/page.tsx`, `features/billing/hooks/useUpgradePlanFlow.tsx`, `features/settings/sections/TeamSection.tsx`.

Shown on: 99 pages (66 account, 27 chat, 6 public).

Built from: `Button`, `Dialog`, `DialogContent`, `DialogDescription`, `DialogFooter`, `DialogHeader`, `DialogTitle`, `Spinner` and 1 more.

Described in: [pages-account-settings.md](../../../docs/architecture/web-frontend/pages-account-settings.md).

| Prop | Type | Default |
| --- | --- | --- |
| `request` | `UpgradeConfirmRequest \| null` | required |
| `onCancel` | `() => void` | required |
| `onConfirmed` | `() => void` | required |

### UpgradeOrderPanel

File: [`UpgradeOrderPanel.tsx`](../../../apps/web/features/billing/components/UpgradeOrderPanel.tsx). Imported by 1 file of the web app. Tested in `UpgradeOrderPanel.test.tsx`, `UpgradeOrderPanel.waitlist.test.tsx`.

Used in: `app/upgrade/[plan]/UpgradeOrderScreen.tsx`.

Shown on: `/upgrade/[plan]`.

Built from: `Button`, `ServiceNotices`, `UpgradePromotionCode`, `UpgradeWaitlistPanel`; the hooks `useAuthStore`, `useBillingStore`, `useRecheckWhile`, `useUpgradeWaitlistStatus`.

| Prop | Type | Default |
| --- | --- | --- |
| `plan` | `SelfServeIndividualPlanTier` | required |
| `returnPath` | `string` | required |
| `onUpgraded` | `() => void` |  |

### UpgradePromotionCode

File: [`UpgradePromotionCode.tsx`](../../../apps/web/features/billing/components/UpgradePromotionCode.tsx). Imported by 2 files of the web app. No test imports it.

Used in: `features/billing/components/UpgradeConfirmDialog.tsx`, `features/billing/components/UpgradeOrderPanel.tsx`.

Shown on: 99 pages (66 account, 27 chat, 6 public).

Built from: `Button`.

| Prop | Type | Default |
| --- | --- | --- |
| `inputId` | `string` | required |
| `promotion` | `UpgradePromotionSummary \| null` | required |
| `pending` | `boolean` | required |
| `error` | `string \| null` | required |
| `onApply` | `(code: string) => void` | required |
| `onRemove` | `() => void` | required |

### UpgradeWaitlistDialog

File: [`UpgradeWaitlistDialog.tsx`](../../../apps/web/features/billing/components/UpgradeWaitlistDialog.tsx). Imported by 2 files of the web app. Tested in `UpgradeWaitlistDialog.test.tsx`.

Used in: `app/pricing/page.tsx`, `features/billing/hooks/useUpgradePlanFlow.tsx`.

Shown on: 36 pages (10 account, 25 chat, 1 public).

Built from: `UpgradeWaitlistDialogContent`.

Described in: [pages-account-settings.md](../../../docs/architecture/web-frontend/pages-account-settings.md).

| Prop | Type | Default |
| --- | --- | --- |
| `request` | `UpgradeWaitlistRequest \| null` | required |
| `joinOnOpen` | `boolean` | `false` |
| `onClose` | `() => void` | required |
| `onAccessGranted` | `(request: UpgradeWaitlistRequest) => Promise<void>` | required |

### UpgradeWaitlistPanel

File: [`UpgradeWaitlistDialog.tsx`](../../../apps/web/features/billing/components/UpgradeWaitlistDialog.tsx). Imported by 1 file of the web app. Tested in `UpgradeOrderPanel.test.tsx`, `UpgradeWaitlistDialog.test.tsx`.

Used in: `features/billing/components/UpgradeOrderPanel.tsx`.

Shown on: `/upgrade/[plan]`.

Built from: `UpgradeWaitlistForm`; the hook `useUpgradeWaitlist`.

| Prop | Type | Default |
| --- | --- | --- |
| `request` | `UpgradeWaitlistRequest` | required |
| `onAccessGranted` | `(request: UpgradeWaitlistRequest) => Promise<void>` | required |

## `apps/web/features/code`

### CloudCodePage

File: [`CloudCodePage.tsx`](../../../apps/web/features/code/CloudCodePage.tsx). Imported by 1 file of the web app. Tested in `CloudCodePage.test.tsx`.

Used in: `features/code/CodeTab.tsx`.

Shown on: `/code`, `/code/[sessionId]`.

Built from: `CodeComposerDraftProvider`, `OwnedCloudCodePage`; the hooks `useDefaultRoutingProfile`, `useSession`.

Described in: [coverage.md](../../../docs/architecture/web-frontend/coverage.md), [overview.md](../../../docs/architecture/web-frontend/overview.md), [pages-account-code.md](../../../docs/architecture/web-frontend/pages-account-code.md).

| Prop | Type | Default |
| --- | --- | --- |
| `api` | `CloudCodeApi` |  |
| `sessionId` | `string` |  |
| `pane` | `CodePaneControls` |  |

### CodeComposerDraftProvider

File: [`CodeComposerDrafts.tsx`](../../../apps/web/features/code/CodeComposerDrafts.tsx). Imported by 2 files of the web app. Tested in `CloudCodePage.test.tsx`.

Used in: `app/code/layout.tsx`, `features/code/CloudCodePage.tsx`.

Shown on: 5 account pages, such as `/code`, `/code/[sessionId]`.

Built from: `AccountCodeComposerDrafts`; the hook `useSession`.

| Prop | Type | Default |
| --- | --- | --- |
| `children` | `ReactNode` | required |

### CodeTab

The Code tab.

File: [`CodeTab.tsx`](../../../apps/web/features/code/CodeTab.tsx). Imported by 2 files of the web app. Tested in `CodeTab.test.tsx`.

Used in: `app/code/[sessionId]/page.tsx`, `app/code/page.tsx`.

Shown on: `/code`, `/code/[sessionId]`.

Built from: `AgiCodeSurface`, `CloudCodePage`, `OpenAgiCodeProvider`, `RouteLoading`; the hooks `useAgiCodePresence`, `useDesktopHost`; the package `next/navigation`.

Described in: [overview.md](../../../docs/architecture/web-frontend/overview.md), [pages-account-code.md](../../../docs/architecture/web-frontend/pages-account-code.md).

| Prop | Type | Default |
| --- | --- | --- |
| `api` | `CloudCodeApi` |  |
| `sessionId` | `string` |  |
| `pane` | `CodePaneControls` |  |

### SharedCodeSessionPage

File: [`SharedCodeSessionPage.tsx`](../../../apps/web/features/code/SharedCodeSessionPage.tsx). Imported by 1 file of the web app. Tested in `SharedCodeSessionPage.test.tsx`.

Used in: `app/code/shared/[token]/page.tsx`.

Shown on: `/code/shared/[token]`.

Built from: `OwnedSharedCodeSessionPage`; the hook `useSession`.

| Prop | Type | Default |
| --- | --- | --- |
| `token` | `string` | required |
| `api` | `CloudCodeApi` |  |

## `apps/web/features/code/components`

### AgiCodeSurface

The Code tab in an app that carries AGI Code.

File: [`AgiCodeSurface.tsx`](../../../apps/web/features/code/components/AgiCodeSurface.tsx). Imported by 1 file of the web app. Tested in `AgiCodeSurface.test.tsx`.

Used in: `features/code/CodeTab.tsx`.

Shown on: `/code`, `/code/[sessionId]`.

Built from: `ProductNoticeHost`, `Spinner`, `SurfaceSwitch`, `WebAppShell`; the hooks `useNativeViewPlace`, `useSettingsModal`, `useTranslation`; the package `next/navigation`.

Described in: [pages-account-code.md](../../../docs/architecture/web-frontend/pages-account-code.md).

No props.

### ApprovalPrompt

One request that waits for a yes or a no.

File: [`ApprovalPrompt.tsx`](../../../apps/web/features/code/components/ApprovalPrompt.tsx). Imported by 2 files of the web app. No test imports it.

Used in: `features/code/components/CloudApprovalCard.tsx`, `features/code/components/LocalApprovalCard.tsx`.

Shown on: `/code`, `/code/[sessionId]`, `/dev/agi-code-prompts`.

Built from: `ApprovalAnswers`, `ArrivalAnnouncement`; the hooks `useApplePlatform`, `usePromptKeyGuard`.

Described in: [pages-account-code.md](../../../docs/architecture/web-frontend/pages-account-code.md).

| Prop | Type | Default |
| --- | --- | --- |
| `title` | `string` | required |
| `summary` | `string \| null` | `null` |
| `code` | `string` | required |
| `details` | `readonly string[]` | `[]` |
| `facts` | `readonly string[]` | required |
| `deny` | `ApprovalPromptAnswer` | required |
| `allow` | `ApprovalPromptAnswer` | required |
| `more` | `readonly ApprovalFurtherAnswer[]` | `[]` |
| `onWrite` | `(() => void) \| undefined` |  |
| `status` | `string \| null` | `null` |
| `error` | `string \| null` | `null` |
| `waiting` | `number` | required |
| `testId` | `string` | required |

### ArrivalAnnouncement

Tells a screen reader that a prompt arrived.

File: [`ArrivalAnnouncement.tsx`](../../../apps/web/features/code/components/ArrivalAnnouncement.tsx). Imported by 2 files of the web app. No test imports it.

Used in: `features/code/components/ApprovalPrompt.tsx`, `features/code/components/LocalQuestionCard.tsx`.

Shown on: `/code`, `/code/[sessionId]`, `/dev/agi-code-prompts`.

| Prop | Type | Default |
| --- | --- | --- |
| `text` | `string` | required |

### CloudApprovalCard

A command a cloud task waits on.

File: [`CloudApprovalCard.tsx`](../../../apps/web/features/code/components/CloudApprovalCard.tsx). Imported by 2 files of the web app. Tested in `LocalApprovalCard.test.tsx`.

Used in: `app/dev/agi-code-prompts/PromptsHarness.tsx`, `features/code/CloudCodePage.tsx`.

Shown on: `/code`, `/code/[sessionId]`, `/dev/agi-code-prompts`.

Built from: `ApprovalPrompt`.

| Prop | Type | Default |
| --- | --- | --- |
| `approval` | `CodeApprovalPrompt` | required |
| `waiting` | `number` | required |
| `busy` | `boolean` | required |
| `onDecide` | `(approval: CodeApprovalPrompt, decision: 'approve' \| 'reject') => void` | required |
| `onWrite` | `(() => void) \| undefined` |  |

### CloudModelChip

The model a cloud session's next turn runs on.

File: [`CloudModelChip.tsx`](../../../apps/web/features/code/components/CloudModelChip.tsx). Imported by 1 file of the web app. Tested in `CloudModelChip.test.tsx`.

Used in: `features/code/components/CodeComposer.tsx`.

Shown on: `/code`, `/code/[sessionId]`.

Built from: `CodeModelPanel`; the hooks `useChatModelStore`, `useModelFavourites`, `useModelPlanAdmission`, `useModelStore`.

| Prop | Type | Default |
| --- | --- | --- |
| `disabled` | `boolean` | `false` |

### CodeChangeChip

The end of a turn's work: each file it changed with its line counts, and Undo.

File: [`CodeChangeChip.tsx`](../../../apps/web/features/code/components/CodeChangeChip.tsx). Imported by 1 file of the web app. Tested in `CodeTurnSteps.test.tsx`.

Used in: `features/code/components/CodeTranscript.tsx`.

Shown on: `/code`, `/code/[sessionId]`, `/code/shared/[token]`.

Built from: `FileRow`, `LineCounts`; the hook `useConfirmAction`.

| Prop | Type | Default |
| --- | --- | --- |
| `steps` | `readonly Pick<CloudCodeAgentStep, 'change'>[]` | required |
| `onOpenFile` | `((path: string) => void) \| undefined` |  |
| `onUndo` | `((paths: string[]) => Promise<boolean>) \| undefined` |  |
| `confirmUndo` | `boolean \| undefined` | `true` |
| `undoBasis` | `'commit' \| 'checkpoint' \| undefined` | `'commit'` |
| `laterEdits` | `readonly string[] \| undefined` | `[]` |

### CodeChangesPanel

File: [`CodeChangesPanel.tsx`](../../../apps/web/features/code/components/CodeChangesPanel.tsx). Imported by 1 file of the web app. Tested in `CodeChangesPanel.test.tsx`.

Used in: `features/code/components/CodeSessionAside.tsx`.

Shown on: `/code`, `/code/[sessionId]`.

Built from: `AgentCommandBlock`, `ChangedFile`, `ContextSection`, `DropdownMenu`, `DropdownMenuCheckboxItem`, `DropdownMenuContent`, `DropdownMenuLabel`, `DropdownMenuTrigger` and 4 more; the hooks `useConfirmAction`, `useShowTerminal`.

Described in: [pages-account-code.md](../../../docs/architecture/web-frontend/pages-account-code.md).

| Prop | Type | Default |
| --- | --- | --- |
| `session` | `CloudCodeSession` | required |
| `entries` | `CloudCodeTerminalEntry[]` | required |
| `turns` | `readonly CodeTurnRecord[]` | required |
| `runtimes` | `readonly CloudCodeRuntime[]` | required |
| `contextWindow` | `number \| null` | required |
| `outputPaths` | `readonly string[]` | required |
| `onOpenFile` | `(path: string) => void` | required |
| `onAddRepository` | `(() => void) \| undefined` |  |
| `compact` | `boolean` | `false` |
| `canRun` | `boolean` | required |
| `committing` | `boolean` | required |
| `commitNotice` | `string \| null` | required |
| `running` | `boolean` | required |
| `wide` | `boolean` | required |
| `changes` | `CloudCodeChanges \| null` | required |
| `changesLoading` | `boolean` | required |
| `pullRequestBusy` | `boolean` | required |
| `onToggleWide` | `() => void` | required |
| `onCommit` | `(message: string, files: string[] \| null) => void` | required |
| `onDiscard` | `(files: string[]) => void` | required |
| `onRunCommand` | `(command: string) => void` | required |
| `onRefreshChanges` | `() => void` | required |
| `onCreatePullRequest` | `() => void` | required |
| `onLoadPullRequestStatus` | `(sessionId: string) => Promise<CloudCodePullRequestStatus>` | required |
| `onClose` | `() => void` | required |

### CodeComposer

File: [`CodeComposer.tsx`](../../../apps/web/features/code/components/CodeComposer.tsx). Imported by 1 file of the web app. Tested in `CodeComposer.icon-hover.test.ts`.

Used in: `features/code/CloudCodePage.tsx`.

Shown on: `/code`, `/code/[sessionId]`.

Built from: `AttachMenu`, `AttachmentPreview`, `CloudModelChip`, `CodeMessageBox`, `CodeSendMenu`, `CodeSessionPlace`, `ComposerApprovalModeControl`, `DictationStrip` and 9 more; the hooks `useBillingStore`, `useCodeImages`, `useDeveloperCapabilities`, `useDictation`, `useGuardedRouter`, `useSettingsStore`.

| Prop | Type | Default |
| --- | --- | --- |
| `dictationDestination` | `string \| null` | required |
| `dictationModel` | `string \| null` | required |
| `value` | `string` | required |
| `onChange` | `(value: string) => void` | required |
| `onSubmit` | `(text: string, repository: CodeRepositoryEntry \| null, pictures?: File[]) => void` | required |
| `onSubmitInBackground` | `( text: string, repository: CodeRepositoryEntry \| null, pictures: File[]) => Promise<boolean>` |  |
| `startBlockedBy` | `string \| undefined` |  |
| `onRepositoryAccessIssue` | `((issue: RepositoryAccessIssue \| null) => void) \| undefined` |  |
| `disabled` | `boolean` | required |
| `busy` | `boolean` | required |
| `showChips` | `boolean` | required |
| `draft` | `CodeDraft` | required |
| `onDraftChange` | `(patch: Partial<CodeDraft>) => void` | required |
| `onOpenEmptyEnvironment` | `() => void` | required |
| `runtimes` | `CloudCodeRuntime[]` | required |
| `harnessModels` | `readonly HarnessModelChoice[]` |  |
| `local` | `CodeLocalState` | required |
| `api` | `CloudCodeApi` | required |
| `turnRunning` | `boolean` | required |
| `stopping` | `boolean` | required |
| `onStop` | `() => void` | required |
| `session` | `CloudCodeSession \| null` | `null` |
| `question` | `ReactNode` | `null` |
| `questionAside` | `boolean` | `false` |
| `turnControls` | `boolean` | required |
| `turnMode` | `CloudCodeTurnMode` | required |
| `onTurnModeChange` | `(mode: CloudCodeTurnMode) => void` | required |
| `suggestion` | `string \| null` | `null` |

### CodeCustomizeSidebarModal

File: [`CodeCustomizeSidebarModal.tsx`](../../../apps/web/features/code/components/CodeCustomizeSidebarModal.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/code/components/CodeRail.tsx`.

Shown on: 5 account pages, such as `/code`, `/code/[sessionId]`.

Built from: `Checkbox`, `Dialog`, `DialogContent`, `DialogDescription`, `DialogHeader`, `DialogTitle`; the hook `useSettingsStore`.

| Prop | Type | Default |
| --- | --- | --- |
| `open` | `boolean` | required |
| `onOpenChange` | `(open: boolean) => void` | required |
| `items` | `readonly CodeRailItem[]` | required |

### ChangedFile

File: [`CodeDiffFile.tsx`](../../../apps/web/features/code/components/CodeDiffFile.tsx). Imported by no other file. No test imports it.

Built from: `DiffBody`.

| Prop | Type | Default |
| --- | --- | --- |
| `path` | `string` | required |
| `state` | `string` | required |
| `body` | `string` |  |
| `initiallyExpanded` | `boolean` | `false` |

### DiffBody

File: [`CodeDiffFile.tsx`](../../../apps/web/features/code/components/CodeDiffFile.tsx). Imported by 5 files of the web app. No test imports it.

Used in: `features/code/components/CodeChangeChip.tsx`, `features/code/components/CodeChangesPanel.tsx`, `features/code/components/CodeTurnSteps.tsx`, `features/code/components/LocalChangesPanel.tsx` and 1 more.

Shown on: `/code`, `/code/[sessionId]`, `/code/shared/[token]`.

| Prop | Type | Default |
| --- | --- | --- |
| `body` | `string` | required |

### CodeDraftSidePanel

File: [`CodeDraftSidePanel.tsx`](../../../apps/web/features/code/components/CodeDraftSidePanel.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/code/CloudCodePage.tsx`.

Shown on: `/code`, `/code/[sessionId]`.

Built from: `CodeToolSwitcher`, `LocalBrowserPanel`, `LocalFilesPanel`, `LocalSimulatorPane`.

| Prop | Type | Default |
| --- | --- | --- |
| `tool` | `DraftSideTool` | required |
| `available` | `ReturnType<typeof useCodeSideTools>` | required |
| `expanded` | `boolean` | required |
| `filesRootId` | `string \| null` | required |
| `filesFocusKey` | `number` | required |
| `terminalUnavailableReason` | `string \| undefined` |  |
| `onOpenTerminal` | `() => void` | required |
| `onExpandedChange` | `(expanded: boolean) => void` | required |
| `onToolChange` | `(tool: DraftSideTool \| null) => void` | required |

### CodeFirstRunWizard

File: [`CodeFirstRunWizard.tsx`](../../../apps/web/features/code/components/CodeFirstRunWizard.tsx). Imported by 1 file of the web app. Tested in `CodeFirstRunWizard.test.tsx`.

Used in: `features/code/CloudCodePage.tsx`.

Shown on: `/code`, `/code/[sessionId]`.

Built from: `GithubStep`, `IntroStep`, `TerminalStep`.

Described in: [pages-account-code.md](../../../docs/architecture/web-frontend/pages-account-code.md).

| Prop | Type | Default |
| --- | --- | --- |
| `onFinish` | `() => void` | required |
| `onExit` | `() => void` | `onFinish` |

### CodeGitHubAuthorizationLink

File: [`CodeGitHubAuthorizationLink.tsx`](../../../apps/web/features/code/components/CodeGitHubAuthorizationLink.tsx). Imported by 3 files of the web app. No test imports it.

Used in: `features/code/CloudCodePage.tsx`, `features/code/components/CodeComposer.tsx`, `features/code/components/CodeFirstRunWizard.tsx`.

Shown on: `/code`, `/code/[sessionId]`.

Built from: the hook `useDesktopHost`.

| Prop | Type | Default |
| --- | --- | --- |
| `label` | `string` | required |
| `icon` | `ReactNode` |  |
| `className` | `string \| undefined` |  |
| `helpClassName` | `string \| undefined` |  |
| `onClick` | `(() => void) \| undefined` |  |

### CodeLiveLine

The one line of a running turn.

File: [`CodeLiveLine.tsx`](../../../apps/web/features/code/components/CodeLiveLine.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/code/components/CodeTranscript.tsx`.

Shown on: `/code`, `/code/[sessionId]`, `/code/shared/[token]`.

Built from: `FailedSteps`, `FoldChevron`, `LiveTime`, `RunningRing`, `StepList`.

| Prop | Type | Default |
| --- | --- | --- |
| `work` | `CodeTurnWork \| null` | required |
| `phase` | `string` | required |
| `startedAt` | `string \| null` | required |
| `onOpenFile` | `((path: string) => void) \| undefined` |  |

### LiveAnnouncer

Reads what a turn does to a screen reader, politely and at most once every few seconds, so a run of quick steps is heard as its latest one.

File: [`CodeLiveLine.tsx`](../../../apps/web/features/code/components/CodeLiveLine.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/code/components/CodeTranscript.tsx`.

Shown on: `/code`, `/code/[sessionId]`, `/code/shared/[token]`.

| Prop | Type | Default |
| --- | --- | --- |
| `text` | `string` | required |

### CodeLoadingFrame

The frame of the Code page before its chats have arrived: same first row, same list, same width.

File: [`CodeLoadingFrame.tsx`](../../../apps/web/features/code/components/CodeLoadingFrame.tsx). Imported by 1 file of the web app. Tested in `CodeLoadingFrame.test.tsx`.

Used in: `app/code/loading.tsx`.

Shown on: 5 account pages, such as `/code`, `/code/[sessionId]`.

Built from: `CodePageFrame`, `CodeRail`, `FoldedListRow`, `ServedListRow`; the hooks `useAgiCodePresence`, `useDesktopHost`, `useShellLayout`, `useUIStore`; the package `next/navigation`.

| Prop | Type | Default |
| --- | --- | --- |
| `children` | `ReactNode` | required |

### CodeMessageBox

The message box of a chat with its row below, drawn as on Home.

File: [`CodeMessageBox.tsx`](../../../apps/web/features/code/components/CodeMessageBox.tsx). Imported by 2 files of the web app. Tested in `CodeComposer.icon-hover.test.ts`.

Used in: `features/code/components/CodeComposer.tsx`, `features/code/components/LocalSessionPanel.tsx`.

Shown on: `/code`, `/code/[sessionId]`.

| Prop | Type | Default |
| --- | --- | --- |
| `start` | `boolean` | `false` |
| `stacked` | `boolean` | required |
| `question` | `ReactNode` |  |
| `boxHidden` | `boolean` | `false` |
| `boxProps` | `HTMLAttributes<HTMLDivElement>` |  |
| `children` | `ReactNode` |  |
| `attachments` | `ReactNode` |  |
| `field` | `ReactNode` | required |
| `attach` | `ReactNode` |  |
| `options` | `ReactNode` |  |
| `microphone` | `ReactNode` |  |
| `send` | `ReactNode` | required |
| `dictation` | `ReactNode` |  |
| `place` | `ReactNode` |  |
| `choices` | `ReactNode` |  |
| `testId` | `string` | required |

### CodeModelPanel

File: [`CodeModelPanel.tsx`](../../../apps/web/features/code/components/CodeModelPanel.tsx). Imported by 2 files of the web app. Tested in `CodeModelPanel.test.tsx`.

Used in: `features/code/components/CloudModelChip.tsx`, `features/code/components/LocalModelChip.tsx`.

Shown on: `/code`, `/code/[sessionId]`.

Built from: `EffortBars`, `MakerMark`, `ModelRow`, `Popover`, `PopoverContent`, `PopoverTrigger`; the hook `useGuardedRouter`.

| Prop | Type | Default |
| --- | --- | --- |
| `rows` | `readonly CodeModelRow[]` | required |
| `selectedId` | `string` | required |
| `current` | `string` | required |
| `suggested` | `ReadonlySet<string>` |  |
| `favourites` | `readonly string[]` | required |
| `onToggleFavourite` | `(modelId: string) => void` | required |
| `onSelect` | `(modelId: string) => void` | required |
| `onStartSession` | `((modelId: string) => void) \| undefined` |  |
| `reasoning` | `CodeReasoningChoice \| { note: string } \| null` | required |
| `warning` | `boolean` | `false` |
| `modelLocked` | `boolean` | `false` |
| `disabled` | `boolean` | `false` |
| `add` | `{ label: string; href: string } \| { label: string; onSelect: () => void } \| undefined` |  |

### MakerMark

File: [`CodeModelPanel.tsx`](../../../apps/web/features/code/components/CodeModelPanel.tsx). Imported by no other file. No test imports it.

Built from: `ProviderLogo`.

| Prop | Type | Default |
| --- | --- | --- |
| `maker` | `string` | required |
| `size` | `number` | required |

### RouteFact

Whose computer and account the model of this chat runs on, under the message box.

File: [`CodeModelPanel.tsx`](../../../apps/web/features/code/components/CodeModelPanel.tsx). Imported by 2 files of the web app. No test imports it.

Used in: `features/code/components/CodeComposer.tsx`, `features/code/components/LocalSessionPanel.tsx`.

Shown on: `/code`, `/code/[sessionId]`.

Built from: `CodePlaceFact`.

| Prop | Type | Default |
| --- | --- | --- |
| `route` | `DeveloperSessionTrustMode` | required |

### CodePageFrame

File: [`CodePanes.tsx`](../../../apps/web/features/code/components/CodePanes.tsx). Imported by 2 files of the web app. Tested in `CodeLoadingFrame.test.tsx`.

Used in: `features/code/CloudCodePage.tsx`, `features/code/components/CodeLoadingFrame.tsx`.

Shown on: 5 account pages, such as `/code`, `/code/[sessionId]`.

Built from: `WebAppShell`.

Described in: [overview.md](../../../docs/architecture/web-frontend/overview.md).

| Prop | Type | Default |
| --- | --- | --- |
| `pane` | `CodePaneControls \| undefined` | required |
| `onNewChat` | `(() => void) \| undefined` |  |
| `onToggleSidebar` | `() => void` |  |
| `children` | `ReactNode` | required |

### CodePaneTools

File: [`CodePanes.tsx`](../../../apps/web/features/code/components/CodePanes.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/code/CloudCodePage.tsx`.

Shown on: `/code`, `/code/[sessionId]`.

| Prop | Type | Default |
| --- | --- | --- |
| `layout` | `CodePaneLayout` |  |
| `onToggleLayout` | `() => void` |  |
| `onClose` | `() => void` | required |

### CodePermissionMenu

One choice in the row under the message box: a word that opens a row for each answer, with what it does.

File: [`CodePermissionMenu.tsx`](../../../apps/web/features/code/components/CodePermissionMenu.tsx). Imported by 2 files of the web app. No test imports it.

Used in: `features/code/components/LocalTurnControls.tsx`, `features/code/components/PlacementChoice.tsx`.

Shown on: `/code`, `/code/[sessionId]`.

Built from: `DropdownMenu`, `DropdownMenuTrigger`, `PermissionMenuContent`.

| Prop | Type | Default |
| --- | --- | --- |
| `heading` | `string` | required |
| `rows` | `readonly CodePermissionRow<Value>[]` | required |
| `value` | `Value` | required |
| `name` | `string` | required |
| `title` | `string` |  |
| `warning` | `boolean` | `false` |
| `disabled` | `boolean` | `false` |
| `shortcut` | `{ keys: string; hint: string }` |  |
| `place` | `boolean` | `false` |
| `onChange` | `(value: Value) => void` | required |

### CodePlaceFact

The same fact once the chat has started and it cannot change any more.

File: [`CodePlaceItem.tsx`](../../../apps/web/features/code/components/CodePlaceItem.tsx). Imported by 2 files of the web app. No test imports it.

Used in: `features/code/components/CodeModelPanel.tsx`, `features/code/components/CodeSessionPlace.tsx`.

Shown on: `/code`, `/code/[sessionId]`.

| Prop | Type | Default |
| --- | --- | --- |
| `icon` | `Icon` | required |
| `word` | `string` | required |

### CodePlaceItem

One fact about where Code works, left under the message box, that a person can change.

File: [`CodePlaceItem.tsx`](../../../apps/web/features/code/components/CodePlaceItem.tsx). Imported by 2 files of the web app. No test imports it.

Used in: `features/code/components/CodeComposer.tsx`, `features/code/components/CodeSessionPlace.tsx`.

Shown on: `/code`, `/code/[sessionId]`.

| Prop | Type | Default |
| --- | --- | --- |
| `icon` | `Icon` | required |
| `word` | `string` | required |
| `wordStays` | `boolean` | `false` |

Also takes: `ComponentPropsWithRef<'button'>`.

### CodeRail

File: [`CodeRail.tsx`](../../../apps/web/features/code/components/CodeRail.tsx). Imported by 2 files of the web app. Tested in `CodeRail.layout.test.ts`, `CodeRail.test.tsx`.

Used in: `features/code/CloudCodePage.tsx`, `features/code/components/CodeLoadingFrame.tsx`.

Shown on: 5 account pages, such as `/code`, `/code/[sessionId]`.

Built from: `CloudRow`, `CodeCustomizeSidebarModal`, `CodeRailNeedsYou`, `CodeRailProject`, `DesktopUpdateReadyRow`, `FilterMenu`, `MoreMenu`, `SessionSearchField` and 5 more; the hooks `useAccountFooter`, `useApplePlatform`, `useDesktopHost`, `useOpenAgiCode`, `useRailItems`, `useSettingsModal` and 2 more; the package `next/navigation`.

Described in: [information-architecture.md](../../../docs/architecture/web-frontend/information-architecture.md).

| Prop | Type | Default |
| --- | --- | --- |
| `sessions` | `CloudCodeSession[]` | required |
| `hiddenSessionsExist` | `boolean` | required |
| `selectedId` | `string \| null` | required |
| `loading` | `boolean` | required |
| `filters` | `CodeSessionFilters` | required |
| `onFiltersChange` | `(patch: Partial<CodeSessionFilters>) => void` | required |
| `onNewSession` | `(() => void) \| null` | required |
| `onNewSessionInRepository` | `((repositoryUrl: string) => void) \| undefined` |  |
| `onSelectSession` | `(sessionId: string, options?: { split: boolean }) => void` | required |
| `sessionActions` | `CodeRailSessionActions` |  |
| `onCollapse` | `() => void` |  |
| `collapseButtonRef` | `Ref<HTMLButtonElement>` |  |
| `showLocalSearchSection` | `boolean` | `false` |
| `localSection` | `React.ReactNode` |  |

### CodeRailNeedsYou

The first group of the sidebar.

File: [`CodeRailNeedsYou.tsx`](../../../apps/web/features/code/components/CodeRailNeedsYou.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/code/components/CodeRail.tsx`.

Shown on: 5 account pages, such as `/code`, `/code/[sessionId]`.

Built from: `NeedsYouContext`.

| Prop | Type | Default |
| --- | --- | --- |
| `cloudRows` | `ReactNode` | required |
| `cloudCount` | `number` | required |
| `children` | `ReactNode` | required |

### NeedsYouRows

Shows rows in the sidebar's first group, or in place where there is no sidebar around them.

File: [`CodeRailNeedsYou.tsx`](../../../apps/web/features/code/components/CodeRailNeedsYou.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/code/components/LocalSessionsSection.tsx`.

Shown on: `/code`, `/code/[sessionId]`.

| Prop | Type | Default |
| --- | --- | --- |
| `count` | `number` | required |
| `children` | `ReactNode` | required |

### CodeRailProject

A folder or repository, in the form a project has on Home: a row that opens, its sessions under its name.

File: [`CodeRailProject.tsx`](../../../apps/web/features/code/components/CodeRailProject.tsx). Imported by 2 files of the web app. No test imports it.

Used in: `features/code/components/CodeRail.tsx`, `features/code/components/LocalSessionsSection.tsx`.

Shown on: 5 account pages, such as `/code`, `/code/[sessionId]`.

| Prop | Type | Default |
| --- | --- | --- |
| `name` | `string` | required |
| `fullName` | `string` |  |
| `newLabel` | `string` |  |
| `onNew` | `() => void` |  |
| `children` | `ReactNode` | required |

### CodeRailRow

One session on one line: its title, then its state.

File: [`CodeRailRow.tsx`](../../../apps/web/features/code/components/CodeRailRow.tsx). Imported by 2 files of the web app. No test imports it.

Used in: `features/code/components/CodeRail.tsx`, `features/code/components/LocalSessionsSection.tsx`.

Shown on: 5 account pages, such as `/code`, `/code/[sessionId]`.

Built from: `RunningRing`.

| Prop | Type | Default |
| --- | --- | --- |
| `title` | `string` | required |
| `hint` | `string \| undefined` |  |
| `state` | `RailState \| null` | required |
| `updatedAt` | `string` | required |
| `age` | `string` | required |
| `selected` | `boolean` | required |
| `pinned` | `boolean` | `false` |
| `archived` | `boolean` | `false` |
| `place` | `string \| null` | required |
| `model` | `{ label: string } \| null` | `null` |
| `onSelect` | `(event: MouseEvent<HTMLButtonElement>) => void` | required |
| `menu` | `ReactNode` |  |

### CodeSendMenu

What Send can do with this message, each with its key.

File: [`CodeSendMenu.tsx`](../../../apps/web/features/code/components/CodeSendMenu.tsx). Imported by 2 files of the web app. No test imports it.

Used in: `features/code/components/CodeComposer.tsx`, `features/code/components/LocalSessionPanel.tsx`.

Shown on: `/code`, `/code/[sessionId]`.

Built from: `DropdownMenu`, `DropdownMenuContent`, `DropdownMenuItem`, `DropdownMenuShortcut`, `DropdownMenuTrigger`.

| Prop | Type | Default |
| --- | --- | --- |
| `label` | `string` | required |
| `choices` | `readonly CodeSendChoice[]` | required |
| `disabled` | `boolean` | required |
| `onCloseAutoFocus` | `(event: Event) => void` |  |

### CodeSessionAside

File: [`CodeSessionAside.tsx`](../../../apps/web/features/code/components/CodeSessionAside.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/code/CloudCodePage.tsx`.

Shown on: `/code`, `/code/[sessionId]`.

Built from: `CodeChangesPanel`, `CodeSessionFilePane`.

| Prop | Type | Default |
| --- | --- | --- |
| `changesOpen` | `boolean` | required |
| `filePane` | `CodeFilePane` | required |
| `turnRunning` | `boolean` | required |
| `session` | `CloudCodeSession` | required |
| `entries` | `CloudCodeTerminalEntry[]` | required |
| `turns` | `readonly CodeTurnRecord[]` | required |
| `runtimes` | `readonly CloudCodeRuntime[]` | required |
| `contextWindow` | `number \| null` | required |
| `onAddRepository` | `(() => void) \| undefined` |  |
| `compact` | `boolean` |  |
| `canRun` | `boolean` | required |
| `committing` | `boolean` | required |
| `commitNotice` | `string \| null` | required |
| `running` | `boolean` | required |
| `wide` | `boolean` | required |
| `changes` | `CloudCodeChanges \| null` | required |
| `changesLoading` | `boolean` | required |
| `pullRequestBusy` | `boolean` | required |
| `onToggleWide` | `() => void` | required |
| `onCommit` | `(message: string, files: string[] \| null) => void` | required |
| `onDiscard` | `(files: string[]) => void` | required |
| `onRunCommand` | `(command: string) => void` | required |
| `onRefreshChanges` | `() => void` | required |
| `onCreatePullRequest` | `() => void` | required |
| `onLoadPullRequestStatus` | `(sessionId: string) => Promise<CloudCodePullRequestStatus>` | required |
| `onClose` | `() => void` | required |

### CodeSessionFilePane

File: [`CodeSessionFilePane.tsx`](../../../apps/web/features/code/components/CodeSessionFilePane.tsx). Imported by 1 file of the web app. Tested in `CodeSessionFilePane.test.tsx`.

Used in: `features/code/components/CodeSessionAside.tsx`.

Shown on: `/code`, `/code/[sessionId]`.

Built from: `DropdownMenu`, `DropdownMenuContent`, `DropdownMenuItem`, `DropdownMenuTrigger`, `FileTreeList`, `SessionFileViewer`.

Described in: [pages-account-code.md](../../../docs/architecture/web-frontend/pages-account-code.md).

| Prop | Type | Default |
| --- | --- | --- |
| `session` | `CloudCodeSession` | required |
| `pane` | `CodeFilePane` | required |
| `outputPaths` | `readonly string[]` | required |
| `revision` | `string` | required |
| `turnRunning` | `boolean` | required |

### CodeSessionMenu

File: [`CodeSessionMenu.tsx`](../../../apps/web/features/code/components/CodeSessionMenu.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/code/CloudCodePage.tsx`.

Shown on: `/code`, `/code/[sessionId]`.

Built from: `ContinueOnDesktop`, `DropdownMenu`, `DropdownMenuContent`, `DropdownMenuItem`, `DropdownMenuLabel`, `DropdownMenuRadioGroup`, `DropdownMenuRadioItem`, `DropdownMenuSeparator` and 4 more.

| Prop | Type | Default |
| --- | --- | --- |
| `verbose` | `boolean` | required |
| `closed` | `boolean` | required |
| `archived` | `boolean` | required |
| `deletable` | `boolean` | required |
| `securityScanHref` | `string \| null` | required |
| `onOpenTerminal` | `() => void` | required |
| `onSetVerbose` | `(verbose: boolean) => void` | required |
| `onEditEnvironment` | `() => void` | required |
| `onRename` | `() => void` | required |
| `onShare` | `() => void` | required |
| `onSetArchived` | `(archived: boolean) => void` | required |
| `onDeleteSession` | `() => void` | required |
| `onCloseSession` | `() => void` | required |

### CodeSessionPlace

What a started cloud chat works on and where, each said once; on a phone behind one button.

File: [`CodeSessionPlace.tsx`](../../../apps/web/features/code/components/CodeSessionPlace.tsx). Imported by 2 files of the web app. No test imports it.

Used in: `features/code/components/CodeComposer.tsx`, `features/code/components/EndedChat.tsx`.

Shown on: `/code`, `/code/[sessionId]`.

Built from: `CodePlaceFact`, `CodePlaceItem`, `Popover`, `PopoverContent`, `PopoverTrigger`.

| Prop | Type | Default |
| --- | --- | --- |
| `session` | `CloudCodeSession` | required |

### AgentCommandBlock

File: [`CodeSessionSections.tsx`](../../../apps/web/features/code/components/CodeSessionSections.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/code/components/CodeChangesPanel.tsx`.

Shown on: `/code`, `/code/[sessionId]`.

| Prop | Type | Default |
| --- | --- | --- |
| `command` | `AgentCommand` | required |

### ContextSection

File: [`CodeSessionSections.tsx`](../../../apps/web/features/code/components/CodeSessionSections.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/code/components/CodeChangesPanel.tsx`.

Shown on: `/code`, `/code/[sessionId]`.

| Prop | Type | Default |
| --- | --- | --- |
| `reading` | `ContextReading` | required |

### EnvironmentSection

File: [`CodeSessionSections.tsx`](../../../apps/web/features/code/components/CodeSessionSections.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/code/components/CodeChangesPanel.tsx`.

Shown on: `/code`, `/code/[sessionId]`.

Built from: `Dialog`, `DialogContent`, `DialogHeader`, `DialogTitle`.

| Prop | Type | Default |
| --- | --- | --- |
| `session` | `CloudCodeSession` | required |
| `runtimes` | `readonly CloudCodeRuntime[]` | required |
| `onAddRepository` | `(() => void) \| undefined` |  |

### OutputsSection

File: [`CodeSessionSections.tsx`](../../../apps/web/features/code/components/CodeSessionSections.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/code/components/CodeChangesPanel.tsx`.

Shown on: `/code`, `/code/[sessionId]`.

| Prop | Type | Default |
| --- | --- | --- |
| `sessionId` | `string` | required |
| `paths` | `readonly string[]` | required |
| `hasRepository` | `boolean` | required |
| `downloadable` | `boolean` | required |
| `onOpenFile` | `(path: string) => void` | required |

### CodeShareDialog

File: [`CodeShareDialog.tsx`](../../../apps/web/features/code/components/CodeShareDialog.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/code/CloudCodePage.tsx`.

Shown on: `/code`, `/code/[sessionId]`.

Built from: `Dialog`, `DialogContent`, `DialogDescription`, `DialogHeader`, `DialogTitle`, `Label`, `RadioGroup`, `RadioGroupItem` and 1 more; the hook `useConfirmAction`.

| Prop | Type | Default |
| --- | --- | --- |
| `session` | `CloudCodeSession` | required |
| `open` | `boolean` | required |
| `onOpenChange` | `(open: boolean) => void` | required |
| `onChangeVisibility` | `(visibility: CloudCodeShareVisibility) => Promise<void>` | required |

### CodeToolSwitcher

File: [`CodeToolSwitcher.tsx`](../../../apps/web/features/code/components/CodeToolSwitcher.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/code/components/CodeDraftSidePanel.tsx`.

Shown on: `/code`, `/code/[sessionId]`.

| Prop | Type | Default |
| --- | --- | --- |
| `active` | `'browser' \| 'files' \| 'simulator'` | required |
| `onBrowser` | `() => void` |  |
| `onFiles` | `() => void` |  |
| `onSimulator` | `() => void` |  |
| `onTerminal` | `() => void` |  |
| `terminalUnavailableReason` | `string` |  |

### CodeTranscript

File: [`CodeTranscript.tsx`](../../../apps/web/features/code/components/CodeTranscript.tsx). Imported by 1 file of the web app. Tested in `CodeTurnSteps.test.tsx`.

Used in: `features/code/CloudCodePage.tsx`.

Shown on: `/code`, `/code/[sessionId]`.

Built from: `CodeTranscriptBody`, `InitializedSession`.

| Prop | Type | Default |
| --- | --- | --- |
| `session` | `CloudCodeSession` | required |
| `items` | `CodeTranscriptItem[]` | required |
| `busy` | `boolean` | required |
| `busySince` | `string \| null` | required |
| `verbose` | `boolean` | required |
| `onRetryTask` | `(goal: string, mode: CloudCodeTurnMode) => void` |  |
| `onOpenFile` | `((path: string) => void) \| undefined` |  |
| `onUndoChanges` | `((paths: string[], turnId: string \| null) => Promise<boolean>) \| undefined` |  |
| `confirmUndo` | `boolean \| undefined` |  |
| `undoBasis` | `'commit' \| 'checkpoint' \| undefined` |  |

### CodeTranscriptBody

File: [`CodeTranscript.tsx`](../../../apps/web/features/code/components/CodeTranscript.tsx). Imported by 2 files of the web app. Tested in `CodeTurnSteps.test.tsx`.

Used in: `features/code/SharedCodeSessionPage.tsx`, `features/code/components/LocalSessionPanel.tsx`.

Shown on: `/code`, `/code/[sessionId]`, `/code/shared/[token]`.

Built from: `CodeLiveLine`, `CodeTurnSteps`, `LiveAnnouncer`, `ReplyActions`, `ReplyText`, `Spinner`, `TurnChanges`.

| Prop | Type | Default |
| --- | --- | --- |
| `busySince` | `string \| null` | required |
| `header` | `React.ReactNode` |  |
| `readAloudScope` | `string` |  |
| `readAloudUnavailableReason` | `string \| null` |  |
| `pending` | `string \| null` |  |
| `busyPhase` | `string` | `CODE_COPY.agentWorking` |
| `waitingForReader` | `boolean` | `false` |
| `onRewindTask` | `(turnId: string) => void` |  |
| `rewindLabel` | `string` |  |
| `onForkTask` | `(turnId: string) => void` |  |
| `forkLabel` | `string` |  |
| `forkDescription` | `string` |  |
| `items` | `CodeTranscriptItem[]` | required |
| `busy` | `boolean` | required |
| `verbose` | `boolean` | required |
| `onRetryTask` | `(goal: string, mode: CloudCodeTurnMode) => void` |  |
| `onOpenFile` | `((path: string) => void) \| undefined` |  |
| `onUndoChanges` | `((paths: string[], turnId: string \| null) => Promise<boolean>) \| undefined` |  |
| `confirmUndo` | `boolean \| undefined` |  |
| `undoBasis` | `'commit' \| 'checkpoint' \| undefined` |  |

### CodeTurnSteps

Finished steps folded into one line that opens into a row for each.

File: [`CodeTurnSteps.tsx`](../../../apps/web/features/code/components/CodeTurnSteps.tsx). Imported by 1 file of the web app. Tested in `CodeTurnSteps.test.tsx`.

Used in: `features/code/components/CodeTranscript.tsx`.

Shown on: `/code`, `/code/[sessionId]`, `/code/shared/[token]`.

Built from: `FailedSteps`, `FoldChevron`, `StepList`.

| Prop | Type | Default |
| --- | --- | --- |
| `steps` | `readonly CloudCodeAgentStep[]` | required |
| `label` | `string` |  |
| `durationMs` | `number \| null` | `null` |
| `verbose` | `boolean` | required |
| `onOpenFile` | `((path: string) => void) \| undefined` |  |

### FailedSteps

The failed steps of a folded turn, so nobody has to open it to learn that something went wrong.

File: [`CodeTurnSteps.tsx`](../../../apps/web/features/code/components/CodeTurnSteps.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/code/components/CodeLiveLine.tsx`.

Shown on: `/code`, `/code/[sessionId]`, `/code/shared/[token]`.

Built from: `StepList`.

| Prop | Type | Default |
| --- | --- | --- |
| `steps` | `readonly CloudCodeAgentStep[]` | required |
| `onOpenFile` | `((path: string) => void) \| undefined` |  |
| `onShowAll` | `() => void` | required |

### FoldChevron

File: [`CodeTurnSteps.tsx`](../../../apps/web/features/code/components/CodeTurnSteps.tsx). Imported by 3 files of the web app. No test imports it.

Used in: `features/code/components/CodeChangeChip.tsx`, `features/code/components/CodeLiveLine.tsx`, `features/code/components/CodeTranscript.tsx`.

Shown on: `/code`, `/code/[sessionId]`, `/code/shared/[token]`.

| Prop | Type | Default |
| --- | --- | --- |
| `open` | `boolean` | required |

### LineCounts

File: [`CodeTurnSteps.tsx`](../../../apps/web/features/code/components/CodeTurnSteps.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/code/components/CodeChangeChip.tsx`.

Shown on: `/code`, `/code/[sessionId]`, `/code/shared/[token]`.

| Prop | Type | Default |
| --- | --- | --- |
| `added` | `number` | required |
| `removed` | `number` | required |

### StepList

File: [`CodeTurnSteps.tsx`](../../../apps/web/features/code/components/CodeTurnSteps.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/code/components/CodeLiveLine.tsx`.

Shown on: `/code`, `/code/[sessionId]`, `/code/shared/[token]`.

Built from: `StepRow`.

| Prop | Type | Default |
| --- | --- | --- |
| `id` | `string` |  |
| `steps` | `readonly CloudCodeAgentStep[]` | required |
| `openAll` | `boolean` | `false` |
| `openFailed` | `boolean` | `false` |
| `onOpenFile` | `((path: string) => void) \| undefined` |  |

### CodeUsageWarning

File: [`CodeUsageWarning.tsx`](../../../apps/web/features/code/components/CodeUsageWarning.tsx). Imported by 1 file of the web app. Tested in `CodeUsageWarning.test.tsx`.

Used in: `features/code/CloudCodePage.tsx`.

Shown on: `/code`, `/code/[sessionId]`.

Built from: `UsageWarningBanner`; the hooks `useGuardedRouter`, `useManagedUsageSummary`, `useSession`, `useUsageWarning`.

| Prop | Type | Default |
| --- | --- | --- |
| `className` | `string` |  |

### EffortBars

File: [`EffortBars.tsx`](../../../apps/web/features/code/components/EffortBars.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/code/components/CodeModelPanel.tsx`.

Shown on: `/code`, `/code/[sessionId]`.

| Prop | Type | Default |
| --- | --- | --- |
| `count` | `number` | required |
| `filled` | `number` | required |

### EndedChat

What stands in the place of the message box once a chat takes no more messages.

File: [`EndedChat.tsx`](../../../apps/web/features/code/components/EndedChat.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/code/CloudCodePage.tsx`.

Shown on: `/code`, `/code/[sessionId]`.

Built from: `CodeSessionPlace`, `NoticeCard`.

| Prop | Type | Default |
| --- | --- | --- |
| `session` | `CloudCodeSession` | required |
| `line` | `string` | required |
| `action` | `NoticeCardAction` | required |

### LocalApprovalCard

One pending approval: what the agent wants to do, why the CLI stopped to ask, and every answer the CLI accepts.

File: [`LocalApprovalCard.tsx`](../../../apps/web/features/code/components/LocalApprovalCard.tsx). Imported by 2 files of the web app. Tested in `LocalApprovalCard.test.tsx`.

Used in: `app/dev/agi-code-prompts/PromptsHarness.tsx`, `features/code/components/LocalSessionPanel.tsx`.

Shown on: `/code`, `/code/[sessionId]`, `/dev/agi-code-prompts`.

Built from: `ApprovalPrompt`; the hook `useConfirmAction`.

| Prop | Type | Default |
| --- | --- | --- |
| `approval` | `LocalApproval` | required |
| `folder` | `string` | required |
| `waiting` | `number` | required |
| `allDecisions` | `boolean` | required |
| `error` | `string \| null` | `null` |
| `onWrite` | `(() => void) \| undefined` |  |
| `onDecide` | `(approval: LocalApproval, decision: DeveloperApprovalDecision) => Promise<void>` | required |

### LocalBrowserPanel

File: [`LocalBrowserPanel.tsx`](../../../apps/web/features/code/components/LocalBrowserPanel.tsx). Imported by 2 files of the web app. Tested in `LocalBrowserPanel.test.tsx`.

Used in: `features/code/components/CodeDraftSidePanel.tsx`, `features/code/components/LocalSessionPanel.tsx`.

Shown on: `/code`, `/code/[sessionId]`.

Built from: the hook `useBrowserPane`.

| Prop | Type | Default |
| --- | --- | --- |
| `visible` | `boolean` | `true` |
| `onClose` | `() => void` | required |
| `toolSwitcher` | `ReactNode` |  |
| `address` | `string \| null` | required |
| `addressKey` | `number` | required |

### LocalCaptureAnnotator

File: [`LocalCaptureAnnotator.tsx`](../../../apps/web/features/code/components/LocalCaptureAnnotator.tsx). Imported by 1 file of the web app. Tested in `LocalCaptureAnnotator.test.tsx`.

Used in: `features/code/components/LocalSimulatorPane.tsx`.

Shown on: `/code`, `/code/[sessionId]`.

Built from: `DropdownMenu`, `DropdownMenuContent`, `DropdownMenuRadioGroup`, `DropdownMenuRadioItem`, `DropdownMenuTrigger`, `Spinner`.

| Prop | Type | Default |
| --- | --- | --- |
| `image` | `string` | required |
| `name` | `string` | required |
| `onAdd` | `(file: File) => void` | required |
| `onClose` | `() => void` | required |

### LocalChangesPanel

File: [`LocalChangesPanel.tsx`](../../../apps/web/features/code/components/LocalChangesPanel.tsx). Imported by 1 file of the web app. Tested in `LocalChangesPanel.test.tsx`.

Used in: `features/code/components/LocalSessionPanel.tsx`.

Shown on: `/code`, `/code/[sessionId]`.

Built from: `LocalChangedFile`, `LocalFileEditor`, `LocalPullRequest`, `LocalRunningCommands`, `Spinner`; the hook `useConfirmAction`.

| Prop | Type | Default |
| --- | --- | --- |
| `rootId` | `string` | required |
| `title` | `string` | required |
| `refreshKey` | `number` | required |
| `runningCommandsKey` | `number` | required |
| `sessionBusy` | `boolean` | required |
| `onReview` | `() => void` | required |
| `onClose` | `() => void` | required |
| `onDirtyChange` | `(dirty: boolean) => void` |  |
| `onSendToAgent` | `(message: LocalComposedMessage) => void` |  |
| `onOpenPreview` | `(url: string) => void` |  |

### LocalContextFileChips

File: [`LocalContextFiles.tsx`](../../../apps/web/features/code/components/LocalContextFiles.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/code/components/LocalSessionPanel.tsx`.

Shown on: `/code`, `/code/[sessionId]`.

| Prop | Type | Default |
| --- | --- | --- |
| `files` | `string[]` | required |
| `onRemove` | `(path: string) => void` | required |
| `onRemovedByKey` | `() => void` |  |

### LocalContextFilePicker

Files from the session's own folder that the agent reads before it answers.

File: [`LocalContextFiles.tsx`](../../../apps/web/features/code/components/LocalContextFiles.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/code/components/LocalSessionPanel.tsx`.

Shown on: `/code`, `/code/[sessionId]`.

Built from: `DropdownMenu`, `DropdownMenuContent`, `DropdownMenuItem`, `DropdownMenuLabel`, `DropdownMenuSeparator`, `DropdownMenuTrigger`, `Spinner`.

| Prop | Type | Default |
| --- | --- | --- |
| `rootId` | `string` | required |
| `files` | `string[]` | required |
| `disabled` | `boolean` | required |
| `full` | `boolean` | required |
| `onAdd` | `(path: string) => void` | required |

### LocalExtensionsControl

File: [`LocalExtensionsControl.tsx`](../../../apps/web/features/code/components/LocalExtensionsControl.tsx). Imported by 1 file of the web app. Tested in `LocalExtensionsControl.test.tsx`.

Used in: `features/code/components/LocalSessionPanel.tsx`.

Shown on: `/code`, `/code/[sessionId]`.

Built from: `Popover`, `PopoverContent`, `PopoverTrigger`, `Spinner`, `Switch`.

| Prop | Type | Default |
| --- | --- | --- |
| `rootId` | `string` | required |

### LocalFileEditor

File: [`LocalFileEditor.tsx`](../../../apps/web/features/code/components/LocalFileEditor.tsx). Imported by 2 files of the web app. Tested in `LocalFileEditor.test.tsx`.

Used in: `features/code/components/LocalChangesPanel.tsx`, `features/code/components/LocalFilesPanel.tsx`.

Shown on: `/code`, `/code/[sessionId]`.

Built from: `LocalFilePreview`, `Spinner`; the hook `useConfirmAction`.

| Prop | Type | Default |
| --- | --- | --- |
| `rootId` | `string` | required |
| `path` | `string` | required |
| `previewOnly` | `boolean` | `false` |
| `refreshKey` | `number` | required |
| `onDirtyChange` | `(dirty: boolean) => void` | required |
| `onSaved` | `() => void` | required |
| `onClose` | `() => void` | required |

### LocalFilePreview

File: [`LocalFileEditor.tsx`](../../../apps/web/features/code/components/LocalFileEditor.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/code/components/CodeSessionFilePane.tsx`.

Shown on: `/code`, `/code/[sessionId]`.

Built from: `HighlightedCode`.

| Prop | Type | Default |
| --- | --- | --- |
| `labelId` | `string` | required |
| `path` | `string` | required |
| `text` | `string` | required |
| `truncated` | `boolean` | required |

### LocalFilesPanel

File: [`LocalFilesPanel.tsx`](../../../apps/web/features/code/components/LocalFilesPanel.tsx). Imported by 2 files of the web app. Tested in `LocalFilesPanel.test.tsx`.

Used in: `features/code/components/CodeDraftSidePanel.tsx`, `features/code/components/LocalSessionPanel.tsx`.

Shown on: `/code`, `/code/[sessionId]`.

Built from: `FileTree`, `LocalFileEditor`, `Spinner`; the hook `useConfirmAction`.

| Prop | Type | Default |
| --- | --- | --- |
| `rootId` | `string` | required |
| `searchFocusKey` | `number` | required |
| `readOnly` | `boolean` | `false` |
| `toolSwitcher` | `ReactNode` |  |
| `onClose` | `() => void` | required |
| `onDirtyChange` | `(dirty: boolean) => void` |  |

### LocalFolderItems

The folders on this computer a chat can start in, and the ways to add one.

File: [`LocalFolderItems.tsx`](../../../apps/web/features/code/components/LocalFolderItems.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/code/components/CodeComposer.tsx`.

Shown on: `/code`, `/code/[sessionId]`.

Built from: `DropdownMenuItem`, `DropdownMenuRadioGroup`, `DropdownMenuRadioItem`.

| Prop | Type | Default |
| --- | --- | --- |
| `folders` | `readonly LocalFolderChoice[]` | required |
| `selectedRootId` | `string \| null` | required |
| `adding` | `boolean` | required |
| `onChoose` | `(rootId: string) => void` | required |
| `onAddFolder` | `() => void` | required |
| `onAddRepository` | `() => void` | required |
| `onCloseMenu` | `() => void` | required |

### LocalListNotice

A status line whose full list sits in a disclosure under it.

File: [`LocalListNotice.tsx`](../../../apps/web/features/code/components/LocalListNotice.tsx). Imported by 3 files of the web app. No test imports it.

Used in: `features/code/CloudCodePage.tsx`, `features/code/components/LocalReviewPane.tsx`, `features/code/components/LocalSessionPanel.tsx`.

Shown on: `/code`, `/code/[sessionId]`.

Built from: `NoticeCard`.

| Prop | Type | Default |
| --- | --- | --- |
| `line` | `string` | required |
| `summary` | `string` | required |
| `items` | `readonly string[]` | required |
| `icon` | `Icon` | `Archive` |
| `actions` | `readonly NoticeCardAction[]` |  |
| `onDismiss` | `(() => void) \| undefined` |  |
| `testId` | `string` |  |

### LocalMemoryControl

File: [`LocalMemoryControl.tsx`](../../../apps/web/features/code/components/LocalMemoryControl.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/code/components/LocalSessionPanel.tsx`.

Shown on: `/code`, `/code/[sessionId]`.

Built from: `Label`, `Popover`, `PopoverContent`, `PopoverTrigger`, `RadioGroup`, `RadioGroupItem`, `Spinner`.

| Prop | Type | Default |
| --- | --- | --- |
| `rootId` | `string` | required |

### LocalModelChip

The model, its reasoning and where it runs, for a session on this computer.

File: [`LocalModelChip.tsx`](../../../apps/web/features/code/components/LocalModelChip.tsx). Imported by 2 files of the web app. No test imports it.

Used in: `features/code/components/CodeComposer.tsx`, `features/code/components/LocalSessionPanel.tsx`.

Shown on: `/code`, `/code/[sessionId]`.

Built from: `CodeModelPanel`; the hook `useModelFavourites`.

| Prop | Type | Default |
| --- | --- | --- |
| `choices` | `LocalModelChoice[]` | required |
| `setups` | `LocalProviderSetup[]` | required |
| `elsewhere` | `LocalModelChoice[]` | `[]` |
| `selected` | `string` | required |
| `unreachable` | `boolean` | required |
| `routeOf` | `(modelId: string) => DeveloperSessionTrustMode \| null` | required |
| `reasoning` | `CodeReasoningChoice \| null` | required |
| `modelLocked` | `boolean` | required |
| `disabled` | `boolean` | `false` |
| `onSelect` | `(modelId: string) => void` | required |
| `onNewSession` | `(modelId: string) => void` |  |

### LocalPtyTerminal

File: [`LocalPtyTerminal.tsx`](../../../apps/web/features/code/components/LocalPtyTerminal.tsx). Imported by 1 file of the web app. Tested in `LocalPtyTerminal.test.tsx`.

Used in: `features/code/components/LocalTerminal.tsx`.

Shown on: `/code`, `/code/[sessionId]`.

Built from: `Spinner`; the hook `useDesktopHost`.

| Prop | Type | Default |
| --- | --- | --- |
| `rootId` | `string` | required |
| `onTerminalId` | `(terminalId: string \| null) => void` |  |

### LocalPullRequest

File: [`LocalPullRequest.tsx`](../../../apps/web/features/code/components/LocalPullRequest.tsx). Imported by 1 file of the web app. Tested in `LocalPullRequest.test.tsx`.

Used in: `features/code/components/LocalChangesPanel.tsx`.

Shown on: `/code`, `/code/[sessionId]`.

Built from: `Spinner`.

| Prop | Type | Default |
| --- | --- | --- |
| `rootId` | `string` | required |
| `title` | `string` | required |
| `refreshKey` | `number` | required |

### LocalQuestionCard

What the agent asked mid-turn, one question at a time.

File: [`LocalQuestionCard.tsx`](../../../apps/web/features/code/components/LocalQuestionCard.tsx). Imported by 2 files of the web app. Tested in `LocalQuestionCard.test.tsx`.

Used in: `app/dev/agi-code-prompts/PromptsHarness.tsx`, `features/code/components/LocalSessionPanel.tsx`.

Shown on: `/code`, `/code/[sessionId]`, `/dev/agi-code-prompts`.

Built from: `ArrivalAnnouncement`, `Button`; the hook `usePromptKeyGuard`.

| Prop | Type | Default |
| --- | --- | --- |
| `question` | `LocalQuestion` | required |
| `waiting` | `number` | required |
| `onAnswer` | `(question: LocalQuestion, answer: LocalQuestionAnswer \| null) => Promise<void>` | required |
| `onStop` | `() => void` |  |
| `stopping` | `boolean` | `false` |
| `onFoldedChange` | `(folded: boolean) => void` |  |
| `onReturnFocus` | `() => void` |  |

### LocalQueuedMessages

Follow-ups waiting for the next turn, each one still the reader's to change.

File: [`LocalQueuedMessages.tsx`](../../../apps/web/features/code/components/LocalQueuedMessages.tsx). Imported by 1 file of the web app. Tested in `LocalQueuedMessages.test.tsx`.

Used in: `features/code/components/LocalSessionPanel.tsx`.

Shown on: `/code`, `/code/[sessionId]`.

Built from: `QueuedRow`.

| Prop | Type | Default |
| --- | --- | --- |
| `queued` | `LocalQueuedMessage[]` | required |
| `paused` | `boolean` | required |
| `onUpdate` | `(id: string, text: string) => void` | required |
| `onRemove` | `(id: string) => void` | required |
| `onSendNow` | `((id: string) => void) \| undefined` | required |
| `onEditingChange` | `(id: string, editing: boolean) => void` | required |

### LocalReviewPane

The Changes pane of a local session: each turn's checkpointed diff with stage and revert per file or per hunk, rewinding to before a turn, and for a worktree session, applying its changes to the folder it came from.

File: [`LocalReviewPane.tsx`](../../../apps/web/features/code/components/LocalReviewPane.tsx). Imported by 1 file of the web app. Tested in `LocalReviewPane.test.tsx`.

Used in: `features/code/components/LocalSessionPanel.tsx`.

Shown on: `/code`, `/code/[sessionId]`.

Built from: `LocalListNotice`, `ReviewFile`, `Spinner`, `WorktreeSection`; the hook `useConfirmAction`.

| Prop | Type | Default |
| --- | --- | --- |
| `review` | `LocalReviewState` | required |
| `worktree` | `DeveloperWorktree \| null` | required |
| `onClose` | `() => void` | required |
| `onSendComments` | `(message: LocalComposedMessage) => void` |  |

### LocalRewindChooser

What a rewind puts back: the files, the conversation or both, or a summary of the conversation from this turn on.

File: [`LocalRewindChooser.tsx`](../../../apps/web/features/code/components/LocalRewindChooser.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/code/hooks/use-local-review.ts`.

Shown on: `/code`, `/code/[sessionId]`.

Built from: `Dialog`, `DialogContent`, `DialogDescription`, `DialogHeader`, `DialogTitle`.

| Prop | Type | Default |
| --- | --- | --- |
| `target` | `LocalRewindTarget \| null` | required |
| `canChooseRestore` | `boolean` | required |
| `onChoose` | `(restore: ThreadRevertRestore) => void` | required |
| `onSummarize` | `() => void` |  |
| `onClose` | `() => void` | required |

### LocalRunningCommands

File: [`LocalRunningCommands.tsx`](../../../apps/web/features/code/components/LocalRunningCommands.tsx). Imported by 1 file of the web app. Tested in `LocalRunningCommands.test.tsx`.

Used in: `features/code/components/LocalChangesPanel.tsx`.

Shown on: `/code`, `/code/[sessionId]`.

| Prop | Type | Default |
| --- | --- | --- |
| `rootId` | `string` | required |
| `refreshKey` | `number` | required |
| `onSendToAgent` | `(message: LocalComposedMessage) => void` |  |
| `onOpenPreview` | `(url: string) => void` |  |
| `now` | `() => number` | `Date.now` |

### LocalSessionPanel

File: [`LocalSessionPanel.tsx`](../../../apps/web/features/code/components/LocalSessionPanel.tsx). Imported by 1 file of the web app. Tested in `LocalSessionPanel.panes.test.tsx`, `LocalSessionPanel.review.test.tsx`, `LocalSessionPanel.test.tsx`.

Used in: `features/code/CloudCodePage.tsx`.

Shown on: `/code`, `/code/[sessionId]`.

Built from: `LocalSessionView`, `StandaloneLocalSession`.

| Prop | Type | Default |
| --- | --- | --- |
| `session` | `LocalDeveloperSession` | required |
| `group` | `Pick<DeveloperSessionGroup, 'name' \| 'branch' \| 'sessions' \| 'worktree' \| 'unavailable' \| 'sessionsWithheld'>` | required |
| `terminals` | `WorkspaceTerminalController` |  |
| `runtimeModels` | `DeveloperRuntimeModels \| null` | required |
| `planTier` | `string \| null` |  |
| `cliProgram` | `string` |  |
| `onNewSessionWith` | `(modelId: string) => void` |  |
| `modelsStale` | `boolean` |  |
| `verbose` | `boolean` | required |
| `behindListButtons` | `boolean` |  |
| `initialPrompt` | `LocalOpeningPrompt` |  |
| `onPromptSent` | `() => void` |  |
| `onSessionsChanged` | `() => void` |  |
| `onRename` | `(title: string) => Promise<string \| null>` |  |
| `cleanupFailures` | `readonly WorktreeCleanupFailure[]` |  |
| `onDismissCleanupFailures` | `() => void` |  |
| `onDeleted` | `(outcome: ThreadDeleteResponse) => void` |  |
| `onArchived` | `() => void` |  |
| `onForked` | `(session: LocalDeveloperSession) => void` |  |
| `onWorktreeRemoved` | `(snapshotRef: string) => void` |  |
| `onClose` | `() => void` | required |
| `onEditorDirtyChange` | `(dirty: boolean) => void` |  |

### LocalSessionTitleInput

File: [`LocalSessionTitleInput.tsx`](../../../apps/web/features/code/components/LocalSessionTitleInput.tsx). Imported by 2 files of the web app. No test imports it.

Used in: `features/code/components/LocalSessionPanel.tsx`, `features/code/components/LocalSessionsSection.tsx`.

Shown on: `/code`, `/code/[sessionId]`.

| Prop | Type | Default |
| --- | --- | --- |
| `title` | `string` | required |
| `formClassName` | `string \| undefined` | required |
| `inputClassName` | `string \| undefined` | required |
| `onSave` | `(title: string) => Promise<string \| null>` | required |
| `onFinish` | `(restoreFocus: boolean) => void` | required |

### LocalSessionsSection

File: [`LocalSessionsSection.tsx`](../../../apps/web/features/code/components/LocalSessionsSection.tsx). Imported by 1 file of the web app. Tested in `LocalSessionsSection.test.tsx`.

Used in: `features/code/CloudCodePage.tsx`.

Shown on: `/code`, `/code/[sessionId]`.

Built from: `CodeRailProject`, `DropdownMenu`, `DropdownMenuCheckboxItem`, `DropdownMenuContent`, `DropdownMenuItem`, `DropdownMenuTrigger`, `FolderNotices`, `LocalRow` and 3 more; the hook `useConfirmAction`.

| Prop | Type | Default |
| --- | --- | --- |
| `groups` | `DeveloperSessionGroup[]` | required |
| `loading` | `boolean` | required |
| `adding` | `boolean` | required |
| `error` | `string \| null` | required |
| `unavailable` | `string \| null` | required |
| `selectedId` | `string \| null` | required |
| `activity` | `Record<string, LocalSessionMarker \| null>` | required |
| `onSelect` | `(session: LocalDeveloperSession) => void` | required |
| `onNewSession` | `(rootId: string) => void` | required |
| `onAddFolder` | `() => void` | required |
| `onAddRepository` | `() => void` | required |
| `allowing` | `string \| null` | required |
| `allowRefusals` | `Record<string, string>` | required |
| `onAllowSessions` | `(rootId: string) => void` | required |
| `onReviewCommandAccess` | `() => void` | required |
| `reviewingMcp` | `string \| null` | required |
| `mcpRefusals` | `Record<string, string>` | required |
| `onReviewMcpServer` | `(rootId: string, server: DeveloperMcpServerAwaitingApproval) => void` | required |
| `showArchived` | `boolean` | `false` |
| `onToggleArchived` | `() => void` |  |
| `sessionActions` | `{ rename: boolean; unarchive: boolean; pin: boolean }` | `NO_ACTIONS` |
| `actionError` | `string \| null` | `null` |
| `selectedHasUnsavedEdits` | `boolean` | `false` |
| `onRename` | `(session: LocalDeveloperSession, title: string) => Promise<string \| null>` |  |
| `onSetArchived` | `(session: LocalDeveloperSession, archived: boolean) => Promise<boolean>` |  |
| `onSetPinned` | `(session: LocalDeveloperSession, pinned: boolean) => void` |  |

### LocalSimulatorPane

File: [`LocalSimulatorPane.tsx`](../../../apps/web/features/code/components/LocalSimulatorPane.tsx). Imported by 2 files of the web app. Tested in `LocalSimulatorPane.test.tsx`.

Used in: `features/code/components/CodeDraftSidePanel.tsx`, `features/code/components/LocalSessionPanel.tsx`.

Shown on: `/code`, `/code/[sessionId]`.

Built from: `CaptureMenu`, `DropdownMenu`, `DropdownMenuContent`, `DropdownMenuItem`, `DropdownMenuLabel`, `DropdownMenuRadioGroup`, `DropdownMenuRadioItem`, `DropdownMenuSeparator` and 3 more; the hooks `useConfirmAction`, `useSimulator`.

| Prop | Type | Default |
| --- | --- | --- |
| `visible` | `boolean` | `true` |
| `expanded` | `boolean` | required |
| `onToggleExpanded` | `() => void` | required |
| `floating` | `boolean` | required |
| `onToggleFloating` | `() => void` | required |
| `onClose` | `() => void` | required |
| `toolSwitcher` | `ReactNode` |  |
| `onAttachImage` | `(file: File) => void` |  |

### LocalTerminal

File: [`LocalTerminal.tsx`](../../../apps/web/features/code/components/LocalTerminal.tsx). Imported by no other file. Tested in `LocalTerminal.test.tsx`.

Built from: `Spinner`.

| Prop | Type | Default |
| --- | --- | --- |
| `rootId` | `string` | required |
| `folder` | `string` | required |
| `onCommandFinished` | `() => void` |  |
| `onBackgroundStarted` | `() => void` |  |
| `onRunningChange` | `(command: string \| null) => void` |  |

### LocalTerminalDock

File: [`LocalTerminal.tsx`](../../../apps/web/features/code/components/LocalTerminal.tsx). Imported by no other file. Tested in `LocalTerminal.test.tsx`.

Built from: `LocalPtyTerminal`, `LocalTerminal`; the hook `useConfirmAction`.

| Prop | Type | Default |
| --- | --- | --- |
| `rootId` | `string` | required |
| `folder` | `string` | required |
| `open` | `boolean` | required |
| `pty` | `boolean` | `false` |
| `onClose` | `() => void` | required |
| `onCommandFinished` | `() => void` |  |
| `onBackgroundStarted` | `() => void` |  |

### WorkspaceTerminalDocks

File: [`LocalTerminal.tsx`](../../../apps/web/features/code/components/LocalTerminal.tsx). Imported by 2 files of the web app. No test imports it.

Used in: `features/code/CloudCodePage.tsx`, `features/code/components/LocalSessionPanel.tsx`.

Shown on: `/code`, `/code/[sessionId]`.

Built from: `LocalTerminalDock`.

| Prop | Type | Default |
| --- | --- | --- |
| `terminals` | `WorkspaceTerminalController` | required |
| `activeRootId` | `string \| null` | required |

### LocalTurnControls

File: [`LocalTurnControls.tsx`](../../../apps/web/features/code/components/LocalTurnControls.tsx). Imported by 2 files of the web app. Tested in `LocalTurnControls.test.tsx`.

Used in: `features/code/components/CodeComposer.tsx`, `features/code/components/LocalSessionPanel.tsx`.

Shown on: `/code`, `/code/[sessionId]`.

Built from: `CodePermissionMenu`.

| Prop | Type | Default |
| --- | --- | --- |
| `agentMode` | `DeveloperAgentMode` | required |
| `modes` | `readonly DeveloperAgentMode[]` | `DEVELOPER_AGENT_MODES` |
| `shortcut` | `boolean` | `true` |
| `disabled` | `boolean` | required |
| `onModeChange` | `(mode: DeveloperAgentMode) => void` | required |

### LocalWorktreePreferences

File: [`LocalWorktreePreferences.tsx`](../../../apps/web/features/code/components/LocalWorktreePreferences.tsx). Imported by 1 file of the web app. Tested in `LocalWorktreePreferences.test.tsx`.

Used in: `features/desktop-host/components/LocalAccessSection.tsx`.

Shown on: 98 pages (66 account, 27 chat, 5 public).

Built from: the hook `useDesktopHost`.

| Prop | Type | Default |
| --- | --- | --- |
| `headingClassName` | `string` | required |
| `fieldClassName` | `string` | required |
| `buttonClassName` | `string` | required |

### LocalWorktreeSettings

"Keep the newest N worktrees", read from and written through the CLI so the count the page shows is the one cleanup applies.

File: [`LocalWorktreeSettings.tsx`](../../../apps/web/features/code/components/LocalWorktreeSettings.tsx). Imported by 1 file of the web app. Tested in `CodeComposer.icon-hover.test.ts`.

Used in: `features/desktop-host/components/LocalAccessSection.tsx`.

Shown on: 98 pages (66 account, 27 chat, 5 public).

| Prop | Type | Default |
| --- | --- | --- |
| `rootId` | `string` | required |
| `headingClassName` | `string` | required |
| `fieldClassName` | `string` | required |
| `buttonClassName` | `string` | required |
| `onCliAnswered` | `() => void` |  |

### PlacementChoice

The folder itself, or a worktree of it.

File: [`PlacementChoice.tsx`](../../../apps/web/features/code/components/PlacementChoice.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/code/components/CodeComposer.tsx`.

Shown on: `/code`, `/code/[sessionId]`.

Built from: `CodePermissionMenu`.

| Prop | Type | Default |
| --- | --- | --- |
| `placement` | `LocalPlacement` | required |
| `disabled` | `boolean` | required |
| `onChange` | `(placement: LocalPlacement) => void` | required |

### SshConnectionControl

File: [`SshConnectionControl.tsx`](../../../apps/web/features/code/components/SshConnectionControl.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/code/CloudCodePage.tsx`.

Shown on: `/code`, `/code/[sessionId]`.

Built from: `Button`, `Dialog`, `DialogContent`, `DialogDescription`, `DialogHeader`, `DialogTitle`, `Input`, `Label`; the hook `useConfirmAction`.

| Prop | Type | Default |
| --- | --- | --- |
| `onConnected` | `(session: LocalDeveloperSession) => void` | required |
| `onDisconnected` | `(rootId: string) => void` | required |

### UsageRing

File: [`UsageRing.tsx`](../../../apps/web/features/code/components/UsageRing.tsx). Imported by 1 file of the web app. Tested in `CodeUsageRing.test.tsx`.

Used in: `features/code/components/LocalSessionPanel.tsx`.

Shown on: `/code`, `/code/[sessionId]`.

Built from: `Popover`, `PopoverContent`, `PopoverTrigger`, `Spinner`; the hooks `useGuardedRouter`, `useManagedUsageSummary`.

| Prop | Type | Default |
| --- | --- | --- |
| `contextTokens` | `number \| null` | required |
| `contextWindow` | `number \| null` | required |
| `showManagedUsage` | `boolean` | required |

## `apps/web/features/connectors/components`

### ConnectorAccountSummary

File: [`ConnectorAccountSummary.tsx`](../../../apps/web/features/connectors/components/ConnectorAccountSummary.tsx). Imported by 1 file of the web app. Tested in `__tests__/ConnectorAccountSummary.test.tsx`.

Used in: `features/connectors/hooks/useConnectorsSettingsAdapter.tsx`.

Shown on: 98 pages (66 account, 27 chat, 5 public).

Built from: `Spinner`.

| Prop | Type | Default |
| --- | --- | --- |
| `connectorId` | `string` | required |
| `className` | `string` |  |

### ConnectorApiKeyForm

File: [`ConnectorApiKeyForm.tsx`](../../../apps/web/features/connectors/components/ConnectorApiKeyForm.tsx). Imported by 2 files of the web app. Tested in `__tests__/ConnectorApiKeyForm.test.tsx`.

Used in: `features/connectors/hooks/useConnectorsSettingsAdapter.tsx`, `features/directory/hooks/useDirectoryAdapter.ts`.

Shown on: 98 pages (66 account, 27 chat, 5 public).

Built from: `Spinner`.

| Prop | Type | Default |
| --- | --- | --- |
| `connectorId` | `string` | required |
| `onConnected` | `(result: SaveResult) => void` |  |
| `onCancel` | `() => void` |  |

### ConnectorCallLog

File: [`ConnectorCallLog.tsx`](../../../apps/web/features/connectors/components/ConnectorCallLog.tsx). Imported by 1 file of the web app. Tested in `__tests__/ConnectorCallLog.test.tsx`.

Used in: `features/connectors/components/ToolPermissionsPanel.tsx`.

Shown on: 98 pages (66 account, 27 chat, 5 public).

Built from: `Spinner`.

| Prop | Type | Default |
| --- | --- | --- |
| `connectorId` | `string` | required |

### ConnectorCapabilitiesPanel

File: [`ConnectorCapabilitiesPanel.tsx`](../../../apps/web/features/connectors/components/ConnectorCapabilitiesPanel.tsx). Imported by 1 file of the web app. Tested in `__tests__/ConnectorCapabilitiesPanel.test.tsx`.

Used in: `features/connectors/hooks/useConnectorsSettingsAdapter.tsx`.

Shown on: 98 pages (66 account, 27 chat, 5 public).

Built from: `CapabilityGroup`, `CompatibilityDetails`, `Spinner`, `WithheldConnectorTools`; the hook `useConnectorCapabilities`.

| Prop | Type | Default |
| --- | --- | --- |
| `connectorRef` | `string` | required |
| `connected` | `boolean` | required |
| `onUnavailable` | `() => void \| Promise<void>` |  |
| `connectorName` | `string` |  |
| `onReconnect` | `ReconnectConnector` |  |
| `grantRevision` | `string` |  |

### ConnectorConsentDialog

File: [`ConnectorConsentDialog.tsx`](../../../apps/web/features/connectors/components/ConnectorConsentDialog.tsx). Imported by no other file. Tested in `__tests__/ConnectorConsentDialog.test.tsx`.

Built from: `AlertDialog`, `AlertDialogAction`, `AlertDialogCancel`, `AlertDialogContent`, `AlertDialogDescription`, `AlertDialogFooter`, `AlertDialogHeader`, `AlertDialogTitle` and 2 more.

| Prop | Type | Default |
| --- | --- | --- |
| `connector` | `ConnectorConsentTarget` | required |
| `onDecide` | `(allowed: boolean) => void` | required |

### ConnectorConsentSummary

File: [`ConnectorConsentSummary.tsx`](../../../apps/web/features/connectors/components/ConnectorConsentSummary.tsx). Imported by 2 files of the web app. No test imports it.

Used in: `features/connectors/components/ConnectorConsentDialog.tsx`, `features/connectors/hooks/useConnectorsSettingsAdapter.tsx`.

Shown on: 117 pages (75 account, 29 chat, 13 public).

| Prop | Type | Default |
| --- | --- | --- |
| `connectorId` | `string` | required |
| `className` | `string` |  |

### ConnectorHealthDashboard

File: [`ConnectorHealthDashboard.tsx`](../../../apps/web/features/connectors/components/ConnectorHealthDashboard.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/connectors/hooks/useConnectorsSettingsAdapter.tsx`.

Shown on: 98 pages (66 account, 27 chat, 5 public).

Built from: `Spinner`.

| Prop | Type | Default |
| --- | --- | --- |
| `className` | `string` |  |

### ConnectorInputRequestForm

File: [`ConnectorInputRequestForm.tsx`](../../../apps/web/features/connectors/components/ConnectorInputRequestForm.tsx). Imported by 1 file of the web app. Tested in `ConnectorInputRequestForm.test.tsx`.

Used in: `features/chat/components/messages/MessageBubble.tsx`.

Shown on: 26 pages (1 account, 25 chat).

Built from: `Button`, `ConnectorInputFieldControl`, `ConnectorInputLinkPrompt`, `Spinner`.

| Prop | Type | Default |
| --- | --- | --- |
| `serverLabel` | `string` | required |
| `toolLabel` | `string` | required |
| `inputRequests` | `Record<string, unknown>` | required |
| `expired` | `boolean` | `false` |
| `onRespond` | `(responses: Record<string, ConnectorInputResponse>) => Promise<boolean>` |  |

### ConnectorOutcomeAnnouncer

Mounting useConnectors is what announces a finished authorization: the hook owns the single broker-outcome subscription, so a second one here would consume the redirect parameters before it refetched.

File: [`ConnectorOutcomeAnnouncer.tsx`](../../../apps/web/features/connectors/components/ConnectorOutcomeAnnouncer.tsx). Imported by 1 file of the web app. Tested in `__tests__/ConnectorOutcomeAnnouncer.test.tsx`.

Used in: `app/AppRuntimeMounts.tsx`.

Shown on: 96 pages (65 account, 26 chat, 5 public).

Built from: the hook `useConnectors`.

No props.

### ConnectorGrantedScopeList

File: [`ConnectorScopeList.tsx`](../../../apps/web/features/connectors/components/ConnectorScopeList.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/connectors/hooks/useConnectorsSettingsAdapter.tsx`.

Shown on: 98 pages (66 account, 27 chat, 5 public).

| Prop | Type | Default |
| --- | --- | --- |
| `scopes` | `readonly string[]` | required |

### ConnectorScopeList

What connecting asks the provider for.

File: [`ConnectorScopeList.tsx`](../../../apps/web/features/connectors/components/ConnectorScopeList.tsx). Imported by 2 files of the web app. Tested in `__tests__/ConnectorScopeList.test.tsx`.

Used in: `features/connectors/components/ConnectorConsentDialog.tsx`, `features/connectors/hooks/useConnectorsSettingsAdapter.tsx`.

Shown on: 117 pages (75 account, 29 chat, 13 public).

Built from: `AccessExplanation`.

| Prop | Type | Default |
| --- | --- | --- |
| `connectorId` | `string` | required |
| `requested` | `readonly ConnectorGrantedPermission[] \| null` |  |

### OfficialConnectorLogo

File: [`OfficialConnectorLogo.tsx`](../../../apps/web/features/connectors/components/OfficialConnectorLogo.tsx). Imported by 7 files of the web app. Tested in `__tests__/OfficialConnectorLogo.test.tsx`.

Used in: `app/plugins/[id]/ConnectorChecklist.tsx`, `features/chat/components/Composer/ChatComposerNew.tsx`, `features/chat/components/Composer/ConnectorToggleRow.tsx`, `features/chat/components/messages/MessageBubble.tsx` and 3 more.

Shown on: 100 pages (66 account, 27 chat, 7 public).

Built from: `ProviderMark`.

| Prop | Type | Default |
| --- | --- | --- |
| `connector` | `ConnectorLogoSource` | required |
| `className` | `string` |  |

### ToolPermissionsPanel

File: [`ToolPermissionsPanel.tsx`](../../../apps/web/features/connectors/components/ToolPermissionsPanel.tsx). Imported by 1 file of the web app. Tested in `__tests__/ToolPermissionsPanel.test.tsx`.

Used in: `features/connectors/hooks/useConnectorsSettingsAdapter.tsx`.

Shown on: 98 pages (66 account, 27 chat, 5 public).

Built from: `Button`, `CategoryRow`, `ConnectorCallLog`, `PanelFrame`, `PanelSurface`, `PermissionLegend`, `Spinner`, `ToolRow` and 1 more; the hooks `useConfirmAction`, `useConnectorCapabilities`, `useToolPermissionsStore`, `useUnsavedLevels`.

| Prop | Type | Default |
| --- | --- | --- |
| `connector` | `ConnectorInfo \| null` | required |
| `open` | `boolean` | required |
| `onOpenChange` | `(open: boolean) => void` | required |
| `inline` | `boolean` |  |
| `onReconnect` | `ReconnectConnector` |  |
| `grantRevision` | `string` |  |

### WithheldConnectorTools

Names the tools this connection cannot run, so they are not dropped silently, without offering a permission control for any of them.

File: [`WithheldConnectorTools.tsx`](../../../apps/web/features/connectors/components/WithheldConnectorTools.tsx). Imported by 2 files of the web app. No test imports it.

Used in: `features/connectors/components/ConnectorCapabilitiesPanel.tsx`, `features/connectors/components/ToolPermissionsPanel.tsx`.

Shown on: 98 pages (66 account, 27 chat, 5 public).

Built from: `Button`, `Spinner`, `ToolNames`.

| Prop | Type | Default |
| --- | --- | --- |
| `connectorName` | `string` | required |
| `tools` | `readonly ConnectorCapabilityTool[]` | required |
| `onReconnect` | `ReconnectConnector` |  |

## `apps/web/features/council/components`

### CouncilActivity

The council inside its answer: what it is doing while it runs, what it waits for when it is held, and one quiet line above the answer once it is over.

File: [`CouncilActivity.tsx`](../../../apps/web/features/council/components/CouncilActivity.tsx). Imported by 1 file of the web app. Tested in `apps/web/features/council/__tests__/CouncilRunViews.test.tsx`.

Used in: `features/chat/components/messages/MessageBubble.tsx`.

Shown on: 26 pages (1 account, 25 chat).

Built from: `AgiMark`, `HeldBlock`, `LiveLine`, `SettledLine`; the hooks `useCouncilRun`, `useUiTranslation`.

Described in: [pages-chat-side-panel.md](../../../docs/architecture/web-frontend/pages-chat-side-panel.md).

| Prop | Type | Default |
| --- | --- | --- |
| `reference` | `CouncilMessageReference` | required |

### CouncilAgentsView

Everyone who takes part, and one agent's own conversation when it is opened.

File: [`CouncilAgentsView.tsx`](../../../apps/web/features/council/components/CouncilAgentsView.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/council/components/CouncilPanel.tsx`.

Shown on: 25 chat pages, such as `/chat`, `/chat/[sessionId]`.

Built from: `AgentDetail`, `AgentRow`; the hooks `useCouncilPanelStore`, `useUiTranslation`.

| Prop | Type | Default |
| --- | --- | --- |
| `run` | `CouncilRun` | required |

### CouncilComposerCost

What sending the next message to the council is expected to use, said before it is sent.

File: [`CouncilComposerCost.tsx`](../../../apps/web/features/council/components/CouncilComposerCost.tsx). Imported by 1 file of the web app. Tested in `apps/web/features/council/__tests__/CouncilComposerCost.test.tsx`.

Used in: `features/chat/components/Composer/ChatComposerNew.tsx`.

Shown on: 25 chat pages, such as `/chat`, `/chat/[sessionId]`.

Built from: the hooks `useCouncilEstimate`, `useUiTranslation`.

| Prop | Type | Default |
| --- | --- | --- |
| `config` | `CouncilConfig \| null` | required |
| `objective` | `string` | required |
| `conversationId` | `string \| null` | required |
| `projectId` | `string \| null` | required |
| `onLimit` | `(limit: CouncilSpendLimit) => void` | required |

### CouncilControls

What the person can do with the council now.

File: [`CouncilControls.tsx`](../../../apps/web/features/council/components/CouncilControls.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/council/components/CouncilPanel.tsx`.

Shown on: 25 chat pages, such as `/chat`, `/chat/[sessionId]`.

Built from: `Button`, `CouncilMessageBox`; the hooks `useConfirmAction`, `useCouncilActions`, `useCouncilContinue`, `useCouncilFinishRequest`, `useCouncilIsHere`, `useCouncilStopRequest` and 1 more.

| Prop | Type | Default |
| --- | --- | --- |
| `run` | `CouncilRun` | required |

### CouncilCustomize

Every choice a person has about their council.

File: [`CouncilCustomize.tsx`](../../../apps/web/features/council/components/CouncilCustomize.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/council/components/CouncilSetup.tsx`.

Shown on: 25 chat pages, such as `/chat`, `/chat/[sessionId]`.

Built from: `Collapsible`, `CollapsibleContent`, `CollapsibleTrigger`, `CouncilLimitFields`, `CouncilPresetBar`, `CouncilSeatGroup`, `SegmentedControl`, `Switch`; the hook `useUiTranslation`.

| Prop | Type | Default |
| --- | --- | --- |
| `overview` | `CouncilOverviewReply` | required |
| `config` | `CouncilConfig` | required |
| `source` | `CouncilSource` | required |
| `reply` | `CouncilEstimateReply \| null` | required |
| `choices` | `CouncilModelChoices` | required |
| `flagged` | `ReadonlySet<string>` | required |
| `onChange` | `(config: CouncilConfig) => void` | required |
| `onSource` | `(source: CouncilSource) => void` | required |
| `onPresets` | `(update: (presets: CouncilPreset[]) => CouncilPreset[]) => void` | required |

### CouncilEstimateSummary

What the council is expected to use, and where it stops.

File: [`CouncilEstimateSummary.tsx`](../../../apps/web/features/council/components/CouncilEstimateSummary.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/council/components/CouncilSetup.tsx`.

Shown on: 25 chat pages, such as `/chat`, `/chat/[sessionId]`.

Built from: `Button`, `Skeleton`, `Spinner`; the hook `useUiTranslation`.

| Prop | Type | Default |
| --- | --- | --- |
| `estimate` | `CouncilEstimateState` | required |
| `className` | `string` |  |

### CouncilFindingsView

What the council found: its plan, where it disagreed, what was tested and what it could not do.

File: [`CouncilFindingsView.tsx`](../../../apps/web/features/council/components/CouncilFindingsView.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/council/components/CouncilPanel.tsx`.

Shown on: 25 chat pages, such as `/chat`, `/chat/[sessionId]`.

Built from: `Check`, `CouncilPlanOutline`, `CouncilSection`, `Disagreement`; the hook `useUiTranslation`.

| Prop | Type | Default |
| --- | --- | --- |
| `run` | `CouncilRun` | required |

### CouncilHoldActions

What a held council waits for, and the one step that lets it go on.

File: [`CouncilHoldActions.tsx`](../../../apps/web/features/council/components/CouncilHoldActions.tsx). Imported by 2 files of the web app. No test imports it.

Used in: `features/council/components/CouncilActivity.tsx`, `features/council/components/CouncilProgressView.tsx`.

Shown on: 26 pages (1 account, 25 chat).

Built from: `CouncilRaiseLimit`; the hooks `useConfirmAction`, `useCouncilActions`, `useCouncilFinishRequest`, `useCouncilIsHere`, `useCouncilPanelStore`, `useCouncilStopRequest` and 1 more.

| Prop | Type | Default |
| --- | --- | --- |
| `run` | `CouncilRun` | required |
| `stoppable` | `boolean` | `false` |

### CouncilPlanOutline

The plan a waiting council asks about, as the person has to judge it.

File: [`CouncilHoldActions.tsx`](../../../apps/web/features/council/components/CouncilHoldActions.tsx). Imported by 3 files of the web app. No test imports it.

Used in: `features/council/components/CouncilActivity.tsx`, `features/council/components/CouncilFindingsView.tsx`, `features/council/components/CouncilProgressView.tsx`.

Shown on: 26 pages (1 account, 25 chat).

Built from: the hook `useUiTranslation`.

| Prop | Type | Default |
| --- | --- | --- |
| `plan` | `NonNullable<CouncilRun['plan']>` | required |

### CouncilLimitFields

The limits the council stops at, each held to what this account may set.

File: [`CouncilLimitFields.tsx`](../../../apps/web/features/council/components/CouncilLimitFields.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/council/components/CouncilCustomize.tsx`.

Shown on: 25 chat pages, such as `/chat`, `/chat/[sessionId]`.

Built from: `CouncilNumberField`; the hook `useUiTranslation`.

| Prop | Type | Default |
| --- | --- | --- |
| `config` | `CouncilConfig` | required |
| `bounds` | `CouncilBounds` | required |
| `estimate` | `CouncilEstimate \| null` | required |
| `onChange` | `(config: CouncilConfig) => void` | required |

### CouncilNumberField

Takes what is typed as it is typed, and settles it into its range once the field is left.

File: [`CouncilLimitFields.tsx`](../../../apps/web/features/council/components/CouncilLimitFields.tsx). Imported by no other file. No test imports it.

Built from: `Input`.

| Prop | Type | Default |
| --- | --- | --- |
| `label` | `string` | required |
| `hint` | `string` |  |
| `value` | `number \| null` | required |
| `min` | `number` | required |
| `max` | `number` | required |
| `placeholder` | `string` |  |
| `suffix` | `string` |  |
| `onCommit` | `(value: number \| null) => void` | required |

### CouncilMessageBox

Says something to the council while it runs.

File: [`CouncilMessageBox.tsx`](../../../apps/web/features/council/components/CouncilMessageBox.tsx). Imported by 2 files of the web app. No test imports it.

Used in: `features/council/components/CouncilAgentsView.tsx`, `features/council/components/CouncilControls.tsx`.

Shown on: 25 chat pages, such as `/chat`, `/chat/[sessionId]`.

Built from: `Button`, `Select`, `SelectContent`, `SelectItem`, `SelectTrigger`, `SelectValue`, `Textarea`; the hooks `useCouncilActions`, `useUiTranslation`.

| Prop | Type | Default |
| --- | --- | --- |
| `run` | `CouncilRun` | required |
| `agentId` | `string` |  |
| `onSent` | `() => void` |  |

### CouncilModelMark

The mark of whoever made an agent's model.

File: [`CouncilModelMark.tsx`](../../../apps/web/features/council/components/CouncilModelMark.tsx). Imported by 3 files of the web app. No test imports it.

Used in: `features/council/components/CouncilActivity.tsx`, `features/council/components/CouncilAgentsView.tsx`, `features/council/components/CouncilUsageView.tsx`.

Shown on: 26 pages (1 account, 25 chat).

Built from: `ProviderLogo`.

| Prop | Type | Default |
| --- | --- | --- |
| `model` | `string` | required |
| `size` | `number` | `16` |

### CouncilModelPicker

One seat's model: a model the person names, or the council's own choice for the role.

File: [`CouncilModelPicker.tsx`](../../../apps/web/features/council/components/CouncilModelPicker.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/council/components/CouncilSeatGroup.tsx`.

Shown on: 25 chat pages, such as `/chat`, `/chat/[sessionId]`.

Built from: `ModelCatalogue`, `Popover`, `PopoverContent`, `PopoverTrigger`, `ProviderLogo`, `Skeleton`; the hook `useUiTranslation`.

| Prop | Type | Default |
| --- | --- | --- |
| `seat` | `CouncilSeat` | required |
| `resolved` | `CouncilResolvedSeat \| undefined` | required |
| `seatName` | `string` | required |
| `choices` | `CouncilModelChoices` | required |
| `onSelect` | `(model: string \| null) => void` | required |

### CouncilPanel

What a council of this chat is doing: a page of the side panel, whose tab names and closes it.

File: [`CouncilPanel.tsx`](../../../apps/web/features/council/components/CouncilPanel.tsx). Imported by 1 file of the web app. Tested in `apps/web/features/council/__tests__/CouncilRunViews.test.tsx`.

Used in: `features/chat/components/side-panel/ChatSidePanel.tsx`.

Shown on: 25 chat pages, such as `/chat`, `/chat/[sessionId]`.

Built from: `CouncilStatus`, `PanelBody`, `PanelLoading`; the hooks `useCouncilPanelStore`, `useCouncilRun`, `useUiTranslation`.

No props.

### CouncilPresetBar

Starts from a ready-made or saved council, and keeps the person's own.

File: [`CouncilPresetBar.tsx`](../../../apps/web/features/council/components/CouncilPresetBar.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/council/components/CouncilCustomize.tsx`.

Shown on: 25 chat pages, such as `/chat`, `/chat/[sessionId]`.

Built from: `Button`, `DropdownMenu`, `DropdownMenuContent`, `DropdownMenuItem`, `DropdownMenuTrigger`, `Input`, `Select`, `SelectContent` and 5 more; the hooks `useConfirmAction`, `useUiTranslation`.

| Prop | Type | Default |
| --- | --- | --- |
| `config` | `CouncilConfig` | required |
| `source` | `CouncilSource` | required |
| `sourceConfig` | `CouncilConfig` | required |
| `starters` | `readonly CouncilStarter[]` | required |
| `presets` | `readonly CouncilPreset[]` | required |
| `onPick` | `(source: CouncilSource) => void` | required |
| `onPresets` | `(update: (presets: CouncilPreset[]) => CouncilPreset[]) => void` | required |
| `onSource` | `(source: CouncilSource) => void` | required |
| `api` | `CouncilApi` | `councilApi` |

### CouncilMessageRow

File: [`CouncilProgressView.tsx`](../../../apps/web/features/council/components/CouncilProgressView.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/council/components/CouncilAgentsView.tsx`.

Shown on: 25 chat pages, such as `/chat`, `/chat/[sessionId]`.

Built from: the hook `useUiTranslation`.

| Prop | Type | Default |
| --- | --- | --- |
| `run` | `CouncilRun` | required |
| `message` | `CouncilMessage` | required |

### CouncilProgressView

Where the council stands: its stages, its tasks and what its agents said to each other.

File: [`CouncilProgressView.tsx`](../../../apps/web/features/council/components/CouncilProgressView.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/council/components/CouncilPanel.tsx`.

Shown on: 25 chat pages, such as `/chat`, `/chat/[sessionId]`.

Built from: `CouncilHoldActions`, `CouncilMessageRow`, `CouncilPlanOutline`, `CouncilSection`, `Stages`, `TaskRow`; the hook `useUiTranslation`.

| Prop | Type | Default |
| --- | --- | --- |
| `run` | `CouncilRun` | required |

### CouncilRaiseLimit

Lets a council use more than it was given, in the unit its limit is stated in.

File: [`CouncilRaiseLimit.tsx`](../../../apps/web/features/council/components/CouncilRaiseLimit.tsx). Imported by 2 files of the web app. No test imports it.

Used in: `features/council/components/CouncilHoldActions.tsx`, `features/council/components/CouncilUsageView.tsx`.

Shown on: 26 pages (1 account, 25 chat).

Built from: `Button`, `Input`; the hooks `useCouncilActions`, `useUiTranslation`.

| Prop | Type | Default |
| --- | --- | --- |
| `run` | `CouncilRun` | required |
| `quiet` | `boolean` | `false` |

### CouncilSeatGroup

One function of the council with its seats, and the way to add another.

File: [`CouncilSeatGroup.tsx`](../../../apps/web/features/council/components/CouncilSeatGroup.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/council/components/CouncilCustomize.tsx`.

Shown on: 25 chat pages, such as `/chat`, `/chat/[sessionId]`.

Built from: `Button`, `CouncilModelPicker`, `SeatIssue`, `SeatRow`; the hook `useUiTranslation`.

| Prop | Type | Default |
| --- | --- | --- |
| `fn` | `CouncilFunction` | required |
| `config` | `CouncilConfig` | required |
| `roles` | `readonly CouncilRole[]` | required |
| `bounds` | `CouncilBounds` | required |
| `resolved` | `ReadonlyMap<string, CouncilResolvedSeat>` | required |
| `choices` | `CouncilModelChoices` | required |
| `flagged` | `ReadonlySet<string>` | required |
| `onChange` | `(config: CouncilConfig) => void` | required |

### CouncilSeatList

Who takes part, in the order the council uses them.

File: [`CouncilSeatList.tsx`](../../../apps/web/features/council/components/CouncilSeatList.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/council/components/CouncilSetup.tsx`.

Shown on: 25 chat pages, such as `/chat`, `/chat/[sessionId]`.

Built from: `ProviderLogo`; the hook `useUiTranslation`.

| Prop | Type | Default |
| --- | --- | --- |
| `seats` | `readonly CouncilResolvedSeat[]` | required |

### CouncilSection

File: [`CouncilSection.tsx`](../../../apps/web/features/council/components/CouncilSection.tsx). Imported by 4 files of the web app. No test imports it.

Used in: `features/council/components/CouncilAgentsView.tsx`, `features/council/components/CouncilFindingsView.tsx`, `features/council/components/CouncilProgressView.tsx`, `features/council/components/CouncilUsageView.tsx`.

Shown on: 25 chat pages, such as `/chat`, `/chat/[sessionId]`.

| Prop | Type | Default |
| --- | --- | --- |
| `title` | `string` | required |
| `children` | `ReactNode` | required |

### CouncilSetup

Chooses the council for the next message: the one that is ready to go, or one the person builds.

File: [`CouncilSetup.tsx`](../../../apps/web/features/council/components/CouncilSetup.tsx). Imported by 1 file of the web app. Tested in `apps/web/features/council/__tests__/CouncilSetup.test.tsx`.

Used in: `features/chat/components/Composer/ChatComposerNew.tsx`.

Shown on: 25 chat pages, such as `/chat`, `/chat/[sessionId]`.

Built from: `Button`, `CouncilCustomize`, `CouncilEstimateSummary`, `CouncilSeatList`, `CouncilSheetHeader`, `Dialog`, `DialogContent`, `DialogDescription` and 10 more; the hooks `useCouncilEstimate`, `useCouncilOverview`, `useModelCatalogue`, `useModelFavourites`, `useOverlayLayout`, `useUiTranslation`.

| Prop | Type | Default |
| --- | --- | --- |
| `config` | `CouncilConfig \| null` | required |
| `objective` | `string` | required |
| `conversationId` | `string \| null` | required |
| `projectId` | `string \| null` | required |
| `onClose` | `(config: CouncilConfig \| null, limit: CouncilSpendLimit \| null) => void` | required |
| `onTurnOff` | `() => void` | required |
| `onUpgradeRequest` | `() => void` |  |

### CouncilSheetHeader

A sheet's heading with its Close at the end of the line, in either reading direction.

File: [`CouncilSheetHeader.tsx`](../../../apps/web/features/council/components/CouncilSheetHeader.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/council/components/CouncilSetup.tsx`.

Shown on: 25 chat pages, such as `/chat`, `/chat/[sessionId]`.

Built from: `Button`, `SheetClose`; the hook `useUiTranslation`.

| Prop | Type | Default |
| --- | --- | --- |
| `children` | `ReactNode` | required |
| `className` | `string` |  |

### CouncilStarting

Says where a council stands of which nobody knows yet whether it began.

File: [`CouncilStarting.tsx`](../../../apps/web/features/council/components/CouncilStarting.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/chat/components/messages/MessageBubble.tsx`.

Shown on: 26 pages (1 account, 25 chat).

Built from: the hook `useUiTranslation`.

| Prop | Type | Default |
| --- | --- | --- |
| `start` | `CouncilStart` | required |

### CouncilUsageView

What the council has used, against its limit, and who used it.

File: [`CouncilUsageView.tsx`](../../../apps/web/features/council/components/CouncilUsageView.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/council/components/CouncilPanel.tsx`.

Shown on: 25 chat pages, such as `/chat`, `/chat/[sessionId]`.

Built from: `CouncilRaiseLimit`, `CouncilSection`, `Fact`, `Progress`, `ShareRow`; the hooks `useCouncilIsHere`, `useUiTranslation`.

| Prop | Type | Default |
| --- | --- | --- |
| `run` | `CouncilRun` | required |

## `apps/web/features/desktop-host/components`

### BackgroundActivitySection

File: [`BackgroundActivitySection.tsx`](../../../apps/web/features/desktop-host/components/BackgroundActivitySection.tsx). Imported by 1 file of the web app. Tested in `apps/web/features/desktop-host/__tests__/BackgroundActivitySection.test.tsx`.

Used in: `features/desktop-host/components/DesktopSettingsSection.tsx`.

Shown on: 98 pages (66 account, 27 chat, 5 public).

Built from: `DesktopSettingsHeading`, `DesktopSettingsRow`, `Spinner`; the hook `useElectronHost`.

No props.

### BrowserHandoffNotice

The waiting state for a step that left for the browser.

File: [`BrowserHandoffNotice.tsx`](../../../apps/web/features/desktop-host/components/BrowserHandoffNotice.tsx). Imported by 1 file of the web app. Tested in `apps/web/features/desktop-host/__tests__/BrowserHandoff.test.tsx`.

Used in: `features/desktop-host/components/DesktopHostMount.tsx`.

Shown on: 96 pages (65 account, 26 chat, 5 public).

Built from: `Spinner`; the hook `useBrowserHandoff`.

No props.

### BrowserPairingSection

Pairing lives here rather than in the composer because it is a standing relationship between this Mac and one browser: the code is shown by the app, typed into Chrome, and can be withdrawn from the same row.

File: [`BrowserPairingSection.tsx`](../../../apps/web/features/desktop-host/components/BrowserPairingSection.tsx). Imported by 1 file of the web app. Tested in `apps/web/features/desktop-host/__tests__/BrowserPairingSection.test.tsx`, `apps/web/features/settings/components/WebSettingsModal.test.tsx`.

Used in: `features/settings/sections/CapabilitiesSection.tsx`.

Shown on: 98 pages (66 account, 27 chat, 5 public).

Built from: `Spinner`; the hooks `useConfirmAction`, `useDesktopHost`; the package `next/navigation`.

No props.

### BrowserPaneSettings

File: [`BrowserPaneSettings.tsx`](../../../apps/web/features/desktop-host/components/BrowserPaneSettings.tsx). Imported by 1 file of the web app. Tested in `apps/web/features/desktop-host/__tests__/BrowserPaneSettings.test.tsx`.

Used in: `features/settings/components/WebSettingsModal.tsx`.

Shown on: 98 pages (66 account, 27 chat, 5 public).

Built from: `DesktopSettingsEmpty`, `DesktopSettingsGroup`, `DesktopSettingsHeading`, `DesktopSettingsRow`; the hooks `useConfirmAction`, `useElectronHost`.

No props.

### BrowserToolsDialog

The paired browser, driven by the user from the composer.

File: [`BrowserToolsDialog.tsx`](../../../apps/web/features/desktop-host/components/BrowserToolsDialog.tsx). Imported by 1 file of the web app. Tested in `apps/web/features/desktop-host/__tests__/BrowserToolsDialog.result.test.tsx`, `apps/web/features/desktop-host/__tests__/BrowserToolsDialog.stop.test.tsx`.

Used in: `features/chat/components/Composer/ChatComposerNew.tsx`.

Shown on: 25 chat pages, such as `/chat`, `/chat/[sessionId]`.

Built from: `Spinner`; the hook `useDialogKeyboard`.

| Prop | Type | Default |
| --- | --- | --- |
| `open` | `boolean` | required |
| `onClose` | `() => void` | required |
| `onAttach` | `(files: File[]) => void` | required |

### ComputerUseControlBar

File: [`ComputerUseControlBar.tsx`](../../../apps/web/features/desktop-host/components/ComputerUseControlBar.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/desktop-host/components/DesktopHostMount.tsx`.

Shown on: 96 pages (65 account, 26 chat, 5 public).

Built from: the hooks `useComputerUse`, `useElectronHost`.

No props.

### ComputerUseSettings

File: [`ComputerUseSettings.tsx`](../../../apps/web/features/desktop-host/components/ComputerUseSettings.tsx). Imported by 1 file of the web app. Tested in `apps/web/features/desktop-host/__tests__/ComputerUseSettings.test.tsx`.

Used in: `features/settings/components/WebSettingsModal.tsx`.

Shown on: 98 pages (66 account, 27 chat, 5 public).

Built from: `AppAnswers`, `DesktopSettingsGroup`, `DesktopSettingsHeading`, `DesktopSettingsRow`, `LearnMoreLink`, `RefuseAppPicker`, `SettingsSectionLink`, `Switch` and 1 more; the hooks `useChromeReading`, `useComputerUse`, `useDesktopPermissions`, `useElectronHost`.

No props.

### ContinueOnDesktop

File: [`ContinueOnDesktop.tsx`](../../../apps/web/features/desktop-host/components/ContinueOnDesktop.tsx). Imported by 2 files of the web app. No test imports it.

Used in: `features/code/components/CodeRail.tsx`, `features/code/components/CodeSessionMenu.tsx`.

Shown on: 5 account pages, such as `/code`, `/code/[sessionId]`.

Built from: the hook `usePairedDesktop`.

| Prop | Type | Default |
| --- | --- | --- |
| `label` | `string` | required |
| `fallbackHref` | `string` | required |
| `glyphSize` | `number` | required |
| `glyphClassName` | `string` |  |
| `labelClassName` | `string` |  |
| `sessionId` | `string` |  |

Also takes: `Omit<ComponentPropsWithRef<'a'>, 'href' \| 'children' \| 'title'>`.

### DesktopBrowserSignIn

File: [`DesktopBrowserSignIn.tsx`](../../../apps/web/features/desktop-host/components/DesktopBrowserSignIn.tsx). Imported by 2 files of the web app. Tested in `apps/web/features/desktop-host/__tests__/BrowserSignIn.test.tsx`.

Used in: `app/auth/desktop/complete/DesktopSignInComplete.tsx`, `app/login/AuthEntryScreen.tsx`.

Shown on: `/auth/desktop/complete`, `/login`, `/signup`.

Built from: `Dialog`, `DialogContent`, `DialogDescription`, `DialogHeader`, `DialogTitle`, `DialogTrigger`, `Spinner`; the hooks `useBrowserSignInState`, `useElectronHost`.

Described in: [pages-account.md](../../../docs/architecture/web-frontend/pages-account.md).

No props.

### DesktopChatRunner

The tasks sent from a phone, which run beside the chat this window shows.

File: [`DesktopChatRunner.tsx`](../../../apps/web/features/desktop-host/components/DesktopChatRunner.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/desktop-host/components/DesktopHostMount.tsx`.

Shown on: 96 pages (65 account, 26 chat, 5 public).

Built from: the hooks `useChatStream`, `useComputerUseResume`, `useDispatchTaskRunner`.

| Prop | Type | Default |
| --- | --- | --- |
| `host` | `HostBridge` | required |

### DesktopChatTabs

The chats this window has opened, once Show Tabs is on.

File: [`DesktopChatTabs.tsx`](../../../apps/web/features/desktop-host/components/DesktopChatTabs.tsx). Imported by 1 file of the web app. Tested in `apps/web/features/desktop-host/__tests__/DesktopChatTabs.test.tsx`.

Used in: `features/desktop-host/components/DesktopHostMount.tsx`.

Shown on: 96 pages (65 account, 26 chat, 5 public).

Built from: the hook `useChatStore`; the package `next/navigation`.

No props.

### DesktopDownloadRows

File: [`DesktopDownloadRows.tsx`](../../../apps/web/features/desktop-host/components/DesktopDownloadRows.tsx). Imported by 1 file of the web app. Tested in `apps/web/features/desktop-host/__tests__/DesktopDownloadRows.test.tsx`.

Used in: `features/desktop-host/components/DesktopSettingsSection.tsx`.

Shown on: 98 pages (66 account, 27 chat, 5 public).

Built from: `DesktopSettingsRow`, `Switch`.

| Prop | Type | Default |
| --- | --- | --- |
| `preferences` | `Partial<HostPreferences>` | required |
| `write` | `(patch: Partial<HostPreferences>) => void` | required |

### DesktopHistoryControls

Back and forward in the window's first row, after the fold button wherever there is a list.

File: [`DesktopHistoryControls.tsx`](../../../apps/web/features/desktop-host/components/DesktopHistoryControls.tsx). Imported by 1 file of the web app. Tested in `apps/web/features/desktop-host/__tests__/DesktopHistoryControls.test.tsx`.

Used in: `features/desktop-host/components/DesktopTitleStrip.tsx`.

Shown on: 96 pages (65 account, 26 chat, 5 public).

Built from: `Control`, `TooltipProvider`; the hook `useHostNavigation`.

| Prop | Type | Default |
| --- | --- | --- |
| `host` | `HostBridge` | required |

### DesktopHostMount

File: [`DesktopHostMount.tsx`](../../../apps/web/features/desktop-host/components/DesktopHostMount.tsx). Imported by 1 file of the web app. Tested in `apps/web/features/desktop-host/__tests__/DesktopHostMount.find-folder.test.tsx`.

Used in: `app/AppRuntimeMounts.tsx`.

Shown on: 96 pages (65 account, 26 chat, 5 public).

Built from: `DesktopHostBehaviour`; the hook `useDesktopHost`.

No props.

### DesktopPermissionsSection

File: [`DesktopPermissionsSection.tsx`](../../../apps/web/features/desktop-host/components/DesktopPermissionsSection.tsx). Imported by 1 file of the web app. Tested in `apps/web/features/desktop-host/__tests__/ComputerUseSettings.test.tsx`.

Used in: `features/desktop-host/components/DesktopSettingsSection.tsx`.

Shown on: 98 pages (66 account, 27 chat, 5 public).

Built from: `DesktopSettingsEmpty`, `DesktopSettingsGroup`, `DesktopSettingsHeading`, `PermissionAnswerRow`, `Spinner`, `SystemPermissionRow`; the hooks `useDesktopPermissions`, `useElectronHost`.

No props.

### PermissionAnswerRow

File: [`DesktopPermissionsSection.tsx`](../../../apps/web/features/desktop-host/components/DesktopPermissionsSection.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/desktop-host/components/ComputerUseSettings.tsx`.

Shown on: 98 pages (66 account, 27 chat, 5 public).

Built from: `DesktopSettingsRow`.

| Prop | Type | Default |
| --- | --- | --- |
| `decision` | `ReviewedPermission` | required |
| `label` | `string` | `answerLabel(decision)` |
| `disabled` | `boolean` | required |
| `onRemove` | `(decision: ReviewedPermission) => void` | required |

### SystemPermissionRow

File: [`DesktopPermissionsSection.tsx`](../../../apps/web/features/desktop-host/components/DesktopPermissionsSection.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/desktop-host/components/ComputerUseSettings.tsx`.

Shown on: 98 pages (66 account, 27 chat, 5 public).

Built from: `DesktopSettingsRow`.

| Prop | Type | Default |
| --- | --- | --- |
| `kind` | `SystemPermissionKind` | required |
| `status` | `SystemPermissionStatus` | required |

### DesktopRouteMessage

What a route the desktop shell cannot render looks like inside it.

File: [`DesktopRouteMessage.tsx`](../../../apps/web/features/desktop-host/components/DesktopRouteMessage.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `app/not-found.tsx`.

Shown on: 204 pages (95 account, 4 chat, 105 public).

Built from: `AgiMark`.

| Prop | Type | Default |
| --- | --- | --- |
| `title` | `string` | required |
| `description` | `string` |  |

### DesktopRouteSurface

Picks which version of a route the visitor gets.

File: [`DesktopRouteSurface.tsx`](../../../apps/web/features/desktop-host/components/DesktopRouteSurface.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `app/not-found.tsx`.

Shown on: 204 pages (95 account, 4 chat, 105 public).

Built from: the hook `useDesktopHost`.

| Prop | Type | Default |
| --- | --- | --- |
| `desktop` | `ReactNode` | required |
| `children` | `ReactNode` | required |

### DesktopSettingsEmpty

File: [`DesktopSettingsRow.tsx`](../../../apps/web/features/desktop-host/components/DesktopSettingsRow.tsx). Imported by 6 files of the web app. No test imports it.

Used in: `features/desktop-host/components/BrowserPaneSettings.tsx`, `features/desktop-host/components/ComputerUseSettings.tsx`, `features/desktop-host/components/DesktopPermissionsSection.tsx`, `features/desktop-host/components/LocalMcpSettings.tsx` and 2 more.

Shown on: 98 pages (66 account, 27 chat, 5 public).

| Prop | Type | Default |
| --- | --- | --- |
| `children` | `ReactNode` | required |

### DesktopSettingsGroup

File: [`DesktopSettingsRow.tsx`](../../../apps/web/features/desktop-host/components/DesktopSettingsRow.tsx). Imported by 9 files of the web app. No test imports it.

Used in: `features/desktop-host/components/BrowserPaneSettings.tsx`, `features/desktop-host/components/ComputerUseSettings.tsx`, `features/desktop-host/components/DesktopPermissionsSection.tsx`, `features/desktop-host/components/DesktopSettingsSection.tsx` and 5 more.

Shown on: 98 pages (66 account, 27 chat, 5 public).

| Prop | Type | Default |
| --- | --- | --- |
| `title` | `string` | required |
| `hint` | `string` |  |
| `action` | `ReactNode` |  |
| `children` | `ReactNode` | required |

### DesktopSettingsHeading

File: [`DesktopSettingsRow.tsx`](../../../apps/web/features/desktop-host/components/DesktopSettingsRow.tsx). Imported by 8 files of the web app. No test imports it.

Used in: `features/desktop-host/components/BackgroundActivitySection.tsx`, `features/desktop-host/components/BrowserPaneSettings.tsx`, `features/desktop-host/components/ComputerUseSettings.tsx`, `features/desktop-host/components/DesktopPermissionsSection.tsx` and 4 more.

Shown on: 98 pages (66 account, 27 chat, 5 public).

| Prop | Type | Default |
| --- | --- | --- |
| `title` | `string` | required |
| `hint` | `string` | required |

### DesktopSettingsRow

File: [`DesktopSettingsRow.tsx`](../../../apps/web/features/desktop-host/components/DesktopSettingsRow.tsx). Imported by 12 files of the web app. No test imports it.

Used in: `features/desktop-host/components/BackgroundActivitySection.tsx`, `features/desktop-host/components/BrowserPaneSettings.tsx`, `features/desktop-host/components/ComputerUseSettings.tsx`, `features/desktop-host/components/DesktopDownloadRows.tsx` and 8 more.

Shown on: 98 pages (66 account, 27 chat, 5 public).

| Prop | Type | Default |
| --- | --- | --- |
| `label` | `string` | required |
| `hint` | `ReactNode` | required |
| `note` | `ReactNode` |  |
| `noteIsFailure` | `boolean` | `true` |
| `children` | `ReactNode` |  |

### DesktopSettingsSection

File: [`DesktopSettingsSection.tsx`](../../../apps/web/features/desktop-host/components/DesktopSettingsSection.tsx). Imported by 1 file of the web app. Tested in `apps/web/features/desktop-host/__tests__/DesktopSettingsSection.test.tsx`, `apps/web/features/desktop-host/__tests__/QuickWriteSettings.test.tsx`.

Used in: `features/settings/components/WebSettingsModal.tsx`.

Shown on: 98 pages (66 account, 27 chat, 5 public).

Built from: `AgentNotificationRows`, `AgiCodeGroup`, `BackgroundActivitySection`, `CliPathField`, `DesktopDownloadRows`, `DesktopPermissionsSection`, `DesktopSettingsHeading`, `DesktopSettingsRow` and 4 more; the hook `useDesktopHost`.

No props.

### DesktopTitleStrip

The band a desktop shell reserves at the top of its window.

File: [`DesktopTitleStrip.tsx`](../../../apps/web/features/desktop-host/components/DesktopTitleStrip.tsx). Imported by 1 file of the web app. Tested in `apps/web/features/desktop-host/__tests__/HostNavigation.test.tsx`.

Used in: `features/desktop-host/components/DesktopHostMount.tsx`.

Shown on: 96 pages (65 account, 26 chat, 5 public).

Built from: `DesktopHistoryControls`; the hook `useDesktopHost`; the package `next/navigation`.

No props.

### DesktopUpdateNotice

File: [`DesktopUpdateNotice.tsx`](../../../apps/web/features/desktop-host/components/DesktopUpdateNotice.tsx). Imported by 1 file of the web app. Tested in `apps/web/features/desktop-host/__tests__/DesktopUpdateNotice.test.tsx`.

Used in: `features/desktop-host/components/DesktopHostMount.tsx`.

Shown on: 96 pages (65 account, 26 chat, 5 public).

Built from: `InstallFeedback`; the hook `useReadyUpdate`.

| Prop | Type | Default |
| --- | --- | --- |
| `host` | `HostBridge` | required |

### DesktopUpdateReadyRow

One row above the foot of the list while an update waits for a restart.

File: [`DesktopUpdateReadyRow.tsx`](../../../apps/web/features/desktop-host/components/DesktopUpdateReadyRow.tsx). Imported by 3 files of the web app. Tested in `apps/web/features/desktop-host/__tests__/DesktopUpdateNotice.test.tsx`.

Used in: `features/chat/pages/WebChatPage.tsx`, `features/code/components/CodeRail.tsx`, `shared/components/layout/WebAppShell.tsx`.

Shown on: 35 pages (10 account, 25 chat).

Built from: the hooks `useReadyUpdate`, `useTranslation`.

No props.

### DesktopUpdateRow

File: [`DesktopUpdateRow.tsx`](../../../apps/web/features/desktop-host/components/DesktopUpdateRow.tsx). Imported by 1 file of the web app. Tested in `apps/web/features/desktop-host/__tests__/DesktopUpdateRow.test.tsx`.

Used in: `features/desktop-host/components/DesktopSettingsSection.tsx`.

Shown on: 98 pages (66 account, 27 chat, 5 public).

Built from: the hook `useDesktopHost`.

No props.

### LocalAccessSection

File: [`LocalAccessSection.tsx`](../../../apps/web/features/desktop-host/components/LocalAccessSection.tsx). Imported by 1 file of the web app. Tested in `apps/web/features/desktop-host/__tests__/LocalAccessSection.test.tsx`, `apps/web/features/desktop-host/__tests__/LocalModelsPanel.test.tsx`.

Used in: `features/settings/sections/CapabilitiesSection.tsx`.

Shown on: 98 pages (66 account, 27 chat, 5 public).

Built from: `LocalModelsPanel`, `LocalWorktreePreferences`, `LocalWorktreeSettings`, `Spinner`; the hooks `useConfirmAction`, `useDesktopHost`, `useDeveloperCapabilities`.

No props.

### LocalCommandDialog

A local command, run by the user, whose output they choose to put in the conversation.

File: [`LocalCommandDialog.tsx`](../../../apps/web/features/desktop-host/components/LocalCommandDialog.tsx). Imported by 1 file of the web app. Tested in `apps/web/features/desktop-host/__tests__/LocalCommandDialog.test.tsx`.

Used in: `features/chat/components/Composer/ChatComposerNew.tsx`.

Shown on: 25 chat pages, such as `/chat`, `/chat/[sessionId]`.

Built from: `Spinner`; the hook `useDialogKeyboard`.

| Prop | Type | Default |
| --- | --- | --- |
| `open` | `boolean` | required |
| `onClose` | `() => void` | required |
| `onAttach` | `(files: File[]) => void` | required |

### LocalFolderAttachDialog

Browses a folder the user has already approved and hands the chosen file to the composer's own attachment path, so the size and type rules that apply to a file picked from the device apply here unchanged.

File: [`LocalFolderAttachDialog.tsx`](../../../apps/web/features/desktop-host/components/LocalFolderAttachDialog.tsx). Imported by 1 file of the web app. Tested in `apps/web/features/desktop-host/__tests__/LocalFolderAttachDialog.test.tsx`.

Used in: `features/chat/components/Composer/ChatComposerNew.tsx`.

Shown on: 25 chat pages, such as `/chat`, `/chat/[sessionId]`.

Built from: `Spinner`; the hook `useDialogKeyboard`.

| Prop | Type | Default |
| --- | --- | --- |
| `open` | `boolean` | required |
| `onClose` | `() => void` | required |
| `onAttach` | `(files: File[]) => void` | required |

### LocalMcpSettings

File: [`LocalMcpSettings.tsx`](../../../apps/web/features/desktop-host/components/LocalMcpSettings.tsx). Imported by 1 file of the web app. Tested in `apps/web/features/desktop-host/__tests__/LocalMcpSettings.test.tsx`.

Used in: `features/settings/components/WebSettingsModal.tsx`.

Shown on: 98 pages (66 account, 27 chat, 5 public).

Built from: `AddServerDialog`, `DesktopSettingsEmpty`, `DesktopSettingsGroup`, `DesktopSettingsHeading`, `DesktopSettingsRow`, `Spinner`, `Switch`, `TerminalSettings`; the hooks `useConfirmAction`, `useElectronHost`.

No props.

### PageFindBar

The find session Edit \> Find asks the page to run.

File: [`PageFindBar.tsx`](../../../apps/web/features/desktop-host/components/PageFindBar.tsx). Imported by 1 file of the web app. Tested in `apps/web/features/desktop-host/__tests__/HostCommands.test.tsx`, `apps/web/features/desktop-host/__tests__/PageFindBar.test.tsx`, `apps/web/shared/components/__tests__/IdleAccountCover.test.tsx`.

Used in: `features/desktop-host/components/DesktopHostMount.tsx`.

Shown on: 96 pages (65 account, 26 chat, 5 public).

No props.

### PanelWindowButton

File: [`PanelWindow.tsx`](../../../apps/web/features/desktop-host/components/PanelWindow.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/chat/components/research/ResearchPanel.tsx`.

Shown on: 26 pages (1 account, 25 chat).

Built from: `Button`.

| Prop | Type | Default |
| --- | --- | --- |
| `controls` | `PanelWindowControls` | required |
| `panelLabel` | `string` | required |
| `className` | `string` |  |

### PanelWindowPortal

File: [`PanelWindow.tsx`](../../../apps/web/features/desktop-host/components/PanelWindow.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/chat/pages/WebChatPage.tsx`.

Shown on: 25 chat pages, such as `/chat`, `/chat/[sessionId]`.

Built from: `PortalContainerProvider`; the hook `usePanelWindow`.

| Prop | Type | Default |
| --- | --- | --- |
| `panel` | `DetachablePanel` | required |
| `children` | `ReactNode` | required |

### QuickWriteAnswersDialog

File: [`QuickWriteAnswersDialog.tsx`](../../../apps/web/features/desktop-host/components/QuickWriteAnswersDialog.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/desktop-host/components/QuickWriteSettings.tsx`.

Shown on: 98 pages (66 account, 27 chat, 5 public).

Built from: `DesktopSettingsEmpty`, `DesktopSettingsRow`, `Dialog`, `DialogContent`, `DialogDescription`, `DialogHeader`, `DialogTitle`.

| Prop | Type | Default |
| --- | --- | --- |
| `preferences` | `QuickWritePreferences` | required |
| `failure` | `string \| null` | required |
| `onEdit` | `(change: (current: QuickWritePreferences) => QuickWritePreferences) => Promise<boolean>` | required |

### QuickWriteListDialog

What Quick Write wrote, as the shell keeps it.

File: [`QuickWriteListDialog.tsx`](../../../apps/web/features/desktop-host/components/QuickWriteListDialog.tsx). Imported by 1 file of the web app. Tested in `apps/web/features/desktop-host/__tests__/QuickWriteListDialog.test.tsx`.

Used in: `features/desktop-host/components/QuickWriteSettings.tsx`.

Shown on: 98 pages (66 account, 27 chat, 5 public).

Built from: `Dialog`, `DialogContent`, `DialogDescription`, `DialogHeader`, `DialogTitle`, `SavedList`.

| Prop | Type | Default |
| --- | --- | --- |
| `quickWrite` | `HostQuickWriteSettings` | required |

### QuickWriteModelRow

Mounted only while it can be seen, because mounting it asks for the catalogue.

File: [`QuickWriteModelRow.tsx`](../../../apps/web/features/desktop-host/components/QuickWriteModelRow.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/desktop-host/components/QuickWriteSettings.tsx`.

Shown on: 98 pages (66 account, 27 chat, 5 public).

Built from: `DesktopSettingsRow`; the hook `useModelCatalogue`.

| Prop | Type | Default |
| --- | --- | --- |
| `model` | `string` | required |
| `onChange` | `(model: string) => void` | required |

### QuickWritePanel

The panel the desktop shell opens over the app a person is writing in.

File: [`QuickWritePanel.tsx`](../../../apps/web/features/desktop-host/components/QuickWritePanel.tsx). Imported by 1 file of the web app. Tested in `apps/web/features/desktop-host/__tests__/QuickWritePanel.test.tsx`, `apps/web/features/desktop-host/__tests__/useQuickWrite.test.tsx`.

Used in: `app/quick-ask/write/page.tsx`.

Shown on: `/quick-ask/write`.

Built from: `Bars`, `CloseButton`, `DraftCard`, `InstructionField`, `Spinner`; the hook `useQuickWrite`.

No props.

### QuickWriteSettings

File: [`QuickWriteSettings.tsx`](../../../apps/web/features/desktop-host/components/QuickWriteSettings.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/desktop-host/components/DesktopSettingsSection.tsx`.

Shown on: 98 pages (66 account, 27 chat, 5 public).

Built from: `Collapsible`, `CollapsibleContent`, `CollapsibleTrigger`, `DesktopSettingsGroup`, `DesktopSettingsHeading`, `DesktopSettingsRow`, `ExcludedApps`, `KeyRow` and 8 more; the hooks `useDesktopHost`, `useQuickWriteStatus`, `useSpeechDownload`.

| Prop | Type | Default |
| --- | --- | --- |
| `preferences` | `HostPreferences \| undefined` | required |
| `onEdit` | `EditHostPreferences` | required |

### QuickWriteWords

File: [`QuickWriteWords.tsx`](../../../apps/web/features/desktop-host/components/QuickWriteWords.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/desktop-host/components/QuickWriteSettings.tsx`.

Shown on: 98 pages (66 account, 27 chat, 5 public).

Built from: `DesktopSettingsGroup`.

| Prop | Type | Default |
| --- | --- | --- |
| `words` | `readonly string[]` | required |
| `onEdit` | `(change: (current: QuickWritePreferences) => QuickWritePreferences) => Promise<boolean>` | required |

### RefuseAppPicker

File: [`RefuseAppPicker.tsx`](../../../apps/web/features/desktop-host/components/RefuseAppPicker.tsx). Imported by 2 files of the web app. No test imports it.

Used in: `features/desktop-host/components/ComputerUseSettings.tsx`, `features/desktop-host/components/QuickWriteSettings.tsx`.

Shown on: 98 pages (66 account, 27 chat, 5 public).

Built from: `Popover`, `PopoverContent`, `PopoverTrigger`, `Spinner`; the hook `useCombobox`.

| Prop | Type | Default |
| --- | --- | --- |
| `refused` | `ReadonlySet<string>` | required |
| `disabled` | `boolean` | required |
| `onPick` | `(app: RefusableApplication) => void` | required |
| `load` | `() => Promise<RefusableApplication[]>` | `readRefusableApplications` |
| `emptyText` | `string` | `NO_APPS` |

### RemoteControlSection

File: [`RemoteControlSection.tsx`](../../../apps/web/features/desktop-host/components/RemoteControlSection.tsx). Imported by 1 file of the web app. Tested in `apps/web/features/desktop-host/__tests__/RemoteControlComingSoon.test.tsx`, `apps/web/features/desktop-host/__tests__/RemoteControlSection.test.tsx`.

Used in: `features/settings/sections/CapabilitiesSection.tsx`.

Shown on: 98 pages (66 account, 27 chat, 5 public).

Built from: `ReleasedRemoteControlSection`, `RemoteControlComingSoon`; the hook `useDesktopHost`.

No props.

### StorageSettings

File: [`StorageSettings.tsx`](../../../apps/web/features/desktop-host/components/StorageSettings.tsx). Imported by 1 file of the web app. Tested in `apps/web/features/desktop-host/__tests__/StorageSettings.test.tsx`.

Used in: `features/settings/components/WebSettingsModal.tsx`.

Shown on: 98 pages (66 account, 27 chat, 5 public).

Built from: `DesktopSettingsGroup`, `DesktopSettingsHeading`, `DesktopSettingsRow`, `Spinner`; the hooks `useConfirmAction`, `useElectronHost`.

No props.

### TerminalSettings

File: [`TerminalSettings.tsx`](../../../apps/web/features/desktop-host/components/TerminalSettings.tsx). Imported by 1 file of the web app. Tested in `apps/web/features/desktop-host/__tests__/TerminalSettings.test.tsx`.

Used in: `features/desktop-host/components/LocalMcpSettings.tsx`.

Shown on: 98 pages (66 account, 27 chat, 5 public).

Built from: `DesktopSettingsGroup`, `DesktopSettingsRow`, `Switch`; the hook `useElectronHost`.

No props.

## `apps/web/features/developers/components`

### DeveloperConsolePage

File: [`DeveloperConsolePage.tsx`](../../../apps/web/features/developers/components/DeveloperConsolePage.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `app/developers/page.tsx`.

Shown on: `/developers`.

Built from: `ApiKeysManager`, `Card`, `CardContent`, `CardHeader`, `CardTitle`, `PageFrame`, `PageHeader`, `ProjectsPanel` and 5 more.

| Prop | Type | Default |
| --- | --- | --- |
| `rateLimits` | `readonly DeveloperRateLimit[]` | required |

### ProjectsPanel

File: [`ProjectsPanel.tsx`](../../../apps/web/features/developers/components/ProjectsPanel.tsx). Imported by 1 file of the web app. Tested in `apps/web/features/developers/__tests__/ProjectsPanel.ownership.test.tsx`, `apps/web/features/developers/__tests__/ProjectsPanel.read-state.test.tsx`.

Used in: `features/developers/components/DeveloperConsolePage.tsx`.

Shown on: `/developers`.

Built from: `Button`, `Card`, `CardContent`, `CardHeader`, `CardTitle`, `OwnedProjectsPanel`; the hooks `useAccountWorkspaces`, `useSessionSnapshot`.

No props.

### PromptEvaluations

File: [`PromptEvaluations.tsx`](../../../apps/web/features/developers/components/PromptEvaluations.tsx). Imported by 1 file of the web app. Tested in `apps/web/features/developers/__tests__/PromptEvaluations.test.tsx`.

Used in: `features/developers/components/PromptsPanel.tsx`.

Shown on: `/developers`.

Built from: `Button`, `CaseForm`, `Label`, `ResultRow`, `Spinner`; the hook `useConfirmAction`.

| Prop | Type | Default |
| --- | --- | --- |
| `api` | `PromptsApi` | required |
| `prompt` | `DeveloperPrompt` | required |
| `versions` | `readonly DeveloperPromptVersion[]` | required |
| `variables` | `readonly string[]` | required |
| `onCasesChange` | `(count: number) => void` | required |

### PromptsPanel

File: [`PromptsPanel.tsx`](../../../apps/web/features/developers/components/PromptsPanel.tsx). Imported by 1 file of the web app. Tested in `apps/web/features/developers/__tests__/PromptsPanel.custody.test.tsx`.

Used in: `features/developers/components/DeveloperConsolePage.tsx`.

Shown on: `/developers`.

Built from: `Button`, `Card`, `CardContent`, `CardDescription`, `CardHeader`, `CardTitle`, `Input`, `Label` and 2 more.

| Prop | Type | Default |
| --- | --- | --- |
| `api` | `PromptsApi` | `promptsApi` |

### RateLimitsPanel

File: [`RateLimitsPanel.tsx`](../../../apps/web/features/developers/components/RateLimitsPanel.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/developers/components/DeveloperConsolePage.tsx`.

Shown on: `/developers`.

Built from: `Card`, `CardContent`, `CardDescription`, `CardHeader`, `CardTitle`.

| Prop | Type | Default |
| --- | --- | --- |
| `rateLimits` | `readonly DeveloperRateLimit[]` | required |

### RequestLogsPanel

File: [`RequestLogsPanel.tsx`](../../../apps/web/features/developers/components/RequestLogsPanel.tsx). Imported by 1 file of the web app. Tested in `apps/web/features/developers/__tests__/RequestLogsPanel.test.tsx`.

Used in: `features/developers/components/DeveloperConsolePage.tsx`.

Shown on: `/developers`.

Built from: `Button`, `Card`, `CardContent`, `CardDescription`, `CardHeader`, `CardTitle`, `LogDetail`, `Spinner`; the hook `useDeveloperRequestLogs`.

| Prop | Type | Default |
| --- | --- | --- |
| `fetchLogs` | `RequestLogFetcher` |  |

### RequestPlayground

File: [`RequestPlayground.tsx`](../../../apps/web/features/developers/components/RequestPlayground.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/developers/components/DeveloperConsolePage.tsx`.

Shown on: `/developers`.

Built from: `Button`, `Card`, `CardContent`, `CardDescription`, `CardHeader`, `CardTitle`, `Input`, `Label` and 2 more; the hooks `useBrowserOrigin`, `useGatewayModels`.

No props.

### WebhooksPanel

File: [`WebhooksPanel.tsx`](../../../apps/web/features/developers/components/WebhooksPanel.tsx). Imported by 1 file of the web app. Tested in `apps/web/features/developers/__tests__/WebhooksPanel.ownership.test.tsx`.

Used in: `features/developers/components/DeveloperConsolePage.tsx`.

Shown on: `/developers`.

Built from: `Button`, `Card`, `CardContent`, `CardHeader`, `CardTitle`, `OwnedWebhooksPanel`; the hooks `useAccountWorkspaces`, `useSessionSnapshot`.

No props.

## `apps/web/features/directory/components`

### PluginEntryIcon

File: [`PluginEntryIcon.tsx`](../../../apps/web/features/directory/components/PluginEntryIcon.tsx). Imported by 2 files of the web app. Tested in `apps/web/features/directory/__tests__/PluginEntryIcon.test.tsx`.

Used in: `features/directory/components/PluginRow.tsx`, `features/directory/components/PluginsDirectoryOverview.tsx`.

Shown on: 98 pages (66 account, 27 chat, 5 public).

Built from: `ConnectorLogo`.

| Prop | Type | Default |
| --- | --- | --- |
| `section` | `DirectorySectionKey` | required |
| `entry` | `DirectoryEntry` | required |

### PluginRow

File: [`PluginRow.tsx`](../../../apps/web/features/directory/components/PluginRow.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/directory/components/PluginsList.tsx`.

Shown on: 98 pages (66 account, 27 chat, 5 public).

Built from: `Button`, `Included`, `Menu`, `MenuItem`, `Meta`, `PluginEntryIcon`, `Spinner`, `Switch`.

| Prop | Type | Default |
| --- | --- | --- |
| `row` | `PluginsRow` | required |
| `busy` | `boolean` | required |
| `error` | `string \| null` | required |
| `notice` | `string \| null` | required |
| `handlers` | `PluginRowHandlers` | required |

### PluginsDirectory

File: [`PluginsDirectory.tsx`](../../../apps/web/features/directory/components/PluginsDirectory.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/directory/components/PluginsPane.tsx`.

Shown on: 98 pages (66 account, 27 chat, 5 public).

Built from: `DirectoryPanel`, `PluginsDirectoryOverview`, `PluginsFilterControl`.

| Prop | Type | Default |
| --- | --- | --- |
| `adapter` | `DirectoryAdapter` | required |
| `route` | `PluginsRoute` | required |
| `gates` | `Gates` | required |
| `headerActions` | `ReactNode` | required |
| `onBack` | `() => void` | required |
| `onFilterChange` | `(filter: PluginsFilter) => void` | required |
| `onOpenEntry` | `(section: DirectorySectionKey, id: string) => void` | required |
| `onShowAll` | `(section: DirectorySectionKey) => void` | required |
| `onShowYours` | `() => void` | required |
| `onEntryChange` | `(section: DirectorySectionKey, id: string \| null) => void` | required |

### PluginsDirectoryOverview

File: [`PluginsDirectoryOverview.tsx`](../../../apps/web/features/directory/components/PluginsDirectoryOverview.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/directory/components/PluginsDirectory.tsx`.

Shown on: 98 pages (66 account, 27 chat, 5 public).

Built from: `Block`, `SearchInput`, `Spinner`, `TileGrid`; the hook `usePluginsSections`.

| Prop | Type | Default |
| --- | --- | --- |
| `adapter` | `DirectoryAdapter` | required |
| `query` | `string` | required |
| `onQueryChange` | `(query: string) => void` | required |
| `gated` | `Partial<Record<DirectorySectionKey, boolean>>` | required |
| `onOpenEntry` | `(section: DirectorySectionKey, id: string) => void` | required |
| `onShowAll` | `(section: DirectorySectionKey) => void` | required |
| `onShowYours` | `() => void` | required |

### PluginsFilterControl

File: [`PluginsFilterControl.tsx`](../../../apps/web/features/directory/components/PluginsFilterControl.tsx). Imported by 2 files of the web app. No test imports it.

Used in: `features/directory/components/PluginsDirectory.tsx`, `features/directory/components/PluginsList.tsx`.

Shown on: 98 pages (66 account, 27 chat, 5 public).

| Prop | Type | Default |
| --- | --- | --- |
| `value` | `PluginsFilter` | required |
| `onChange` | `(value: PluginsFilter) => void` | required |
| `none` | `boolean` | `false` |

### PluginsList

File: [`PluginsList.tsx`](../../../apps/web/features/directory/components/PluginsList.tsx). Imported by 1 file of the web app. Tested in `apps/web/features/directory/__tests__/PluginsList.delete.test.tsx`.

Used in: `features/directory/components/PluginsPane.tsx`.

Shown on: 98 pages (66 account, 27 chat, 5 public).

Built from: `Button`, `PluginRow`, `PluginsFilterControl`, `SearchInput`, `Spinner`; the hooks `useConfirmAction`, `usePluginsSections`.

| Prop | Type | Default |
| --- | --- | --- |
| `adapter` | `DirectoryAdapter` | required |
| `filter` | `PluginsFilter` | required |
| `onFilterChange` | `(filter: PluginsFilter) => void` | required |
| `gates` | `Gates` | required |
| `onOpenEntry` | `(section: DirectorySectionKey, id: string) => void` | required |
| `notice` | `ReactNode` |  |
| `lockActions` | `Gates` |  |

### PluginsPane

File: [`PluginsPane.tsx`](../../../apps/web/features/directory/components/PluginsPane.tsx). Imported by 1 file of the web app. Tested in `apps/web/features/directory/__tests__/PluginsPane.test.tsx`.

Used in: `features/settings/components/WebSettingsModal.tsx`.

Shown on: 98 pages (66 account, 27 chat, 5 public).

Built from: `AddMarketplaceDialog`, `CreatePluginDialog`, `Menu`, `MenuItem`, `PluginsDirectory`, `PluginsList`, `UploadFileDialog`.

| Prop | Type | Default |
| --- | --- | --- |
| `directoryAdapter` | `DirectoryAdapter` | required |
| `initialFilter` | `PluginsFilter` | required |
| `gates` | `Gates` | required |
| `onAddCustomConnector` | `() => void` |  |
| `lockActions` | `Gates` |  |

## `apps/web/features/finance/components`

### FinanceDashboard

File: [`FinanceDashboard.tsx`](../../../apps/web/features/finance/components/FinanceDashboard.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `app/chat/finance/page.tsx`.

Shown on: `/chat/finance`.

Built from: `Accounts`, `ByMonth`, `LinkedBanks`, `Notice`, `PageFrame`, `PageHeader`, `RecentTransactions`, `SpendingByCategory` and 3 more.

No props.

### LinkedBanks

File: [`LinkedBanks.tsx`](../../../apps/web/features/finance/components/LinkedBanks.tsx). Imported by 1 file of the web app. Tested in `LinkedBanks.test.tsx`.

Used in: `features/finance/components/FinanceDashboard.tsx`.

Shown on: `/chat/finance`.

Built from: `Spinner`; the hook `useConfirmAction`.

| Prop | Type | Default |
| --- | --- | --- |
| `onChanged` | `() => void` | required |

## `apps/web/features/health/components`

### HealthSpaceLanding

File: [`HealthSpaceLanding.tsx`](../../../apps/web/features/health/components/HealthSpaceLanding.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `app/chat/health/page.tsx`.

Shown on: `/chat/health`.

Built from: `PageFrame`, `PageHeader`, `Spinner`; the package `next/navigation`.

Described in: [pages-chat-other-views.md](../../../docs/architecture/web-frontend/pages-chat-other-views.md).

No props.

## `apps/web/features/improvement/components`

### AgentCard

One AI employee: what it does and can never do, what it costs, and what the CEO may set.

File: [`AgentCard.tsx`](../../../apps/web/features/improvement/components/AgentCard.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/improvement/components/Agents.tsx`.

Shown on: `/admin/improvement`.

Built from: `Facts`, `Mark`, `OwnWords`, `SettingsForm`, `Switch`.

| Prop | Type | Default |
| --- | --- | --- |
| `agent` | `ImprovementAgentView` | required |
| `viewer` | `ImprovementViewer` | required |
| `action` | `ConsoleAction` | required |

### Agents

File: [`Agents.tsx`](../../../apps/web/features/improvement/components/Agents.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/improvement/components/ImprovementConsole.tsx`.

Shown on: `/admin/improvement`.

Built from: `AgentCard`, `LoadError`, `Loading`, `StaleNotice`; the hooks `useAgents`, `useConsoleAction`.

Described in: [pages-account-work.md](../../../docs/architecture/web-frontend/pages-account-work.md), [pages-public-product.md](../../../docs/architecture/web-frontend/pages-public-product.md).

| Prop | Type | Default |
| --- | --- | --- |
| `viewer` | `ImprovementViewer` | required |

### ApprovalCard

One decision with everything it rests on in view, and the two answers under it.

File: [`ApprovalCard.tsx`](../../../apps/web/features/improvement/components/ApprovalCard.tsx). Imported by 2 files of the web app. No test imports it.

Used in: `features/improvement/components/Approvals.tsx`, `features/improvement/components/ProblemDetail.tsx`.

Shown on: `/admin`, `/admin/improvement`, `/admin/staff/[role]`.

Built from: `Button`, `ChangeEvidence`, `IssueLink`, `LabelledField`, `Mark`.

Described in: [components.md](../../../docs/architecture/web-frontend/components.md).

| Prop | Type | Default |
| --- | --- | --- |
| `approval` | `ImprovementApprovalView` | required |
| `viewer` | `ImprovementViewer` | required |
| `now` | `number` | required |
| `action` | `ConsoleAction` | required |
| `namesIssue` | `boolean` | required |

### ChangeEvidence

File: [`ApprovalCard.tsx`](../../../apps/web/features/improvement/components/ApprovalCard.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/improvement/components/ProblemDetail.tsx`.

Shown on: `/admin`, `/admin/improvement`, `/admin/staff/[role]`.

| Prop | Type | Default |
| --- | --- | --- |
| `fix` | `ImprovementFixView` | required |

### Approvals

File: [`Approvals.tsx`](../../../apps/web/features/improvement/components/Approvals.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/improvement/components/ImprovementConsole.tsx`.

Shown on: `/admin/improvement`.

Built from: `DecidedRow`, `DeploymentRow`, `EmptyState`, `LoadError`, `Loading`, `PendingApprovals`, `StaleNotice`; the hooks `useApprovals`, `useConsoleAction`.

| Prop | Type | Default |
| --- | --- | --- |
| `viewer` | `ImprovementViewer` | required |
| `now` | `number` | required |

### PendingApprovals

The waiting decisions, the ones this person can answer first.

File: [`Approvals.tsx`](../../../apps/web/features/improvement/components/Approvals.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/improvement/components/NeedsYou.tsx`.

Shown on: `/admin`, `/admin/improvement`, `/admin/staff/[role]`.

Built from: `ApprovalCard`.

| Prop | Type | Default |
| --- | --- | --- |
| `pending` | `readonly ImprovementApprovalView[]` | required |
| `viewer` | `ImprovementViewer` | required |
| `now` | `number` | required |
| `action` | `ConsoleAction` | required |

### Choices

One choice out of a few, each with how many entries it holds.

File: [`ConsoleParts.tsx`](../../../apps/web/features/improvement/components/ConsoleParts.tsx). Imported by 3 files of the web app. No test imports it.

Used in: `features/improvement/components/Engineering.tsx`, `features/improvement/components/Problems.tsx`, `features/improvement/components/Reports.tsx`.

Shown on: `/admin/improvement`.

| Prop | Type | Default |
| --- | --- | --- |
| `label` | `string` | required |
| `values` | `readonly Value[]` | required |
| `labels` | `Readonly<Record<Value, string>>` | required |
| `counts` | `Readonly<Record<Value, number>> \| undefined` |  |
| `active` | `Value` | required |
| `onSelect` | `(value: Value) => void` | required |

### Facts

File: [`ConsoleParts.tsx`](../../../apps/web/features/improvement/components/ConsoleParts.tsx). Imported by 3 files of the web app. No test imports it.

Used in: `features/improvement/components/AgentCard.tsx`, `features/improvement/components/NeedsYou.tsx`, `features/improvement/components/ProblemDetail.tsx`.

Shown on: `/admin`, `/admin/improvement`, `/admin/staff/[role]`.

| Prop | Type | Default |
| --- | --- | --- |
| `facts` | `readonly Fact[]` | required |

### FilterSelect

A filter that is off until a value is chosen.

File: [`ConsoleParts.tsx`](../../../apps/web/features/improvement/components/ConsoleParts.tsx). Imported by 2 files of the web app. No test imports it.

Used in: `features/improvement/components/Problems.tsx`, `features/improvement/components/Reports.tsx`.

Shown on: `/admin/improvement`.

| Prop | Type | Default |
| --- | --- | --- |
| `label` | `string` | required |
| `any` | `string` | required |
| `values` | `readonly Value[]` | required |
| `labels` | `Readonly<Record<Value, string>>` | required |
| `value` | `Value \| undefined` | required |
| `onChange` | `(value: Value \| null) => void` | required |

### IssueLink

Opens a problem.

File: [`ConsoleParts.tsx`](../../../apps/web/features/improvement/components/ConsoleParts.tsx). Imported by 7 files of the web app. No test imports it.

Used in: `features/improvement/components/ApprovalCard.tsx`, `features/improvement/components/Approvals.tsx`, `features/improvement/components/Engineering.tsx`, `features/improvement/components/ProblemDetail.tsx` and 3 more.

Shown on: `/admin`, `/admin/improvement`, `/admin/staff/[role]`.

| Prop | Type | Default |
| --- | --- | --- |
| `issue` | `{ id: string; ref: string; title?: string \| null }` | required |

### LabelledField

File: [`ConsoleParts.tsx`](../../../apps/web/features/improvement/components/ConsoleParts.tsx). Imported by 5 files of the web app. No test imports it.

Used in: `features/improvement/components/AgentCard.tsx`, `features/improvement/components/ApprovalCard.tsx`, `features/improvement/components/Engineering.tsx`, `features/improvement/components/ProblemActions.tsx` and 1 more.

Shown on: `/admin`, `/admin/improvement`, `/admin/staff/[role]`.

| Prop | Type | Default |
| --- | --- | --- |
| `label` | `string` | required |
| `hint` | `string` |  |
| `children` | `(id: string) => ReactNode` | required |

### LoadError

File: [`ConsoleParts.tsx`](../../../apps/web/features/improvement/components/ConsoleParts.tsx). Imported by 7 files of the web app. No test imports it.

Used in: `features/improvement/components/Agents.tsx`, `features/improvement/components/Approvals.tsx`, `features/improvement/components/Engineering.tsx`, `features/improvement/components/NeedsYou.tsx` and 3 more.

Shown on: `/admin`, `/admin/improvement`, `/admin/staff/[role]`.

Built from: `Button`.

| Prop | Type | Default |
| --- | --- | --- |
| `error` | `unknown` | required |
| `what` | `string` | required |
| `onRetry` | `() => unknown` | required |

### Loading

File: [`ConsoleParts.tsx`](../../../apps/web/features/improvement/components/ConsoleParts.tsx). Imported by 7 files of the web app. No test imports it.

Used in: `features/improvement/components/Agents.tsx`, `features/improvement/components/Approvals.tsx`, `features/improvement/components/Engineering.tsx`, `features/improvement/components/NeedsYou.tsx` and 3 more.

Shown on: `/admin`, `/admin/improvement`, `/admin/staff/[role]`.

Built from: `Spinner`.

| Prop | Type | Default |
| --- | --- | --- |
| `what` | `string` | required |

### Mark

File: [`ConsoleParts.tsx`](../../../apps/web/features/improvement/components/ConsoleParts.tsx). Imported by 9 files of the web app. No test imports it.

Used in: `features/improvement/components/AgentCard.tsx`, `features/improvement/components/ApprovalCard.tsx`, `features/improvement/components/Approvals.tsx`, `features/improvement/components/EngineState.tsx` and 5 more.

Shown on: `/admin`, `/admin/improvement`, `/admin/staff/[role]`.

| Prop | Type | Default |
| --- | --- | --- |
| `tone` | `Tone` | `'plain'` |
| `children` | `ReactNode` | required |

### Prose

Long text a person or a model wrote, kept in its lines and never wider than the page.

File: [`ConsoleParts.tsx`](../../../apps/web/features/improvement/components/ConsoleParts.tsx). Imported by 2 files of the web app. No test imports it.

Used in: `features/improvement/components/ProblemDetail.tsx`, `features/improvement/components/ReportCard.tsx`.

Shown on: `/admin/improvement`.

| Prop | Type | Default |
| --- | --- | --- |
| `children` | `string` | required |

### ShowMore

File: [`ConsoleParts.tsx`](../../../apps/web/features/improvement/components/ConsoleParts.tsx). Imported by 3 files of the web app. No test imports it.

Used in: `features/improvement/components/Engineering.tsx`, `features/improvement/components/Problems.tsx`, `features/improvement/components/Reports.tsx`.

Shown on: `/admin/improvement`.

Built from: `Button`.

| Prop | Type | Default |
| --- | --- | --- |
| `has` | `boolean` | required |
| `loading` | `boolean` | required |
| `onMore` | `() => unknown` | required |

### StaleNotice

A refresh that failed while older rows are on screen: they stay, and the person is told.

File: [`ConsoleParts.tsx`](../../../apps/web/features/improvement/components/ConsoleParts.tsx). Imported by 7 files of the web app. No test imports it.

Used in: `features/improvement/components/Agents.tsx`, `features/improvement/components/Approvals.tsx`, `features/improvement/components/Engineering.tsx`, `features/improvement/components/NeedsYou.tsx` and 3 more.

Shown on: `/admin`, `/admin/improvement`, `/admin/staff/[role]`.

| Prop | Type | Default |
| --- | --- | --- |
| `show` | `boolean` | required |

### EngineState

Whether agents work at all, how far they go alone, and the way to stop everything.

File: [`EngineState.tsx`](../../../apps/web/features/improvement/components/EngineState.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/improvement/components/ImprovementConsole.tsx`.

Shown on: `/admin/improvement`.

Built from: `Mark`.

| Prop | Type | Default |
| --- | --- | --- |
| `engine` | `ImprovementOverview['engine'] \| null` | required |
| `viewer` | `ImprovementViewer` | required |
| `now` | `number` | required |

### Engineering

File: [`Engineering.tsx`](../../../apps/web/features/improvement/components/Engineering.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/improvement/components/ImprovementConsole.tsx`.

Shown on: `/admin/improvement`.

Built from: `Areas`, `Choices`, `EmptyState`, `LoadError`, `Loading`, `ShowMore`, `StaleNotice`, `TaskCard`; the hooks `useConsoleAction`, `useTasks`.

| Prop | Type | Default |
| --- | --- | --- |
| `viewer` | `ImprovementViewer` | required |
| `now` | `number` | required |
| `group` | `TaskGroup` | required |
| `onGroup` | `(group: TaskGroup) => void` | required |

### ImprovementConsole

The improvement console: what needs the founder first, then the problems, the reports they come from, the engineering on them, the decisions and the AI employees.

File: [`ImprovementConsole.tsx`](../../../apps/web/features/improvement/components/ImprovementConsole.tsx). The default export. Imported by 1 file of the web app. Tested in `apps/web/features/improvement/__tests__/ImprovementConsole.test.tsx`.

Used in: `app/admin/improvement/page.tsx`.

Shown on: `/admin/improvement`.

Built from: `Agents`, `Approvals`, `EngineState`, `Engineering`, `NeedsYou`, `PageTitle`, `ProblemDetail`, `Problems` and 1 more; the hooks `useNow`, `useOverview`, `useTablistKeyboard`; the package `next/navigation`.

| Prop | Type | Default |
| --- | --- | --- |
| `viewer` | `ImprovementViewer` | required |

### AttentionList

What needs the person, worst first.

File: [`NeedsYou.tsx`](../../../apps/web/features/improvement/components/NeedsYou.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/admin/components/ImprovementAttention.tsx`.

Shown on: `/admin`, `/admin/improvement`, `/admin/staff/[role]`.

Built from: `Mark`.

| Prop | Type | Default |
| --- | --- | --- |
| `items` | `readonly ImprovementAttentionItem[]` | required |

### NeedsYou

File: [`NeedsYou.tsx`](../../../apps/web/features/improvement/components/NeedsYou.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/improvement/components/ImprovementConsole.tsx`.

Shown on: `/admin/improvement`.

Built from: `AttentionList`, `Day`, `Economics`, `LoadError`, `Loading`, `PendingApprovals`, `StaleNotice`, `Trends`; the hooks `useApprovals`, `useConsoleAction`, `useOverview`.

| Prop | Type | Default |
| --- | --- | --- |
| `viewer` | `ImprovementViewer` | required |
| `now` | `number` | required |

### ProblemActions

Everything a person may do to one problem.

File: [`ProblemActions.tsx`](../../../apps/web/features/improvement/components/ProblemActions.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/improvement/components/ProblemDetail.tsx`.

Shown on: `/admin/improvement`.

Built from: `Button`, `UnreadNotice`.

| Prop | Type | Default |
| --- | --- | --- |
| `issue` | `ConsoleIssueDetail` | required |
| `viewer` | `ImprovementViewer` | required |
| `action` | `ConsoleAction` | required |

### ProblemDetail

File: [`ProblemDetail.tsx`](../../../apps/web/features/improvement/components/ProblemDetail.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/improvement/components/ImprovementConsole.tsx`.

Shown on: `/admin/improvement`.

Built from: `Body`, `LoadError`, `Loading`, `StaleNotice`; the hook `useIssue`.

| Prop | Type | Default |
| --- | --- | --- |
| `issueId` | `string` | required |
| `viewer` | `ImprovementViewer` | required |
| `now` | `number` | required |
| `backHref` | `string` | required |

### Problems

File: [`Problems.tsx`](../../../apps/web/features/improvement/components/Problems.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/improvement/components/ImprovementConsole.tsx`.

Shown on: `/admin/improvement`.

Built from: `Button`, `Choices`, `EmptyState`, `FilterSelect`, `IssueItem`, `LoadError`, `Loading`, `Search` and 2 more; the hook `useIssues`.

| Prop | Type | Default |
| --- | --- | --- |
| `filters` | `IssueFilters` | required |
| `now` | `number` | required |
| `onFilter` | `(changes: Record<string, string \| null>) => void` | required |

### ReportCard

One report: what the analyst made of it, the person's own words where they were read, and corrections.

File: [`ReportCard.tsx`](../../../apps/web/features/improvement/components/ReportCard.tsx). Imported by 2 files of the web app. No test imports it.

Used in: `features/improvement/components/ProblemDetail.tsx`, `features/improvement/components/Reports.tsx`.

Shown on: `/admin/improvement`.

Built from: `Button`, `IssueLink`, `Mark`, `MoveForm`, `Prose`.

| Prop | Type | Default |
| --- | --- | --- |
| `report` | `ImprovementReportView` | required |
| `source` | `ReportSource \| null` | `null` |
| `viewer` | `ImprovementViewer` | required |
| `now` | `number` | required |
| `action` | `ConsoleAction` | required |
| `namesIssue` | `boolean` | required |

### Reports

Reading a page of this list is recorded as staff access to what people wrote.

File: [`Reports.tsx`](../../../apps/web/features/improvement/components/Reports.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/improvement/components/ImprovementConsole.tsx`.

Shown on: `/admin/improvement`.

Built from: `Button`, `Choices`, `EmptyState`, `FilterSelect`, `LoadError`, `Loading`, `ReportCard`, `ShowMore` and 1 more; the hooks `useConsoleAction`, `useReports`.

| Prop | Type | Default |
| --- | --- | --- |
| `filters` | `ReportFilters` | required |
| `viewer` | `ImprovementViewer` | required |
| `now` | `number` | required |
| `onFilter` | `(changes: Record<string, string \| null>) => void` | required |

### TaskCard

One piece of engineering work: who does it, how far it got, what each step ran and said.

File: [`TaskCard.tsx`](../../../apps/web/features/improvement/components/TaskCard.tsx). Imported by 2 files of the web app. No test imports it.

Used in: `features/improvement/components/Engineering.tsx`, `features/improvement/components/ProblemDetail.tsx`.

Shown on: `/admin/improvement`.

Built from: `Button`, `IssueLink`, `Mark`, `StepRow`.

| Prop | Type | Default |
| --- | --- | --- |
| `task` | `ImprovementTaskView` | required |
| `viewer` | `ImprovementViewer` | required |
| `now` | `number` | required |
| `action` | `ConsoleAction` | required |
| `namesIssue` | `boolean` | required |

## `apps/web/features/library/components`

### LibraryView

File: [`LibraryView.tsx`](../../../apps/web/features/library/components/LibraryView.tsx). Imported by 1 file of the web app. Tested in `__tests__/LibraryView.test.tsx`, `__tests__/LibraryView.unsafeUri.test.tsx`.

Used in: `app/chat/library/page.tsx`.

Shown on: `/chat/library`.

Built from: `LibrarySignInRequired`, `LibraryView`; the hooks `useBillingStore`, `useSession`, `useTranslation`; the package `next/navigation`.

Described in: [pages-chat-other-views.md](../../../docs/architecture/web-frontend/pages-chat-other-views.md).

No props.

## `apps/web/features/memory`

### CloudMemoryUnavailable

File: [`CloudMemoryUnavailable.tsx`](../../../apps/web/features/memory/CloudMemoryUnavailable.tsx). Imported by 2 files of the web app. No test imports it.

Used in: `features/projects/components/ProjectMemoryPanel.tsx`, `features/settings/sections/MemorySection.tsx`.

Shown on: 98 pages (66 account, 27 chat, 5 public).

Built from: the hook `useAccountWorkspaces`.

| Prop | Type | Default |
| --- | --- | --- |
| `className` | `string` |  |
| `onTryAgain` | `() => void` |  |

## `apps/web/features/models/components`

### CompareAnswersPage

File: [`CompareAnswersPage.tsx`](../../../apps/web/features/models/components/CompareAnswersPage.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `app/models/compare/page.tsx`.

Shown on: `/models/compare`.

Built from: `AnswerPanel`, `PageFrame`, `PageHeader`, `SendButton`, `Spinner`; the hooks `useChatModelStore`, `useCompareAnswers`, `useModelCatalogue`, `useModelFavourites`, `useModelStore`; the package `next/navigation`.

| Prop | Type | Default |
| --- | --- | --- |
| `requestedModelIds` | `readonly string[]` | required |

### ModelCard

File: [`ModelCard.tsx`](../../../apps/web/features/models/components/ModelCard.tsx). Imported by 1 file of the web app. Tested in `apps/web/features/models/__tests__/ModelCard.retirement.test.tsx`.

Used in: `features/models/components/ModelCatalogueBrowser.tsx`.

Shown on: `/models`.

Built from: `ProviderLogo`.

| Prop | Type | Default |
| --- | --- | --- |
| `entry` | `ModelCatalogueEntry` | required |
| `planLabel` | `string` | required |
| `isFavourite` | `boolean` | required |
| `isCompared` | `boolean` | required |
| `canCompare` | `boolean` | required |
| `onToggleFavourite` | `(modelId: string) => void` | required |
| `onToggleCompare` | `(modelId: string) => void` | required |
| `onTry` | `(modelId: string) => void` | required |

### ModelCatalogueBrowser

File: [`ModelCatalogueBrowser.tsx`](../../../apps/web/features/models/components/ModelCatalogueBrowser.tsx). Imported by 1 file of the web app. Tested in `ModelCatalogueBrowser.test.tsx`.

Used in: `features/models/components/ModelsPage.tsx`.

Shown on: `/models`.

Built from: `Dialog`, `DialogContent`, `DialogDescription`, `DialogHeader`, `DialogTitle`, `ModelCard`, `ModelCompareTable`, `PageFrame` and 3 more.

| Prop | Type | Default |
| --- | --- | --- |
| `entries` | `readonly ModelCatalogueEntry[]` | required |
| `developers` | `readonly ModelCatalogueDeveloper[]` | required |
| `planLabel` | `string` | required |
| `status` | `ModelCatalogueStatus` | required |
| `autoProfile` | `AutoRoutingProfileView` | required |
| `favouriteModelIds` | `readonly string[]` | required |
| `recentModelIds` | `readonly string[]` | required |
| `onRetry` | `() => void` | required |
| `onToggleFavourite` | `(modelId: string) => void` | required |
| `onTry` | `(modelId: string) => void` | required |
| `onCompareAnswers` | `(modelIds: readonly string[]) => void` | required |

### ModelCompareTable

File: [`ModelCompareTable.tsx`](../../../apps/web/features/models/components/ModelCompareTable.tsx). Imported by 1 file of the web app. Tested in `apps/web/features/models/__tests__/ModelCompareTable.test.tsx`.

Used in: `features/models/components/ModelCatalogueBrowser.tsx`.

Shown on: `/models`.

| Prop | Type | Default |
| --- | --- | --- |
| `entries` | `readonly ModelCatalogueEntry[]` | required |
| `planLabel` | `string` | required |

### ModelsPage

File: [`ModelsPage.tsx`](../../../apps/web/features/models/components/ModelsPage.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `app/models/page.tsx`.

Shown on: `/models`.

Built from: `ModelCatalogueBrowser`; the hooks `useChatModelStore`, `useModelCatalogue`, `useModelFavourites`, `useModelStore`; the package `next/navigation`.

No props.

### NamedProviderNoticeDialog

File: [`NamedProviderNoticeDialog.tsx`](../../../apps/web/features/models/components/NamedProviderNoticeDialog.tsx). Imported by 2 files of the web app. No test imports it.

Used in: `features/chat/pages/WebChatPage.tsx`, `features/settings/components/NamedProviderConsentRows.tsx`.

Shown on: 98 pages (66 account, 27 chat, 5 public).

Built from: `Button`, `Dialog`, `DialogContent`, `DialogDescription`, `DialogFooter`, `DialogHeader`, `DialogTitle`.

| Prop | Type | Default |
| --- | --- | --- |
| `notice` | `NamedProviderNotice \| null` | required |
| `alternativeName` | `string \| undefined` |  |
| `onAccept` | `() => Promise<void>` | required |
| `onUseAlternative` | `(() => void) \| undefined` |  |
| `onClose` | `() => void` | required |

## `apps/web/features/notebook`

### NotebookCellView

File: [`NotebookCellView.tsx`](../../../apps/web/features/notebook/NotebookCellView.tsx). Imported by 1 file of the web app. Tested in `__tests__/NotebookCellView.test.tsx`.

Used in: `features/notebook/NotebookPanel.tsx`.

Shown on: `/code`, `/code/[sessionId]`.

Built from: `CellOutput`, `MarkdownContent`, `Spinner`.

| Prop | Type | Default |
| --- | --- | --- |
| `cell` | `NotebookCell` | required |
| `index` | `number` | required |
| `canRemove` | `boolean` | required |
| `disabled` | `boolean` | required |
| `runDisabled` | `boolean` | `disabled` |
| `registerTextarea` | `(cellId: string, element: HTMLTextAreaElement \| null) => void` | required |
| `onChangeCode` | `(cellId: string, code: string) => void` | required |
| `onChangeLanguage` | `(cellId: string, language: NotebookCell['language']) => void` | required |
| `onChangeKind` | `(cellId: string, kind: NotebookCellKind) => void` | required |
| `onRun` | `(cellId: string) => void` | required |
| `onRunAndAdvance` | `(cellId: string) => void` | required |
| `onRemove` | `(cellId: string) => void` | required |

### NotebookPanel

File: [`NotebookPanel.tsx`](../../../apps/web/features/notebook/NotebookPanel.tsx). Imported by 1 file of the web app. Tested in `__tests__/NotebookPanel.test.tsx`.

Used in: `features/code/CloudCodePage.tsx`.

Shown on: `/code`, `/code/[sessionId]`.

Built from: `NotebookCellView`, `Spinner`; the hook `useNotebookCells`.

| Prop | Type | Default |
| --- | --- | --- |
| `sessionId` | `string` | required |
| `sessionReady` | `boolean` | required |
| `onSession` | `(session: CloudCodeSession) => void` | required |
| `workspace` | `NotebookWorkspace` | required |
| `selectionRevision` | `number` | `0` |

## `apps/web/features/notifications/components`

### BrowserNotificationStatus

File: [`BrowserNotificationStatus.tsx`](../../../apps/web/features/notifications/components/BrowserNotificationStatus.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/settings/sections/NotificationsSection.tsx`.

Shown on: 98 pages (66 account, 27 chat, 5 public).

| Prop | Type | Default |
| --- | --- | --- |
| `id` | `string` | required |

### AccountNotificationsProvider

`children` hold the button of the person's menu, which can be open before the sign-in client has said who is here.

File: [`NotificationBell.tsx`](../../../apps/web/features/notifications/components/NotificationBell.tsx). Imported by 1 file of the web app. Tested in `__tests__/NotificationBell.test.tsx`.

Used in: `shared/components/layout/AccountFooter.tsx`.

Shown on: 35 pages (10 account, 25 chat).

Built from: `AccountNotificationList`; the hook `useSession`.

| Prop | Type | Default |
| --- | --- | --- |
| `children` | `ReactNode` | required |
| `returnFocus` | `() => void` | required |

### NotificationsMenuItem

The row of the person's menu that opens the list, with how many are new.

File: [`NotificationBell.tsx`](../../../apps/web/features/notifications/components/NotificationBell.tsx). Imported by 1 file of the web app. Tested in `__tests__/NotificationBell.test.tsx`.

Used in: `shared/components/layout/AccountMenuItems.tsx`.

Shown on: 35 pages (10 account, 25 chat).

Built from: `DropdownMenuItem`; the hooks `useAccountNotifications`, `useUiTranslation`.

No props.

### ProductLinkUnavailable

File: [`ProductLinkUnavailable.tsx`](../../../apps/web/features/notifications/components/ProductLinkUnavailable.tsx). Imported by 1 file of the web app. Tested in `ProductLinkUnavailable.test.tsx`, `__tests__/ProductLinkUnavailable.test.tsx`.

Used in: `app/open/[target]/[id]/page.tsx`.

Shown on: `/open/[target]/[id]`.

Built from: `PageTitle`.

Described in: [pages-account-work.md](../../../docs/architecture/web-frontend/pages-account-work.md).

| Prop | Type | Default |
| --- | --- | --- |
| `target` | `ProductLinkTarget` | required |
| `state` | `ProductLinkUnavailableState` | required |

### WebPushOptIn

The offer to turn on run notifications.

File: [`WebPushOptIn.tsx`](../../../apps/web/features/notifications/components/WebPushOptIn.tsx). Imported by 1 file of the web app. Tested in `__tests__/WebPushOptIn.test.tsx`.

Used in: `app/AppRuntimeMounts.tsx`.

Shown on: 96 pages (65 account, 26 chat, 5 public).

Built from: `Button`; the hook `useSession`.

No props.

### WebPushToggle

The durable way back in after the one-time offer was dismissed or denied, and the only place a user can turn this browser off again.

File: [`WebPushToggle.tsx`](../../../apps/web/features/notifications/components/WebPushToggle.tsx). Imported by no other file. Tested in `__tests__/WebPushToggle.test.tsx`.

Built from: `Switch`; the hook `useWebPushToggle`.

No props.

## `apps/web/features/onboarding/components`

### ArtifactPrivacyNotice

File: [`ArtifactPrivacyNotice.tsx`](../../../apps/web/features/onboarding/components/ArtifactPrivacyNotice.tsx). Imported by 2 files of the web app. Tested in `ArtifactPrivacyNotice.test.tsx`.

Used in: `features/chat/components/artifacts/ArtifactsPanel.tsx`, `features/chat/components/side-panel/FilesPanel.tsx`.

Shown on: 25 chat pages, such as `/chat`, `/chat/[sessionId]`.

Built from: `NoticeCard`; the hook `useSettingsModal`.

| Prop | Type | Default |
| --- | --- | --- |
| `className` | `string` |  |

### OnboardingWizard

File: [`OnboardingWizard.tsx`](../../../apps/web/features/onboarding/components/OnboardingWizard.tsx). Imported by 1 file of the web app. Tested in `OnboardingWizard.test.tsx`.

Used in: `app/welcome/page.tsx`.

Shown on: `/welcome`.

Built from: `Button`, `Card`, `CardContent`, `CardDescription`, `CardHeader`, `CardTitle`, `Input`, `Label` and 8 more; the hook `useCurrentUser`; the package `next/navigation`.

No props.

### StarterPrompts

File: [`StarterPrompts.tsx`](../../../apps/web/features/onboarding/components/StarterPrompts.tsx). Imported by 1 file of the web app. Tested in `StarterPrompts.test.tsx`.

Used in: `features/onboarding/components/OnboardingWizard.tsx`.

Shown on: `/welcome`.

| Prop | Type | Default |
| --- | --- | --- |
| `useCase` | `string \| null` | required |
| `disabled` | `boolean` | `false` |
| `onSelect` | `(prompt: string) => void` | required |

## `apps/web/features/projects/components`

### AddSourcesModal

File: [`AddSourcesModal.tsx`](../../../apps/web/features/projects/components/AddSourcesModal.tsx). Imported by 1 file of the web app. Tested in `AddSourcesModal.test.tsx`, `__tests__/AddSourcesModal.connectors.test.tsx`.

Used in: `features/projects/components/SourcesPanel.tsx`.

Shown on: 25 chat pages, such as `/chat`, `/chat/[sessionId]`.

Built from: `ComingSoonSourceButton`, `Dialog`, `DialogContent`, `DialogTitle`, `SourceButton`; the package `next/navigation`.

| Prop | Type | Default |
| --- | --- | --- |
| `open` | `boolean` | required |
| `onClose` | `() => void` | required |
| `onUploadFile` | `(file: File) => Promise<void>` | required |
| `onUploadText` | `(text: string, title: string) => Promise<void>` | required |
| `onAddFromGoogleDrive` | `() => Promise<'added' \| 'connect'>` |  |
| `isUploading` | `boolean` | `false` |
| `accept` | `string` |  |

### FilePreviewModal

File: [`FilePreviewModal.tsx`](../../../apps/web/features/projects/components/FilePreviewModal.tsx). Imported by 2 files of the web app. Tested in `__tests__/FilePreviewModal.download.test.tsx`, `__tests__/FilePreviewModal.pptx.test.tsx`.

Used in: `features/projects/components/KnowledgeFilesPanel.tsx`, `features/projects/components/SourcesPanel.tsx`.

Shown on: 35 pages (10 account, 25 chat).

Built from: `Dialog`, `DialogContent`, `DialogDescription`, `DialogTitle`, `ExtractedTextPreview`, `PptxFilePreview`, `TextPreview`.

| Prop | Type | Default |
| --- | --- | --- |
| `file` | `ProjectKnowledgeFile \| null` | required |
| `onClose` | `() => void` | required |
| `page` | `number \| undefined` |  |

### KnowledgeFilesPanel

File: [`KnowledgeFilesPanel.tsx`](../../../apps/web/features/projects/components/KnowledgeFilesPanel.tsx). Imported by 1 file of the web app. Tested in `KnowledgeFilesPanel.delete.test.tsx`, `KnowledgeFilesPanel.indexing.test.tsx`.

Used in: `features/projects/components/ProjectSettingsDialog.tsx`.

Shown on: 35 pages (10 account, 25 chat).

Built from: `FileKindIcon`, `FilePreviewModal`, `KnowledgeIndexStatus`, `ProjectLoadError`; the hook `useConfirmAction`.

| Prop | Type | Default |
| --- | --- | --- |
| `projectId` | `string` | required |
| `access` | `ProjectSourceAccess` | `'owner'` |

### KnowledgeIndexStatus

File: [`KnowledgeIndexStatus.tsx`](../../../apps/web/features/projects/components/KnowledgeIndexStatus.tsx). Imported by 2 files of the web app. No test imports it.

Used in: `features/projects/components/KnowledgeFilesPanel.tsx`, `features/projects/components/SourcesPanel.tsx`.

Shown on: 35 pages (10 account, 25 chat).

Built from: `Spinner`.

| Prop | Type | Default |
| --- | --- | --- |
| `indexing` | `ProjectKnowledgeIndexState \| null` | required |
| `retrying` | `boolean` | required |
| `canRetry` | `boolean` | `true` |
| `retryUnavailableNote` | `string` |  |
| `onRetry` | `() => void` | required |

### ProjectArtifactsPanel

Every artifact produced in this project's chats.

File: [`ProjectArtifactsPanel.tsx`](../../../apps/web/features/projects/components/ProjectArtifactsPanel.tsx). Imported by 1 file of the web app. Tested in `__tests__/ProjectLists.test.tsx`, `__tests__/ProjectLoadRetry.test.tsx`.

Used in: `app/chat/projects/[id]/page.tsx`.

Shown on: `/chat/projects/[id]`.

Built from: `ProjectArtifactsList`.

| Prop | Type | Default |
| --- | --- | --- |
| `projectId` | `string` | required |
| `projectName` | `string` | required |

### ProjectChatDefaultsField

File: [`ProjectChatDefaultsField.tsx`](../../../apps/web/features/projects/components/ProjectChatDefaultsField.tsx). Imported by 1 file of the web app. Tested in `__tests__/ProjectSettingsDialog.save-ownership.test.tsx`.

Used in: `features/projects/components/ProjectSettingsDialog.tsx`.

Shown on: 35 pages (10 account, 25 chat).

Built from: `Label`; the hook `useSkillsList`.

| Prop | Type | Default |
| --- | --- | --- |
| `value` | `ProjectChatDefaults` | required |
| `onChange` | `(next: ProjectChatDefaults) => void` | required |

### ProjectDefaultModelField

File: [`ProjectDefaultModelField.tsx`](../../../apps/web/features/projects/components/ProjectDefaultModelField.tsx). Imported by 1 file of the web app. Tested in `__tests__/ProjectSettingsDialog.save-ownership.test.tsx`.

Used in: `features/projects/components/ProjectSettingsDialog.tsx`.

Shown on: 35 pages (10 account, 25 chat).

Built from: `Label`; the hooks `useBillingStore`, `useModelStore`.

| Prop | Type | Default |
| --- | --- | --- |
| `value` | `string \| null` | required |
| `onChange` | `(next: string \| null) => void` | required |

### ProjectLoadError

File: [`ProjectLoadError.tsx`](../../../apps/web/features/projects/components/ProjectLoadError.tsx). Imported by 4 files of the web app. No test imports it.

Used in: `features/projects/components/KnowledgeFilesPanel.tsx`, `features/projects/components/ProjectArtifactsPanel.tsx`, `features/projects/components/ProjectWorkPanel.tsx`, `features/projects/components/SourcesPanel.tsx`.

Shown on: 35 pages (10 account, 25 chat).

| Prop | Type | Default |
| --- | --- | --- |
| `message` | `string` | required |
| `onRetry` | `() => void` | required |
| `testId` | `string` |  |

### ProjectMemoryPanel

File: [`ProjectMemoryPanel.tsx`](../../../apps/web/features/projects/components/ProjectMemoryPanel.tsx). Imported by 1 file of the web app. Tested in `__tests__/ProjectMemoryPanel.edit.test.tsx`, `__tests__/ProjectMemoryPanel.unavailable.test.tsx`.

Used in: `features/projects/components/ProjectSettingsDialog.tsx`.

Shown on: 35 pages (10 account, 25 chat).

Built from: `OwnedProjectMemoryPanel`, `ProjectMemoryUnavailable`; the hook `useCloudMemory`.

| Prop | Type | Default |
| --- | --- | --- |
| `projectId` | `string` | required |
| `projectName` | `string` | required |

### ProjectNotes

File: [`ProjectNotes.tsx`](../../../apps/web/features/projects/components/ProjectNotes.tsx). Imported by 1 file of the web app. Tested in `__tests__/Notebook.test.tsx`.

Used in: `app/chat/projects/[id]/page.tsx`.

Shown on: `/chat/projects/[id]`.

Built from: `ProjectNotesSession`.

| Prop | Type | Default |
| --- | --- | --- |
| `projectId` | `string` | required |
| `readOnly` | `boolean` | required |
| `onSaved` | `() => void` |  |

### ProjectSettingsDialog

File: [`ProjectSettingsDialog.tsx`](../../../apps/web/features/projects/components/ProjectSettingsDialog.tsx). Imported by 3 files of the web app. Tested in `__tests__/ProjectSettingsDialog.chat-defaults.test.tsx`, `__tests__/ProjectSettingsDialog.delete.test.tsx`, `__tests__/ProjectSettingsDialog.description.test.tsx`, `__tests__/ProjectSettingsDialog.icon.test.tsx`, `__tests__/ProjectSettingsDialog.save-ownership.test.tsx`.

Used in: `app/chat/projects/[id]/page.tsx`, `app/chat/projects/page.tsx`, `features/projects/hooks/useProjectSettingsWindow.tsx`.

Shown on: 35 pages (10 account, 25 chat).

Built from: `ProjectSettingsSession`.

| Prop | Type | Default |
| --- | --- | --- |
| `open` | `boolean` | required |
| `onOpenChange` | `(open: boolean) => void` | required |
| `project` | `Project` | required |
| `onUpdate` | `( id: string, updates: Partial<Pick<Project, 'name' \| 'description' \| 'instructions' \| 'color' \| 'iconEmoji'>>...` | required |
| `onDelete` | `(id: string) => void` | required |
| `onDuplicated` | `(copy: Project) => void` |  |

### ProjectShareDialog

File: [`ProjectShareDialog.tsx`](../../../apps/web/features/projects/components/ProjectShareDialog.tsx). Imported by 2 files of the web app. Tested in `__tests__/ProjectShareDialog.offline.test.tsx`.

Used in: `app/chat/projects/[id]/page.tsx`, `app/chat/projects/page.tsx`.

Shown on: `/chat/projects`, `/chat/projects/[id]`.

Built from: `Button`, `Dialog`, `DialogContent`, `DialogDescription`, `DialogHeader`, `DialogTitle`, `ProjectAudienceSelect`, `SharedProjectAudienceControl` and 2 more; the hooks `useConfirmAction`, `useOrganizationSharedOverview`, `useShareProjectWithOrganization`, `useUnshareProjectFromOrganization`.

| Prop | Type | Default |
| --- | --- | --- |
| `open` | `boolean` | required |
| `onOpenChange` | `(open: boolean) => void` | required |
| `projectId` | `string` | required |
| `projectName` | `string` | required |
| `isOwner` | `boolean` | required |

### ProjectAudienceSelect

File: [`ProjectSharingControls.tsx`](../../../apps/web/features/projects/components/ProjectSharingControls.tsx). Imported by 2 files of the web app. No test imports it.

Used in: `features/projects/components/ProjectShareDialog.tsx`, `features/settings/sections/OrganizationSharingSection.tsx`.

Shown on: `/chat/projects`, `/chat/projects/[id]`, `/workspace/sharing`.

| Prop | Type | Default |
| --- | --- | --- |
| `id` | `string` | required |
| `value` | `ProjectShareAudience` | required |
| `disabled` | `boolean` |  |
| `onChange` | `(audience: ProjectShareAudience) => void` | required |

### SharedProjectAudienceControl

File: [`ProjectSharingControls.tsx`](../../../apps/web/features/projects/components/ProjectSharingControls.tsx). Imported by 2 files of the web app. No test imports it.

Used in: `features/projects/components/ProjectShareDialog.tsx`, `features/settings/sections/OrganizationSharingSection.tsx`.

Shown on: `/chat/projects`, `/chat/projects/[id]`, `/workspace/sharing`.

Built from: `ProjectAudienceSelect`; the hook `useShareProjectWithOrganization`.

| Prop | Type | Default |
| --- | --- | --- |
| `project` | `OrgSharedProject` | required |

### SharedProjectMemberAccessList

The people on a shared project: who has access now, and a way to add more by name or email.

File: [`ProjectSharingControls.tsx`](../../../apps/web/features/projects/components/ProjectSharingControls.tsx). Imported by 2 files of the web app. No test imports it.

Used in: `features/projects/components/ProjectShareDialog.tsx`, `features/settings/sections/OrganizationSharingSection.tsx`.

Shown on: `/chat/projects`, `/chat/projects/[id]`, `/workspace/sharing`.

Built from: `MemberIdentity`, `MemberPicker`; the hooks `useSetSharedProjectMemberAccess`, `useSetSharedProjectMembersAccess`.

| Prop | Type | Default |
| --- | --- | --- |
| `project` | `OrgSharedProject` | required |
| `members` | `OrgSharedOverview['members']` | required |
| `canManage` | `boolean` | required |

### ProjectStudio

File: [`ProjectStudio.tsx`](../../../apps/web/features/projects/components/ProjectStudio.tsx). Imported by 1 file of the web app. Tested in `__tests__/ProjectStudio.search.test.tsx`.

Used in: `app/chat/projects/[id]/page.tsx`.

Shown on: `/chat/projects/[id]`.

| Prop | Type | Default |
| --- | --- | --- |
| `onCreate` | `(request: ProjectStudioRequest) => void` | required |

### ProjectWorkPanel

The tasks this project's chats ran.

File: [`ProjectWorkPanel.tsx`](../../../apps/web/features/projects/components/ProjectWorkPanel.tsx). Imported by 1 file of the web app. Tested in `__tests__/ProjectLists.test.tsx`, `__tests__/ProjectLoadRetry.test.tsx`.

Used in: `app/chat/projects/[id]/page.tsx`.

Shown on: `/chat/projects/[id]`.

Built from: `Button`, `ProjectLoadError`; the hooks `useBillingStore`, `useCapability`, `useCapabilityDecision`; the package `next/navigation`.

| Prop | Type | Default |
| --- | --- | --- |
| `projectId` | `string` | required |
| `projectName` | `string` | required |
| `onUpgradeRequest` | `(targetTier?: UpgradeTarget \| null, context?: UpgradeContext) => void` |  |

### SourcesPanel

File: [`SourcesPanel.tsx`](../../../apps/web/features/projects/components/SourcesPanel.tsx). Imported by 2 files of the web app. Tested in `__tests__/SourcesPanel.access.test.tsx`, `__tests__/SourcesPanel.org-shared.test.tsx`, `__tests__/SourcesPanel.processing.test.tsx`, `__tests__/SourcesPanel.removeRollback.test.tsx`.

Used in: `app/chat/projects/[id]/page.tsx`, `features/chat/components/side-panel/FilesPanel.tsx`.

Shown on: 25 chat pages, such as `/chat`, `/chat/[sessionId]`.

Built from: `AddSourcesModal`, `DropOverlay`, `FileKindIcon`, `FilePreviewModal`, `KnowledgeIndexStatus`, `ProjectLoadError`, `SearchInput`, `SourceTypeIcon`; the hook `useConfirmAction`.

| Prop | Type | Default |
| --- | --- | --- |
| `projectId` | `string` | required |
| `access` | `ProjectSourceAccess` | `'owner'` |

## `apps/web/features/remote-dispatch/components`

### RemoteComputerLink

File: [`RemoteComputerLink.tsx`](../../../apps/web/features/remote-dispatch/components/RemoteComputerLink.tsx). Imported by no other file. No test imports it.

Built from: the hook `useDesktopHost`.

| Prop | Type | Default |
| --- | --- | --- |
| `glyphSize` | `number` | required |
| `className` | `string` |  |
| `glyphClassName` | `string` |  |
| `labelClassName` | `string` |  |

### RemoteComputerPage

File: [`RemoteComputerPage.tsx`](../../../apps/web/features/remote-dispatch/components/RemoteComputerPage.tsx). Imported by no other file. Tested in `__tests__/RemoteComputerPage.test.tsx`.

Built from: `ReleasedRemoteComputerPage`, `RemoteControlComingSoon`.

Described in: [pages-account-work.md](../../../docs/architecture/web-frontend/pages-account-work.md).

No props.

### RemoteComputerScreen

File: [`RemoteComputerPage.tsx`](../../../apps/web/features/remote-dispatch/components/RemoteComputerPage.tsx). Imported by 1 file of the web app. Tested in `__tests__/RemoteComputerPage.test.tsx`.

Used in: `app/code/computer/page.tsx`.

Shown on: `/code/computer`.

Built from: `RemoteComputerPage`, `WebAppShell`; the hook `useShellLayout`.

No props.

### RemoteControlComingSoon

What every Remote Control entry point shows while the feature is Coming soon (decision E31): the name, the label and one line, with nothing to start.

File: [`RemoteControlComingSoon.tsx`](../../../apps/web/features/remote-dispatch/components/RemoteControlComingSoon.tsx). Imported by 2 files of the web app. No test imports it.

Used in: `features/desktop-host/components/RemoteControlSection.tsx`, `features/remote-dispatch/components/RemoteComputerPage.tsx`.

Shown on: 98 pages (66 account, 27 chat, 5 public).

| Prop | Type | Default |
| --- | --- | --- |
| `heading` | `string` | required |
| `headingLevel` | `'h1' \| 'h3'` | `'h3'` |

## `apps/web/features/schedules/components`

### LocalRoutinesSection

File: [`LocalRoutinesSection.tsx`](../../../apps/web/features/schedules/components/LocalRoutinesSection.tsx). Imported by 1 file of the web app. Tested in `LocalRoutinesSection.test.tsx`.

Used in: `features/schedules/components/SchedulesPageWithProjects.tsx`.

Shown on: `/chat/projects/[id]`, `/chat/schedules`, `/share/schedules/[token]`.

Built from: `Button`, `Dialog`, `DialogContent`, `DialogDescription`, `DialogHeader`, `DialogTitle`, `Input`, `Label` and 2 more; the hook `useConfirmAction`.

Described in: [pages-account-work.md](../../../docs/architecture/web-frontend/pages-account-work.md).

No props.

### RecentScheduleResults

File: [`RecentScheduleResults.tsx`](../../../apps/web/features/schedules/components/RecentScheduleResults.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/schedules/components/SchedulesPage.tsx`.

Shown on: `/chat/projects/[id]`, `/chat/schedules`, `/share/schedules/[token]`.

Built from: `Button`, `RunRow`, `Skeleton`.

| Prop | Type | Default |
| --- | --- | --- |
| `api` | `ScheduleApi` | required |
| `schedules` | `readonly ScheduleTask[]` | required |
| `fallbackTimezone` | `string` | required |
| `onResolveApproval` | `( schedule: ScheduleTask, run: ScheduleRun, decision: ScheduleApprovalDecision) => void` | required |

### ScheduleAccessFields

File: [`ScheduleAccessFields.tsx`](../../../apps/web/features/schedules/components/ScheduleAccessFields.tsx). Imported by 1 file of the web app. Tested in `ScheduleConnectorGates.test.tsx`.

Used in: `features/schedules/components/ScheduleForm.tsx`.

Shown on: `/chat/projects/[id]`, `/chat/schedules`, `/share/schedules/[token]`.

Built from: `Checkbox`, `ConnectorChoices`, `Label`; the hooks `useConnectors`, `useUiTranslation`.

| Prop | Type | Default |
| --- | --- | --- |
| `hasProject` | `boolean` | required |
| `sources` | `ManagedCloudScheduleSources` | required |
| `connectors` | `string[] \| null` | required |
| `onChange` | `(patch: { sources?: ManagedCloudScheduleSources; connectors?: string[] \| null; }) => void` | required |

### ScheduleCard

File: [`ScheduleCard.tsx`](../../../apps/web/features/schedules/components/ScheduleCard.tsx). Imported by 1 file of the web app. Tested in `ScheduleCard.test.tsx`.

Used in: `features/schedules/components/SchedulesPage.tsx`.

Shown on: `/chat/projects/[id]`, `/chat/schedules`, `/share/schedules/[token]`.

Built from: `Button`, `Card`, `CardContent`, `RunningRing`, `ScheduleRunHistory`, `ScheduleTriggersPanel`, `Switch`; the hook `useMenuKeyboard`.

| Prop | Type | Default |
| --- | --- | --- |
| `schedule` | `ScheduleTask` | required |
| `readOnly` | `boolean` | required |
| `operation` | `ScheduleOperation` | required |
| `error` | `string \| null` | required |
| `projectName` | `string \| null` |  |
| `isRunningNow` | `boolean` | required |
| `historyExpanded` | `boolean` | required |
| `history` | `ScheduleHistoryState` | required |
| `onToggleEnabled` | `(schedule: ScheduleTask) => void` | required |
| `onRunNow` | `(schedule: ScheduleTask) => void` | required |
| `onEdit` | `(schedule: ScheduleTask) => void` | required |
| `onDelete` | `(schedule: ScheduleTask) => void` | required |
| `onShare` | `(schedule: ScheduleTask) => void` | required |
| `onOpenNotificationSettings` | `(schedule: ScheduleTask) => void` | required |
| `onViewResult` | `(schedule: ScheduleTask) => void` | required |
| `onToggleHistory` | `(schedule: ScheduleTask) => void` | required |
| `onRetryHistory` | `(schedule: ScheduleTask) => void` | required |
| `onLoadMoreHistory` | `(schedule: ScheduleTask) => void` | required |
| `onResolveApproval` | `( schedule: ScheduleTask, run: ScheduleRun, decision: ScheduleApprovalDecision) => void` | required |

### ScheduleForm

File: [`ScheduleForm.tsx`](../../../apps/web/features/schedules/components/ScheduleForm.tsx). Imported by 1 file of the web app. Tested in `ScheduleForm.test.tsx`.

Used in: `features/schedules/components/SchedulesPage.tsx`.

Shown on: `/chat/projects/[id]`, `/chat/schedules`, `/share/schedules/[token]`.

Built from: `Button`, `ConditionUrlField`, `FieldError`, `Input`, `Label`, `ScheduleAccessFields`, `Spinner`, `Switch` and 1 more; the hook `useUiTranslation`.

| Prop | Type | Default |
| --- | --- | --- |
| `draft` | `ScheduleDraft` | required |
| `errors` | `ScheduleFormErrors` | required |
| `submitError` | `ScheduleSubmitError \| null` | required |
| `saving` | `boolean` | required |
| `isEdit` | `boolean` | required |
| `creditsUsed` | `number \| null` | required |
| `sweepIntervalMs` | `number` | required |
| `modelOptions` | `readonly ScheduleModelOption[]` | required |
| `agentOptions` | `readonly ScheduleAgentOption[]` | `NO_AGENT_OPTIONS` |
| `onChange` | `(patch: Partial<ScheduleDraft>) => void` | required |
| `onSubmit` | `() => void` | required |
| `onCancel` | `() => void` | required |

### RunRow

File: [`ScheduleRunHistory.tsx`](../../../apps/web/features/schedules/components/ScheduleRunHistory.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/schedules/components/RecentScheduleResults.tsx`.

Shown on: 5 chat pages, such as `/chat/agents/[id]/edit`, `/chat/agents/new`.

Built from: `ApprovalCard`, `Badge`.

| Prop | Type | Default |
| --- | --- | --- |
| `run` | `ScheduleRun` | required |
| `timezone` | `string` | required |
| `onResolveApproval` | `(run: ScheduleRun, decision: ScheduleApprovalDecision) => void` | required |
| `approvalPending` | `boolean` | required |
| `scheduleName` | `string` |  |

### ScheduleRunHistory

File: [`ScheduleRunHistory.tsx`](../../../apps/web/features/schedules/components/ScheduleRunHistory.tsx). Imported by 1 file of the web app. Tested in `ScheduleCard.test.tsx`.

Used in: `features/schedules/components/ScheduleCard.tsx`.

Shown on: 5 chat pages, such as `/chat/agents/[id]/edit`, `/chat/agents/new`.

Built from: `Button`, `RunRow`, `Skeleton`, `Spinner`.

| Prop | Type | Default |
| --- | --- | --- |
| `state` | `ScheduleHistoryState` | required |
| `timezone` | `string` | required |
| `onRetry` | `() => void` | required |
| `onLoadMore` | `() => void` | required |
| `onResolveApproval` | `(run: ScheduleRun, decision: ScheduleApprovalDecision) => void` | required |
| `approvalPending` | `boolean` | required |

### ScheduleTriggersPanel

File: [`ScheduleTriggersPanel.tsx`](../../../apps/web/features/schedules/components/ScheduleTriggersPanel.tsx). The default export. Imported by 1 file of the web app. Tested in `ScheduleTriggersPanel.test.tsx`.

Used in: `features/schedules/components/ScheduleCard.tsx`.

Shown on: 5 chat pages, such as `/chat/agents/[id]/edit`, `/chat/agents/new`.

Built from: `Button`, `Input`, `Label`, `SignInAgain`, `Spinner`, `Switch`, `TriggerConditionsEditor`; the hook `useConfirmAction`.

| Prop | Type | Default |
| --- | --- | --- |
| `scheduleId` | `string` | required |
| `scheduleName` | `string` | required |

### SchedulesPage

File: [`SchedulesPage.tsx`](../../../apps/web/features/schedules/components/SchedulesPage.tsx). Imported by 2 files of the web app. Tested in `SchedulesPage.test.tsx`.

Used in: `app/chat/projects/[id]/page.tsx`, `features/schedules/components/SchedulesPageWithProjects.tsx`.

Shown on: `/chat/projects/[id]`, `/chat/schedules`, `/share/schedules/[token]`.

Built from: `AlertDialog`, `AlertDialogAction`, `AlertDialogCancel`, `AlertDialogContent`, `AlertDialogDescription`, `AlertDialogFooter`, `AlertDialogHeader`, `AlertDialogTitle` and 26 more; the hooks `useConfirmAction`, `useSettingsModal`.

| Prop | Type | Default |
| --- | --- | --- |
| `focusScheduleId` | `string \| null` | `null` |
| `sharedScheduleToken` | `string \| null` | `null` |
| `draftPrompt` | `string \| null` | `null` |
| `onDraftPromptSeeded` | `() => void` |  |
| `draftAgentId` | `string \| null` | `null` |
| `onSharedScheduleAdded` | `() => void` |  |
| `agents` | `readonly ScheduleAgentOption[]` | `NO_AGENTS` |
| `api` | `ScheduleApi` | `scheduleApi` |
| `now` | `() => Date` | `() => new Date()` |
| `createIdempotencyKey` | `() => string` | `defaultIdempotencyKey` |
| `scope` | `ScheduleProjectScope \| null` | `null` |
| `projects` | `ScheduleProjectOption[]` | `[]` |
| `subscriptionTier` | `BillingPlanTier` | required |
| `onOpenChat` | `(conversationId: string) => void` | required |

### SchedulesEntitlementLoading

File: [`SchedulesPageWithProjects.tsx`](../../../apps/web/features/schedules/components/SchedulesPageWithProjects.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `app/chat/projects/[id]/page.tsx`.

Shown on: `/chat/projects/[id]`, `/chat/schedules`, `/share/schedules/[token]`.

Built from: `Skeleton`.

| Prop | Type | Default |
| --- | --- | --- |
| `embedded` | `boolean` | `false` |

### SchedulesPageWithProjects

File: [`SchedulesPageWithProjects.tsx`](../../../apps/web/features/schedules/components/SchedulesPageWithProjects.tsx). Imported by 1 file of the web app. Tested in `SchedulesPageWithProjects.test.tsx`.

Used in: `app/chat/schedules/page.tsx`.

Shown on: `/chat/schedules`.

Built from: `LocalRoutinesSection`, `PageFrame`, `SchedulesEntitlementLoading`, `SchedulesPage`; the hooks `useAgentOptions`, `useBillingStore`, `useManagedCloudProjects`; the package `next/navigation`.

No props.

### SharedSchedulePreview

File: [`SharedSchedulePreview.tsx`](../../../apps/web/features/schedules/components/SharedSchedulePreview.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `app/share/schedules/[token]/page.tsx`.

Shown on: `/share/schedules/[token]`.

Built from: `PageTitle`.

| Prop | Type | Default |
| --- | --- | --- |
| `token` | `string` | required |
| `snapshot` | `ManagedCloudScheduleShareSnapshot` | required |

### TriggerConditionsEditor

File: [`TriggerConditionsEditor.tsx`](../../../apps/web/features/schedules/components/TriggerConditionsEditor.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/schedules/components/ScheduleTriggersPanel.tsx`.

Shown on: 5 chat pages, such as `/chat/agents/[id]/edit`, `/chat/agents/new`.

Built from: `Button`, `Input`.

| Prop | Type | Default |
| --- | --- | --- |
| `idPrefix` | `string` | required |
| `source` | `TriggerSource` | required |
| `drafts` | `readonly TriggerConditionDraft[]` | required |
| `onChange` | `(drafts: TriggerConditionDraft[]) => void` | required |

## `apps/web/features/security-scan/components`

### SecurityScanPage

File: [`SecurityScanPage.tsx`](../../../apps/web/features/security-scan/components/SecurityScanPage.tsx). Imported by 1 file of the web app. Tested in `SecurityScanPage.test.tsx`.

Used in: `app/code/[sessionId]/security/page.tsx`.

Shown on: `/code/[sessionId]/security`.

Built from: `FindingCard`, `PageHeader`, `ReportSummary`, `Spinner`; the hook `useConfirmAction`.

| Prop | Type | Default |
| --- | --- | --- |
| `sessionId` | `string` | required |
| `api` | `SecurityScanApi` | `securityScanApi` |

## `apps/web/features/settings/components`

### AccountConsentRow

File: [`AccountConsentRow.tsx`](../../../apps/web/features/settings/components/AccountConsentRow.tsx). Imported by 2 files of the web app. Tested in `ProductAnalyticsConsentRow.test.tsx`.

Used in: `features/settings/components/MarketingEmailConsentRow.tsx`, `features/settings/components/ProductAnalyticsConsentRow.tsx`.

Shown on: 98 pages (66 account, 27 chat, 5 public).

Built from: `Spinner`, `Switch`.

| Prop | Type | Default |
| --- | --- | --- |
| `purpose` | `string` | required |
| `label` | `string` | required |
| `description` | `string` | required |
| `loadingLabel` | `string` | required |
| `unavailableLabel` | `string` | required |
| `readGranted` | `(body: unknown) => boolean` | required |
| `onSaved` | `(granted: boolean) => void` |  |
| `onWithdrawalRequested` | `() => void` |  |
| `grantBlockedBySignal` | `boolean` | `false` |

### AccountDataOnlySettings

File: [`AccountDataOnlySettings.tsx`](../../../apps/web/features/settings/components/AccountDataOnlySettings.tsx). Imported by 1 file of the web app. Tested in `__tests__/EmbeddedAccountPage.test.tsx`.

Used in: `app/settings/layout.tsx`.

Shown on: 23 account pages, such as `/settings`, `/settings/[section]`.

Built from: `AccountDataOnlyContext`.

| Prop | Type | Default |
| --- | --- | --- |
| `enabled` | `boolean` | required |
| `children` | `ReactNode` | required |

### ApprovalHistoryPanel

File: [`ApprovalHistoryPanel.tsx`](../../../apps/web/features/settings/components/ApprovalHistoryPanel.tsx). Imported by 1 file of the web app. Tested in `__tests__/ApprovalHistoryPanel.test.tsx`.

Used in: `features/settings/sections/CapabilitiesSection.tsx`.

Shown on: 98 pages (66 account, 27 chat, 5 public).

Built from: `Spinner`; the hook `useApprovalHistory`.

No props.

### AuditLogPanel

File: [`AuditLogPanel.tsx`](../../../apps/web/features/settings/components/AuditLogPanel.tsx). Imported by 1 file of the web app. Tested in `AuditLogPanel.test.tsx`.

Used in: `features/settings/sections/SecuritySection.tsx`.

Shown on: 98 pages (66 account, 27 chat, 5 public).

Built from: `AgiMark`, `SettingName`; the hooks `useAuditLogActions`, `useAuditLogs`.

No props.

### BulkConversationControls

File: [`BulkConversationControls.tsx`](../../../apps/web/features/settings/components/BulkConversationControls.tsx). Imported by 1 file of the web app. Tested in `BulkConversationControls.test.tsx`.

Used in: `features/settings/sections/PrivacySection.tsx`.

Shown on: 98 pages (66 account, 27 chat, 5 public).

Built from: `BulkRows`, `OwnedBulkControls`; the hooks `useAccountWorkspaces`, `useSessionSnapshot`.

Described in: [components.md](../../../docs/architecture/web-frontend/components.md), [pages-account-settings.md](../../../docs/architecture/web-frontend/pages-account-settings.md).

No props.

### CapabilityDeniedNotice

File: [`CapabilityDeniedNotice.tsx`](../../../apps/web/features/settings/components/CapabilityDeniedNotice.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/settings/components/WebSettingsModal.tsx`.

Shown on: 98 pages (66 account, 27 chat, 5 public).

| Prop | Type | Default |
| --- | --- | --- |
| `reason` | `CapabilityDenialReason` | required |

### CloudSettingsSync

File: [`CloudSettingsSync.tsx`](../../../apps/web/features/settings/components/CloudSettingsSync.tsx). Imported by 2 files of the web app. Tested in `__tests__/CloudSettingsSync.account-switch.test.tsx`, `__tests__/CloudSettingsSync.cached-read.test.tsx`, `__tests__/CloudSettingsSync.language-lands-after-read.test.tsx`, `__tests__/CloudSettingsSync.language-lands-after-remount.test.tsx`, `__tests__/CloudSettingsSync.language-lands-during-read.test.tsx`, `__tests__/CloudSettingsSync.language-pick-loading.test.tsx`, `__tests__/CloudSettingsSync.language-previous-pick-fresh-device.test.tsx`, `__tests__/CloudSettingsSync.language-previous-pick.test.tsx`, `__tests__/CloudSettingsSync.language-visitor-pick-loading.test.tsx`, `__tests__/CloudSettingsSync.language.test.tsx`, `__tests__/CloudSettingsSync.switch-unsaved.test.tsx`, `__tests__/CloudSettingsSync.test.tsx`, `__tests__/CloudSettingsSync.theme-change.test.tsx`, `__tests__/CloudSettingsSync.unload-flush.test.tsx`, `__tests__/CloudSettingsSync.unsent.test.tsx`, `__tests__/CloudSettingsSync.visitor-signin.test.tsx`.

Used in: `app/AppRuntimeMounts.tsx`, `app/settings/SettingsRuntimeProviders.tsx`.

Shown on: 96 pages (65 account, 26 chat, 5 public).

Built from: the hooks `useAppTheme`, `useCloudSettingsSyncStatusStore`, `useSession`, `useSettingsStore`, `useTranslation`.

Described in: [implementation.md](../../../docs/architecture/web-frontend/implementation.md).

No props.

### CopyableIdField

A read-only identifier with a copy button.

File: [`CopyableIdField.tsx`](../../../apps/web/features/settings/components/CopyableIdField.tsx). Imported by 1 file of the web app. Tested in `__tests__/CopyableIdField.test.tsx`.

Used in: `features/settings/sections/AccountSection.tsx`.

Shown on: 98 pages (66 account, 27 chat, 5 public).

| Prop | Type | Default |
| --- | --- | --- |
| `id` | `string` | required |
| `label` | `ReactNode` | required |
| `value` | `string \| null` | required |
| `hint` | `string` | required |
| `copyLabel` | `string` | required |

### CustomCommandsSettings

File: [`CustomCommandsSettings.tsx`](../../../apps/web/features/settings/components/CustomCommandsSettings.tsx). Imported by 1 file of the web app. Tested in `CustomCommandsSettings.test.tsx`.

Used in: `features/settings/sections/GeneralSection.tsx`.

Shown on: 98 pages (66 account, 27 chat, 5 public).

Built from: `Button`, `CommandFormModal`, `DeleteConfirmDialog`; the hooks `useSettingsStore`, `useUiTranslation`.

No props.

### DataExportRow

File: [`DataExportRow.tsx`](../../../apps/web/features/settings/components/DataExportRow.tsx). Imported by 1 file of the web app. Tested in `__tests__/DataExportRow.test.tsx`.

Used in: `features/settings/sections/PrivacySection.tsx`.

Shown on: 98 pages (66 account, 27 chat, 5 public).

Built from: `SaveStatusLine`, `SettingName`, `Spinner`; the hooks `usePreferenceOwner`, `usePreferenceView`.

No props.

### DeviceSignInToggle

File: [`DeviceSignInToggle.tsx`](../../../apps/web/features/settings/components/DeviceSignInToggle.tsx). Imported by 1 file of the web app. Tested in `__tests__/DeviceSignInToggle.test.tsx`.

Used in: `features/settings/sections/SecuritySection.tsx`.

Shown on: 98 pages (66 account, 27 chat, 5 public).

Built from: `SettingName`, `Switch`; the hooks `usePreferenceOwner`, `usePreferenceView`.

| Prop | Type | Default |
| --- | --- | --- |
| `active` | `boolean` | `true` |

### EmailAddressChange

File: [`EmailAddressChange.tsx`](../../../apps/web/features/settings/components/EmailAddressChange.tsx). Imported by 1 file of the web app. Tested in `EmailAddressChange.ownership.test.tsx`.

Used in: `features/settings/sections/AccountSection.tsx`.

Shown on: 98 pages (66 account, 27 chat, 5 public).

Built from: `Button`, `Dialog`, `DialogContent`, `DialogDescription`, `DialogFooter`, `DialogHeader`, `DialogTitle`, `OwnedEmailAddressChange`; the hooks `useProductAccountSnapshot`, `useSessionSnapshot`.

Described in: [pages-account-settings.md](../../../docs/architecture/web-frontend/pages-account-settings.md).

| Prop | Type | Default |
| --- | --- | --- |
| `active` | `boolean` | required |
| `accountId` | `string \| null` | required |
| `currentEmail` | `string \| null` | required |
| `onChanged` | `(emailAddress: string, completion: EmailAddressChangeCompletion) => void` | required |
| `onClose` | `() => void` | required |

### EmbeddedAccountPage

File: [`EmbeddedAccountPage.tsx`](../../../apps/web/features/settings/components/EmbeddedAccountPage.tsx). Imported by 3 files of the web app. Tested in `__tests__/EmbeddedAccountPage.test.tsx`.

Used in: `app/settings/account/page.tsx`, `app/settings/security/page.tsx`, `features/settings/components/SettingsModalRedirect.tsx`.

Shown on: 24 pages (21 account, 3 public).

Built from: `PageLink`; the hook `useTranslation`.

Described in: [pages-account-settings.md](../../../docs/architecture/web-frontend/pages-account-settings.md).

| Prop | Type | Default |
| --- | --- | --- |
| `section` | `AccountDataSection` | required |
| `sections` | `readonly AccountDataSection[]` | `EMBEDDED_ACCOUNT_SECTIONS` |

### EnterpriseCollectionBanner

File: [`EnterpriseCollectionBanner.tsx`](../../../apps/web/features/settings/components/EnterpriseCollectionBanner.tsx). Imported by 2 files of the web app. Tested in `__tests__/EnterpriseCollectionBanner.test.tsx`.

Used in: `features/settings/sections/BillingSection.tsx`, `features/workspace-console/components/WorkspaceBillingSummary.tsx`.

Shown on: 98 pages (66 account, 27 chat, 5 public).

No props.

### ImportMemoryDialog

File: [`ImportMemoryDialog.tsx`](../../../apps/web/features/settings/components/ImportMemoryDialog.tsx). Imported by 1 file of the web app. Tested in `__tests__/ImportMemoryDialog.deselect.test.tsx`, `__tests__/ImportMemoryDialog.excluded.test.tsx`, `__tests__/ImportMemoryDialog.prompt.test.tsx`.

Used in: `features/settings/sections/MemorySection.tsx`.

Shown on: 98 pages (66 account, 27 chat, 5 public).

Built from: `OwnedImportMemoryDialog`; the hook `useCloudMemory`.

| Prop | Type | Default |
| --- | --- | --- |
| `open` | `boolean` | required |
| `onOpenChange` | `(open: boolean) => void` | required |
| `onImported` | `(memories: ManagedMemoryRecord[]) => void` |  |

### LanguageSelector

File: [`LanguageSelector.tsx`](../../../apps/web/features/settings/components/LanguageSelector.tsx). Imported by 1 file of the web app. Tested in `LanguageSelector.test.tsx`.

Used in: `features/settings/sections/GeneralSection.tsx`.

Shown on: 98 pages (66 account, 27 chat, 5 public).

Built from: the hook `useTranslation`.

| Prop | Type | Default |
| --- | --- | --- |
| `describedBy` | `string` |  |

### LinkedDevicesPanel

File: [`LinkedDevicesPanel.tsx`](../../../apps/web/features/settings/components/LinkedDevicesPanel.tsx). Imported by 1 file of the web app. Tested in `__tests__/LinkedDevicesPanel.test.tsx`.

Used in: `features/settings/sections/AccountSection.tsx`.

Shown on: 98 pages (66 account, 27 chat, 5 public).

Built from: `SettingName`; the hook `useConfirmAction`.

Described in: [pages-account-settings.md](../../../docs/architecture/web-frontend/pages-account-settings.md).

No props.

### LockdownModePanel

File: [`LockdownModePanel.tsx`](../../../apps/web/features/settings/components/LockdownModePanel.tsx). Imported by 1 file of the web app. Tested in `LockdownModePanel.test.tsx`.

Used in: `features/settings/sections/CapabilitiesSection.tsx`.

Shown on: 98 pages (66 account, 27 chat, 5 public).

Built from: `Switch`.

No props.

### MarketingEmailConsentRow

File: [`MarketingEmailConsentRow.tsx`](../../../apps/web/features/settings/components/MarketingEmailConsentRow.tsx). Imported by 1 file of the web app. Tested in `MarketingEmailConsentRow.test.tsx`.

Used in: `features/settings/sections/PrivacySection.tsx`.

Shown on: 98 pages (66 account, 27 chat, 5 public).

Built from: `AccountConsentRow`; the hook `useRefusedByGlobalPrivacyControl`.

No props.

### MediaModelPreferenceRow

The image or video model any text model uses when a chat asks for one.

File: [`MediaModelPreferenceRow.tsx`](../../../apps/web/features/settings/components/MediaModelPreferenceRow.tsx). Imported by 1 file of the web app. Tested in `__tests__/MediaModelPreferenceRow.test.tsx`.

Used in: `features/settings/sections/GeneralSection.tsx`.

Shown on: 98 pages (66 account, 27 chat, 5 public).

Built from: `SaveStatusLine`, `SettingsPreferenceRow`; the hook `usePreferenceOwner`.

| Prop | Type | Default |
| --- | --- | --- |
| `media` | `MediaKind` | required |

### MemoryConflicts

File: [`MemoryConflicts.tsx`](../../../apps/web/features/settings/components/MemoryConflicts.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/settings/sections/MemorySection.tsx`.

Shown on: 98 pages (66 account, 27 chat, 5 public).

Built from: `OwnedMemoryConflicts`; the hook `useCloudMemory`.

No props.

### MemoryExclusions

File: [`MemoryExclusions.tsx`](../../../apps/web/features/settings/components/MemoryExclusions.tsx). Imported by 1 file of the web app. Tested in `__tests__/MemoryExclusions.sources.test.tsx`.

Used in: `features/settings/sections/MemorySection.tsx`.

Shown on: 98 pages (66 account, 27 chat, 5 public).

Built from: `OwnedMemoryExclusions`; the hook `usePreferenceOwner`.

No props.

### MemorySummaryCard

File: [`MemorySummaryCard.tsx`](../../../apps/web/features/settings/components/MemorySummaryCard.tsx). Imported by 1 file of the web app. Tested in `__tests__/MemorySummaryCard.test.tsx`.

Used in: `features/settings/sections/MemorySection.tsx`.

Shown on: 98 pages (66 account, 27 chat, 5 public).

Built from: `OwnedMemorySummaryCard`; the hook `useCloudMemory`.

| Prop | Type | Default |
| --- | --- | --- |
| `memoryCount` | `number` | required |
| `memoryOn` | `boolean` | required |

### NamedProviderConsentRows

File: [`NamedProviderConsentRows.tsx`](../../../apps/web/features/settings/components/NamedProviderConsentRows.tsx). Imported by 1 file of the web app. Tested in `__tests__/NamedProviderConsentRows.test.tsx`.

Used in: `features/settings/sections/PrivacySection.tsx`.

Shown on: 98 pages (66 account, 27 chat, 5 public).

Built from: `NamedProviderConsentRow`.

No props.

### OpenTakeoverNotice

Shown while an answer to a possible takeover is open, and the only place where it is closed.

File: [`OpenTakeoverNotice.tsx`](../../../apps/web/features/settings/components/OpenTakeoverNotice.tsx). Imported by 1 file of the web app. Tested in `__tests__/OpenTakeoverNotice.test.tsx`.

Used in: `features/settings/sections/SecuritySection.tsx`.

Shown on: 98 pages (66 account, 27 chat, 5 public).

Built from: the hooks `useConfirmAction`, `useSessionSnapshot`, `useStepUp`.

No props.

### ProductAnalyticsConsentRow

File: [`ProductAnalyticsConsentRow.tsx`](../../../apps/web/features/settings/components/ProductAnalyticsConsentRow.tsx). Imported by 1 file of the web app. Tested in `ProductAnalyticsConsentRow.test.tsx`.

Used in: `features/settings/sections/PrivacySection.tsx`.

Shown on: 98 pages (66 account, 27 chat, 5 public).

Built from: `AccountConsentRow`.

No props.

### RecentActivityPanel

The account's own security activity, from the record the server already keeps.

File: [`RecentActivityPanel.tsx`](../../../apps/web/features/settings/components/RecentActivityPanel.tsx). Imported by 1 file of the web app. Tested in `__tests__/RecentActivityPanel.test.tsx`.

Used in: `features/settings/sections/AccountSection.tsx`.

Shown on: 98 pages (66 account, 27 chat, 5 public).

Built from: `SettingName`; the hook `useUserActivity`.

No props.

### RemainingCreditsNotice

Deleting an account ends the credits it bought, so the question names what is left.

File: [`RemainingCreditsNotice.tsx`](../../../apps/web/features/settings/components/RemainingCreditsNotice.tsx). Imported by 1 file of the web app. Tested in `RemainingCreditsNotice.test.tsx`.

Used in: `features/settings/sections/AccountSection.tsx`.

Shown on: 98 pages (66 account, 27 chat, 5 public).

No props.

### SaveStatusLine

The one line a settings section reports a save through.

File: [`SaveStatusLine.tsx`](../../../apps/web/features/settings/components/SaveStatusLine.tsx). Imported by 7 files of the web app. Tested in `__tests__/SaveStatusLine.test.tsx`.

Used in: `features/settings/components/DataExportRow.tsx`, `features/settings/components/MediaModelPreferenceRow.tsx`, `features/settings/components/UsOnlyRoutingPanel.tsx`, `features/settings/sections/CapabilitiesSection.tsx` and 3 more.

Shown on: 98 pages (66 account, 27 chat, 5 public).

Described in: [pages-account-settings.md](../../../docs/architecture/web-frontend/pages-account-settings.md).

| Prop | Type | Default |
| --- | --- | --- |
| `failed` | `boolean` | required |
| `children` | `ReactNode` | required |
| `className` | `string` |  |
| `style` | `CSSProperties` |  |

### SettingName

The name of a setting in the reader's language, said to be that where the page around it is `ENGLISH_ONLY`.

File: [`SettingName.tsx`](../../../apps/web/features/settings/components/SettingName.tsx). Imported by 17 files of the web app. Tested in `__tests__/SettingName.test.tsx`.

Used in: `features/account-security/components/AdvancedAccountSecurityPanel.tsx`, `features/billing/components/AutoReloadPanel.tsx`, `features/settings/components/AuditLogPanel.tsx`, `features/settings/components/BulkConversationControls.tsx` and 13 more.

Shown on: 98 pages (66 account, 27 chat, 5 public).

Described in: [components.md](../../../docs/architecture/web-frontend/components.md).

| Prop | Type | Default |
| --- | --- | --- |
| `id` | `SettingsRowId` | required |

### SettingsModalProvider

File: [`SettingsModalProvider.tsx`](../../../apps/web/features/settings/components/SettingsModalProvider.tsx). Imported by 1 file of the web app. Tested in `SettingsModalProvider.failed.test.tsx`, `SettingsModalProvider.loading.test.tsx`, `SettingsModalProvider.prepare.test.tsx`, `SettingsModalProvider.test.tsx`, `__tests__/SettingsModalProvider.test.tsx`.

Used in: `app/ProductRuntimeProviders.tsx`.

Shown on: 96 pages (65 account, 26 chat, 5 public).

Built from: `SettingsModalContext`, `WaitingWindowShownContext`, `WebSettingsModal`; the hook `useAccountChanges`.

Described in: [overview.md](../../../docs/architecture/web-frontend/overview.md).

| Prop | Type | Default |
| --- | --- | --- |
| `children` | `React.ReactNode` | required |

### SettingsModalRedirect

File: [`SettingsModalRedirect.tsx`](../../../apps/web/features/settings/components/SettingsModalRedirect.tsx). Imported by 24 files of the web app. Tested in `SettingsModalRedirect.test.tsx`.

Used in: `app/apps/page.tsx`, `app/connectors/page.tsx`, `app/settings/[section]/page.tsx`, `app/settings/account/page.tsx` and 20 more.

Shown on: 24 pages (21 account, 3 public).

Built from: `EmbeddedAccountPage`, `OpenSettingsInChat`; the hook `useAccountDataSection`.

Described in: [pages-public-product.md](../../../docs/architecture/web-frontend/pages-public-product.md).

| Prop | Type | Default |
| --- | --- | --- |
| `section` | `string` | required |
| `returnTo` | `string` |  |

### PreferenceSyncNotice

File: [`SettingsPreferenceRow.tsx`](../../../apps/web/features/settings/components/SettingsPreferenceRow.tsx). Imported by 1 file of the web app. Tested in `__tests__/CloudSettingsSync.unsent.test.tsx`.

Used in: `features/chat/components/dialogs/KeyboardShortcutsDialog.tsx`.

Shown on: 98 pages (66 account, 27 chat, 5 public).

Built from: `SignInAgain`; the hook `useCloudSettingsSyncStatus`.

No props.

### PreferenceSyncNoticeHolder

Holds the notice in view at the foot of a pane that stacks several parts.

File: [`SettingsPreferenceRow.tsx`](../../../apps/web/features/settings/components/SettingsPreferenceRow.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/settings/components/WebSettingsModal.tsx`.

Shown on: 98 pages (66 account, 27 chat, 5 public).

Built from: `NoticeHeldContext`, `PreferenceSyncNotice`.

| Prop | Type | Default |
| --- | --- | --- |
| `children` | `React.ReactNode` | required |

### SettingsPreferenceRow

File: [`SettingsPreferenceRow.tsx`](../../../apps/web/features/settings/components/SettingsPreferenceRow.tsx). Imported by 6 files of the web app. Tested in `__tests__/CloudSettingsSync.unsent.test.tsx`.

Used in: `features/settings/components/MediaModelPreferenceRow.tsx`, `features/settings/sections/AppearanceSection.tsx`, `features/settings/sections/GeneralSection.tsx`, `features/settings/sections/PersonalizationSection.tsx` and 2 more.

Shown on: 98 pages (66 account, 27 chat, 5 public).

Described in: [components.md](../../../docs/architecture/web-frontend/components.md).

| Prop | Type | Default |
| --- | --- | --- |
| `label` | `React.ReactNode` | required |
| `hint` | `string` |  |
| `hintId` | `string` |  |
| `htmlFor` | `string` |  |
| `children` | `React.ReactNode` | required |

### SettingsPageLink

File: [`SettingsSectionLink.tsx`](../../../apps/web/features/settings/components/SettingsSectionLink.tsx). Imported by 12 files of the web app. No test imports it.

Used in: `features/connectors/hooks/useConnectorsSettingsAdapter.tsx`, `features/desktop-host/components/DesktopSettingsSection.tsx`, `features/settings/sections/BillingSection.tsx`, `features/settings/sections/GeneralSection.tsx` and 8 more.

Shown on: 98 pages (66 account, 27 chat, 5 public).

Props: `ComponentProps<typeof Link>`.

### SettingsSectionLink

File: [`SettingsSectionLink.tsx`](../../../apps/web/features/settings/components/SettingsSectionLink.tsx). Imported by 13 files of the web app. Tested in `WebSettingsModal.test.tsx`.

Used in: `features/desktop-host/components/ComputerUseSettings.tsx`, `features/desktop-host/components/DesktopSettingsSection.tsx`, `features/desktop-host/components/QuickWriteSettings.tsx`, `features/settings/sections/AccountSection.tsx` and 9 more.

Shown on: 98 pages (66 account, 27 chat, 5 public).

Built from: `PageLink`.

| Prop | Type | Default |
| --- | --- | --- |
| `section` | `WebSettingsContentSection \| WebSettingsHostedSection` | required |
| `place` | `WebSettingsPlace` |  |
| `children` | `ReactNode` | required |
| `className` | `string` |  |
| `style` | `CSSProperties` |  |

### SettingsSectionNavigationProvider

File: [`SettingsSectionLink.tsx`](../../../apps/web/features/settings/components/SettingsSectionLink.tsx). Imported by 1 file of the web app. Tested in `apps/web/features/desktop-host/__tests__/DesktopSettingsSection.test.tsx`, `apps/web/features/desktop-host/__tests__/QuickWriteSettings.test.tsx`, `apps/web/features/settings/sections/ReflectSection.test.tsx` and more.

Used in: `features/settings/components/WebSettingsModal.tsx`.

Shown on: 98 pages (66 account, 27 chat, 5 public).

Built from: `SettingsSectionNavigationContext`.

| Prop | Type | Default |
| --- | --- | --- |
| `onNavigate` | `(section: string) => void` | required |
| `onExit` | `() => void` |  |
| `children` | `ReactNode` | required |

### SignInAgain

The way out beside an error that says the session ended.

File: [`SignInAgain.tsx`](../../../apps/web/features/settings/components/SignInAgain.tsx). Imported by 8 files of the web app. No test imports it.

Used in: `features/schedules/components/ScheduleTriggersPanel.tsx`, `features/settings/components/ImportMemoryDialog.tsx`, `features/settings/components/MemoryConflicts.tsx`, `features/settings/components/MemoryExclusions.tsx` and 4 more.

Shown on: 98 pages (66 account, 27 chat, 5 public).

| Prop | Type | Default |
| --- | --- | --- |
| `error` | `string \| null \| undefined` | required |

### StackedSettingsPane

One entry that holds several former entries.

File: [`StackedSettingsPane.tsx`](../../../apps/web/features/settings/components/StackedSettingsPane.tsx). Imported by 1 file of the web app. Tested in `StackedSettingsPane.test.tsx`.

Used in: `features/settings/components/WebSettingsModal.tsx`.

Shown on: 98 pages (66 account, 27 chat, 5 public).

Built from: `Button`.

Described in: [pages-account-settings.md](../../../docs/architecture/web-frontend/pages-account-settings.md).

| Prop | Type | Default |
| --- | --- | --- |
| `sections` | `readonly StackedSettingsSection[]` | required |
| `anchor` | `string \| null` | required |
| `epoch` | `number` | required |

### ToolApprovalDefaultsPanel

File: [`ToolApprovalDefaultsPanel.tsx`](../../../apps/web/features/settings/components/ToolApprovalDefaultsPanel.tsx). Imported by 1 file of the web app. Tested in `ToolApprovalDefaultsPanel.test.tsx`.

Used in: `features/settings/sections/CapabilitiesSection.tsx`.

Shown on: 98 pages (66 account, 27 chat, 5 public).

No props.

### UsOnlyRoutingPanel

File: [`UsOnlyRoutingPanel.tsx`](../../../apps/web/features/settings/components/UsOnlyRoutingPanel.tsx). Imported by 1 file of the web app. Tested in `UsOnlyRoutingPanel.test.tsx`.

Used in: `features/settings/sections/PrivacySection.tsx`.

Shown on: 98 pages (66 account, 27 chat, 5 public).

Built from: `SaveStatusLine`, `SettingName`, `Switch`; the hooks `useBillingStore`, `usePreferenceOwner`, `usePreferenceView`.

No props.

### WebSettingsModal

File: [`WebSettingsModal.tsx`](../../../apps/web/features/settings/components/WebSettingsModal.tsx). Imported by 1 file of the web app. Tested in `WebSettingsModal.test.tsx`.

Used in: `features/settings/components/SettingsModalProvider.tsx`.

Shown on: 98 pages (66 account, 27 chat, 5 public).

Built from: `AccountSection`, `AppearanceSection`, `ArchivedChatsSection`, `BillingSection`, `BrowserPaneSettings`, `CapabilitiesSection`, `CapabilityDeniedNotice`, `ComputerUseSettings` and 29 more; the hooks `useCapabilityDecision`, `useConnectorsSettingsAdapter`, `useDesktopHost`, `useSession`, `useSkillsSettingsAdapter`, `useTranslation`; the package `next/navigation`.

Described in: [pages-account-settings.md](../../../docs/architecture/web-frontend/pages-account-settings.md).

| Prop | Type | Default |
| --- | --- | --- |
| `open` | `boolean` | required |
| `onClose` | `() => void` | required |
| `initialSection` | `string` | `'general'` |
| `sectionRequest` | `number` | `0` |
| `onSectionShown` | `(section: string \| null) => void` |  |
| `disableAnimation` | `boolean` | `false` |

### WorkspaceMfaNotice

File: [`WorkspaceMfaNotice.tsx`](../../../apps/web/features/settings/components/WorkspaceMfaNotice.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `shared/components/ProductNotices.tsx`.

Shown on: 96 pages (65 account, 26 chat, 5 public).

Built from: `ProductNoticeCard`; the hook `useMfaRequirement`.

No props.

## `apps/web/features/settings/components/Settings`

### ApiKeysManager

File: [`ApiKeys.tsx`](../../../apps/web/features/settings/components/Settings/ApiKeys.tsx). Imported by 2 files of the web app. Tested in `ApiKeys.ownership.test.tsx`, `ApiKeys.test.tsx`.

Used in: `features/developers/components/DeveloperConsolePage.tsx`, `features/settings/sections/AccountSection.tsx`.

Shown on: 98 pages (66 account, 27 chat, 5 public).

Built from: `Button`, `Card`, `CardContent`, `CardHeader`, `CardTitle`, `OwnedApiKeysManager`; the hooks `useAccountWorkspaces`, `useSessionSnapshot`.

No props.

### ApiKeysPanel

File: [`ApiKeys.tsx`](../../../apps/web/features/settings/components/Settings/ApiKeys.tsx). Imported by no other file. No test imports it.

Built from: `AlertDialog`, `AlertDialogAction`, `AlertDialogContent`, `AlertDialogDescription`, `AlertDialogFooter`, `AlertDialogHeader`, `AlertDialogTitle`, `ApiKeySubmitButton` and 16 more.

| Prop | Type | Default |
| --- | --- | --- |
| `apiKeys` | `ApiKey[]` | required |
| `projects` | `readonly ApiKeyProject[]` | `[]` |
| `usageByKey` | `ReadonlyMap<string, DeveloperUsageFigures> \| null` | `null` |
| `apiKeyForm` | `UseFormReturn<CreateApiKeyFormData>` | required |
| `showAPIKeyDialog` | `boolean` | required |
| `generatedAPIKey` | `string` | required |
| `busy` | `boolean` | `false` |
| `formError` | `string \| null` | `null` |
| `isCreatePending` | `boolean` | required |
| `isLoading` | `boolean` | `false` |
| `loadError` | `string \| null` | `null` |
| `upgrade` | `ApiKeysUpgrade \| null` | `null` |
| `onRetry` | `() => void` |  |
| `onSetShowAPIKeyDialog` | `(open: boolean) => void` | required |
| `onSetKeyToDelete` | `(id: string \| null) => void` | required |
| `onGenerateAPIKey` | `(data: CreateApiKeyFormData) => void` | required |
| `onCopyAPIKey` | `(key: string) => void` | required |
| `onDismissGeneratedKey` | `() => void` | required |

### PasskeysPanel

File: [`PasskeysPanel.tsx`](../../../apps/web/features/settings/components/Settings/PasskeysPanel.tsx). Imported by 1 file of the web app. Tested in `PasskeysPanel.test.tsx`.

Used in: `features/settings/sections/SecuritySection.tsx`.

Shown on: 98 pages (66 account, 27 chat, 5 public).

Built from: `OwnedPasskeysPanel`; the hooks `usePasskeys`, `useSessionSnapshot`.

Described in: [pages-account-settings.md](../../../docs/architecture/web-frontend/pages-account-settings.md).

No props.

### PasswordEditor

File: [`PasswordEditor.tsx`](../../../apps/web/features/settings/components/Settings/PasswordEditor.tsx). Imported by 1 file of the web app. Tested in `PasswordEditor.ownership.test.tsx`.

Used in: `features/settings/sections/SecuritySection.tsx`.

Shown on: 98 pages (66 account, 27 chat, 5 public).

Built from: `OwnedPasswordEditor`; the hook `useSessionSnapshot`.

| Prop | Type | Default |
| --- | --- | --- |
| `active` | `boolean` | required |
| `policy` | `PasswordPolicy \| null` | required |
| `focus` | `PasswordFocus` | required |

### SignInMethodsPanel

File: [`SignInMethodsPanel.tsx`](../../../apps/web/features/settings/components/Settings/SignInMethodsPanel.tsx). Imported by 1 file of the web app. Tested in `SignInMethodsPanel.ownership.test.tsx`, `SignInMethodsPanel.test.tsx`.

Used in: `features/settings/sections/SecuritySection.tsx`.

Shown on: 98 pages (66 account, 27 chat, 5 public).

Built from: `OwnedSignInMethodsPanel`; the hooks `useConnectedAccounts`, `useSessionSnapshot`.

Described in: [pages-account-settings.md](../../../docs/architecture/web-frontend/pages-account-settings.md).

| Prop | Type | Default |
| --- | --- | --- |
| `onOpenPassword` | `() => void` |  |
| `active` | `boolean` | `true` |

### PasswordPanel

File: [`TwoFactor.tsx`](../../../apps/web/features/settings/components/Settings/TwoFactor.tsx). Imported by 1 file of the web app. Tested in `PasswordEditor.ownership.test.tsx`, `TwoFactor.copy.test.tsx`.

Used in: `features/settings/components/Settings/PasswordEditor.tsx`.

Shown on: 98 pages (66 account, 27 chat, 5 public).

Built from: `Button`, `Form`, `FormControl`, `FormDescription`, `FormField`, `FormItem`, `FormLabel`, `FormMessage` and 2 more.

| Prop | Type | Default |
| --- | --- | --- |
| `passwordForm` | `UseFormReturn<ChangePasswordFormData>` | required |
| `isChangePasswordPending` | `boolean` | required |
| `blocked` | `boolean` | required |
| `hasPassword` | `boolean` | required |
| `showNewPassword` | `boolean` | required |
| `showConfirmPassword` | `boolean` | required |
| `error` | `string \| null` | required |
| `notice` | `string \| null` | required |
| `onPasswordSubmit` | `React.FormEventHandler<HTMLFormElement>` | required |
| `onReset` | `() => void` | required |
| `onAcknowledge` | `() => void` | required |
| `onToggleShowNewPassword` | `() => void` | required |
| `onToggleShowConfirmPassword` | `() => void` | required |

### TwoFactorPanel

File: [`TwoFactor.tsx`](../../../apps/web/features/settings/components/Settings/TwoFactor.tsx). Imported by 1 file of the web app. Tested in `TwoFactor.copy.test.tsx`.

Used in: `features/settings/sections/SecuritySection.tsx`.

Shown on: 98 pages (66 account, 27 chat, 5 public).

Built from: `Button`, `Card`, `CardContent`, `CardDescription`, `CardHeader`, `CardTitle`, `Form`, `FormControl` and 12 more.

| Prop | Type | Default |
| --- | --- | --- |
| `securityForm` | `UseFormReturn<SecuritySettingsFormData>` | required |
| `isSaving` | `boolean` | required |
| `isUpdateSettingsPending` | `boolean` | required |
| `onSaveSecurity` | `(data: SecuritySettingsFormData) => void` | required |
| `passwordPanel` | `React.ReactNode` | required |

### TwoFactorEnrollmentPanel

File: [`TwoFactorEnrollment.tsx`](../../../apps/web/features/settings/components/Settings/TwoFactorEnrollment.tsx). Imported by 1 file of the web app. Tested in `TwoFactorEnrollment.test.tsx`.

Used in: `features/settings/sections/SecuritySection.tsx`.

Shown on: 98 pages (66 account, 27 chat, 5 public).

Built from: `OwnedTwoFactorEnrollment`; the hook `useSessionSnapshot`.

| Prop | Type | Default |
| --- | --- | --- |
| `active` | `boolean` | `true` |

## `apps/web/features/settings/sections`

### AccountSection

File: [`AccountSection.tsx`](../../../apps/web/features/settings/sections/AccountSection.tsx). Imported by 2 files of the web app. Tested in `AccountSection.api-keys.test.tsx`, `AccountSection.cancel-deletion.test.tsx`, `AccountSection.delete.test.tsx`, `AccountSection.density.test.tsx`, `AccountSection.email-change.test.tsx`, `AccountSection.pending-refund.test.tsx`, `AccountSection.plan-gate.test.tsx`, `AccountSection.sessions.test.tsx`, `AccountSection.status-admission.test.tsx`.

Used in: `features/settings/components/EmbeddedAccountPage.tsx`, `features/settings/components/WebSettingsModal.tsx`.

Shown on: 98 pages (66 account, 27 chat, 5 public).

Built from: `AccountRow`, `AlertDialog`, `AlertDialogAction`, `AlertDialogCancel`, `AlertDialogContent`, `AlertDialogDescription`, `AlertDialogFooter`, `AlertDialogHeader` and 11 more; the hooks `useAccountDeletionStatus`, `useAuthStore`, `useBillingStore`, `useCancelAccountDeletion`, `useConfirmAction`, `useDeleteAccount` and 3 more.

Described in: [pages-account-settings.md](../../../docs/architecture/web-frontend/pages-account-settings.md).

| Prop | Type | Default |
| --- | --- | --- |
| `emailEditorActive` | `boolean` | `true` |
| `deletionActionsActive` | `boolean` | `true` |
| `endOfPage` | `HTMLElement \| null` | `null` |

### AppearanceSection

File: [`AppearanceSection.tsx`](../../../apps/web/features/settings/sections/AppearanceSection.tsx). Imported by 1 file of the web app. Tested in `AppearanceSection.test.tsx`.

Used in: `features/settings/components/WebSettingsModal.tsx`.

Shown on: 98 pages (66 account, 27 chat, 5 public).

Built from: `AccentColorRow`, `ChatFontRow`, `ChatTextSizeRow`, `CodeBlockWrapRow`, `CodeThemeRow`, `ContrastRow`, `MotionRow`, `SettingsPreferenceRow`; the hook `useAppTheme`.

No props.

### ArchivedChatsSection

File: [`ArchivedChatsSection.tsx`](../../../apps/web/features/settings/sections/ArchivedChatsSection.tsx). Imported by 1 file of the web app. Tested in `ConversationDataSections.test.tsx`, `__tests__/trust-boundary-copy.test.ts`.

Used in: `features/settings/components/WebSettingsModal.tsx`.

Shown on: 98 pages (66 account, 27 chat, 5 public).

Built from: `ConfirmDialog`, `EmptyState`, `PaneTitle`, `SettingsSectionLink`; the hooks `useChatStore`, `useManagedChatList`.

Described in: [components.md](../../../docs/architecture/web-frontend/components.md).

No props.

### BillingSection

File: [`BillingSection.tsx`](../../../apps/web/features/settings/sections/BillingSection.tsx). Imported by 2 files of the web app. Tested in `__tests__/BillingSection.test.tsx`.

Used in: `features/settings/components/EmbeddedAccountPage.tsx`, `features/settings/components/WebSettingsModal.tsx`.

Shown on: 98 pages (66 account, 27 chat, 5 public).

Built from: `AutoReloadPanel`, `BillingPaymentHistory`, `BillingPlanNotices`, `DowngradeReviewDialog`, `EnterpriseCollectionBanner`, `HelpArticleLink`, `OwnPlanPanel`, `PaneTitle` and 8 more; the hooks `useBillingStore`, `useConfirmAction`, `useUpgradeWaitlistStatus`.

Described in: [pages-account-settings.md](../../../docs/architecture/web-frontend/pages-account-settings.md).

No props.

### CapabilitiesSection

File: [`CapabilitiesSection.tsx`](../../../apps/web/features/settings/sections/CapabilitiesSection.tsx). Imported by 1 file of the web app. Tested in `__tests__/CapabilitiesSection.test.tsx`.

Used in: `features/settings/components/WebSettingsModal.tsx`.

Shown on: 98 pages (66 account, 27 chat, 5 public).

Built from: `ApprovalHistoryPanel`, `BrowserPairingSection`, `LocalAccessSection`, `LockdownModePanel`, `PaneTitle`, `RemoteControlSection`, `SaveStatusLine`, `Switch` and 1 more; the hook `useCapabilitiesPreferences`.

No props.

### DeletedChatsSection

File: [`DeletedChatsSection.tsx`](../../../apps/web/features/settings/sections/DeletedChatsSection.tsx). Imported by 1 file of the web app. Tested in `ConversationDataSections.test.tsx`, `__tests__/trust-boundary-copy.test.ts`.

Used in: `features/settings/components/WebSettingsModal.tsx`.

Shown on: 98 pages (66 account, 27 chat, 5 public).

Built from: `EmptyState`, `PaneTitle`, `SettingsSectionLink`; the hook `useManagedChatList`.

No props.

### GeneralSection

File: [`GeneralSection.tsx`](../../../apps/web/features/settings/sections/GeneralSection.tsx). Imported by 1 file of the web app. Tested in `GeneralSection.test.tsx`.

Used in: `features/settings/components/WebSettingsModal.tsx`.

Shown on: 98 pages (66 account, 27 chat, 5 public).

Built from: `CodeFollowUpModeRow`, `CustomCommandsSettings`, `DefaultModelRow`, `DisplayLanguageRow`, `FieldRow`, `FollowUpBehaviorRow`, `FollowUpSuggestionsRow`, `KeyboardShortcutsRow` and 11 more; the hooks `useBillingStore`, `useCurrentUser`, `useTranslation`.

No props.

### HelpSection

File: [`HelpSection.tsx`](../../../apps/web/features/settings/sections/HelpSection.tsx). Imported by 1 file of the web app. Tested in `__tests__/HelpSection.test.tsx`.

Used in: `features/settings/components/WebSettingsModal.tsx`.

Shown on: 98 pages (66 account, 27 chat, 5 public).

Built from: `HelpRowContent`, `SettingsPageLink`, `SupportConversationsPanel`.

No props.

### MemorySection

File: [`MemorySection.tsx`](../../../apps/web/features/settings/sections/MemorySection.tsx). Imported by 1 file of the web app. Tested in `MemorySection.test.tsx`, `__tests__/MemorySection.test.tsx`.

Used in: `features/settings/sections/PersonalizationSection.tsx`.

Shown on: 98 pages (66 account, 27 chat, 5 public).

Built from: `CloudMemoryEditor`, `CloudMemoryUnavailable`, `HelpArticleLink`, `ImportMemoryControl`, `MemoryConflicts`, `MemoryExclusions`, `MemorySummaryCard`, `SavedMemories` and 2 more; the hooks `useCapabilitiesPreferences`, `useCloudMemory`, `useCloudMemorySnapshot`.

Described in: [pages-account-settings.md](../../../docs/architecture/web-frontend/pages-account-settings.md).

No props.

### NotificationsSection

File: [`NotificationsSection.tsx`](../../../apps/web/features/settings/sections/NotificationsSection.tsx). Imported by 1 file of the web app. Tested in `NotificationsSection.density.test.tsx`, `NotificationsSection.grouping.test.tsx`, `NotificationsSection.lifetime.test.tsx`, `NotificationsSection.permission.test.tsx`.

Used in: `features/settings/components/WebSettingsModal.tsx`.

Shown on: 98 pages (66 account, 27 chat, 5 public).

Built from: `OwnedNotificationsSection`; the hook `usePreferenceOwner`.

| Prop | Type | Default |
| --- | --- | --- |
| `surfaceStatus` | `SurfaceStatusMap` | `SURFACE_STATUS` |

### OrganizationSharingSection

File: [`OrganizationSharingSection.tsx`](../../../apps/web/features/settings/sections/OrganizationSharingSection.tsx). Imported by 1 file of the web app. Tested in `OrganizationSharingSection.test.tsx`.

Used in: `app/workspace/sharing/page.tsx`.

Shown on: `/workspace/sharing`.

Built from: `Empty`, `SectionCard`, `SharedArtifacts`, `SharedConnectors`, `SharedConversations`, `SharedProjects`; the hook `useOrganizationSharedOverview`.

No props.

### PersonalizationSection

File: [`PersonalizationSection.tsx`](../../../apps/web/features/settings/sections/PersonalizationSection.tsx). Imported by 1 file of the web app. Tested in `PersonalizationSection.test.tsx`.

Used in: `features/settings/components/WebSettingsModal.tsx`.

Shown on: 98 pages (66 account, 27 chat, 5 public).

Built from: `MemorySection`, `PaneTitle`, `SaveStatus`, `SelectRow`, `SettingsPreferenceRow`, `Switch`; the hooks `useBillingStore`, `useCurrentUser`.

No props.

### PrivacySection

File: [`PrivacySection.tsx`](../../../apps/web/features/settings/sections/PrivacySection.tsx). Imported by 2 files of the web app. Tested in `__tests__/PrivacySection.account-deletion.test.tsx`, `__tests__/PrivacySection.density.test.tsx`, `__tests__/PrivacySection.persistence.test.tsx`, `__tests__/PrivacySection.temporary-switch.test.tsx`, `__tests__/PrivacySection.training.test.tsx`.

Used in: `features/settings/components/EmbeddedAccountPage.tsx`, `features/settings/components/WebSettingsModal.tsx`.

Shown on: 98 pages (66 account, 27 chat, 5 public).

Built from: `BulkConversationControls`, `DataExportRow`, `ExpandableSection`, `HelpArticleLink`, `MarketingEmailConsentRow`, `NamedProviderConsentRows`, `PaneTitle`, `ProductAnalyticsConsentRow` and 7 more; the hooks `useBillingStore`, `usePreferenceOwner`, `usePreferenceView`, `useSettingsStore`.

No props.

### PublishedArtifactsSection

File: [`PublishedArtifactsSection.tsx`](../../../apps/web/features/settings/sections/PublishedArtifactsSection.tsx). Imported by 1 file of the web app. Tested in `PublishedArtifactsSection.authority.test.tsx`.

Used in: `features/settings/sections/SharedLinksSection.tsx`.

Shown on: 98 pages (66 account, 27 chat, 5 public).

Built from: `EmptyState`, `UnpublishConfirmation`; the hook `useSessionSnapshot`.

Described in: [pages-account-settings.md](../../../docs/architecture/web-frontend/pages-account-settings.md).

No props.

### ReferralsSection

File: [`ReferralsSection.tsx`](../../../apps/web/features/settings/sections/ReferralsSection.tsx). Imported by 1 file of the web app. Tested in `__tests__/ReferralsSection.test.tsx`.

Used in: `features/settings/components/WebSettingsModal.tsx`.

Shown on: 98 pages (66 account, 27 chat, 5 public).

Built from: `Button`, `PaneTitle`, `SettingsPageLink`, `Spinner`.

No props.

### ReflectSection

File: [`ReflectSection.tsx`](../../../apps/web/features/settings/sections/ReflectSection.tsx). Imported by 1 file of the web app. Tested in `ReflectSection.test.tsx`.

Used in: `features/settings/components/WebSettingsModal.tsx`.

Shown on: 98 pages (66 account, 27 chat, 5 public).

Built from: `AgiMark`, `Button`, `PaneTitle`, `SettingsPageLink`, `SettingsSectionLink`; the hook `useReflectRecap`.

| Prop | Type | Default |
| --- | --- | --- |
| `active` | `boolean` | `true` |

### SafetySection

File: [`SafetySection.tsx`](../../../apps/web/features/settings/sections/SafetySection.tsx). Imported by 1 file of the web app. Tested in `SafetySection.test.tsx`.

Used in: `features/settings/components/WebSettingsModal.tsx`.

Shown on: 98 pages (66 account, 27 chat, 5 public).

Built from: `PaneTitle`, `Switch`.

No props.

### SecuritySection

File: [`SecuritySection.tsx`](../../../apps/web/features/settings/sections/SecuritySection.tsx). Imported by 2 files of the web app. Tested in `SecuritySection.2fa.test.tsx`, `SecuritySection.admin-entry.test.tsx`, `SecuritySection.failed-save.test.tsx`, `SecuritySection.sessions.test.tsx`, `SecuritySection.step-up.test.tsx`.

Used in: `features/settings/components/EmbeddedAccountPage.tsx`, `features/settings/components/WebSettingsModal.tsx`.

Shown on: 98 pages (66 account, 27 chat, 5 public).

Built from: `AdvancedAccountSecurityPanel`, `AuditLogPanel`, `DeviceSignInToggle`, `HelpArticleLink`, `OpenTakeoverNotice`, `PaneTitle`, `PasskeysPanel`, `PasswordEditor` and 4 more; the hooks `useCurrentUser`, `useMfaStatus`, `useUpdateSettings`, `useUserSettings`; the package `react-hook-form`.

Described in: [pages-account-settings.md](../../../docs/architecture/web-frontend/pages-account-settings.md).

| Prop | Type | Default |
| --- | --- | --- |
| `passwordEditorActive` | `boolean` | `true` |
| `signInMethodsActive` | `boolean` | `true` |
| `twoFactorActive` | `boolean` | `true` |
| `deviceSignInActive` | `boolean` | `true` |

### SharedLinksSection

File: [`SharedLinksSection.tsx`](../../../apps/web/features/settings/sections/SharedLinksSection.tsx). Imported by 1 file of the web app. Tested in `SharedLinksSection.identity.test.tsx`.

Used in: `features/settings/components/WebSettingsModal.tsx`.

Shown on: 98 pages (66 account, 27 chat, 5 public).

Built from: `AlertDialog`, `AlertDialogAction`, `AlertDialogCancel`, `AlertDialogContent`, `AlertDialogDescription`, `AlertDialogFooter`, `AlertDialogHeader`, `AlertDialogTitle` and 5 more; the hook `useSessionSnapshot`.

Described in: [pages-account-settings.md](../../../docs/architecture/web-frontend/pages-account-settings.md).

No props.

### SlackSection

File: [`SlackSection.tsx`](../../../apps/web/features/settings/sections/SlackSection.tsx). Imported by 1 file of the web app. Tested in `SlackSection.lifetime.test.tsx`.

Used in: `features/settings/components/WebSettingsModal.tsx`.

Shown on: 98 pages (66 account, 27 chat, 5 public).

Built from: `SlackSettingsContent`; the hook `useSlackSettingsView`.

Described in: [pages-account-settings.md](../../../docs/architecture/web-frontend/pages-account-settings.md).

| Prop | Type | Default |
| --- | --- | --- |
| `active` | `boolean` | `true` |

### TeamSection

File: [`TeamSection.tsx`](../../../apps/web/features/settings/sections/TeamSection.tsx). Imported by 2 files of the web app. Tested in `TeamSection.membership-ownership.test.tsx`, `TeamSection.test.tsx`.

Used in: `app/workspace/people/page.tsx`, `features/settings/components/WebSettingsModal.tsx`.

Shown on: 98 pages (66 account, 27 chat, 5 public).

Built from: `AlertDialog`, `AlertDialogAction`, `AlertDialogCancel`, `AlertDialogContent`, `AlertDialogDescription`, `AlertDialogFooter`, `AlertDialogHeader`, `AlertDialogTitle` and 8 more; the hooks `useConfirmAction`, `useCreateOrganization`, `useCreateTeamInvitation`, `useLeaveOrganization`, `useOrganizationOverview`, `useRemoveTeamMember` and 11 more.

Described in: [pages-account-settings.md](../../../docs/architecture/web-frontend/pages-account-settings.md).

| Prop | Type | Default |
| --- | --- | --- |
| `active` | `boolean` | `true` |
| `showHeader` | `boolean` | `true` |
| `belowHeader` | `ReactNode` | `null` |

### TimeFocusSection

File: [`TimeFocusSection.tsx`](../../../apps/web/features/settings/sections/TimeFocusSection.tsx). Imported by 1 file of the web app. Tested in `TimeFocusSection.test.tsx`.

Used in: `features/settings/components/WebSettingsModal.tsx`.

Shown on: 98 pages (66 account, 27 chat, 5 public).

Built from: `Button`, `PaneTitle`, `SaveStatusLine`, `Switch`; the hook `useUnsavedChangesGuard`.

No props.

### UsageSection

File: [`UsageSection.tsx`](../../../apps/web/features/settings/sections/UsageSection.tsx). Imported by 1 file of the web app. Tested in `__tests__/UsageSection.history.test.tsx`, `__tests__/UsageSection.test.tsx`.

Used in: `features/settings/components/WebSettingsModal.tsx`.

Shown on: 98 pages (66 account, 27 chat, 5 public).

Built from: `CreditBalancesCard`, `HelpArticleLink`, `LimitResetsCard`, `LoadingNotice`, `MonthlyAllowancesCard`, `MonthlySpendLimitCard`, `PaneTitle`, `RetryNotice` and 5 more; the hooks `useManagedUsageSummary`, `useSettingsModal`, `useUsageResource`.

Described in: [pages-account-settings.md](../../../docs/architecture/web-frontend/pages-account-settings.md).

No props.

### VoiceSection

File: [`VoiceSection.tsx`](../../../apps/web/features/settings/sections/VoiceSection.tsx). Imported by 1 file of the web app. Tested in `VoiceSection.test.tsx`.

Used in: `features/settings/components/WebSettingsModal.tsx`.

Shown on: 98 pages (66 account, 27 chat, 5 public).

Built from: `HelpArticleLink`, `PaneTitle`, `SettingsPreferenceRow`, `Switch`, `VoiceSampleButton`; the hooks `useMicrophones`, `useSettingsStore`, `useVoiceInputStore`, `useVoiceSessionStore`.

No props.

### WorkspaceAuditSection

File: [`WorkspaceAuditSection.tsx`](../../../apps/web/features/settings/sections/WorkspaceAuditSection.tsx). Imported by 1 file of the web app. Tested in `WorkspaceAuditSection.test.tsx`.

Used in: `app/workspace/audit/page.tsx`.

Shown on: `/workspace/audit`.

Built from: `Outcome`, `TooltipProvider`, `TruncatedText`; the hooks `useTeamMembers`, `useTranslation`, `useWorkspaceAudit`.

No props.

### WorkspaceConsolePointer

Administration lives at `/workspace`, not here.

File: [`WorkspaceConsolePointer.tsx`](../../../apps/web/features/settings/sections/WorkspaceConsolePointer.tsx). Imported by 1 file of the web app. Tested in `WorkspaceConsolePointer.test.tsx`.

Used in: `features/settings/components/WebSettingsModal.tsx`.

Shown on: 98 pages (66 account, 27 chat, 5 public).

Built from: `SettingsPageLink`; the hook `useOrganizationOverview`.

No props.

### WorkspacePolicySection

File: [`WorkspacePolicySection.tsx`](../../../apps/web/features/settings/sections/WorkspacePolicySection.tsx). Imported by 1 file of the web app. Tested in `WorkspacePolicySection.test.tsx`.

Used in: `app/workspace/policy/page.tsx`.

Shown on: `/workspace/policy`.

Built from: `ChipInput`, `Row`, `Toggle`; the hooks `useConfirmAction`, `useMfaStatus`, `useUnsavedChangesGuard`, `useUpdateWorkspacePolicy`, `useWorkspacePolicy`, `useWorkspaceSpendLimit`.

No props.

## `apps/web/features/settings/sections/team`

### SSOPanel

File: [`SSOPanel.tsx`](../../../apps/web/features/settings/sections/team/SSOPanel.tsx). Imported by 2 files of the web app. Tested in `SSOPanel.test.tsx`, `SSOPanel.unavailable.test.tsx`.

Used in: `features/settings/sections/TeamSection.tsx`, `features/workspace-console/components/WorkspaceIdentityPanels.tsx`.

Shown on: 98 pages (66 account, 27 chat, 5 public).

Built from: `CopyRow`; the hook `useConfirmAction`.

| Prop | Type | Default |
| --- | --- | --- |
| `organizationId` | `string` | required |
| `isOwner` | `boolean` | required |
| `released` | `boolean` | `enterpriseSsoReleased()` |

## `apps/web/features/sites/components`

### SiteCard

File: [`SiteCard.tsx`](../../../apps/web/features/sites/components/SiteCard.tsx). Imported by 1 file of the web app. Tested in `__tests__/SitesPage.updates.test.tsx`.

Used in: `features/sites/components/SitesPage.tsx`.

Shown on: `/chat/sites`.

Built from: `Button`, `DropdownMenu`, `DropdownMenuContent`, `DropdownMenuItem`, `DropdownMenuSeparator`, `DropdownMenuTrigger`, `SiteThumbnail`, `SiteVisibilityBadge`.

| Prop | Type | Default |
| --- | --- | --- |
| `site` | `PublishedSite` | required |
| `onCopyLink` | `(site: PublishedSite) => void` | required |
| `onRename` | `(site: PublishedSite) => void` | required |
| `onSharing` | `(site: PublishedSite) => void` | required |
| `onUnpublish` | `(site: PublishedSite) => void` | required |

### SiteVisibilityBadge

File: [`SiteCard.tsx`](../../../apps/web/features/sites/components/SiteCard.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/sites/components/SiteDetail.tsx`.

Shown on: `/chat/sites`, `/chat/sites/[token]`.

| Prop | Type | Default |
| --- | --- | --- |
| `site` | `Pick<PublishedSite, 'visibility'>` | required |

### SiteDataTab

File: [`SiteDataTab.tsx`](../../../apps/web/features/sites/components/SiteDataTab.tsx). Imported by 1 file of the web app. Tested in `__tests__/SiteDataTab.lifetime.test.tsx`.

Used in: `features/sites/components/SiteDetail.tsx`.

Shown on: `/chat/sites/[token]`.

Built from: `DataSession`; the hook `usePublishedSitesStore`.

| Prop | Type | Default |
| --- | --- | --- |
| `site` | `PublishedSite` | required |

### SiteDetail

File: [`SiteDetail.tsx`](../../../apps/web/features/sites/components/SiteDetail.tsx). Imported by 1 file of the web app. Tested in `__tests__/SiteDetail.test.tsx`.

Used in: `app/chat/sites/[token]/page.tsx`.

Shown on: `/chat/sites/[token]`.

Built from: `SiteDetailView`; the hook `usePublishedSitesStore`.

| Prop | Type | Default |
| --- | --- | --- |
| `token` | `string` | required |

### RenameSiteDialog

File: [`SiteDialogs.tsx`](../../../apps/web/features/sites/components/SiteDialogs.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/sites/components/SitesPage.tsx`.

Shown on: `/chat/sites`.

Built from: `Button`, `Dialog`, `DialogContent`, `DialogDescription`, `DialogFooter`, `DialogHeader`, `DialogTitle`, `Input` and 1 more; the hook `usePublishedSitesStore`.

| Prop | Type | Default |
| --- | --- | --- |
| `site` | `PublishedSite \| null` | required |
| `onOpenChange` | `(open: boolean) => void` | required |
| `onRename` | `(site: PublishedSite, title: string) => Promise<void>` | required |

### SiteSharingDialog

File: [`SiteDialogs.tsx`](../../../apps/web/features/sites/components/SiteDialogs.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/sites/components/SitesPage.tsx`.

Shown on: `/chat/sites`.

Built from: `Button`, `Dialog`, `DialogContent`, `DialogDescription`, `DialogFooter`, `DialogHeader`, `DialogTitle`, `SiteSharingOptions`; the hook `usePublishedSitesStore`.

| Prop | Type | Default |
| --- | --- | --- |
| `site` | `PublishedSite \| null` | required |
| `workspace` | `{ memberCount: number } \| null` | required |
| `onOpenChange` | `(open: boolean) => void` | required |
| `onChange` | `(site: PublishedSite, visibility: SiteVisibility) => Promise<void>` | required |

### SiteSettingsTab

File: [`SiteSettingsTab.tsx`](../../../apps/web/features/sites/components/SiteSettingsTab.tsx). Imported by 1 file of the web app. Tested in `__tests__/SiteSettingsTab.lifetime.test.tsx`, `__tests__/SiteSettingsTab.restore.test.tsx`.

Used in: `features/sites/components/SiteDetail.tsx`.

Shown on: `/chat/sites/[token]`.

Built from: `Button`, `Input`, `Label`, `NameSetting`, `SettingsSection`, `SharingSetting`, `VersionsSetting`.

| Prop | Type | Default |
| --- | --- | --- |
| `site` | `PublishedSite` | required |
| `workspace` | `{ memberCount: number } \| null` | required |
| `onCopyLink` | `(site: PublishedSite) => void` | required |
| `onRename` | `(site: PublishedSite, title: string) => Promise<void>` | required |
| `onSetVisibility` | `(site: PublishedSite, visibility: SiteVisibility) => Promise<void>` | required |
| `onUnpublish` | `(site: PublishedSite) => void` | required |
| `onRestored` | `() => void` | required |

### SiteSharingOptions

File: [`SiteSharingOptions.tsx`](../../../apps/web/features/sites/components/SiteSharingOptions.tsx). Imported by 2 files of the web app. Tested in `__tests__/SiteSharingOptions.test.tsx`.

Used in: `features/sites/components/SiteDialogs.tsx`, `features/sites/components/SiteSettingsTab.tsx`.

Shown on: `/chat/sites`, `/chat/sites/[token]`.

Built from: `Label`, `RadioGroup`, `RadioGroupItem`.

| Prop | Type | Default |
| --- | --- | --- |
| `idPrefix` | `string` | required |
| `value` | `SiteVisibility` | required |
| `workspace` | `{ memberCount: number } \| null` | required |
| `disabled` | `boolean` |  |
| `onChange` | `(next: SiteVisibility) => void` | required |

### SiteThumbnail

A picture of a published site, never a working copy of it: the frame takes no focus or pointer input and answers every AI or storage call with a refusal, so rendering a list of sites costs nothing and changes nothing.

File: [`SiteThumbnail.tsx`](../../../apps/web/features/sites/components/SiteThumbnail.tsx). Imported by 2 files of the web app. No test imports it.

Used in: `features/sites/components/SiteCard.tsx`, `features/sites/components/SiteDetail.tsx`.

Shown on: `/chat/sites`, `/chat/sites/[token]`.

Built from: `ThumbnailBody`, `ThumbnailPlaceholder`; the hook `useNearViewport`.

| Prop | Type | Default |
| --- | --- | --- |
| `site` | `ThumbnailSite` | required |
| `className` | `string` |  |

### SiteViewersEditor

File: [`SiteViewersEditor.tsx`](../../../apps/web/features/sites/components/SiteViewersEditor.tsx). Imported by 2 files of the web app. Tested in `SiteViewersEditor.lifetime.test.tsx`, `SiteViewersEditor.test.tsx`.

Used in: `features/chat/components/artifacts/ArtifactPreview.tsx`, `features/sites/components/SiteSettingsTab.tsx`.

Shown on: 27 pages (25 chat, 2 public).

Built from: `SiteViewersSession`; the hook `usePublishedSitesStore`.

| Prop | Type | Default |
| --- | --- | --- |
| `token` | `string` | required |

### SitesEmptyState

File: [`SitesPage.tsx`](../../../apps/web/features/sites/components/SitesPage.tsx). Imported by no other file. No test imports it.

Built from: `Button`, `EmptyState`.

No props.

### SitesPage

File: [`SitesPage.tsx`](../../../apps/web/features/sites/components/SitesPage.tsx). Imported by 1 file of the web app. Tested in `__tests__/SitesPage.test.tsx`, `__tests__/SitesPage.updates.test.tsx`.

Used in: `app/chat/sites/page.tsx`.

Shown on: `/chat/sites`.

Built from: `SitesPageView`; the hook `usePublishedSitesStore`.

No props.

## `apps/web/features/skill-recorder/components`

### SkillRecorder

File: [`SkillRecorder.tsx`](../../../apps/web/features/skill-recorder/components/SkillRecorder.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/chat/components/Composer/ComposerPlusMenu.tsx`.

Shown on: 27 pages (2 account, 25 chat).

Built from: `CaptureBar`, `ConsentDialog`, `ReviewDialog`, `SummaryDialog`; the hooks `useConfirmAction`, `useRecorderState`.

Described in: [pages-account-work.md](../../../docs/architecture/web-frontend/pages-account-work.md).

| Prop | Type | Default |
| --- | --- | --- |
| `id` | `string` | required |
| `onDraftSkill` | `(files: File[]) => Promise<readonly File[]>` | required |
| `draftBlockedReason` | `string \| null` | required |

## `apps/web/features/skills/components`

### SkillEditorDialog

File: [`SkillEditorDialog.tsx`](../../../apps/web/features/skills/components/SkillEditorDialog.tsx). Imported by 1 file of the web app. Tested in `SkillEditorDialog.test.tsx`.

Used in: `features/settings/components/WebSettingsModal.tsx`.

Shown on: 98 pages (66 account, 27 chat, 5 public).

Built from: `Button`, `Dialog`, `DialogContent`, `DialogDescription`, `DialogFooter`, `DialogHeader`, `DialogTitle`, `FieldError` and 4 more; the hooks `useConfirmAction`, `useUnsavedChangesGuard`.

Described in: [pages-account-work.md](../../../docs/architecture/web-frontend/pages-account-work.md).

| Prop | Type | Default |
| --- | --- | --- |
| `open` | `boolean` | required |
| `onOpenChange` | `(open: boolean) => void` | required |
| `mode` | `'create' \| 'edit'` | required |
| `initialSkill` | `SkillEditorInitialSkill \| null` | `null` |
| `bodyLoading` | `boolean` | `false` |
| `bodyError` | `string \| null` | `null` |
| `submitting` | `boolean` | `false` |
| `submitError` | `string \| null` | `null` |
| `onSubmit` | `(draft: SkillDraft) => Promise<void> \| void` | required |
| `workspaceShare` | `SkillWorkspaceShare \| null` | `null` |

## `apps/web/features/slack/components`

### SlackChannelPolicies

File: [`SlackChannelPolicies.tsx`](../../../apps/web/features/slack/components/SlackChannelPolicies.tsx). Imported by 1 file of the web app. Tested in `SlackChannelPolicies.lifetime.test.tsx`, `SlackChannelPolicies.test.tsx`.

Used in: `features/settings/sections/SlackSection.tsx`.

Shown on: 98 pages (66 account, 27 chat, 5 public).

Built from: `ChannelPoliciesEditor`.

| Prop | Type | Default |
| --- | --- | --- |
| `view` | `SlackSettingsView` | required |
| `installationId` | `string` | required |
| `teamName` | `string` | required |
| `expectedTeamId` | `string` | required |

## `apps/web/features/study/components`

### StudyModeIndicator

File: [`StudyModeIndicator.tsx`](../../../apps/web/features/study/components/StudyModeIndicator.tsx). Imported by 1 file of the web app. Tested in `StudyModeIndicator.test.tsx`.

Used in: `features/chat/pages/WebChatPage.tsx`.

Shown on: 25 chat pages, such as `/chat`, `/chat/[sessionId]`.

| Prop | Type | Default |
| --- | --- | --- |
| `session` | `StudySession \| null` | required |
| `endedHere` | `boolean` | required |
| `pending` | `boolean` | required |
| `error` | `string \| null` | required |
| `leave` | `() => Promise<void>` | required |
| `resume` | `() => Promise<void>` | required |

### StudyPage

File: [`StudyPage.tsx`](../../../apps/web/features/study/components/StudyPage.tsx). Imported by 1 file of the web app. Tested in `StudyPage.material.test.tsx`, `StudyPage.test.tsx`.

Used in: `app/chat/study/page.tsx`.

Shown on: `/chat/study`.

Built from: `EmptyState`, `PageFrame`, `PageHeader`, `Spinner`; the hooks `useChatProjectStore`, `useConfirmAction`, `useConversations`; the package `next/navigation`.

| Prop | Type | Default |
| --- | --- | --- |
| `api` | `StudyApi` | `studyApi` |
| `createConversation` | `(title: string, options?: { projectId: string }) => Promise<string>` | `createConversationForStudy` |

## `apps/web/features/support-desk/components`

### ConversationPreview

A conversation read beside its list, without a case and without taking it over.

File: [`ConversationPreview.tsx`](../../../apps/web/features/support-desk/components/ConversationPreview.tsx). Imported by 2 files of the web app. Tested in `apps/web/features/support-desk/__tests__/DeskLoadError.test.tsx`.

Used in: `features/support-desk/components/DeskConversations.tsx`, `features/support-desk/components/DeskReview.tsx`.

Shown on: `/admin/support`.

Built from: `DeskLoadError`, `DeskThread`, `Spinner`; the package `@tanstack/react-query`.

| Prop | Type | Default |
| --- | --- | --- |
| `conversationId` | `string` | required |
| `onClose` | `() => void` | required |

### DeskCaseActions

Actions beyond the conversation: the customer's account page for every desk role; escalating to engineering and restoring access for the CEO, whose routes are the CEO's alone.

File: [`DeskCaseActions.tsx`](../../../apps/web/features/support-desk/components/DeskCaseActions.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/support-desk/components/DeskCasePanel.tsx`.

Shown on: `/admin/support`.

Built from: `Spinner`; the hooks `useConfirmAction`, `useStepUp`.

| Prop | Type | Default |
| --- | --- | --- |
| `detail` | `SupportDeskCaseDetail` | required |
| `viewer` | `DeskViewer` | required |

### DeskCasePanel

The case's context: customer, the assistant's investigation, refunds, notes and history.

File: [`DeskCasePanel.tsx`](../../../apps/web/features/support-desk/components/DeskCasePanel.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/support-desk/components/DeskCaseView.tsx`.

Shown on: `/admin/support`.

Built from: `DeskCaseActions`, `Fact`, `ListBlock`, `ReportSection`, `TagEditor`.

| Prop | Type | Default |
| --- | --- | --- |
| `detail` | `SupportDeskCaseDetail` | required |
| `viewer` | `DeskViewer` | required |
| `busy` | `boolean` | required |
| `onTags` | `(tags: string[]) => void` | required |
| `onOpenCase` | `(ticketId: string) => void` | required |

### DeskCaseRow

One inbox row: who, what, where it stands, and how long support has to answer.

File: [`DeskCaseRow.tsx`](../../../apps/web/features/support-desk/components/DeskCaseRow.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/support-desk/components/DeskInbox.tsx`.

Shown on: `/admin/support`.

| Prop | Type | Default |
| --- | --- | --- |
| `row` | `SupportDeskCaseRow` | required |
| `now` | `number` | required |
| `selected` | `boolean` | required |
| `onOpen` | `() => void` | required |

### DeskCaseView

File: [`DeskCaseView.tsx`](../../../apps/web/features/support-desk/components/DeskCaseView.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/support-desk/components/SupportDesk.tsx`.

Shown on: `/admin/support`.

Built from: `LoadedCase`, `Spinner`; the hook `useDeskCase`.

| Prop | Type | Default |
| --- | --- | --- |
| `ticketId` | `string` | required |
| `viewer` | `DeskViewer` | required |
| `onClose` | `() => void` | required |
| `onOpenCase` | `(ticketId: string) => void` | required |

### DeskComposer

Two composers, never one with a switch on the same text: a public reply goes into the customer's conversation, a note stays on the case.

File: [`DeskComposer.tsx`](../../../apps/web/features/support-desk/components/DeskComposer.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/support-desk/components/DeskCaseView.tsx`.

Shown on: `/admin/support`.

Built from: `NoteBox`, `ReplyBox`; the hook `useTablistKeyboard`.

| Prop | Type | Default |
| --- | --- | --- |
| `detail` | `SupportDeskCaseDetail` | required |

### DeskConversations

Every support conversation, open or finished, whoever answered it.

File: [`DeskConversations.tsx`](../../../apps/web/features/support-desk/components/DeskConversations.tsx). Imported by 1 file of the web app. Tested in `apps/web/features/support-desk/__tests__/DeskConversations.test.tsx`, `apps/web/features/support-desk/__tests__/DeskLoadError.test.tsx`.

Used in: `features/support-desk/components/SupportDesk.tsx`.

Shown on: `/admin/support`.

Built from: `ConversationEntry`, `ConversationPreview`, `DeskLoadError`, `Spinner`; the hook `useNow`; the package `@tanstack/react-query`.

| Prop | Type | Default |
| --- | --- | --- |
| `onOpenCase` | `(ticketId: string) => void` | required |

### DeskInbox

File: [`DeskInbox.tsx`](../../../apps/web/features/support-desk/components/DeskInbox.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/support-desk/components/SupportDesk.tsx`.

Shown on: `/admin/support`.

Built from: `DeskCaseRow`, `DeskLoadError`, `FilterSelect`, `Spinner`; the hook `useNow`; the package `next/navigation`.

| Prop | Type | Default |
| --- | --- | --- |
| `query` | `Partial<SupportDeskInboxQuery>` | required |
| `counts` | `Readonly<Record<SupportDeskView, number>> \| null` | required |
| `inbox` | `DeskInboxQuery` | required |
| `openCaseId` | `string \| null` | required |
| `onSelectView` | `(view: SupportDeskView) => void` | required |
| `onFilter` | `(changes: Record<string, string \| null>) => void` | required |
| `onOpenCase` | `(ticketId: string) => void` | required |
| `onPane` | `(pane: DeskPane) => void` | required |
| `refundReviewHref` | `string \| null` | required |

### DeskLiveConversations

Conversations the assistant is answering now.

File: [`DeskLiveConversations.tsx`](../../../apps/web/features/support-desk/components/DeskLiveConversations.tsx). Imported by 1 file of the web app. Tested in `apps/web/features/support-desk/__tests__/DeskLoadError.test.tsx`.

Used in: `features/support-desk/components/SupportDesk.tsx`.

Shown on: `/admin/support`.

Built from: `DeskLoadError`, `Spinner`; the hook `useNow`; the package `@tanstack/react-query`.

| Prop | Type | Default |
| --- | --- | --- |
| `onOpenCase` | `(ticketId: string) => void` | required |

### DeskLoadError

A part of the desk that could not be read, with the way to read it again.

File: [`DeskLoadError.tsx`](../../../apps/web/features/support-desk/components/DeskLoadError.tsx). Imported by 6 files of the web app. No test imports it.

Used in: `features/support-desk/components/ConversationPreview.tsx`, `features/support-desk/components/DeskConversations.tsx`, `features/support-desk/components/DeskInbox.tsx`, `features/support-desk/components/DeskLiveConversations.tsx` and 2 more.

Shown on: `/admin/support`.

| Prop | Type | Default |
| --- | --- | --- |
| `message` | `string` | required |
| `onRetry` | `() => void` | required |

### DeskMetrics

Operational metrics, each counted from stored rows by the metrics route for the chosen window; nothing here is estimated or typed in.

File: [`DeskMetrics.tsx`](../../../apps/web/features/support-desk/components/DeskMetrics.tsx). Imported by 1 file of the web app. Tested in `apps/web/features/support-desk/__tests__/DeskLoadError.test.tsx`, `apps/web/features/support-desk/__tests__/DeskMetrics.test.tsx`.

Used in: `features/support-desk/components/SupportDesk.tsx`.

Shown on: `/admin/support`.

Built from: `DeskLoadError`, `Row`, `Spinner`; the package `@tanstack/react-query`.

No props.

### DeskReview

Conversations the assistant did not handle well: abstentions, unhelpful answers, hand-overs because it was unable, knowledge conflicts and failed account checks.

File: [`DeskReview.tsx`](../../../apps/web/features/support-desk/components/DeskReview.tsx). Imported by 1 file of the web app. Tested in `apps/web/features/support-desk/__tests__/DeskLoadError.test.tsx`, `apps/web/features/support-desk/__tests__/DeskReview.test.tsx`.

Used in: `features/support-desk/components/SupportDesk.tsx`.

Shown on: `/admin/support`.

Built from: `ConversationPreview`, `DeskLoadError`, `ReviewEntry`, `Spinner`; the package `@tanstack/react-query`.

| Prop | Type | Default |
| --- | --- | --- |
| `onOpenCase` | `(ticketId: string) => void` | required |

### DeskThread

The conversation as the customer sees it, in seq order: customer, assistant, specialist and status lines.

File: [`DeskThread.tsx`](../../../apps/web/features/support-desk/components/DeskThread.tsx). Imported by 2 files of the web app. No test imports it.

Used in: `features/support-desk/components/ConversationPreview.tsx`, `features/support-desk/components/DeskCaseView.tsx`.

Shown on: `/admin/support`.

Built from: `ThreadItem`.

| Prop | Type | Default |
| --- | --- | --- |
| `messages` | `readonly SupportStaffMessageView[]` | required |
| `viewerId` | `string \| null` | required |
| `visitor` | `boolean` | required |

### DeskViewNav

The views, each with the count the server gave from the same predicate as its list.

File: [`DeskViewNav.tsx`](../../../apps/web/features/support-desk/components/DeskViewNav.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/support-desk/components/SupportDesk.tsx`.

Shown on: `/admin/support`.

| Prop | Type | Default |
| --- | --- | --- |
| `active` | `SupportDeskView \| null` | required |
| `counts` | `Readonly<Record<SupportDeskView, number>> \| null` | required |
| `onSelect` | `(view: SupportDeskView) => void` | required |
| `activePane` | `DeskPane \| null` | required |
| `onPane` | `(pane: DeskPane) => void` | required |
| `refundReviewHref` | `string \| null` | required |

### RefundReviewDesk

Refunds a support case is waiting on.

File: [`RefundReviewDesk.tsx`](../../../apps/web/features/support-desk/components/RefundReviewDesk.tsx). The default export. Imported by 1 file of the web app. No test imports it.

Used in: `app/admin/support/refunds/page.tsx`.

Shown on: `/admin/support/refunds`.

Built from: `PageTitle`, `ReviewCard`, `Spinner`; the package `@tanstack/react-query`.

| Prop | Type | Default |
| --- | --- | --- |
| `canDecide` | `boolean` | required |

### SupportDesk

The support desk: views on the left, the inbox in the middle, the open case on the right.

File: [`SupportDesk.tsx`](../../../apps/web/features/support-desk/components/SupportDesk.tsx). The default export. Imported by 1 file of the web app. Tested in `apps/web/features/support-desk/__tests__/SupportDesk.test.tsx`.

Used in: `app/admin/support/page.tsx`.

Shown on: `/admin/support`.

Built from: `BackToCases`, `DeskCaseView`, `DeskConversations`, `DeskInbox`, `DeskLiveConversations`, `DeskMetrics`, `DeskReview`, `DeskViewNav` and 1 more; the hook `useDeskInbox`; the package `next/navigation`.

| Prop | Type | Default |
| --- | --- | --- |
| `viewer` | `DeskViewerProps` | required |

## `apps/web/features/support/components`

### HelpArticleLink

File: [`HelpArticleLink.tsx`](../../../apps/web/features/support/components/HelpArticleLink.tsx). Imported by 13 files of the web app. Tested in `apps/web/shared/components/layout/__tests__/EmbeddedAccountView.test.tsx`.

Used in: `features/settings/components/ImportMemoryDialog.tsx`, `features/settings/sections/AccountSection.tsx`, `features/settings/sections/BillingSection.tsx`, `features/settings/sections/GeneralSection.tsx` and 9 more.

Shown on: 98 pages (66 account, 27 chat, 5 public).

Built from: `PageAnchor`.

| Prop | Type | Default |
| --- | --- | --- |
| `docId` | `string` | required |
| `label` | `string` | required |

### HelpSearch

File: [`HelpSearch.tsx`](../../../apps/web/features/support/components/HelpSearch.tsx). Imported by 2 files of the web app. Tested in `apps/web/app/help/__tests__/HelpFromPhoneNoPurchase.test.tsx`, `apps/web/app/help/__tests__/HelpIndexFromPhone.test.tsx`, `apps/web/features/support/__tests__/HelpSearch.test.tsx`.

Used in: `app/help/page.tsx`, `features/docs/components/DocsNavigation.tsx`.

Shown on: 5 public pages, such as `/docs`, `/docs/[...slug]`.

Built from: `MessageSupportLink`, `SearchDesk`, `Spinner`; the hooks `useEmbeddedPage`, `useHelpSearch`; the package `react-markdown`.

Described in: [pages-public-reading.md](../../../docs/architecture/web-frontend/pages-public-reading.md).

| Prop | Type | Default |
| --- | --- | --- |
| `initialQuery` | `string` | `''` |

### MessageSupportButton

The site button form of Message support, for public page button rows.

File: [`MessageSupportButton.tsx`](../../../apps/web/features/support/components/MessageSupportButton.tsx). Imported by 2 files of the web app. No test imports it.

Used in: `app/help/page.tsx`, `app/support/page.tsx`.

Shown on: `/help`, `/support`.

Built from: `MessageSupportLink`.

| Prop | Type | Default |
| --- | --- | --- |
| `variant` | `'primary' \| 'secondary'` | `'primary'` |

### MessageSupportLink

An inline "Message support" control for page copy.

File: [`MessageSupportLink.tsx`](../../../apps/web/features/support/components/MessageSupportLink.tsx). Imported by 7 files of the web app. No test imports it.

Used in: `app/billing/UpgradeWelcome.tsx`, `app/contact/page.tsx`, `app/help/page.tsx`, `features/docs/components/ArticleSupportCards.tsx` and 3 more.

Shown on: 8 pages (1 account, 7 public).

Built from: `PageAnchor`; the hook `useEmbeddedPage`.

| Prop | Type | Default |
| --- | --- | --- |
| `children` | `ReactNode` | `'Message support'` |
| `className` | `string` |  |
| `variant` | `'primary' \| 'secondary'` |  |
| `omitWhenEmbedded` | `boolean` | `false` |

### MessengerActionCard

An action or refund the assistant prepared.

File: [`MessengerActionCard.tsx`](../../../apps/web/features/support/components/MessengerActionCard.tsx). Imported by 1 file of the web app. Tested in `apps/web/features/support/__tests__/MessengerActionCard.test.tsx`.

Used in: `features/support/components/MessengerMessage.tsx`.

Shown on: every page.

Built from: `Facts`, `Outcome`, `Spinner`; the hook `useConfirmAction`.

| Prop | Type | Default |
| --- | --- | --- |
| `action` | `SupportOfferedAction` | required |
| `conversationId` | `string \| null` | required |
| `signedIn` | `boolean` | required |
| `withStepUp` | `SupportStepUpRunner \| null` | required |
| `onAskAgain` | `(title: string) => void` | required |

### MessengerClaimable

Conversations this browser started while signed out.

File: [`MessengerClaimable.tsx`](../../../apps/web/features/support/components/MessengerClaimable.tsx). Imported by 1 file of the web app. Tested in `apps/web/features/support/__tests__/MessengerClaimable.test.tsx`.

Used in: `features/support/components/MessengerHome.tsx`.

Shown on: every page.

Built from: the hook `useClaimableConversations`.

| Prop | Type | Default |
| --- | --- | --- |
| `onClaimed` | `(conversationId: string) => void` | required |

### MessengerComposer

File: [`MessengerComposer.tsx`](../../../apps/web/features/support/components/MessengerComposer.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/support/components/MessengerConversation.tsx`.

Shown on: every page.

| Prop | Type | Default |
| --- | --- | --- |
| `onSend` | `(body: string) => void` | required |
| `placeholder` | `string` | required |
| `toolbar` | `ReactNode` | required |
| `draftKey` | `string` | required |

### MessengerConversation

File: [`MessengerConversation.tsx`](../../../apps/web/features/support/components/MessengerConversation.tsx). Imported by 1 file of the web app. Tested in `apps/web/features/support/__tests__/MessengerConversation.test.tsx`.

Used in: `features/support/components/SupportMessenger.tsx`.

Shown on: every page.

Built from: `MessengerComposer`, `MessengerHumanRequest`, `MessengerMessage`, `MessengerMissing`, `MessengerResolution`, `Spinner`.

| Prop | Type | Default |
| --- | --- | --- |
| `linkMode` | `boolean` | `false` |
| `thread` | `SupportThread` | required |
| `conversationId` | `string \| null` | `null` |
| `signedIn` | `boolean \| null` | required |
| `withStepUp` | `SupportStepUpRunner \| null` | required |
| `startWithRequest` | `boolean` | `false` |
| `initialCategory` | `SupportCaseCategory \| null` | `null` |
| `pendingFirstMessage` | `string \| null` | required |
| `onFirstMessageTaken` | `() => void` | required |

### ConversationRows

File: [`MessengerHome.tsx`](../../../apps/web/features/support/components/MessengerHome.tsx). Imported by no other file. No test imports it.

| Prop | Type | Default |
| --- | --- | --- |
| `conversations` | `readonly SupportConversationSummary[]` | required |
| `onOpen` | `(conversationId: string) => void` | required |

### MessengerConversationList

File: [`MessengerHome.tsx`](../../../apps/web/features/support/components/MessengerHome.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/support/components/SupportMessenger.tsx`.

Shown on: every page.

Built from: `ConversationsCard`.

| Prop | Type | Default |
| --- | --- | --- |
| `list` | `SupportConversationList` | required |
| `onOpen` | `(conversationId: string) => void` | required |
| `onStart` | `() => void` | required |

### MessengerHome

File: [`MessengerHome.tsx`](../../../apps/web/features/support/components/MessengerHome.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/support/components/SupportMessenger.tsx`.

Shown on: every page.

Built from: `ConversationsCard`, `MessengerClaimable`, `SearchResults`.

| Prop | Type | Default |
| --- | --- | --- |
| `signedIn` | `boolean \| null` | required |
| `list` | `SupportConversationList` | required |
| `query` | `string` | required |
| `onQueryChange` | `(query: string) => void` | required |
| `openArticlesInNewTab` | `boolean` | required |
| `onStart` | `( firstMessage: string \| null, requestPerson?: boolean, category?: SupportCaseCategory \| null) => void` | required |
| `onOpenConversation` | `(conversationId: string) => void` | required |
| `onSeeAll` | `() => void` | required |

### MessengerHumanRequest

File: [`MessengerHumanRequest.tsx`](../../../apps/web/features/support/components/MessengerHumanRequest.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/support/components/MessengerConversation.tsx`.

Shown on: every page.

Built from: `Spinner`.

| Prop | Type | Default |
| --- | --- | --- |
| `initialCategory` | `SupportCaseCategory \| null` | `null` |
| `signedIn` | `boolean \| null` | required |
| `reason` | `SupportEscalateRequest['reason']` | required |
| `onSubmit` | `( request: SupportEscalateRequest) => Promise<SupportResult<{ commitment: SupportResponseCommitment \| null; al...` | required |
| `onCancel` | `() => void` | required |
| `onOpened` | `() => void` | required |

### MessengerMessage

File: [`MessengerMessage.tsx`](../../../apps/web/features/support/components/MessengerMessage.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/support/components/MessengerConversation.tsx`.

Shown on: every page.

Built from: `AssistantTurn`, `EventLine`.

| Prop | Type | Default |
| --- | --- | --- |
| `message` | `SupportMessageView` | required |
| `handlers` | `MessageHandlers` | required |

### MessengerMissing

In place of a conversation the server does not give to whoever asks, with a way on.

File: [`MessengerMissing.tsx`](../../../apps/web/features/support/components/MessengerMissing.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/support/components/MessengerConversation.tsx`.

Shown on: every page.

Built from: `HomeButton`, `MissingConversation`, `SignInLink`.

| Prop | Type | Default |
| --- | --- | --- |
| `conversationId` | `string \| null` | required |
| `signedIn` | `boolean \| null` | required |
| `linkMode` | `boolean` | required |
| `onAdded` | `() => void` | required |

### MessengerSessionEnded

In place of the list or a conversation of an account whose session has just ended on this page.

File: [`MessengerMissing.tsx`](../../../apps/web/features/support/components/MessengerMissing.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/support/components/SupportMessenger.tsx`.

Shown on: every page.

Built from: `HomeButton`, `SignInLink`; the hook `useTranslation`.

| Prop | Type | Default |
| --- | --- | --- |
| `how` | `MessengerSessionEnd` | required |
| `view` | `MessengerView` | required |

### MessengerResolution

"Did this resolve it?" and, once it did, a five-point rating.

File: [`MessengerResolution.tsx`](../../../apps/web/features/support/components/MessengerResolution.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/support/components/MessengerConversation.tsx`.

Shown on: every page.

| Prop | Type | Default |
| --- | --- | --- |
| `promptKey` | `string` | required |
| `question` | `string` | required |
| `closeOnYes` | `boolean` | required |
| `askRating` | `boolean` | required |
| `onFeedback` | `(request: SupportFeedbackRequest) => Promise<SupportResult<unknown>>` | required |
| `onClose` | `(outcome: 'resolved') => Promise<SupportResult<unknown>>` | required |
| `onNeedPerson` | `(() => void) \| null` | required |
| `onStillWrong` | `() => void` | required |

### MessengerSession

Keeps the customer signed in while the messenger is open.

File: [`MessengerSession.tsx`](../../../apps/web/features/support/components/MessengerSession.tsx). Imported by 1 file of the web app. Tested in `apps/web/features/support/__tests__/MessengerSession.test.tsx`.

Used in: `features/support/components/SupportMessenger.tsx`.

Shown on: every page.

Built from: `BrowserIdentityProvider`.

| Prop | Type | Default |
| --- | --- | --- |
| `nonce` | `string` | required |
| `children` | `ReactNode` | required |

### ReportedProblems

Settings, Help: what the person reported and where each stands.

File: [`ReportedProblems.tsx`](../../../apps/web/features/support/components/ReportedProblems.tsx). Imported by 1 file of the web app. Tested in `apps/web/features/support/__tests__/ReportedProblems.test.tsx`.

Used in: `features/support/components/SupportConversationsPanel.tsx`.

Shown on: 98 pages (66 account, 27 chat, 5 public).

Built from: `ReportedProblemRow`.

No props.

### SupportConversationsPanel

Settings, Help: the customer's support conversations and a way to start one, then the problems they reported.

File: [`SupportConversationsPanel.tsx`](../../../apps/web/features/support/components/SupportConversationsPanel.tsx). Imported by 1 file of the web app. Tested in `apps/web/features/support/__tests__/SupportConversationsPanel.test.tsx`.

Used in: `features/settings/sections/HelpSection.tsx`.

Shown on: 98 pages (66 account, 27 chat, 5 public).

Built from: `ReportedProblems`, `SupportConversations`; the hook `useMessengerAccountEpoch`.

No props.

### SupportLauncher

File: [`SupportLauncher.tsx`](../../../apps/web/features/support/components/SupportLauncher.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/support/components/SupportWidgetMount.tsx`.

Shown on: every page.

| Prop | Type | Default |
| --- | --- | --- |
| `open` | `boolean` | required |
| `panelId` | `string` | required |
| `onToggle` | `() => void` | required |

### SupportMessenger

File: [`SupportMessenger.tsx`](../../../apps/web/features/support/components/SupportMessenger.tsx). Imported by 1 file of the web app. No test imports it.

Used in: `features/support/components/SupportWidgetMount.tsx`.

Shown on: every page.

Built from: `AgiMark`, `MessengerConversation`, `MessengerConversationList`, `MessengerHome`, `MessengerSession`, `MessengerSessionEnded`; the hooks `useDialogKeyboard`, `useMessengerAccountEpoch`, `useStepUp`, `useSupportConversations`, `useSupportThread`.

| Prop | Type | Default |
| --- | --- | --- |
| `panelId` | `string` | required |
| `view` | `MessengerView` | required |
| `requestCategory` | `SupportCaseCategory \| null` | required |
| `sessionEnd` | `MessengerSessionEnd \| null` | required |
| `narrow` | `boolean` | required |
| `coarsePointer` | `boolean` | required |
| `signedIn` | `boolean \| null` | required |
| `onSignInDoubted` | `() => void` | required |
| `surface` | `'app' \| 'marketing'` | required |
| `accessToken` | `string \| null` | required |
| `linkMode` | `boolean` | required |
| `openArticlesInNewTab` | `boolean` | required |
| `nonce` | `string` | required |
| `onClose` | `() => void` | required |

### SupportWidgetEntry

Mounts the launcher on the support routes, and the messenger anywhere once something opens it (the account menu's Get help, or the way back from signing in).

File: [`SupportWidgetEntry.tsx`](../../../apps/web/features/support/components/SupportWidgetEntry.tsx). Imported by 1 file of the web app. Tested in `apps/web/features/support/__tests__/MessengerSession.test.tsx`.

Used in: `app/layout.tsx`.

Shown on: every page.

Built from: `SupportWidgetMount`; the hooks `useEmbeddedPage`, `useMessengerState`; the package `next/navigation`.

| Prop | Type | Default |
| --- | --- | --- |
| `nonce` | `string` | `''` |

### SupportWidgetMount

The widget starts again when the signed-in account changes: whether the visitor is signed in and an email link's token are held in it, and both belong to the account that left.

File: [`SupportWidgetMount.tsx`](../../../apps/web/features/support/components/SupportWidgetMount.tsx). Imported by 1 file of the web app. Tested in `apps/web/features/support/__tests__/MessengerSession.test.tsx`, `apps/web/features/support/__tests__/MessengerSessionEnd.test.tsx`, `apps/web/features/support/__tests__/SupportWidgetMount.test.tsx`.

Used in: `features/support/components/SupportWidgetEntry.tsx`.

Shown on: every page.

Built from: `SupportWidget`; the hook `useMessengerAccountEpoch`.

| Prop | Type | Default |
| --- | --- | --- |
| `launcher` | `boolean` | required |
| `nonce` | `string` | `''` |

## `apps/web/features/tasks/components`

### TasksPage

File: [`TasksPage.tsx`](../../../apps/web/features/tasks/components/TasksPage.tsx). Imported by 1 file of the web app. Tested in `TasksPage.test.tsx`.

Used in: `app/tasks/page.tsx`.

Shown on: `/tasks`.

Built from: `TasksPage`; the hooks `useAgentRosterStore`, `useChatStore`; the package `next/navigation`.

No props.

## `apps/web/features/teams/components`

### TeamInvitationAcceptance

File: [`TeamInvitationAcceptance.tsx`](../../../apps/web/features/teams/components/TeamInvitationAcceptance.tsx). Imported by 1 file of the web app. Tested in `TeamInvitationAcceptance.test.tsx`.

Used in: `app/invite/page.tsx`.

Shown on: `/invite`.

Built from: `Action`, `EntryPage`, `LinkedCard`; the hooks `useConfirmAction`, `useSession`.

No props.

## `apps/web/features/time-focus`

### TimeFocusReminder

File: [`TimeFocusReminder.tsx`](../../../apps/web/features/time-focus/TimeFocusReminder.tsx). Imported by 1 file of the web app. Tested in `TimeFocusReminder.test.tsx`.

Used in: `features/chat/pages/WebChatPage.tsx`.

Shown on: 25 chat pages, such as `/chat`, `/chat/[sessionId]`.

Built from: `AlertDialog`, `AlertDialogAction`, `AlertDialogCancel`, `AlertDialogContent`, `AlertDialogDescription`, `AlertDialogFooter`, `AlertDialogHeader`, `AlertDialogTitle`.

| Prop | Type | Default |
| --- | --- | --- |
| `userId` | `string \| null \| undefined` | required |
| `onLeave` | `() => void` | required |
| `activeTickMs` | `number` | `DEFAULT_ACTIVE_TICK_MS` |

## `apps/web/features/workspace-console/components`

### ConsoleField

A console control under a name that stays on screen once something is typed.

File: [`ConsoleField.tsx`](../../../apps/web/features/workspace-console/components/ConsoleField.tsx). Imported by 7 files of the web app. No test imports it.

Used in: `features/workspace-console/components/WorkspaceApiKeys.tsx`, `features/workspace-console/components/WorkspaceAuditStreaming.tsx`, `features/workspace-console/components/WorkspaceConnectorPolicy.tsx`, `features/workspace-console/components/WorkspaceDataControls.tsx` and 3 more.

Shown on: 5 account pages, such as `/workspace/audit`, `/workspace/connectors`.

| Prop | Type | Default |
| --- | --- | --- |
| `label` | `string` | required |
| `style` | `CSSProperties` |  |
| `children` | `ReactNode` | required |

### ConsolePage

File: [`ConsolePage.tsx`](../../../apps/web/features/workspace-console/components/ConsolePage.tsx). Imported by 14 files of the web app. No test imports it.

Used in: `app/workspace/audit/page.tsx`, `app/workspace/billing/page.tsx`, `app/workspace/code/page.tsx`, `app/workspace/connectors/page.tsx` and 10 more.

Shown on: 14 account pages, such as `/workspace/audit`, `/workspace/billing`.

Built from: `HelpArticleLink`, `PageTitle`.

| Prop | Type | Default |
| --- | --- | --- |
| `title` | `string` | required |
| `description` | `string` | required |
| `help` | `{ docId: string; label: string }` |  |
| `children` | `ReactNode` | required |

### WorkspaceApiKeys

File: [`WorkspaceApiKeys.tsx`](../../../apps/web/features/workspace-console/components/WorkspaceApiKeys.tsx). Imported by 1 file of the web app. Tested in `__tests__/WorkspaceApiKeys.test.tsx`.

Used in: `app/workspace/audit/page.tsx`.

Shown on: `/workspace/audit`.

Built from: `ConsoleField`, `KeyRow`, `NewKeyNotice`, `Spinner`; the hooks `useConfirmAction`, `useCreateWorkspaceApiKey`, `useRevokeWorkspaceApiKey`, `useWorkspaceApiKeys`.

No props.

### WorkspaceAuditStreaming

File: [`WorkspaceAuditStreaming.tsx`](../../../apps/web/features/workspace-console/components/WorkspaceAuditStreaming.tsx). Imported by 1 file of the web app. Tested in `__tests__/WorkspaceAuditStreaming.test.tsx`.

Used in: `app/workspace/audit/page.tsx`.

Shown on: `/workspace/audit`.

Built from: `ConsoleField`, `SigningSecretNotice`, `Spinner`; the hooks `useAuditDestination`, `useConfirmAction`, `useDeleteAuditDestination`, `useSaveAuditDestination`, `useToggleAuditDestination`.

No props.

### WorkspaceBillingSummary

File: [`WorkspaceBillingSummary.tsx`](../../../apps/web/features/workspace-console/components/WorkspaceBillingSummary.tsx). Imported by 1 file of the web app. Tested in `__tests__/WorkspaceBillingSummary.test.tsx`.

Used in: `app/workspace/billing/page.tsx`.

Shown on: `/workspace/billing`.

Built from: `EnterpriseCollectionBanner`, `Row`, `WorkspaceEnterpriseContract`; the hook `useOrganizationOverview`.

No props.

### WorkspaceCodeControls

File: [`WorkspaceCodeControls.tsx`](../../../apps/web/features/workspace-console/components/WorkspaceCodeControls.tsx). Imported by 1 file of the web app. Tested in `__tests__/WorkspaceCodeControls.draft.test.tsx`, `__tests__/WorkspaceCodeControls.test.tsx`.

Used in: `app/workspace/code/page.tsx`.

Shown on: `/workspace/code`.

Built from: `Spinner`; the hooks `useCodePolicy`, `useConfirmAction`, `useServerDraftSync`, `useUnsavedChangesGuard`, `useUpdateCodePolicy`.

No props.

### WorkspaceConnectorPolicy

File: [`WorkspaceConnectorPolicy.tsx`](../../../apps/web/features/workspace-console/components/WorkspaceConnectorPolicy.tsx). Imported by 1 file of the web app. Tested in `__tests__/WorkspaceConnectorPolicy.draft.test.tsx`, `__tests__/WorkspaceConnectorPolicy.test.tsx`.

Used in: `app/workspace/connectors/page.tsx`.

Shown on: `/workspace/connectors`.

Built from: `ConnectorToolRules`, `EffectiveChip`, `McpHostPolicySection`, `PluginPolicySection`, `WebDomainPolicySection`; the hooks `useConnectorPolicy`, `useServerDraftSync`, `useUnsavedChangesGuard`, `useUpdateConnectorPolicy`.

No props.

### WorkspaceConsoleNav

File: [`WorkspaceConsoleNav.tsx`](../../../apps/web/features/workspace-console/components/WorkspaceConsoleNav.tsx). Imported by 1 file of the web app. Tested in `__tests__/WorkspaceConsoleNav.routes.test.tsx`.

Used in: `features/workspace-console/components/WorkspaceConsoleShell.tsx`.

Shown on: 15 account pages, such as `/workspace`, `/workspace/audit`.

Built from: the package `next/navigation`.

| Prop | Type | Default |
| --- | --- | --- |
| `pages` | `readonly string[]` | required |

### WorkspaceConsoleShell

File: [`WorkspaceConsoleShell.tsx`](../../../apps/web/features/workspace-console/components/WorkspaceConsoleShell.tsx). Imported by 1 file of the web app. Tested in `__tests__/WorkspaceConsoleShell.test.tsx`.

Used in: `app/workspace/layout.tsx`.

Shown on: 15 account pages, such as `/workspace`, `/workspace/audit`.

Built from: `BackToChatRow`, `EmptyFrame`, `PrimaryLink`, `WorkspaceConsoleNav`.

Described in: [pages-account-consoles.md](../../../docs/architecture/web-frontend/pages-account-consoles.md).

| Prop | Type | Default |
| --- | --- | --- |
| `role` | `ConsoleRole \| null` | required |
| `permissions` | `readonly OrganizationPermission[]` | required |
| `organizationId` | `string \| null` | required |
| `membershipUnavailable` | `boolean` | required |
| `children` | `ReactNode` | required |

### WorkspaceDataControls

File: [`WorkspaceDataControls.tsx`](../../../apps/web/features/workspace-console/components/WorkspaceDataControls.tsx). Imported by 1 file of the web app. Tested in `__tests__/WorkspaceDataControls.backlog.test.tsx`, `__tests__/WorkspaceDataControls.release.test.tsx`.

Used in: `app/workspace/data/page.tsx`.

Shown on: `/workspace/data`.

Built from: `BacklogStrip`, `ConsoleField`, `HoldRow`, `MemberPicker`, `OutcomeChip`; the hooks `useConfirmAction`, `useCreateLegalHold`, `useLegalHolds`, `useReleaseLegalHold`, `useTeamMembers`.

No props.

### WorkspaceDataRegion

File: [`WorkspaceDataRegion.tsx`](../../../apps/web/features/workspace-console/components/WorkspaceDataRegion.tsx). Imported by 1 file of the web app. Tested in `__tests__/console-screen-states.test.ts`.

Used in: `app/workspace/data/page.tsx`.

Shown on: `/workspace/data`.

Built from: `Spinner`; the hook `useConfirmAction`; the package `@tanstack/react-query`.

No props.

### WorkspaceDomainRetention

File: [`WorkspaceDomainRetention.tsx`](../../../apps/web/features/workspace-console/components/WorkspaceDomainRetention.tsx). Imported by 1 file of the web app. Tested in `__tests__/WorkspaceDomainRetention.draft.test.tsx`, `__tests__/WorkspaceDomainRetention.test.tsx`.

Used in: `app/workspace/data/page.tsx`.

Shown on: `/workspace/data`.

Built from: `DomainRow`, `Spinner`; the hooks `useConfirmAction`, `useDomainRetention`, `useSaveDomainRetention`.

No props.

### WorkspaceEncryptionKey

File: [`WorkspaceEncryptionKey.tsx`](../../../apps/web/features/workspace-console/components/WorkspaceEncryptionKey.tsx). Imported by 1 file of the web app. Tested in `__tests__/WorkspaceEncryptionKey.test.tsx`.

Used in: `app/workspace/data/page.tsx`.

Shown on: `/workspace/data`.

Built from: `DescriptorForm`, `ManagedKey`, `Spinner`; the hooks `useChangeEncryptionKey`, `useWorkspaceEncryptionKey`.

No props.

### WorkspaceEnterpriseContract

File: [`WorkspaceEnterpriseContract.tsx`](../../../apps/web/features/workspace-console/components/WorkspaceEnterpriseContract.tsx). Imported by 1 file of the web app. Tested in `__tests__/WorkspaceEnterpriseContract.test.tsx`.

Used in: `features/workspace-console/components/WorkspaceBillingSummary.tsx`.

Shown on: `/workspace/billing`.

Built from: `InvoiceTable`, `Row`, `SectionHeading`, `Spinner`; the hook `useEnterpriseContract`.

| Prop | Type | Default |
| --- | --- | --- |
| `showMissingContract` | `boolean` | `false` |

### WorkspaceFeatureControls

File: [`WorkspaceFeatureControls.tsx`](../../../apps/web/features/workspace-console/components/WorkspaceFeatureControls.tsx). Imported by 1 file of the web app. Tested in `__tests__/WorkspaceFeatureControls.draft.test.tsx`, `__tests__/WorkspaceFeatureControls.test.tsx`.

Used in: `app/workspace/policy/page.tsx`.

Shown on: `/workspace/policy`.

Built from: `PolicyExceptions`, `WorkspaceDefaults`, `WorkspacePolicyDiagnostics`, `WorkspaceToolApprovals`; the hook `useWorkspacePolicy`.

No props.

### WorkspaceIdentityPanels

Identity administration belongs to the customer, not to a platform operator: the APIs behind these panels are org-scoped and entitlement-gated.

File: [`WorkspaceIdentityPanels.tsx`](../../../apps/web/features/workspace-console/components/WorkspaceIdentityPanels.tsx). Imported by 1 file of the web app. Tested in `__tests__/WorkspaceIdentityPanels.test.tsx`.

Used in: `app/workspace/identity/page.tsx`.

Shown on: `/workspace/identity`.

Built from: `DirectorySyncAdminPage`, `SSOPanel`, `WorkspaceServicePrincipals`; the hook `useOrganizationOverview`.

No props.

### WorkspaceMcpServers

Publishing is the whole point of this panel: a member does not accept, install or configure anything, so the list has to say plainly which servers every member already has.

File: [`WorkspaceMcpServers.tsx`](../../../apps/web/features/workspace-console/components/WorkspaceMcpServers.tsx). Imported by 1 file of the web app. Tested in `__tests__/WorkspaceMcpServers.test.tsx`.

Used in: `app/workspace/mcp/page.tsx`.

Shown on: `/workspace/mcp`.

Built from: `ConsoleField`, `Spinner`; the hooks `useChangeWorkspaceMcpServer`, `useConfirmAction`, `usePublishWorkspaceMcpServer`, `useWorkspaceMcpServers`.

No props.

### WorkspaceModelPolicy

File: [`WorkspaceModelPolicy.tsx`](../../../apps/web/features/workspace-console/components/WorkspaceModelPolicy.tsx). Imported by 1 file of the web app. Tested in `__tests__/WorkspaceModelPolicy.test.tsx`.

Used in: `app/workspace/models/page.tsx`.

Shown on: `/workspace/models`.

Built from: `EffectiveChip`, `RetiredRules`; the hooks `useModelPolicy`, `useServerDraftSync`, `useUnsavedChangesGuard`, `useUpdateModelPolicy`.

No props.

### WorkspacePlugins

File: [`WorkspacePlugins.tsx`](../../../apps/web/features/workspace-console/components/WorkspacePlugins.tsx). Imported by 1 file of the web app. Tested in `__tests__/WorkspacePlugins.test.tsx`.

Used in: `app/workspace/plugins/page.tsx`.

Shown on: `/workspace/plugins`.

Built from: `GroupSettings`, `PreferenceSelect`, `Spinner`; the hooks `useChangeWorkspacePlugin`, `useConfirmAction`, `usePublishWorkspacePlugin`, `useWorkspacePlugins`.

No props.

### WorkspacePolicyDiagnostics

File: [`WorkspacePolicyDiagnostics.tsx`](../../../apps/web/features/workspace-console/components/WorkspacePolicyDiagnostics.tsx). Imported by 1 file of the web app. Tested in `__tests__/WorkspacePolicyDiagnostics.test.tsx`.

Used in: `features/workspace-console/components/WorkspaceFeatureControls.tsx`.

Shown on: `/workspace/policy`.

Built from: `Spinner`; the hooks `usePolicyDiagnosis`, `useTeamMembers`, `useWorkspaceGroups`, `useWorkspaceRoles`.

| Prop | Type | Default |
| --- | --- | --- |
| `organizationId` | `string` | required |

### WorkspacePostureOverview

File: [`WorkspacePostureOverview.tsx`](../../../apps/web/features/workspace-console/components/WorkspacePostureOverview.tsx). Imported by 1 file of the web app. Tested in `__tests__/WorkspacePostureOverview.test.tsx`.

Used in: `app/workspace/page.tsx`.

Shown on: `/workspace`.

Built from: `PageTitle`, `SignalRow`, `SkeletonCard`; the hook `useWorkspacePosture`.

No props.

### WorkspaceRoles

File: [`WorkspaceRoles.tsx`](../../../apps/web/features/workspace-console/components/WorkspaceRoles.tsx). Imported by 1 file of the web app. Tested in `__tests__/WorkspaceRoles.groupMembers.test.tsx`, `__tests__/WorkspaceRoles.test.tsx`.

Used in: `app/workspace/roles/page.tsx`.

Shown on: `/workspace/roles`.

Built from: `DirectoryGroupRoles`, `ErrorLine`, `MemberRoles`, `RoleList`, `Spinner`; the hook `useWorkspaceRoles`.

No props.

### WorkspaceServicePrincipals

File: [`WorkspaceServicePrincipals.tsx`](../../../apps/web/features/workspace-console/components/WorkspaceServicePrincipals.tsx). Imported by 1 file of the web app. Tested in `__tests__/WorkspaceServicePrincipals.test.tsx`.

Used in: `features/workspace-console/components/WorkspaceIdentityPanels.tsx`.

Shown on: `/workspace/identity`.

Built from: `Spinner`; the hooks `useConfirmAction`, `useServicePrincipals`, `useSetPrincipalDisabled`.

No props.

### WorkspaceSpendLimit

File: [`WorkspaceSpendLimit.tsx`](../../../apps/web/features/workspace-console/components/WorkspaceSpendLimit.tsx). Imported by 1 file of the web app. Tested in `__tests__/WorkspaceSpendLimit.draft.test.tsx`, `__tests__/WorkspaceSpendLimit.test.tsx`.

Used in: `features/workspace-console/components/WorkspaceUsageAnalytics.tsx`.

Shown on: `/workspace/usage`.

Built from: the hooks `useConfirmAction`, `useServerDraftSync`, `useWorkspacePolicy`, `useWorkspaceSpendLimit`; the package `@tanstack/react-query`.

No props.

### WorkspaceSupportAccess

Staff access as the workspace's owners and admins read it, whatever staff wrote elsewhere.

File: [`WorkspaceSupportAccess.tsx`](../../../apps/web/features/workspace-console/components/WorkspaceSupportAccess.tsx). Imported by 1 file of the web app. Tested in `__tests__/WorkspaceSupportAccess.test.tsx`.

Used in: `app/workspace/audit/page.tsx`.

Shown on: `/workspace/audit`.

Built from: `Entry`, `Spinner`; the hooks `useNow`, `useSupportAccess`, `useTranslation`.

No props.

### WorkspaceToolApprovals

File: [`WorkspaceToolApprovals.tsx`](../../../apps/web/features/workspace-console/components/WorkspaceToolApprovals.tsx). Imported by 1 file of the web app. Tested in `__tests__/WorkspaceToolApprovals.test.tsx`.

Used in: `features/workspace-console/components/WorkspaceFeatureControls.tsx`.

Shown on: `/workspace/policy`.

Built from: the hooks `useServerDraftSync`, `useUnsavedChangesGuard`, `useUpdateWorkspacePolicy`.

| Prop | Type | Default |
| --- | --- | --- |
| `metadata` | `Readonly<Record<string, unknown>> \| null \| undefined` | required |
| `canEdit` | `boolean` | required |
| `configured` | `boolean` | required |

### WorkspaceUsageAnalytics

File: [`WorkspaceUsageAnalytics.tsx`](../../../apps/web/features/workspace-console/components/WorkspaceUsageAnalytics.tsx). Imported by 1 file of the web app. Tested in `__tests__/WorkspaceUsageAnalytics.test.tsx`.

Used in: `app/workspace/usage/page.tsx`.

Shown on: `/workspace/usage`.

Built from: `BreakdownTable`, `Sparkline`, `Stat`, `WorkspaceSpendLimit`; the hooks `useTeamMembers`, `useWorkspaceUsage`.

No props.

## `apps/web/features/workspaces/components`

### WorkspaceMenuItems

The workspace switcher.

File: [`WorkspaceMenuItems.tsx`](../../../apps/web/features/workspaces/components/WorkspaceMenuItems.tsx). Imported by 1 file of the web app. Tested in `WorkspaceMenuItems.test.tsx`.

Used in: `shared/components/layout/AccountMenuItems.tsx`.

Shown on: 35 pages (10 account, 25 chat).

Built from: `DropdownMenuItem`, `DropdownMenuLabel`, `DropdownMenuSeparator`, `Spinner`, `WorkspaceRow`; the hooks `useAccountWorkspaces`, `useSelectWorkspace`, `useTranslation`, `useWorkspaceSwitchInterruptions`.

| Prop | Type | Default |
| --- | --- | --- |
| `onManage` | `() => void` | required |
