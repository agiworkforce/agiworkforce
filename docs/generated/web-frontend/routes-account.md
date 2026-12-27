<!-- GENERATED FILE, do not edit.
     Source: apps/web/app, apps/web/proxy.ts and docs/architecture/web-frontend/routes
     Render: pnpm generate:web-frontend-docs
     Verify: pnpm check:web-frontend-docs -->

# Account, settings, workspace, admin and Code pages

One entry for each page. The list of all pages, how the sign-in answer is found and what the words mean are in [routes.md](routes.md). The words of an entry come from `docs/architecture/web-frontend/routes/account.json`, the rest from the code.

<a id="page-admin"></a>

### `/admin` Founder console

Every lever and queue of the platform in one place, under tabs.

- **A person can:**
  - See what waits for a decision
  - Look up an account
  - Stop a model or feature
  - Change flags, plans and settings
  - Work on reports
- **Needs:** A platform administrator. An owner or admin of a customer's workspace is sent to the start page, everybody else gets the not-found page.
- **On a narrow window:** The tabs wrap into several lines and the cards become one column.
- **Sign-in:** Yes: the proxy and `app/admin/layout.tsx` check it.
- **Also checked:** the account is not refused; the current terms are accepted; the person is confirmed as an adult; the account is active; a platform admin (`isPlatformAdmin`).
- **Title:** "Founder console"
- **Layouts:** `app/layout.tsx` > `app/admin/layout.tsx`
- **Boundaries:** loading `app/admin/loading.tsx`; error `app/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`FounderConsolePage`](../../../apps/web/features/admin/pages/OperatorDashboardPage.tsx)
- **Rendered:** On the server
- **Tests:** beside the page `__tests__/page.org-admin.test.tsx`, `__tests__/page.platform-admin.test.tsx`, `__tests__/page.refunds.test.tsx`; in a browser, started by hand `operator-console.spec.ts`
- **Page file:** [`apps/web/app/admin/page.tsx`](../../../apps/web/app/admin/page.tsx)
- **Known:** Seen

<a id="page-admin-directory-sync"></a>

### `/admin/directory-sync` Directory sync

Connects a customer's user directory with their workspace.

- **A person can:**
  - Add or remove a connection
  - Create or revoke a token
  - Give a directory group a role
- **Needs:** The owner or an admin of a workspace with an Enterprise plan.
- **On a narrow window:** The parts stand under each other on a narrow window.
- **Sign-in:** Yes: the proxy and `app/admin/layout.tsx` check it.
- **Also checked:** the account is not refused; the current terms are accepted; the person is confirmed as an adult; the account is active; a workspace admin or a platform admin (`requireOrgAdminPage`).
- **Title:** "Directory sync (SCIM)"
- **Layouts:** `app/layout.tsx` > `app/admin/layout.tsx`
- **Boundaries:** loading `app/admin/loading.tsx`; error `app/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`DirectorySyncAdminPage`](../../../apps/web/features/admin/pages/DirectorySyncAdminPage.tsx)
- **Rendered:** On the server
- **Tests:** none names it
- **Page file:** [`apps/web/app/admin/directory-sync/page.tsx`](../../../apps/web/app/admin/directory-sync/page.tsx)
- **Known:** Seen

<a id="page-admin-improvement"></a>

### `/admin/improvement` Product improvement

What the engine that reads reports found and fixed, and the decisions it waits for.

- **A person can:**
  - Decide what waits
  - Work on problems and reports
  - Approve or turn down a fix
  - Set what each agent may do
- **Needs:** A platform administrator or a role that may read it.
- **On a narrow window:** The parts stand under each other on a narrow window.
- **Sign-in:** Yes: the proxy and `app/admin/layout.tsx` check it.
- **Also checked:** the account is not refused; the current terms are accepted; the person is confirmed as an adult; the account is active; an improvement role (`requireImprovementPage`).
- **Title:** "Product improvement"
- **Layouts:** `app/layout.tsx` > `app/admin/layout.tsx`
- **Boundaries:** loading `app/admin/loading.tsx`; error `app/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`ImprovementConsole`](../../../apps/web/features/improvement/components/ImprovementConsole.tsx)
- **Rendered:** On the server; `dynamic` is `force-dynamic`
- **Tests:** in a browser, started by hand `improvement-console.spec.ts`
- **Page file:** [`apps/web/app/admin/improvement/page.tsx`](../../../apps/web/app/admin/improvement/page.tsx)
- **Known:** Seen

<a id="page-admin-plugins"></a>

### `/admin/plugins` Plugin moderation

Reviews submitted plugins and changes the state of a published version.

- **A person can:**
  - Approve or refuse a submission
  - Publish, deprecate, suspend or roll back a version
- **Needs:** A platform administrator. Everybody else gets the not-found page.
- **On a narrow window:** The parts stand under each other on a narrow window.
- **Sign-in:** Yes: the proxy and `app/admin/layout.tsx` check it.
- **Also checked:** the account is not refused; the current terms are accepted; the person is confirmed as an adult; the account is active; a platform admin (`isPlatformAdmin`).
- **Title:** "Plugin moderation"
- **Layouts:** `app/layout.tsx` > `app/admin/layout.tsx`
- **Boundaries:** loading `app/admin/loading.tsx`; error `app/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`PluginModerationPage`](../../../apps/web/features/admin/pages/PluginModerationPage.tsx)
- **Rendered:** On the server; `dynamic` is `force-dynamic`
- **Tests:** in a browser, started by hand `admin-page-governance.spec.ts`
- **Page file:** [`apps/web/app/admin/plugins/page.tsx`](../../../apps/web/app/admin/plugins/page.tsx)
- **Known:** Seen

<a id="page-admin-refunds"></a>

### `/admin/refunds` Refunds and disputes

Refunds a payment or decides a request, and shows disputes and holds.

- **A person can:**
  - Find a payment
  - Refund in full or in part
  - Decline with a reason
  - Clear a hold on credits
- **Needs:** The right to refund, and a fresh proof of identity.
- **On a narrow window:** The parts stand under each other on a narrow window.
- **Sign-in:** Yes: the proxy and `app/admin/layout.tsx` check it.
- **Also checked:** the account is not refused; the current terms are accepted; the person is confirmed as an adult; the account is active; a platform admin or a member of staff with the right `billing.refund_read`.
- **Title:** "Refunds and disputes"
- **Layouts:** `app/layout.tsx` > `app/admin/layout.tsx`
- **Boundaries:** loading `app/admin/loading.tsx`; error `app/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`RefundOperationsPage`](../../../apps/web/features/admin/pages/RefundOperationsPage.tsx)
- **Rendered:** On the server; `dynamic` is `force-dynamic`
- **Tests:** in a browser, started by hand `admin-refunds.spec.ts`
- **Page file:** [`apps/web/app/admin/refunds/page.tsx`](../../../apps/web/app/admin/refunds/page.tsx)
- **Known:** Seen

<a id="page-admin-releases"></a>

### `/admin/releases` Releases

What production serves, with rollbacks and migrations, as recorded rows.

- **A person can:**
  - Refresh
- **Needs:** A platform administrator. Everybody else gets the not-found page.
- **On a narrow window:** The parts stand under each other on a narrow window.
- **Sign-in:** Yes: the proxy and `app/admin/layout.tsx` check it.
- **Also checked:** the account is not refused; the current terms are accepted; the person is confirmed as an adult; the account is active; a platform admin (`isPlatformAdmin`).
- **Title:** "Releases"
- **Layouts:** `app/layout.tsx` > `app/admin/layout.tsx`
- **Boundaries:** loading `app/admin/loading.tsx`; error `app/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`ReleaseDashboardPage`](../../../apps/web/features/admin/pages/ReleaseDashboardPage.tsx)
- **Rendered:** On the server; `dynamic` is `force-dynamic`
- **Tests:** in a browser, started by hand `admin-page-governance.spec.ts`
- **Page file:** [`apps/web/app/admin/releases/page.tsx`](../../../apps/web/app/admin/releases/page.tsx)
- **Known:** Seen

<a id="page-admin-staff"></a>

### `/admin/staff` Staff access

Gives people on the company domain one role each, and sets what a role may do alone.

- **A person can:**
  - Give or revoke a role
  - Change limits
  - Register a test account
- **Needs:** A platform administrator. Everybody else gets the not-found page.
- **On a narrow window:** The parts stand under each other on a narrow window.
- **Sign-in:** Yes: the proxy and `app/admin/layout.tsx` check it.
- **Also checked:** the account is not refused; the current terms are accepted; the person is confirmed as an adult; the account is active; a platform admin (`requireCeoStaffPage`).
- **Title:** "Staff access"
- **Layouts:** `app/layout.tsx` > `app/admin/layout.tsx`
- **Boundaries:** loading `app/admin/loading.tsx`; error `app/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`StaffAccessPanel`](../../../apps/web/features/admin/components/StaffAccessPanel.tsx), [`TestAccountsPanel`](../../../apps/web/features/admin/components/TestAccountsPanel.tsx)
- **Rendered:** On the server; `dynamic` is `force-dynamic`
- **Tests:** beside the page `__tests__/StaffPages.test.tsx`
- **Page file:** [`apps/web/app/admin/staff/page.tsx`](../../../apps/web/app/admin/staff/page.tsx)
- **Known:** Seen

<a id="page-admin-staff-role"></a>

### `/admin/staff/[role]` Staff console of a role

The panels one staff role may use, under each other.

- **A person can:**
  - Use the panels of the role
- **Needs:** A member of staff with this role, or a platform administrator.
- **On a narrow window:** The parts stand under each other on a narrow window.
- **Sign-in:** Yes: the proxy and `app/admin/layout.tsx` check it.
- **Also checked:** the account is not refused; the current terms are accepted; the person is confirmed as an adult; the account is active; the staff role in the address (`requireRoleStaffPage`).
- **Title:** "Staff console"
- **Layouts:** `app/layout.tsx` > `app/admin/layout.tsx`
- **Boundaries:** loading `app/admin/loading.tsx`; error `app/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`StaffRoleShell`](../../../apps/web/app/admin/staff/StaffRoleShell.tsx)
- **Rendered:** On the server; `dynamic` is `force-dynamic`
- **Tests:** none names it
- **Page file:** [`apps/web/app/admin/staff/[role]/page.tsx`](../../../apps/web/app/admin/staff/[role]/page.tsx)
- **Known:** Seen

<a id="page-admin-support"></a>

### `/admin/support` Support desk

Where the support team answers customers and works on their cases.

- **A person can:**
  - Choose a view and filter
  - Answer a customer or write a note
  - Assign, resolve or escalate a case
  - Take over from the assistant
- **Needs:** The right to work on support cases.
- **On a narrow window:** Below 1024 px one column shows at a time and the views become a list box.
- **Sign-in:** Yes: the proxy and `app/admin/layout.tsx` check it.
- **Also checked:** the account is not refused; the current terms are accepted; the person is confirmed as an adult; the account is active; a support role (`requireSupportDeskPage`).
- **Title:** "Support desk"
- **Layouts:** `app/layout.tsx` > `app/admin/layout.tsx`
- **Boundaries:** loading `app/admin/loading.tsx`; error `app/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`SupportDesk`](../../../apps/web/features/support-desk/components/SupportDesk.tsx)
- **Rendered:** On the server; `dynamic` is `force-dynamic`
- **Tests:** in a browser, signed out, by CI `support-desk-access.spec.ts`; in a browser, started by hand `improvement-console.spec.ts`, `support-desk-journey.spec.ts`, `support-desk-lifecycle.spec.ts`, `support-desk-metrics.spec.ts`, `support-desk-refund-review.spec.ts` and 5 more
- **Page file:** [`apps/web/app/admin/support/page.tsx`](../../../apps/web/app/admin/support/page.tsx)
- **Known:** Seen

<a id="page-admin-support-refunds"></a>

### `/admin/support/refunds` Refund review

Decides refund requests that a support case waits for.

- **A person can:**
  - Refund or decline, after a question
- **Needs:** The right to refund, and a fresh proof of identity.
- **On a narrow window:** The parts stand under each other on a narrow window.
- **Sign-in:** Yes: the proxy and `app/admin/layout.tsx` check it.
- **Also checked:** the account is not refused; the current terms are accepted; the person is confirmed as an adult; the account is active; a support role (`requireSupportDeskPage`).
- **Title:** "Refund review"
- **Layouts:** `app/layout.tsx` > `app/admin/layout.tsx`
- **Boundaries:** loading `app/admin/loading.tsx`; error `app/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`RefundReviewDesk`](../../../apps/web/features/support-desk/components/RefundReviewDesk.tsx)
- **Rendered:** On the server; `dynamic` is `force-dynamic`
- **Tests:** in a browser, signed out, by CI `support-desk-access.spec.ts`; in a browser, started by hand `support-desk-journey.spec.ts`, `support-desk-refund-review.spec.ts`, `support-desk-screens.spec.ts`
- **Page file:** [`apps/web/app/admin/support/refunds/page.tsx`](../../../apps/web/app/admin/support/refunds/page.tsx)
- **Known:** Seen

<a id="page-admin-workspace-deletion"></a>

### `/admin/workspace-deletion` Delete a workspace

The owner of a workspace schedules its deletion and can cancel it until the date.

- **A person can:**
  - Type the name and schedule the deletion
  - Cancel the deletion
- **Needs:** The owner of the selected workspace.
- **On a narrow window:** One column at every width.
- **Sign-in:** Yes: the proxy and `app/admin/layout.tsx` check it.
- **Also checked:** the account is not refused; the current terms are accepted; the person is confirmed as an adult; the account is active; a workspace admin or a platform admin (`requireOrgAdminPage`).
- **Title:** "Delete this workspace"
- **Layouts:** `app/layout.tsx` > `app/admin/layout.tsx`
- **Boundaries:** loading `app/admin/loading.tsx`; error `app/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`WorkspaceDeletionPage`](../../../apps/web/features/admin/pages/WorkspaceDeletionPage.tsx)
- **Rendered:** On the server
- **Tests:** in a browser, started by hand `admin-page-governance.spec.ts`
- **Page file:** [`apps/web/app/admin/workspace-deletion/page.tsx`](../../../apps/web/app/admin/workspace-deletion/page.tsx)
- **Known:** Seen

<a id="page-auth-chrome-extension"></a>

### `/auth/chrome-extension` Sign in for the Chrome extension

Says whether the browser is signed in and sends the person back to the side panel in Chrome.

- **A person can:**
  - Sign in
  - Create an account
- **Needs:** Nothing beyond the page itself; the session of the browser decides which text shows.
- **On a narrow window:** The card takes the width of the window; the two marks keep their place on its top edge.
- **Sign-in:** To finish: anyone can open it; the page asks for sign-in where it needs one.
- **Title:** none of its own; the site's default is "AGI Workforce: one AI workspace for models from many makers"
- **Layouts:** `app/layout.tsx` > `app/auth/chrome-extension/layout.tsx`
- **Boundaries:** loading none; error `app/auth/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`EntryPage`](../../../apps/web/features/site/entry/EntryPage.tsx), [`LinkedCard`](../../../apps/web/features/site/entry/LinkedCard.tsx)
- **Rendered:** In the browser
- **Tests:** beside the page `page.test.tsx`; in a browser, signed out, by CI `qa-14-public-route-contrast.spec.ts`
- **Page file:** [`apps/web/app/auth/chrome-extension/page.tsx`](../../../apps/web/app/auth/chrome-extension/page.tsx)
- **Known:** Seen

<a id="page-auth-desktop"></a>

### `/auth/desktop` Hand over to the desktop app

Opens AGI Desktop after a sign-in in the browser and finishes the sign-in there.

- **A person can:**
  - Open the desktop app
  - Try again
- **Needs:** A challenge from the desktop app in the address and a session in the browser. Without the challenge it says to start from the app.
- **On a narrow window:** The card takes the width of the window less 16 px on each side.
- **Sign-in:** To finish: anyone can open it; the page asks for sign-in where it needs one.
- **Title:** none of its own; the site's default is "AGI Workforce: one AI workspace for models from many makers"
- **Layouts:** `app/layout.tsx`
- **Boundaries:** loading none; error `app/auth/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`AccountPageProviders`](../../../apps/web/app/AccountPageProviders.tsx), [`AuthLayout`](../../../apps/web/features/auth/AuthLayout.tsx), [`DesktopSignInHandoff`](../../../apps/web/app/auth/desktop/DesktopSignInHandoff.tsx)
- **Rendered:** On the server
- **Tests:** in a browser, signed out, by CI `public-account-pages.spec.ts`
- **Page file:** [`apps/web/app/auth/desktop/page.tsx`](../../../apps/web/app/auth/desktop/page.tsx)
- **Known:** Seen

<a id="page-auth-desktop-complete"></a>

### `/auth/desktop/complete` Finish in the desktop app

The last step of that sign-in inside the window of AGI Desktop. It refuses to finish anywhere else.

- **A person can:**
  - Start again in the browser
  - Sign in here instead
- **Needs:** AGI Desktop and the grant it brings in the address.
- **On a narrow window:** The card takes the width of the window less 16 px on each side.
- **Sign-in:** No.
- **Title:** none of its own; the site's default is "AGI Workforce: one AI workspace for models from many makers"
- **Layouts:** `app/layout.tsx`
- **Boundaries:** loading none; error `app/auth/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`AuthLayout`](../../../apps/web/features/auth/AuthLayout.tsx), [`DesktopSignInComplete`](../../../apps/web/app/auth/desktop/complete/DesktopSignInComplete.tsx)
- **Rendered:** On the server
- **Tests:** in a browser, signed out, by CI `public-account-pages.spec.ts`
- **Page file:** [`apps/web/app/auth/desktop/complete/page.tsx`](../../../apps/web/app/auth/desktop/complete/page.tsx)
- **Known:** Read

<a id="page-auth-device"></a>

### `/auth/device` Approve an app

A person who signs in to an app checks its code here, sees which app asks and what it may do, and approves or declines it.

- **A person can:**
  - Enter the code
  - Approve or decline the app
  - Use a different account
- **Needs:** A signed-in account and a code an app shows. Both buttons stay off until the server has named the app.
- **On a narrow window:** The card takes the width of the window; the two marks keep their place on its top edge.
- **Sign-in:** To finish: anyone can open it; the page asks for sign-in where it needs one.
- **Title:** none of its own; the site's default is "AGI Workforce: one AI workspace for models from many makers"
- **Layouts:** `app/layout.tsx` > `app/auth/device/layout.tsx`
- **Boundaries:** loading none; error `app/auth/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`LinkedCard`](../../../apps/web/features/site/entry/LinkedCard.tsx), [`Settled`](../../../apps/web/features/site/entry/Settled.tsx), [`EntryPage`](../../../apps/web/features/site/entry/EntryPage.tsx)
- **Rendered:** In the browser
- **Tests:** beside the page `page.test.tsx`; in a browser, signed out, by CI `qa-14-public-route-contrast.spec.ts`
- **Page file:** [`apps/web/app/auth/device/page.tsx`](../../../apps/web/app/auth/device/page.tsx)
- **Known:** Seen

<a id="page-auth-error"></a>

### `/auth/error` Sign-in error

Explains a failed sign-in by its code. It shows only text kept in the code, never text from the address.

- **A person can:**
  - Try sign-in again
  - Write an email
- **Needs:** Nothing beyond the page itself.
- **On a narrow window:** The card takes the width of the window less 16 px on each side.
- **Sign-in:** No.
- **Title:** none of its own; the site's default is "AGI Workforce: one AI workspace for models from many makers"
- **Layouts:** `app/layout.tsx`
- **Boundaries:** loading none; error `app/auth/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`EntryCard`](../../../apps/web/features/site/entry/EntryPage.tsx), [`Action`](../../../apps/web/features/site/components/Action.tsx), [`EntryPage`](../../../apps/web/features/site/entry/EntryPage.tsx)
- **Rendered:** In the browser
- **Tests:** beside the page `__tests__/page.test.tsx`; in a browser, signed out, by CI `qa-14-public-route-contrast.spec.ts`
- **Page file:** [`apps/web/app/auth/error/page.tsx`](../../../apps/web/app/auth/error/page.tsx)
- **Known:** Seen

<a id="page-auth-reset-password"></a>

### `/auth/reset-password` Redirect

An old address for a forgotten password; inside the phone app it leads to that app's sign-in. The reset is a step of the sign-in screen.

- **Sends the visitor to:** /login
- **Sign-in:** No.
- **Layouts:** `app/layout.tsx` > `app/auth/reset-password/layout.tsx`
- **Boundaries:** loading none; error `app/auth/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`EntryPage`](../../../apps/web/features/site/entry/EntryPage.tsx), [`EntryCard`](../../../apps/web/features/site/entry/EntryPage.tsx)
- **Rendered:** In the browser
- **Page file:** [`apps/web/app/auth/reset-password/page.tsx`](../../../apps/web/app/auth/reset-password/page.tsx)

<a id="page-auth-sso-callback"></a>

### `/auth/sso-callback` Return from a provider

Finishes a provider sign-in behind a ring, or says that it was cancelled or failed.

- **A person can:**
  - Try again
- **Needs:** The answer of the provider in the address.
- **On a narrow window:** The card takes the width of the window less 16 px on each side.
- **Sign-in:** No.
- **Title:** none of its own; the site's default is "AGI Workforce: one AI workspace for models from many makers"
- **Layouts:** `app/layout.tsx`
- **Boundaries:** loading none; error `app/auth/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`AuthLayout`](../../../apps/web/features/auth/AuthLayout.tsx), [`AuthProviderCallbackNotice`](../../../apps/web/features/auth/AuthProviderCallbackNotice.tsx), [`Spinner`](../../../packages/ui/ui/src/primitives/Spinner.tsx), [`IdentitySsoCallback`](../../../apps/web/features/auth/IdentityAuthAdapter.tsx), [`IdentityBotProtection`](../../../apps/web/features/auth/IdentityAuthAdapter.tsx)
- **Rendered:** On the server
- **Tests:** in a browser, signed out, by CI `signed-out-entry-pages.spec.ts`
- **Page file:** [`apps/web/app/auth/sso-callback/page.tsx`](../../../apps/web/app/auth/sso-callback/page.tsx)
- **Known:** Seen

<a id="page-auth-update-password"></a>

### `/auth/update-password` Redirect

An old address for a new password, which is now a step of the sign-in screen.

- **Sends the visitor to:** /login
- **Sign-in:** No.
- **Layouts:** `app/layout.tsx` > `app/auth/update-password/layout.tsx`
- **Boundaries:** loading none; error `app/auth/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`EntryPage`](../../../apps/web/features/site/entry/EntryPage.tsx), [`EntryCard`](../../../apps/web/features/site/entry/EntryPage.tsx)
- **Rendered:** In the browser
- **Page file:** [`apps/web/app/auth/update-password/page.tsx`](../../../apps/web/app/auth/update-password/page.tsx)

<a id="page-billing"></a>

### `/billing` Welcome after a purchase

Confirms a purchase that comes back from the payment page and shows what the plan adds. Any other visit leads to Settings, Billing.

- **A person can:**
  - Check the payment again
  - Go to the chat
  - Open billing
- **Needs:** The number of a paid checkout that belongs to the signed-in account.
- **On a narrow window:** The tiles become two or one column and the button moves up under the text.
- **Sign-in:** Yes: the proxy and `app/billing/layout.tsx` check it.
- **Also checked:** the current terms are accepted, or, for an account without a decision about its age, nothing: it gets only its data, its deletion and its subscription (`openAccountPages`).
- **Title:** "Billing"
- **Layouts:** `app/layout.tsx` > `app/billing/layout.tsx`
- **Boundaries:** loading `app/billing/loading.tsx`; error `app/billing/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`UpgradeWelcome`](../../../apps/web/app/billing/UpgradeWelcome.tsx)
- **Rendered:** On the server
- **Tests:** beside the page `__tests__/InvoicesPage.test.tsx`, `page.test.tsx`; in a browser, signed out, by CI `qa-14-public-route-contrast.spec.ts`; in a browser, started by hand `qa-17-authenticated-contrast.spec.ts`, `settings-deep-links.spec.ts`, `spacing-token-resolution.spec.ts`
- **Page file:** [`apps/web/app/billing/page.tsx`](../../../apps/web/app/billing/page.tsx)
- **Known:** Read

<a id="page-billing-invoices"></a>

### `/billing/invoices` Invoices and receipts

The invoices of a plan paid by card and the receipts of bought credits, newest first.

- **A person can:**
  - Open an invoice or its PDF
  - Open a receipt
  - Go back to billing
- **Needs:** A signed-in account. Plans from a store or an organization have no invoice here.
- **On a narrow window:** Below 768 px each row of a table becomes three short lines, so nothing scrolls sideways.
- **Sign-in:** Yes: the proxy and `app/billing/layout.tsx` check it.
- **Also checked:** the current terms are accepted, or, for an account without a decision about its age, nothing: it gets only its data, its deletion and its subscription (`openAccountPages`).
- **Title:** "Invoices and receipts"
- **Layouts:** `app/layout.tsx` > `app/billing/layout.tsx`
- **Boundaries:** loading `app/billing/invoices/loading.tsx`; error `app/billing/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`PageTitle`](../../../apps/web/shared/components/PaneTitle.tsx), [`InvoiceList`](../../../apps/web/app/billing/invoices/InvoiceList.tsx), [`BillingPaymentHistory`](../../../apps/web/features/billing/components/BillingPaymentHistory.tsx)
- **Rendered:** On the server
- **Tests:** in a browser, started by hand `phone-layout-rules.spec.ts`, `study-and-invoices.spec.ts`
- **Page file:** [`apps/web/app/billing/invoices/page.tsx`](../../../apps/web/app/billing/invoices/page.tsx)
- **Known:** Seen

<a id="page-code"></a>

### `/code` Code

A person hands a coding task to AGI, which works on it in a cloud environment.

- **A person can:**
  - Describe a task and start it
  - Choose a repository and branch
  - Choose the internet access
  - Choose the model and what AGI may do alone
  - Open, filter, rename, archive or delete earlier chats
- **Needs:** A plan that includes Code in the cloud, cloud environments on the server, and GitHub for private repositories.
- **On a narrow window:** Below 900 px the list is a drawer; on a phone the box stands at the foot and the words in the row under it become icons.
- **Sign-in:** Yes: the proxy and `app/code/layout.tsx` check it.
- **Also checked:** the account is not refused; the current terms are accepted; the person is confirmed as an adult.
- **Title:** "Code"
- **Layouts:** `app/layout.tsx` > `app/code/layout.tsx`
- **Boundaries:** loading `app/code/loading.tsx`; error `app/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`CloudCodePage`](../../../apps/web/features/code/CodeTab.tsx)
- **Rendered:** On the server
- **Tests:** in a browser, started by hand `agents-pages.spec.ts`, `code-github-repository.spec.ts`, `code-home-short-screen.spec.ts`, `code-menu-digit-shortcuts.spec.ts`, `notebook.spec.ts` and 2 more
- **Page file:** [`apps/web/app/code/page.tsx`](../../../apps/web/app/code/page.tsx)
- **Known:** Seen

<a id="page-code-sessionId"></a>

### `/code/[sessionId]` A chat in Code

One coding task with its steps, answers, changed files and terminal.

- **A person can:**
  - Send the next message or stop
  - Allow or deny a command
  - Read, discard or commit changes
  - Open a pull request
  - Open files
  - Share, close, archive or delete the chat
- **Needs:** The chat has to belong to the person, and its cloud environment has to exist to go on working.
- **On a narrow window:** At 900 px and less the changes stand under the transcript.
- **Sign-in:** Yes: the proxy and `app/code/layout.tsx` check it.
- **Also checked:** the account is not refused; the current terms are accepted; the person is confirmed as an adult.
- **Title:** "Code"
- **Layouts:** `app/layout.tsx` > `app/code/layout.tsx`
- **Boundaries:** loading `app/code/loading.tsx`; error `app/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`CloudCodePage`](../../../apps/web/features/code/CodeTab.tsx)
- **Rendered:** On the server
- **Tests:** none names it
- **Page file:** [`apps/web/app/code/[sessionId]/page.tsx`](../../../apps/web/app/code/[sessionId]/page.tsx)
- **Known:** Read

<a id="page-code-sessionId-security"></a>

### `/code/[sessionId]/security` Security scan

Looks for vulnerabilities in the repository of a chat and proposes a fix for each.

- **A person can:**
  - Choose folder, model and effort
  - Agree that files are sent
  - Start the scan
  - Approve or dismiss a finding
- **Needs:** A chat with a repository, a working cloud environment and a model.
- **On a narrow window:** One column at every width.
- **Sign-in:** Yes: the proxy and `app/code/layout.tsx` check it.
- **Also checked:** the account is not refused; the current terms are accepted; the person is confirmed as an adult.
- **Title:** "Security scan | Code"
- **Layouts:** `app/layout.tsx` > `app/code/layout.tsx`
- **Boundaries:** loading `app/code/loading.tsx`; error `app/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`SecurityScanPage`](../../../apps/web/features/security-scan/components/SecurityScanPage.tsx)
- **Rendered:** On the server
- **Tests:** in a browser, started by hand `code-security-scan.spec.ts`
- **Page file:** [`apps/web/app/code/[sessionId]/security/page.tsx`](../../../apps/web/app/code/[sessionId]/security/page.tsx)
- **Known:** Read

<a id="page-code-computer"></a>

### `/code/computer` Your computer

Will send a task to AGI Desktop on the person's own computer. Today it says that this is coming soon.

- **A person can:**
  - Go back to Code
- **Needs:** The release switch of remote control, and a paired computer once it is on.
- **On a narrow window:** The list at the left becomes a drawer below 900 px.
- **Sign-in:** Yes: the proxy and `app/code/layout.tsx` check it.
- **Also checked:** the account is not refused; the current terms are accepted; the person is confirmed as an adult.
- **Title:** "Your computer | Code"
- **Layouts:** `app/layout.tsx` > `app/code/layout.tsx`
- **Boundaries:** loading `app/code/loading.tsx`; error `app/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`RemoteComputerScreen`](../../../apps/web/features/remote-dispatch/components/RemoteComputerPage.tsx)
- **Rendered:** On the server
- **Tests:** in a browser, started by hand `phone-layout-rules.spec.ts`, `signed-in-page-routes.spec.ts`
- **Page file:** [`apps/web/app/code/computer/page.tsx`](../../../apps/web/app/code/computer/page.tsx)
- **Known:** Seen

<a id="page-code-shared-token"></a>

### `/code/shared/[token]` A shared Code chat

A coding chat that somebody shared, to read only.

- **A person can:**
  - Read the transcript
  - Open Code
- **Needs:** A signed-in account that the owner's choice includes: the workspace or everybody with the link.
- **On a narrow window:** The list at the left becomes a drawer below 900 px.
- **Sign-in:** Yes: the proxy and `app/code/layout.tsx` check it.
- **Also checked:** the account is not refused; the current terms are accepted; the person is confirmed as an adult.
- **Title:** "Shared chat"
- **Layouts:** `app/layout.tsx` > `app/code/layout.tsx`
- **Boundaries:** loading `app/code/loading.tsx`; error `app/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`SharedCodeSessionPage`](../../../apps/web/features/code/SharedCodeSessionPage.tsx)
- **Rendered:** On the server
- **Tests:** in a browser, started by hand `signed-in-page-routes.spec.ts`
- **Page file:** [`apps/web/app/code/shared/[token]/page.tsx`](../../../apps/web/app/code/shared/[token]/page.tsx)
- **Known:** Read

<a id="page-connect-deviceType"></a>

### `/connect/[deviceType]` Connect an app

Explains how to finish signing in from one app and leads to the page that takes the code.

- **A person can:**
  - Go to the code page
  - Go home, for an app it does not know
- **Needs:** Nothing beyond the page itself.
- **On a narrow window:** The card takes the width of the window; the two marks keep their place on its top edge.
- **Sign-in:** No.
- **Title:** "Device sign-in"
- **Layouts:** `app/layout.tsx` > `app/connect/[deviceType]/layout.tsx`
- **Boundaries:** loading none; error `app/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`LinkedCard`](../../../apps/web/features/site/entry/LinkedCard.tsx), [`EntryPage`](../../../apps/web/features/site/entry/EntryPage.tsx)
- **Rendered:** In the browser
- **Tests:** in a browser, signed out, by CI `public-route-inventory.spec.ts`; in a browser, started by hand `matrix/public-runtime-proof.spec.ts`
- **Page file:** [`apps/web/app/connect/[deviceType]/page.tsx`](../../../apps/web/app/connect/[deviceType]/page.tsx)
- **Known:** Seen

<a id="page-dev-agi-code-prompts"></a>

### `/dev/agi-code-prompts` Preview: questions of Code

Shows the questions and permission cards of Code with made-up data.

- **A person can:**
  - Choose a state with ?view=
- **Needs:** A development build. A production build answers not found.
- **On a narrow window:** Not measured: the page exists only outside a production build.
- **Sign-in:** No.
- **Also checked:** a development build.
- **Title:** none of its own; the site's default is "AGI Workforce: one AI workspace for models from many makers"
- **Layouts:** `app/layout.tsx` > `app/dev/layout.tsx`
- **Boundaries:** loading none; error `app/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`PromptsHarness`](../../../apps/web/app/dev/agi-code-prompts/PromptsHarness.tsx)
- **Rendered:** On the server
- **Tests:** none names it
- **Page file:** [`apps/web/app/dev/agi-code-prompts/page.tsx`](../../../apps/web/app/dev/agi-code-prompts/page.tsx)
- **Known:** Read

<a id="page-dev-inline-toolcall-demo"></a>

### `/dev/inline-toolcall-demo` Preview: tool calls

Shows the rows for tool calls and the web search card.

- **A person can:**
  - Look at the states
- **Needs:** A development build. A production build answers not found.
- **On a narrow window:** Not measured: the page exists only outside a production build.
- **Sign-in:** No.
- **Also checked:** a development build.
- **Title:** none of its own; the site's default is "AGI Workforce: one AI workspace for models from many makers"
- **Layouts:** `app/layout.tsx` > `app/dev/layout.tsx`
- **Boundaries:** loading none; error `app/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`InlineToolCallGroup`](../../../packages/ui/unified-chat/src/components/InlineToolCallGroup.tsx), [`InlineToolCall`](../../../packages/ui/unified-chat/src/components/InlineToolCall.tsx), [`WebSearchCard`](../../../packages/ui/unified-chat/src/components/WebSearchCard.tsx)
- **Rendered:** In the browser
- **Tests:** beside the page `page.test.tsx`; in a browser, signed out, by CI `dev-design-studies.spec.ts`
- **Page file:** [`apps/web/app/dev/inline-toolcall-demo/page.tsx`](../../../apps/web/app/dev/inline-toolcall-demo/page.tsx)
- **Known:** Read

<a id="page-dev-mockup-fidelity"></a>

### `/dev/mockup-fidelity` Preview: small pictures of the apps

Shows the drawn apps of the public pages next to each other.

- **A person can:**
  - Look at the pictures
- **Needs:** A development build. A production build answers not found.
- **On a narrow window:** Not measured: the page exists only outside a production build.
- **Sign-in:** No.
- **Also checked:** a development build.
- **Title:** "Mockup fidelity"
- **Layouts:** `app/layout.tsx` > `app/dev/layout.tsx`
- **Boundaries:** loading none; error `app/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`WebAppPreview`](../../../apps/web/features/marketing/components/app-preview/AppPreviews.tsx), [`DesktopAppPreview`](../../../apps/web/features/marketing/components/app-preview/AppPreviews.tsx), [`TerminalAppPreview`](../../../apps/web/features/marketing/components/app-preview/AppPreviews.tsx), [`ChromeAppPreview`](../../../apps/web/features/marketing/components/app-preview/AppPreviews.tsx), [`SidePanelPreview`](../../../apps/web/features/marketing/components/app-preview/AppPreviews.tsx), [`EditorAppPreview`](../../../apps/web/features/marketing/components/app-preview/AppPreviews.tsx), [`PhoneAppPreview`](../../../apps/web/features/marketing/components/app-preview/AppPreviews.tsx), [`ArtifactScenePreview`](../../../apps/web/features/marketing/components/app-preview/ScenePreviews.tsx), [`ProjectScenePreview`](../../../apps/web/features/marketing/components/app-preview/ScenePreviews.tsx), [`MemoryScenePreview`](../../../apps/web/features/marketing/components/app-preview/ScenePreviews.tsx), [`ResearchScenePreview`](../../../apps/web/features/marketing/components/app-preview/ScenePreviews.tsx), [`ApprovalScenePreview`](../../../apps/web/features/marketing/components/app-preview/ScenePreviews.tsx) and 3 more
- **Rendered:** On the server
- **Tests:** in a browser, signed out, by CI `dev-design-studies.spec.ts`
- **Page file:** [`apps/web/app/dev/mockup-fidelity/page.tsx`](../../../apps/web/app/dev/mockup-fidelity/page.tsx)
- **Known:** Read

<a id="page-dev-renderer-probe"></a>

### `/dev/renderer-probe` Preview: text of answers

Shows the renderer of answers with test text.

- **A person can:**
  - Look at the result
- **Needs:** A development build. A production build answers not found.
- **On a narrow window:** Not measured: the page exists only outside a production build.
- **Sign-in:** No.
- **Also checked:** a development build.
- **Title:** none of its own; the site's default is "AGI Workforce: one AI workspace for models from many makers"
- **Layouts:** `app/layout.tsx` > `app/dev/layout.tsx`
- **Boundaries:** loading none; error `app/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`RendererProbe`](../../../apps/web/app/dev/renderer-probe/RendererProbe.tsx)
- **Rendered:** On the server
- **Tests:** in a browser, signed out, by CI `chat-rendering-regression.spec.ts`, `dev-design-studies.spec.ts`
- **Page file:** [`apps/web/app/dev/renderer-probe/page.tsx`](../../../apps/web/app/dev/renderer-probe/page.tsx)
- **Known:** Read

<a id="page-dev-rich-blocks-probe"></a>

### `/dev/rich-blocks-probe` Preview: long cards

Shows writing and email cards inside a scrolling transcript.

- **A person can:**
  - Scroll the transcript
- **Needs:** A development build. A production build answers not found.
- **On a narrow window:** Not measured: the page exists only outside a production build.
- **Sign-in:** No.
- **Also checked:** a development build.
- **Title:** none of its own; the site's default is "AGI Workforce: one AI workspace for models from many makers"
- **Layouts:** `app/layout.tsx` > `app/dev/layout.tsx`
- **Boundaries:** loading none; error `app/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`MarkdownContent`](../../../packages/ui/unified-chat/src/components/markdown/MarkdownContent.tsx)
- **Rendered:** In the browser
- **Tests:** in a browser, signed out, by CI `rich-blocks-sticky.spec.ts`
- **Page file:** [`apps/web/app/dev/rich-blocks-probe/page.tsx`](../../../apps/web/app/dev/rich-blocks-probe/page.tsx)
- **Known:** Read

<a id="page-dev-token-probe"></a>

### `/dev/token-probe` Preview: tokens

Draws a block for each colour, radius and shadow token, for a check to read.

- **A person can:**
  - Look at the blocks
- **Needs:** A development build. A production build answers not found.
- **On a narrow window:** Not measured: the page exists only outside a production build.
- **Sign-in:** No.
- **Also checked:** a development build.
- **Title:** none of its own; the site's default is "AGI Workforce: one AI workspace for models from many makers"
- **Layouts:** `app/layout.tsx` > `app/dev/layout.tsx`
- **Boundaries:** loading none; error `app/error.tsx`; not found `app/not-found.tsx`
- **Rendered:** On the server
- **Tests:** in a browser, signed out, by CI `dev-design-studies.spec.ts`
- **Page file:** [`apps/web/app/dev/token-probe/page.tsx`](../../../apps/web/app/dev/token-probe/page.tsx)
- **Known:** Read

<a id="page-developers"></a>

### `/developers` Developer console

Keys, limits and a place to try requests for people who use the API.

- **A person can:**
  - Create and delete keys
  - Group keys into projects with a limit
  - Send a test request
  - Keep and test prompts
  - Read the request log
  - Manage webhooks
- **Needs:** A signed-in account. Keys need a plan with the public API.
- **On a narrow window:** The list at the left becomes a drawer below 900 px.
- **Sign-in:** Yes: the proxy checks only that a session cookie is there; the requests of the page check the session.
- **Title:** "Developer console"
- **Layouts:** `app/layout.tsx` > `app/developers/layout.tsx`
- **Boundaries:** loading `app/developers/loading.tsx`; error `app/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`WebAppShell`](../../../apps/web/shared/components/layout/WebAppShell.tsx), [`DeveloperConsolePage`](../../../apps/web/features/developers/components/DeveloperConsolePage.tsx)
- **Rendered:** On the server
- **Tests:** in a browser, started by hand `signed-in-page-routes.spec.ts`
- **Page file:** [`apps/web/app/developers/page.tsx`](../../../apps/web/app/developers/page.tsx)
- **Known:** Seen

<a id="page-device-auth"></a>

### `/device-auth` Redirect

An old address of the page that approves an app.

- **Sends the visitor to:** /auth/device
- **Sign-in:** No.
- **Layouts:** `app/layout.tsx`
- **Boundaries:** loading `app/device-auth/loading.tsx`; error `app/device-auth/error.tsx`; not found `app/not-found.tsx`
- **Rendered:** On the server
- **Page file:** [`apps/web/app/device-auth/page.tsx`](../../../apps/web/app/device-auth/page.tsx)

<a id="page-github-connect"></a>

### `/github/connect` Check before connecting GitHub

Names the account that GitHub would be connected to and warns against a link sent by somebody else.

- **A person can:**
  - Continue to GitHub
- **Needs:** A connection started in an app a short time ago, and a configured GitHub app.
- **On a narrow window:** The card takes the width of the window; the two marks keep their place on its top edge.
- **Sign-in:** No.
- **Title:** "Connect GitHub"
- **Layouts:** `app/layout.tsx`
- **Boundaries:** loading `app/github/connect/loading.tsx`; error `app/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`EntryPage`](../../../apps/web/features/site/entry/EntryPage.tsx), [`LinkedCard`](../../../apps/web/features/site/entry/LinkedCard.tsx)
- **Rendered:** On the server; `dynamic` is `force-dynamic`
- **Tests:** beside the page `page.test.tsx`
- **Page file:** [`apps/web/app/github/connect/page.tsx`](../../../apps/web/app/github/connect/page.tsx)
- **Known:** Seen

<a id="page-github-installed"></a>

### `/github/installed` Finish on the phone

GitHub returns here when the connection was started on a phone, and the page sends the person back to that phone.

- **A person can:**
  - Read what to do next
- **Needs:** Nothing beyond the page itself.
- **On a narrow window:** The card takes the width of the window; the two marks keep their place on its top edge.
- **Sign-in:** No.
- **Title:** "Finish in the app"
- **Layouts:** `app/layout.tsx`
- **Boundaries:** loading `app/github/loading.tsx`; error `app/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`EntryPage`](../../../apps/web/features/site/entry/EntryPage.tsx), [`ForgetReturnedCode`](../../../apps/web/app/github/installed/ForgetReturnedCode.tsx), [`LinkedCard`](../../../apps/web/features/site/entry/LinkedCard.tsx)
- **Rendered:** On the server
- **Tests:** in a browser, signed out, by CI `signed-out-entry-pages.spec.ts`
- **Page file:** [`apps/web/app/github/installed/page.tsx`](../../../apps/web/app/github/installed/page.tsx)
- **Known:** Seen

<a id="page-invite"></a>

### `/invite` Workspace invitation

A person accepts or declines an invitation to a workspace.

- **A person can:**
  - Sign in or create an account
  - Accept the invitation
  - Decline it, after a question
- **Needs:** The private token of the invitation and a session with the invited address.
- **On a narrow window:** The card takes the width of the window; the two marks keep their place on its top edge.
- **Sign-in:** To finish: anyone can open it; the page asks for sign-in where it needs one.
- **Title:** "Team invitation"
- **Layouts:** `app/layout.tsx` > `app/invite/layout.tsx`
- **Boundaries:** loading none; error `app/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`TeamInvitationAcceptance`](../../../apps/web/features/teams/components/TeamInvitationAcceptance.tsx)
- **Rendered:** On the server
- **Tests:** in a browser, signed out, by CI `qa-14-public-route-contrast.spec.ts`
- **Page file:** [`apps/web/app/invite/page.tsx`](../../../apps/web/app/invite/page.tsx)
- **Known:** Seen

<a id="page-login"></a>

### `/login` Sign in

A person proves who they are with a provider, a passkey, a password or a code by email. The same screen as sign-up: the account decides the next step.

- **A person can:**
  - Continue with a provider or a passkey
  - Enter an email address
  - Enter a password or a code
  - Reset a forgotten password
  - Confirm a second factor
  - Go to account recovery
- **Needs:** The identity provider, the providers the deployment configured, and a security check in the browser. Someone already signed in is sent on.
- **On a narrow window:** The card takes the width of the window less 16 px on each side.
- **Sign-in:** No.
- **Title:** "Sign in"
- **Layouts:** `app/layout.tsx` > `app/login/layout.tsx`
- **Boundaries:** loading `app/login/loading.tsx`; error `app/login/error.tsx`; not found `app/not-found.tsx`
- **Rendered:** On the server
- **Tests:** beside the page `page.test.tsx`; in a browser, signed out, by CI `app-pages.spec.ts`, `auth-accessibility.spec.ts`, `auth-flow-states.spec.ts`, `public-auth-clean.spec.ts`, `public-first-viewport.spec.ts` and 4 more; in a browser, started by hand `matrix/public-frontend-baseline.spec.ts`, `operator-console.spec.ts`, `phone-layout-rules.spec.ts`, `workspace-console.spec.ts`
- **Page file:** [`apps/web/app/login/page.tsx`](../../../apps/web/app/login/page.tsx)
- **Known:** Read

<a id="page-login-complete"></a>

### `/login/complete` Finish signing in

Decides after the credentials what still stands between the person and the product: a refused account, an unconfirmed address, age, or terms.

- **A person can:**
  - Confirm the email address with a code
  - Confirm the age
  - Accept the terms, and product mail if wanted
  - Appeal a suspension
  - Sign out
- **Needs:** A session. Without one it clears the stale session once and leads back to sign-in.
- **On a narrow window:** The card takes the width of the window less 16 px on each side.
- **Sign-in:** No: the page reads the session when there is one and answers accordingly.
- **Title:** "Sign in"
- **Layouts:** `app/layout.tsx` > `app/login/layout.tsx` > `app/login/complete/layout.tsx`
- **Boundaries:** loading `app/login/loading.tsx`; error `app/login/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`AuthLayout`](../../../apps/web/features/auth/AuthLayout.tsx), [`StaleSessionRecovery`](../../../apps/web/app/login/complete/StaleSessionRecovery.tsx), [`AccountAccessNotice`](../../../apps/web/features/auth/AccountAccessNotice.tsx), [`ConfirmEmailStep`](../../../apps/web/features/auth/ConfirmEmailStep.tsx), [`TermsReviewSignOut`](../../../apps/web/app/login/complete/TermsReviewSignOut.tsx), [`AgeIneligibleNotice`](../../../apps/web/features/auth/AgeIneligibleNotice.tsx), [`AgeConfirmationStep`](../../../apps/web/features/auth/AgeConfirmationStep.tsx), [`ContinueWithCurrentTerms`](../../../apps/web/app/signup/complete/RecordTermsAcceptance.tsx), [`AuthStepFrame`](../../../apps/web/features/auth/AuthStepFrame.tsx), [`AccountPolicyLinks`](../../../apps/web/features/auth/AccountPolicyLinks.tsx), [`TermsGate`](../../../apps/web/app/signup/TermsGate.tsx), [`RecordTermsAcceptance`](../../../apps/web/app/signup/complete/RecordTermsAcceptance.tsx)
- **Rendered:** On the server
- **Tests:** beside the page `page.test.tsx`; in a browser, signed out, by CI `qa-14-public-route-contrast.spec.ts`
- **Page file:** [`apps/web/app/login/complete/page.tsx`](../../../apps/web/app/login/complete/page.tsx)
- **Known:** Read

<a id="page-login-not-me"></a>

### `/login/not-me` Turn off Advanced Account Security

Reached from the email that says the protection was turned on: a person who did not do it turns it off without a passkey.

- **A person can:**
  - Turn off the protection, after a question that names what is lost
- **Needs:** The token in the address of the email. Without it the page says that the link is incomplete.
- **On a narrow window:** The card takes the width of the window less 16 px on each side.
- **Sign-in:** No.
- **Title:** "Turn off Advanced Account Security"
- **Layouts:** `app/layout.tsx` > `app/login/layout.tsx`
- **Boundaries:** loading `app/login/loading.tsx`; error `app/login/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`AuthLayout`](../../../apps/web/features/auth/AuthLayout.tsx), [`AuthStepFrame`](../../../apps/web/features/auth/AuthStepFrame.tsx), [`AccountSecurityUndo`](../../../apps/web/features/account-security/components/AccountSecurityUndo.tsx)
- **Rendered:** On the server; `dynamic` is `force-dynamic`
- **Tests:** in a browser, signed out, by CI `public-account-pages.spec.ts`
- **Page file:** [`apps/web/app/login/not-me/page.tsx`](../../../apps/web/app/login/not-me/page.tsx)
- **Known:** Seen

<a id="page-login-verify"></a>

### `/login/verify` Verify with a passkey

Asks an account with Advanced Account Security for a passkey or security key before the session may be used.

- **A person can:**
  - Continue with a passkey or security key
  - Start or finish recovery with a recovery key
  - Sign out
- **Needs:** A session of such an account and a browser that can use passkeys. A session that passes is sent on.
- **On a narrow window:** The card takes the width of the window less 16 px on each side.
- **Sign-in:** Yes: the page checks it.
- **Title:** "Verify it's you"
- **Layouts:** `app/layout.tsx` > `app/login/layout.tsx` > `app/login/verify/layout.tsx`
- **Boundaries:** loading `app/login/loading.tsx`; error `app/login/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`AuthLayout`](../../../apps/web/features/auth/AuthLayout.tsx), [`AuthStepFrame`](../../../apps/web/features/auth/AuthStepFrame.tsx), [`AccountSecurityHandoff`](../../../apps/web/features/account-security/components/AccountSecurityHandoff.tsx), [`AccountSecurityVerify`](../../../apps/web/features/account-security/components/AccountSecurityVerify.tsx)
- **Rendered:** On the server; `dynamic` is `force-dynamic`
- **Tests:** in a browser, signed out, by CI `public-account-pages.spec.ts`
- **Page file:** [`apps/web/app/login/verify/page.tsx`](../../../apps/web/app/login/verify/page.tsx)
- **Known:** Read

<a id="page-models"></a>

### `/models` Models

Every model the plan can reach, with its abilities, to choose or compare.

- **A person can:**
  - Search and filter
  - Mark favourites
  - Compare models in a table
  - Try a model in a chat
- **Needs:** A signed-in account and the list of models of its plan.
- **On a narrow window:** The list at the left becomes a drawer below 900 px. The cards become one column.
- **Sign-in:** Yes: the proxy checks only that a session cookie is there; the requests of the page check the session.
- **Title:** "Models"
- **Layouts:** `app/layout.tsx` > `app/models/layout.tsx`
- **Boundaries:** loading none; error `app/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`WebAppShell`](../../../apps/web/shared/components/layout/WebAppShell.tsx), [`ModelsPage`](../../../apps/web/features/models/components/ModelsPage.tsx)
- **Rendered:** On the server
- **Tests:** in a browser, started by hand `nav-verification.spec.ts`, `phone-layout-rules.spec.ts`
- **Page file:** [`apps/web/app/models/page.tsx`](../../../apps/web/app/models/page.tsx)
- **Known:** Seen

<a id="page-models-compare"></a>

### `/models/compare` Compare answers

One prompt to two or three models, with the answers side by side. Nothing is saved.

- **A person can:**
  - Choose the models
  - Send the prompt
  - Copy an answer
  - Go on in a chat with one model
- **Needs:** At least two models in the plan. Each answer counts as a message.
- **On a narrow window:** The list at the left becomes a drawer below 900 px. The answers stand under each other.
- **Sign-in:** Yes: the proxy checks only that a session cookie is there; the requests of the page check the session.
- **Title:** "Compare answers"
- **Layouts:** `app/layout.tsx` > `app/models/layout.tsx`
- **Boundaries:** loading `app/models/compare/loading.tsx`; error `app/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`WebAppShell`](../../../apps/web/shared/components/layout/WebAppShell.tsx), [`CompareAnswersPage`](../../../apps/web/features/models/components/CompareAnswersPage.tsx)
- **Rendered:** On the server
- **Tests:** in a browser, started by hand `phone-layout-rules.spec.ts`, `signed-in-page-routes.spec.ts`
- **Page file:** [`apps/web/app/models/compare/page.tsx`](../../../apps/web/app/models/compare/page.tsx)
- **Known:** Seen

<a id="page-open-target-id"></a>

### `/open/[target]/[id]` Open a link from a notification

Leads to the thing a notification is about, or says that it was deleted, has ended, or belongs to another account or workspace.

- **A person can:**
  - Go to the list the thing belongs to
- **Needs:** A signed-in account. The server decides whether the thing can be opened.
- **On a narrow window:** The frame of the app applies: the list becomes a drawer.
- **Sign-in:** Yes: the proxy and the page check it.
- **Title:** "Opening link"
- **Layouts:** `app/layout.tsx` > `app/open/layout.tsx`
- **Boundaries:** loading none; error `app/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`WebAppShell`](../../../apps/web/shared/components/layout/WebAppShell.tsx), [`ProductLinkUnavailable`](../../../apps/web/features/notifications/components/ProductLinkUnavailable.tsx)
- **Rendered:** On the server; `dynamic` is `force-dynamic`
- **Tests:** in a browser, started by hand `agi-agents-journey.spec.ts`
- **Page file:** [`apps/web/app/open/[target]/[id]/page.tsx`](../../../apps/web/app/open/[target]/[id]/page.tsx)
- **Known:** Read

<a id="page-operator-support"></a>

### `/operator/support` Redirect

An old address of the support desk.

- **Sends the visitor to:** /admin/support
- **Sign-in:** Yes: the proxy checks only that a session cookie is there; the page it leads to decides the rest.
- **Layouts:** `app/layout.tsx` > `app/operator/layout.tsx`
- **Boundaries:** loading `app/operator/loading.tsx`; error `app/error.tsx`; not found `app/not-found.tsx`
- **Rendered:** On the server; `dynamic` is `force-dynamic`
- **Page file:** [`apps/web/app/operator/support/page.tsx`](../../../apps/web/app/operator/support/page.tsx)

<a id="page-pair"></a>

### `/pair` Pair a phone

Will explain how to connect a phone with a computer. Today it says that pairing is coming soon.

- **A person can:**
  - See where the phone app is available
- **Needs:** The release switch of remote control decides which text shows.
- **On a narrow window:** The card takes the width of the window; the two marks keep their place on its top edge.
- **Sign-in:** No.
- **Title:** "Pair your phone"
- **Layouts:** `app/layout.tsx` > `app/pair/layout.tsx`
- **Boundaries:** loading none; error `app/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`EntryPage`](../../../apps/web/features/site/entry/EntryPage.tsx), [`PairBody`](../../../apps/web/app/pair/PairBody.tsx)
- **Rendered:** On the server
- **Tests:** in a browser, signed out, by CI `qa-14-public-route-contrast.spec.ts`
- **Page file:** [`apps/web/app/pair/page.tsx`](../../../apps/web/app/pair/page.tsx)
- **Known:** Seen

<a id="page-pair-code"></a>

### `/pair/[code]` Pair a phone with a code

The address a pairing code leads to. It shows the same card as the page without a code.

- **A person can:**
  - See where the phone app is available
- **Needs:** The release switch of remote control decides which text shows.
- **On a narrow window:** The card takes the width of the window; the two marks keep their place on its top edge.
- **Sign-in:** No.
- **Title:** "Pair your phone"
- **Layouts:** `app/layout.tsx` > `app/pair/layout.tsx`
- **Boundaries:** loading none; error `app/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`EntryPage`](../../../apps/web/features/site/entry/EntryPage.tsx), [`PairBody`](../../../apps/web/app/pair/PairBody.tsx)
- **Rendered:** On the server
- **Tests:** none names it
- **Page file:** [`apps/web/app/pair/[code]/page.tsx`](../../../apps/web/app/pair/[code]/page.tsx)
- **Known:** Seen

<a id="page-session-expired"></a>

### `/session-expired` Session expired

Says that the sign-in is over, after trying to renew it, at most SESSION_RECOVERY_BUDGET times, and leads back to the page the person was on.

- **A person can:**
  - Sign in again
- **Needs:** Nothing beyond the page itself.
- **On a narrow window:** The card takes the width of the window less 16 px on each side.
- **Sign-in:** No.
- **Title:** "Session expired"
- **Layouts:** `app/layout.tsx`
- **Boundaries:** loading `app/session-expired/loading.tsx`; error `app/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`EntryPage`](../../../apps/web/features/site/entry/EntryPage.tsx), [`EntryCard`](../../../apps/web/features/site/entry/EntryPage.tsx), [`SessionRecovery`](../../../apps/web/app/session-expired/SessionRecovery.tsx)
- **Rendered:** On the server
- **Tests:** beside the page `__tests__/SessionRecovery.test.tsx`; in a browser, signed out, by CI `qa-14-public-route-contrast.spec.ts`
- **Page file:** [`apps/web/app/session-expired/page.tsx`](../../../apps/web/app/session-expired/page.tsx)
- **Known:** Seen

<a id="page-settings"></a>

### `/settings` Settings

Opens the settings window on General over the chat.

- **A person can:**
  - Choose an entry
  - Search for a setting
  - Close the window
- **Needs:** A signed-in account.
- **On a narrow window:** From 768 px a window over the chat with its list at the left; below that the whole screen with the entries in one line at the top.
- **Sign-in:** Yes: the proxy and `app/settings/layout.tsx` check it.
- **Also checked:** the current terms are accepted, or, for an account without a decision about its age, nothing: it gets only its data, its deletion and its subscription (`openAccountPages`).
- **Title:** none of its own; the site's default is "AGI Workforce: one AI workspace for models from many makers"
- **Layouts:** `app/layout.tsx` > `app/settings/layout.tsx`
- **Boundaries:** loading `app/settings/loading.tsx`; error `app/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`SettingsModalRedirect`](../../../apps/web/features/settings/components/SettingsModalRedirect.tsx)
- **Rendered:** In the browser
- **Tests:** beside the page `__tests__/AgeRefusedAccount.test.tsx`; in a browser, started by hand `qa-17-authenticated-contrast.spec.ts`
- **Page file:** [`apps/web/app/settings/page.tsx`](../../../apps/web/app/settings/page.tsx)
- **Known:** Seen

<a id="page-settings-section"></a>

### `/settings/[section]` Settings: any other section

Opens the settings window on the section the address names, such as appearance, keyboard, personalization, wellbeing, plugins or help. A section of AGI Desktop opens General; an unknown name is not found.

- **A person can:**
  - Use the section
- **Needs:** A signed-in account.
- **On a narrow window:** From 768 px a window over the chat with its list at the left; below that the whole screen with the entries in one line at the top.
- **Sign-in:** Yes: the proxy and `app/settings/layout.tsx` check it.
- **Also checked:** the current terms are accepted, or, for an account without a decision about its age, nothing: it gets only its data, its deletion and its subscription (`openAccountPages`).
- **Title:** none of its own; the site's default is "AGI Workforce: one AI workspace for models from many makers"
- **Layouts:** `app/layout.tsx` > `app/settings/layout.tsx`
- **Boundaries:** loading `app/settings/loading.tsx`; error `app/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`SettingsModalRedirect`](../../../apps/web/features/settings/components/SettingsModalRedirect.tsx)
- **Rendered:** In the browser
- **Tests:** beside the page `page.test.tsx`; in a browser, started by hand `qa-04-ui-sweep.spec.ts`, `qa-17-authenticated-contrast.spec.ts`, `settings-deep-links.spec.ts`, `support-messenger-app-entry.spec.ts`
- **Page file:** [`apps/web/app/settings/[section]/page.tsx`](../../../apps/web/app/settings/[section]/page.tsx)
- **Known:** Seen

<a id="page-settings-account"></a>

### `/settings/account` Settings: Account and security

Everything about access: address, sign-in methods, devices, sessions, keys and the end of the account.

- **A person can:**
  - Change the email address
  - Manage passkeys, password and second factor
  - End sessions and unlink devices
  - Create API keys
  - Schedule or cancel the deletion of the account
- **Needs:** A signed-in account. Changes to sign-in ask to confirm the identity; API keys need a plan with the public API.
- **On a narrow window:** From 768 px a window over the chat with its list at the left; below that the whole screen with the entries in one line at the top.
- **Sign-in:** Yes: the proxy and `app/settings/layout.tsx` check it.
- **Also checked:** the current terms are accepted, or, for an account without a decision about its age, nothing: it gets only its data, its deletion and its subscription (`openAccountPages`).
- **Title:** none of its own; the site's default is "AGI Workforce: one AI workspace for models from many makers"
- **Layouts:** `app/layout.tsx` > `app/settings/layout.tsx`
- **Boundaries:** loading `app/settings/loading.tsx`; error `app/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`EmbeddedAccountPage`](../../../apps/web/features/settings/components/EmbeddedAccountPage.tsx), [`SettingsModalRedirect`](../../../apps/web/features/settings/components/SettingsModalRedirect.tsx)
- **Rendered:** In the browser
- **Tests:** in a browser, started by hand `phone-layout-rules.spec.ts`, `qa-04-ui-sweep.spec.ts`, `qa-06-dialogs.spec.ts`, `qa-17-authenticated-contrast.spec.ts`, `settings-model-accessibility.spec.ts` and 1 more
- **Page file:** [`apps/web/app/settings/account/page.tsx`](../../../apps/web/app/settings/account/page.tsx)
- **Known:** Seen

<a id="page-settings-ads"></a>

### `/settings/ads` Ads controls

The history of ads a person saw, with hidden ads and topics. The only settings page outside the window.

- **A person can:**
  - Look at the history
  - Hide or show topics
  - Delete the ads data, after a question
- **Needs:** An account that sees ads or still holds ads data. Everybody else gets the not-found page.
- **On a narrow window:** One column at every width.
- **Sign-in:** Yes: the proxy and `app/settings/layout.tsx` check it.
- **Also checked:** the current terms are accepted, or, for an account without a decision about its age, nothing: it gets only its data, its deletion and its subscription (`openAccountPages`).
- **Title:** built for each address by `generateMetadata` in `app/settings/ads/page.tsx`
- **Layouts:** `app/layout.tsx` > `app/settings/layout.tsx`
- **Boundaries:** loading `app/settings/loading.tsx`; error `app/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`AdsControls`](../../../apps/web/features/ads/AdsControls.tsx)
- **Rendered:** On the server; `dynamic` is `force-dynamic`
- **Tests:** beside the page `page.test.tsx`
- **Page file:** [`apps/web/app/settings/ads/page.tsx`](../../../apps/web/app/settings/ads/page.tsx)
- **Known:** Read

<a id="page-settings-archived"></a>

### `/settings/archived` Settings: Archived chats

Chats that were taken out of the list.

- **A person can:**
  - Restore a chat
  - Delete one or all, after a question
- **Needs:** A signed-in account.
- **On a narrow window:** From 768 px a window over the chat with its list at the left; below that the whole screen with the entries in one line at the top.
- **Sign-in:** Yes: the proxy and `app/settings/layout.tsx` check it.
- **Also checked:** the current terms are accepted, or, for an account without a decision about its age, nothing: it gets only its data, its deletion and its subscription (`openAccountPages`).
- **Title:** none of its own; the site's default is "AGI Workforce: one AI workspace for models from many makers"
- **Layouts:** `app/layout.tsx` > `app/settings/layout.tsx`
- **Boundaries:** loading `app/settings/loading.tsx`; error `app/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`SettingsModalRedirect`](../../../apps/web/features/settings/components/SettingsModalRedirect.tsx)
- **Rendered:** In the browser
- **Tests:** in a browser, started by hand `phone-layout-rules.spec.ts`, `qa-04-ui-sweep.spec.ts`, `qa-17-authenticated-contrast.spec.ts`, `settings-deep-links.spec.ts`
- **Page file:** [`apps/web/app/settings/archived/page.tsx`](../../../apps/web/app/settings/archived/page.tsx)
- **Known:** Seen

<a id="page-settings-billing"></a>

### `/settings/billing` Settings: Billing

The plan, who bills it, payment, invoices, credits and invitations of friends.

- **A person can:**
  - Adjust, cancel or resume the plan
  - Open the payment pages of the provider
  - Buy credits and set auto-reload
  - Open an invoice
- **Needs:** A signed-in account. What is offered depends on who takes the money: our website, a store, an organization or nobody.
- **On a narrow window:** From 768 px a window over the chat with its list at the left; below that the whole screen with the entries in one line at the top.
- **Sign-in:** Yes: the proxy and `app/settings/layout.tsx` check it.
- **Also checked:** the current terms are accepted, or, for an account without a decision about its age, nothing: it gets only its data, its deletion and its subscription (`openAccountPages`).
- **Title:** none of its own; the site's default is "AGI Workforce: one AI workspace for models from many makers"
- **Layouts:** `app/layout.tsx` > `app/settings/layout.tsx`
- **Boundaries:** loading `app/settings/loading.tsx`; error `app/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`SettingsModalRedirect`](../../../apps/web/features/settings/components/SettingsModalRedirect.tsx)
- **Rendered:** In the browser
- **Tests:** in a browser, started by hand `phone-layout-rules.spec.ts`, `qa-04-ui-sweep.spec.ts`, `qa-05-responsive.spec.ts`, `qa-17-authenticated-contrast.spec.ts`
- **Page file:** [`apps/web/app/settings/billing/page.tsx`](../../../apps/web/app/settings/billing/page.tsx)
- **Known:** Seen

<a id="page-settings-capabilities"></a>

### `/settings/capabilities` Settings: Capabilities

What AGI may do: code, tools, the default for approvals, lockdown and voice.

- **A person can:**
  - Turn code execution on or off
  - Choose the default for approvals
  - Read the approval history
  - Turn on lockdown mode
  - Choose a voice and dictation
- **Needs:** A signed-in account.
- **On a narrow window:** From 768 px a window over the chat with its list at the left; below that the whole screen with the entries in one line at the top.
- **Sign-in:** Yes: the proxy and `app/settings/layout.tsx` check it.
- **Also checked:** the current terms are accepted, or, for an account without a decision about its age, nothing: it gets only its data, its deletion and its subscription (`openAccountPages`).
- **Title:** none of its own; the site's default is "AGI Workforce: one AI workspace for models from many makers"
- **Layouts:** `app/layout.tsx` > `app/settings/layout.tsx`
- **Boundaries:** loading `app/settings/loading.tsx`; error `app/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`SettingsModalRedirect`](../../../apps/web/features/settings/components/SettingsModalRedirect.tsx)
- **Rendered:** In the browser
- **Tests:** in a browser, started by hand `lockdown-mode.spec.ts`, `phone-layout-rules.spec.ts`, `qa-04-ui-sweep.spec.ts`, `qa-17-authenticated-contrast.spec.ts`, `tool-approval-web-search.spec.ts`
- **Page file:** [`apps/web/app/settings/capabilities/page.tsx`](../../../apps/web/app/settings/capabilities/page.tsx)
- **Known:** Seen

<a id="page-settings-connections"></a>

### `/settings/connections` Settings: Connectors

Opens the list of plugins on its connectors.

- **A person can:**
  - Connect or disconnect a service
  - Open the directory
- **Needs:** A signed-in account, a plan with connectors and a deployment that configured them.
- **On a narrow window:** From 768 px a window over the chat with its list at the left; below that the whole screen with the entries in one line at the top.
- **Sign-in:** Yes: the proxy and `app/settings/layout.tsx` check it.
- **Also checked:** the current terms are accepted, or, for an account without a decision about its age, nothing: it gets only its data, its deletion and its subscription (`openAccountPages`).
- **Title:** none of its own; the site's default is "AGI Workforce: one AI workspace for models from many makers"
- **Layouts:** `app/layout.tsx` > `app/settings/layout.tsx`
- **Boundaries:** loading `app/settings/loading.tsx`; error `app/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`SettingsModalRedirect`](../../../apps/web/features/settings/components/SettingsModalRedirect.tsx), [`SignedOutSurface`](../../../apps/web/shared/components/marketing/SignedOutSurface.tsx)
- **Rendered:** In the browser
- **Tests:** in a browser, started by hand `phone-layout-rules.spec.ts`, `qa-04-ui-sweep.spec.ts`, `qa-15-connector-permissions.spec.ts`, `qa-17-authenticated-contrast.spec.ts`
- **Page file:** [`apps/web/app/settings/connections/page.tsx`](../../../apps/web/app/settings/connections/page.tsx)
- **Known:** Seen

<a id="page-settings-deleted-chats"></a>

### `/settings/deleted-chats` Settings: Recently deleted

Chats that can still be put back.

- **A person can:**
  - Restore a chat
- **Needs:** A signed-in account.
- **On a narrow window:** From 768 px a window over the chat with its list at the left; below that the whole screen with the entries in one line at the top.
- **Sign-in:** Yes: the proxy and `app/settings/layout.tsx` check it.
- **Also checked:** the current terms are accepted, or, for an account without a decision about its age, nothing: it gets only its data, its deletion and its subscription (`openAccountPages`).
- **Title:** none of its own; the site's default is "AGI Workforce: one AI workspace for models from many makers"
- **Layouts:** `app/layout.tsx` > `app/settings/layout.tsx`
- **Boundaries:** loading `app/settings/loading.tsx`; error `app/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`SettingsModalRedirect`](../../../apps/web/features/settings/components/SettingsModalRedirect.tsx)
- **Rendered:** In the browser
- **Tests:** in a browser, started by hand `agi-agents-journey.spec.ts`, `phone-layout-rules.spec.ts`, `qa-04-ui-sweep.spec.ts`, `qa-17-authenticated-contrast.spec.ts`
- **Page file:** [`apps/web/app/settings/deleted-chats/page.tsx`](../../../apps/web/app/settings/deleted-chats/page.tsx)
- **Known:** Seen

<a id="page-settings-general"></a>

### `/settings/general` Settings: General

Profile, what the list shows, default models, how writing and answers behave, appearance and shortcuts.

- **A person can:**
  - Change the name and photo
  - Choose what the list at the left shows
  - Choose default models and effort
  - Create a custom command
  - Choose theme, colour, contrast and text size
  - Change shortcuts
- **Needs:** A signed-in account.
- **On a narrow window:** From 768 px a window over the chat with its list at the left; below that the whole screen with the entries in one line at the top.
- **Sign-in:** Yes: the proxy and `app/settings/layout.tsx` check it.
- **Also checked:** the current terms are accepted, or, for an account without a decision about its age, nothing: it gets only its data, its deletion and its subscription (`openAccountPages`).
- **Title:** none of its own; the site's default is "AGI Workforce: one AI workspace for models from many makers"
- **Layouts:** `app/layout.tsx` > `app/settings/layout.tsx`
- **Boundaries:** loading `app/settings/loading.tsx`; error `app/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`SettingsModalRedirect`](../../../apps/web/features/settings/components/SettingsModalRedirect.tsx)
- **Rendered:** In the browser
- **Tests:** in a browser, started by hand `phone-layout-rules.spec.ts`, `qa-04-ui-sweep.spec.ts`, `qa-05-responsive.spec.ts`, `qa-06-dialogs.spec.ts`, `qa-17-authenticated-contrast.spec.ts`
- **Page file:** [`apps/web/app/settings/general/page.tsx`](../../../apps/web/app/settings/general/page.tsx)
- **Known:** Seen

<a id="page-settings-memory"></a>

### `/settings/memory` Settings: Memory

Opens Personalization, which holds what AGI remembers.

- **A person can:**
  - Turn memory on or off
  - Add, edit or delete a memory
  - Import from another assistant
  - Export or clear all memories
- **Needs:** A signed-in account in a workspace that allows memory.
- **On a narrow window:** From 768 px a window over the chat with its list at the left; below that the whole screen with the entries in one line at the top.
- **Sign-in:** Yes: the proxy and `app/settings/layout.tsx` check it.
- **Also checked:** the current terms are accepted, or, for an account without a decision about its age, nothing: it gets only its data, its deletion and its subscription (`openAccountPages`).
- **Title:** none of its own; the site's default is "AGI Workforce: one AI workspace for models from many makers"
- **Layouts:** `app/layout.tsx` > `app/settings/layout.tsx`
- **Boundaries:** loading `app/settings/loading.tsx`; error `app/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`SettingsModalRedirect`](../../../apps/web/features/settings/components/SettingsModalRedirect.tsx)
- **Rendered:** In the browser
- **Tests:** in a browser, started by hand `phone-layout-rules.spec.ts`, `qa-04-ui-sweep.spec.ts`, `qa-17-authenticated-contrast.spec.ts`
- **Page file:** [`apps/web/app/settings/memory/page.tsx`](../../../apps/web/app/settings/memory/page.tsx)
- **Known:** Seen

<a id="page-settings-notifications"></a>

### `/settings/notifications` Settings: Notifications

Which events reach the person, and by which channel.

- **A person can:**
  - Choose the channel for each kind of event
  - Allow alerts in this browser
- **Needs:** A signed-in account. Alerts in the browser need its permission.
- **On a narrow window:** From 768 px a window over the chat with its list at the left; below that the whole screen with the entries in one line at the top.
- **Sign-in:** Yes: the proxy and `app/settings/layout.tsx` check it.
- **Also checked:** the current terms are accepted, or, for an account without a decision about its age, nothing: it gets only its data, its deletion and its subscription (`openAccountPages`).
- **Title:** none of its own; the site's default is "AGI Workforce: one AI workspace for models from many makers"
- **Layouts:** `app/layout.tsx` > `app/settings/layout.tsx`
- **Boundaries:** loading `app/settings/loading.tsx`; error `app/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`SettingsModalRedirect`](../../../apps/web/features/settings/components/SettingsModalRedirect.tsx)
- **Rendered:** In the browser
- **Tests:** in a browser, started by hand `phone-layout-rules.spec.ts`, `qa-04-ui-sweep.spec.ts`, `qa-17-authenticated-contrast.spec.ts`, `qa-settings-agent-ux.spec.ts`
- **Page file:** [`apps/web/app/settings/notifications/page.tsx`](../../../apps/web/app/settings/notifications/page.tsx)
- **Known:** Seen

<a id="page-settings-privacy"></a>

### `/settings/privacy` Settings: Privacy

What is shared, and the ways to see, export or delete a person's data.

- **A person can:**
  - Change what is shared
  - Open shared links, archived and deleted chats
  - Archive or delete all chats, after a question
  - Export the account data
  - Start a privacy request
- **Needs:** A signed-in account. Providers based in the US only need a higher plan.
- **On a narrow window:** From 768 px a window over the chat with its list at the left; below that the whole screen with the entries in one line at the top.
- **Sign-in:** Yes: the proxy and `app/settings/layout.tsx` check it.
- **Also checked:** the current terms are accepted, or, for an account without a decision about its age, nothing: it gets only its data, its deletion and its subscription (`openAccountPages`).
- **Title:** none of its own; the site's default is "AGI Workforce: one AI workspace for models from many makers"
- **Layouts:** `app/layout.tsx` > `app/settings/layout.tsx`
- **Boundaries:** loading `app/settings/loading.tsx`; error `app/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`SettingsModalRedirect`](../../../apps/web/features/settings/components/SettingsModalRedirect.tsx)
- **Rendered:** In the browser
- **Tests:** in a browser, started by hand `phone-layout-rules.spec.ts`, `qa-04-ui-sweep.spec.ts`, `qa-17-authenticated-contrast.spec.ts`, `settings-search.spec.ts`, `spacing-token-resolution.spec.ts`
- **Page file:** [`apps/web/app/settings/privacy/page.tsx`](../../../apps/web/app/settings/privacy/page.tsx)
- **Known:** Seen

<a id="page-settings-profile"></a>

### `/settings/profile` Redirect

An old address of the profile, which is part of General.

- **Sends the visitor to:** /settings/general
- **Sign-in:** Yes: the proxy and `app/settings/layout.tsx` check it.
- **Also checked:** the current terms are accepted, or, for an account without a decision about its age, nothing: it gets only its data, its deletion and its subscription (`openAccountPages`).
- **Layouts:** `app/layout.tsx` > `app/settings/layout.tsx`
- **Boundaries:** loading `app/settings/loading.tsx`; error `app/error.tsx`; not found `app/not-found.tsx`
- **Rendered:** On the server
- **Page file:** [`apps/web/app/settings/profile/page.tsx`](../../../apps/web/app/settings/profile/page.tsx)

<a id="page-settings-referrals"></a>

### `/settings/referrals` Settings: Referrals

Opens Billing at the invite link and the friends who joined.

- **A person can:**
  - Copy or send the invite link
  - See the progress and rewards
- **Needs:** A signed-in account.
- **On a narrow window:** From 768 px a window over the chat with its list at the left; below that the whole screen with the entries in one line at the top.
- **Sign-in:** Yes: the proxy and `app/settings/layout.tsx` check it.
- **Also checked:** the current terms are accepted, or, for an account without a decision about its age, nothing: it gets only its data, its deletion and its subscription (`openAccountPages`).
- **Title:** none of its own; the site's default is "AGI Workforce: one AI workspace for models from many makers"
- **Layouts:** `app/layout.tsx` > `app/settings/layout.tsx`
- **Boundaries:** loading `app/settings/loading.tsx`; error `app/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`SettingsModalRedirect`](../../../apps/web/features/settings/components/SettingsModalRedirect.tsx)
- **Rendered:** In the browser
- **Tests:** in a browser, started by hand `phone-layout-rules.spec.ts`, `settings-referrals.spec.ts`
- **Page file:** [`apps/web/app/settings/referrals/page.tsx`](../../../apps/web/app/settings/referrals/page.tsx)
- **Known:** Seen

<a id="page-settings-reflect"></a>

### `/settings/reflect` Settings: Reflect

Opens Wellbeing at a summary of how the person uses AGI, made only when it is opened.

- **A person can:**
  - Choose the time
  - Refresh the summary
- **Needs:** A signed-in account with memory turned on.
- **On a narrow window:** From 768 px a window over the chat with its list at the left; below that the whole screen with the entries in one line at the top.
- **Sign-in:** Yes: the proxy and `app/settings/layout.tsx` check it.
- **Also checked:** the current terms are accepted, or, for an account without a decision about its age, nothing: it gets only its data, its deletion and its subscription (`openAccountPages`).
- **Title:** none of its own; the site's default is "AGI Workforce: one AI workspace for models from many makers"
- **Layouts:** `app/layout.tsx` > `app/settings/layout.tsx`
- **Boundaries:** loading `app/settings/loading.tsx`; error `app/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`SettingsModalRedirect`](../../../apps/web/features/settings/components/SettingsModalRedirect.tsx)
- **Rendered:** In the browser
- **Tests:** in a browser, started by hand `phone-layout-rules.spec.ts`, `qa-04-ui-sweep.spec.ts`, `qa-17-authenticated-contrast.spec.ts`
- **Page file:** [`apps/web/app/settings/reflect/page.tsx`](../../../apps/web/app/settings/reflect/page.tsx)
- **Known:** Seen

<a id="page-settings-safety"></a>

### `/settings/safety` Settings: Safety

Opens Privacy at the switch that reduces sensitive content.

- **A person can:**
  - Turn the switch on or off
- **Needs:** A signed-in account.
- **On a narrow window:** From 768 px a window over the chat with its list at the left; below that the whole screen with the entries in one line at the top.
- **Sign-in:** Yes: the proxy and `app/settings/layout.tsx` check it.
- **Also checked:** the current terms are accepted, or, for an account without a decision about its age, nothing: it gets only its data, its deletion and its subscription (`openAccountPages`).
- **Title:** none of its own; the site's default is "AGI Workforce: one AI workspace for models from many makers"
- **Layouts:** `app/layout.tsx` > `app/settings/layout.tsx`
- **Boundaries:** loading `app/settings/loading.tsx`; error `app/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`SettingsModalRedirect`](../../../apps/web/features/settings/components/SettingsModalRedirect.tsx)
- **Rendered:** In the browser
- **Tests:** in a browser, started by hand `phone-layout-rules.spec.ts`, `qa-04-ui-sweep.spec.ts`, `qa-17-authenticated-contrast.spec.ts`
- **Page file:** [`apps/web/app/settings/safety/page.tsx`](../../../apps/web/app/settings/safety/page.tsx)
- **Known:** Seen

<a id="page-settings-security"></a>

### `/settings/security` Settings: Security

Opens Account at its part Security.

- **A person can:**
  - Manage sign-in methods, passkeys and password
  - Turn on Advanced Account Security
  - Log out of all devices
- **Needs:** A signed-in account, and a fresh proof of identity for each change.
- **On a narrow window:** From 768 px a window over the chat with its list at the left; below that the whole screen with the entries in one line at the top.
- **Sign-in:** Yes: the proxy and `app/settings/layout.tsx` check it.
- **Also checked:** the current terms are accepted, or, for an account without a decision about its age, nothing: it gets only its data, its deletion and its subscription (`openAccountPages`).
- **Title:** none of its own; the site's default is "AGI Workforce: one AI workspace for models from many makers"
- **Layouts:** `app/layout.tsx` > `app/settings/layout.tsx`
- **Boundaries:** loading `app/settings/loading.tsx`; error `app/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`EmbeddedAccountPage`](../../../apps/web/features/settings/components/EmbeddedAccountPage.tsx), [`SettingsModalRedirect`](../../../apps/web/features/settings/components/SettingsModalRedirect.tsx)
- **Rendered:** In the browser
- **Tests:** in a browser, started by hand `phone-layout-rules.spec.ts`, `qa-04-ui-sweep.spec.ts`, `qa-05-responsive.spec.ts`, `qa-06-dialogs.spec.ts`, `qa-17-authenticated-contrast.spec.ts` and 3 more
- **Page file:** [`apps/web/app/settings/security/page.tsx`](../../../apps/web/app/settings/security/page.tsx)
- **Known:** Seen

<a id="page-settings-shared-links"></a>

### `/settings/shared-links` Settings: Shared links

Every link to a chat and every published artifact, in one place.

- **A person can:**
  - Open or copy a link
  - Revoke a link, after a question
  - Unpublish an artifact, after a question
  - Put an older version live
- **Needs:** A signed-in account.
- **On a narrow window:** From 768 px a window over the chat with its list at the left; below that the whole screen with the entries in one line at the top.
- **Sign-in:** Yes: the proxy and `app/settings/layout.tsx` check it.
- **Also checked:** the current terms are accepted, or, for an account without a decision about its age, nothing: it gets only its data, its deletion and its subscription (`openAccountPages`).
- **Title:** none of its own; the site's default is "AGI Workforce: one AI workspace for models from many makers"
- **Layouts:** `app/layout.tsx` > `app/settings/layout.tsx`
- **Boundaries:** loading `app/settings/loading.tsx`; error `app/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`SettingsModalRedirect`](../../../apps/web/features/settings/components/SettingsModalRedirect.tsx)
- **Rendered:** In the browser
- **Tests:** in a browser, started by hand `phone-layout-rules.spec.ts`, `qa-04-ui-sweep.spec.ts`, `qa-17-authenticated-contrast.spec.ts`
- **Page file:** [`apps/web/app/settings/shared-links/page.tsx`](../../../apps/web/app/settings/shared-links/page.tsx)
- **Known:** Seen

<a id="page-settings-team"></a>

### `/settings/team` Settings: Workspace

The workspace a person belongs to: its members, seats and invitations, or the way to create one.

- **A person can:**
  - Switch the workspace
  - Create a workspace
  - Invite and remove people
  - Change seats and roles
  - Hand over ownership or leave
- **Needs:** A Team or Enterprise plan to create one; the role of owner or admin to manage it.
- **On a narrow window:** From 768 px a window over the chat with its list at the left; below that the whole screen with the entries in one line at the top.
- **Sign-in:** Yes: the proxy and `app/settings/layout.tsx` check it.
- **Also checked:** the current terms are accepted, or, for an account without a decision about its age, nothing: it gets only its data, its deletion and its subscription (`openAccountPages`).
- **Title:** none of its own; the site's default is "AGI Workforce: one AI workspace for models from many makers"
- **Layouts:** `app/layout.tsx` > `app/settings/layout.tsx`
- **Boundaries:** loading `app/settings/loading.tsx`; error `app/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`SettingsModalRedirect`](../../../apps/web/features/settings/components/SettingsModalRedirect.tsx)
- **Rendered:** In the browser
- **Tests:** in a browser, started by hand `phone-layout-rules.spec.ts`, `qa-04-ui-sweep.spec.ts`, `qa-17-authenticated-contrast.spec.ts`
- **Page file:** [`apps/web/app/settings/team/page.tsx`](../../../apps/web/app/settings/team/page.tsx)
- **Known:** Read

<a id="page-settings-time-focus"></a>

### `/settings/time-focus` Settings: Time and focus

Opens Wellbeing: reminders to pause and quiet hours.

- **A person can:**
  - Choose a reminder
  - Set quiet hours
  - Save
- **Needs:** A signed-in account.
- **On a narrow window:** From 768 px a window over the chat with its list at the left; below that the whole screen with the entries in one line at the top.
- **Sign-in:** Yes: the proxy and `app/settings/layout.tsx` check it.
- **Also checked:** the current terms are accepted, or, for an account without a decision about its age, nothing: it gets only its data, its deletion and its subscription (`openAccountPages`).
- **Title:** none of its own; the site's default is "AGI Workforce: one AI workspace for models from many makers"
- **Layouts:** `app/layout.tsx` > `app/settings/layout.tsx`
- **Boundaries:** loading `app/settings/loading.tsx`; error `app/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`SettingsModalRedirect`](../../../apps/web/features/settings/components/SettingsModalRedirect.tsx)
- **Rendered:** In the browser
- **Tests:** in a browser, started by hand `phone-layout-rules.spec.ts`, `qa-04-ui-sweep.spec.ts`, `qa-17-authenticated-contrast.spec.ts`, `settings-search.spec.ts`
- **Page file:** [`apps/web/app/settings/time-focus/page.tsx`](../../../apps/web/app/settings/time-focus/page.tsx)
- **Known:** Seen

<a id="page-settings-usage"></a>

### `/settings/usage` Settings: Usage

How much of each limit is used, when it resets, and where credits went.

- **A person can:**
  - Refresh
  - Set a monthly limit
  - Use a reset
  - Download a CSV
  - Report a billing problem
- **Needs:** A signed-in account and its usage data. A plan from an organization leads to the workspace instead.
- **On a narrow window:** From 768 px a window over the chat with its list at the left; below that the whole screen with the entries in one line at the top.
- **Sign-in:** Yes: the proxy and `app/settings/layout.tsx` check it.
- **Also checked:** the current terms are accepted, or, for an account without a decision about its age, nothing: it gets only its data, its deletion and its subscription (`openAccountPages`).
- **Title:** none of its own; the site's default is "AGI Workforce: one AI workspace for models from many makers"
- **Layouts:** `app/layout.tsx` > `app/settings/layout.tsx`
- **Boundaries:** loading `app/settings/loading.tsx`; error `app/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`SettingsModalRedirect`](../../../apps/web/features/settings/components/SettingsModalRedirect.tsx)
- **Rendered:** In the browser
- **Tests:** in a browser, started by hand `phone-layout-rules.spec.ts`, `qa-04-ui-sweep.spec.ts`, `qa-17-authenticated-contrast.spec.ts`, `subscription-real-user.spec.ts`
- **Page file:** [`apps/web/app/settings/usage/page.tsx`](../../../apps/web/app/settings/usage/page.tsx)
- **Known:** Seen

<a id="page-settings-voice"></a>

### `/settings/voice` Settings: Voice

Opens Capabilities at the voice settings.

- **A person can:**
  - Choose the voice and language
  - Turn dictation on or off
  - Choose the microphone
- **Needs:** A signed-in account and a browser with voices and a microphone.
- **On a narrow window:** From 768 px a window over the chat with its list at the left; below that the whole screen with the entries in one line at the top.
- **Sign-in:** Yes: the proxy and `app/settings/layout.tsx` check it.
- **Also checked:** the current terms are accepted, or, for an account without a decision about its age, nothing: it gets only its data, its deletion and its subscription (`openAccountPages`).
- **Title:** none of its own; the site's default is "AGI Workforce: one AI workspace for models from many makers"
- **Layouts:** `app/layout.tsx` > `app/settings/layout.tsx`
- **Boundaries:** loading `app/settings/loading.tsx`; error `app/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`SettingsModalRedirect`](../../../apps/web/features/settings/components/SettingsModalRedirect.tsx)
- **Rendered:** In the browser
- **Tests:** beside the page `page.test.tsx`; in a browser, started by hand `phone-layout-rules.spec.ts`, `qa-04-ui-sweep.spec.ts`, `qa-17-authenticated-contrast.spec.ts`
- **Page file:** [`apps/web/app/settings/voice/page.tsx`](../../../apps/web/app/settings/voice/page.tsx)
- **Known:** Seen

<a id="page-signup"></a>

### `/signup` Create account

The same screen as sign-in under a second address. An address without an account becomes a new one after a code and a password.

- **A person can:**
  - Continue with a provider
  - Enter an email address
  - Enter the code
  - Create a password
- **Needs:** The identity provider, the providers the deployment configured, and a security check in the browser.
- **On a narrow window:** The card takes the width of the window less 16 px on each side.
- **Sign-in:** No.
- **Title:** "Create account"
- **Layouts:** `app/layout.tsx` > `app/signup/layout.tsx`
- **Boundaries:** loading `app/signup/loading.tsx`; error `app/signup/error.tsx`; not found `app/not-found.tsx`
- **Rendered:** On the server
- **Tests:** beside the page `page.test.tsx`; in a browser, signed out, by CI `auth-accessibility.spec.ts`, `auth-flow-states.spec.ts`, `public-auth-clean.spec.ts`, `qa-14-public-route-contrast.spec.ts`; in a browser, started by hand `phone-layout-rules.spec.ts`, `settings-referrals.spec.ts`
- **Page file:** [`apps/web/app/signup/page.tsx`](../../../apps/web/app/signup/page.tsx)
- **Known:** Read

<a id="page-signup-complete"></a>

### `/signup/complete` Finish creating the account

Confirms the age and records the agreement to the terms after a sign-up, then leads a new account to its first steps.

- **A person can:**
  - Confirm the age
  - Try again if the agreement could not be stored
  - Sign out
- **Needs:** A session from the sign-up in this browser.
- **On a narrow window:** The card takes the width of the window less 16 px on each side.
- **Sign-in:** No: the page reads the session when there is one and answers accordingly.
- **Title:** "Create account"
- **Layouts:** `app/layout.tsx` > `app/signup/layout.tsx` > `app/signup/complete/layout.tsx`
- **Boundaries:** loading `app/signup/loading.tsx`; error `app/signup/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`AuthLayout`](../../../apps/web/features/auth/AuthLayout.tsx), [`AgeIneligibleNotice`](../../../apps/web/features/auth/AgeIneligibleNotice.tsx), [`TermsReviewSignOut`](../../../apps/web/app/login/complete/TermsReviewSignOut.tsx), [`AgeConfirmationStep`](../../../apps/web/features/auth/AgeConfirmationStep.tsx), [`RecordTermsAcceptance`](../../../apps/web/app/signup/complete/RecordTermsAcceptance.tsx)
- **Rendered:** On the server
- **Tests:** beside the page `TermsAcceptanceRecorder.test.tsx`; in a browser, signed out, by CI `auth-flow-states.spec.ts`, `qa-14-public-route-contrast.spec.ts`
- **Page file:** [`apps/web/app/signup/complete/page.tsx`](../../../apps/web/app/signup/complete/page.tsx)
- **Known:** Read

<a id="page-slack-link"></a>

### `/slack/link` Connect a Slack account

Lets AGI answer a person in Slack on their account, after they checked which Slack person and workspace it is.

- **A person can:**
  - Choose the workspace that answers
  - Continue with Slack
  - Cancel
- **Needs:** A link from the AGI app in Slack, a signed-in account and a plan that includes it.
- **On a narrow window:** The card takes the width of the window; the two marks keep their place on its top edge.
- **Sign-in:** To finish: anyone can open it; the page asks for sign-in where it needs one.
- **Title:** "Connect Slack"
- **Layouts:** `app/layout.tsx` > `app/slack/link/layout.tsx`
- **Boundaries:** loading none; error `app/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`LinkedCard`](../../../apps/web/features/site/entry/LinkedCard.tsx), [`Settled`](../../../apps/web/features/site/entry/Settled.tsx), [`EntryPage`](../../../apps/web/features/site/entry/EntryPage.tsx)
- **Rendered:** In the browser
- **Tests:** beside the page `page.test.tsx`; in a browser, signed out, by CI `shared-link-pages.spec.ts`
- **Page file:** [`apps/web/app/slack/link/page.tsx`](../../../apps/web/app/slack/link/page.tsx)
- **Known:** Seen

<a id="page-tasks"></a>

### `/tasks` Tasks

The multi-step work of all chats, for a person who looks for a result and not for a conversation.

- **A person can:**
  - Filter by state
  - Switch between list and board
  - Pause, resume or stop a task
  - Answer an approval
  - Archive a task
  - Save a task as a scheduled one
- **Needs:** A signed-in account and its cloud tasks.
- **On a narrow window:** The list at the left becomes a drawer below 900 px. The board scrolls sideways.
- **Sign-in:** Yes: the proxy and `app/tasks/layout.tsx` check it.
- **Also checked:** the account is not refused; the person is confirmed as an adult.
- **Title:** "Tasks"
- **Layouts:** `app/layout.tsx` > `app/tasks/layout.tsx`
- **Boundaries:** loading `app/tasks/loading.tsx`; error `app/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`WebAppShell`](../../../apps/web/shared/components/layout/WebAppShell.tsx), [`TasksPage`](../../../apps/web/features/tasks/components/TasksPage.tsx)
- **Rendered:** On the server
- **Tests:** in a browser, signed out, by CI `qa-14-public-route-contrast.spec.ts`; in a browser, started by hand `agi-agents-journey.spec.ts`, `authenticated-flows.spec.ts`, `background-task-continuation.spec.ts`, `improvement-console.spec.ts`, `phone-layout-rules.spec.ts` and 5 more
- **Page file:** [`apps/web/app/tasks/page.tsx`](../../../apps/web/app/tasks/page.tsx)
- **Known:** Seen

<a id="page-trial-cancel"></a>

### `/trial/cancel` Cancel a trial

Reached from the reminder email: ends a free trial before it turns into a paid plan.

- **A person can:**
  - Cancel the trial
  - Open billing
- **Needs:** The token of the reminder email, valid until the trial ends.
- **On a narrow window:** The card takes the width of the window less 16 px on each side.
- **Sign-in:** No.
- **Title:** "Cancel your trial"
- **Layouts:** `app/layout.tsx` > `app/trial/cancel/layout.tsx`
- **Boundaries:** loading none; error `app/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`TrialCancelled`](../../../apps/web/app/trial/cancel/TrialCancelControls.tsx), [`Action`](../../../apps/web/features/site/components/Action.tsx), [`EntryPage`](../../../apps/web/features/site/entry/EntryPage.tsx), [`EntryCard`](../../../apps/web/features/site/entry/EntryPage.tsx), [`TrialCancelControls`](../../../apps/web/app/trial/cancel/TrialCancelControls.tsx)
- **Rendered:** On the server
- **Tests:** beside the page `page.test.tsx`; in a browser, signed out, by CI `trial-cancel.spec.ts`
- **Page file:** [`apps/web/app/trial/cancel/page.tsx`](../../../apps/web/app/trial/cancel/page.tsx)
- **Known:** Seen

<a id="page-upgrade"></a>

### `/upgrade` Upgrade

Shows the present plan with its use and the next plan up with only what it adds.

- **A person can:**
  - Continue with the next plan
  - Jump to a higher plan
  - Open billing
- **Needs:** A signed-in account and its billing data. Someone whose plan another party pays for gets one sentence and the right door.
- **On a narrow window:** One column at every width.
- **Sign-in:** Yes: the proxy and the page check it.
- **Title:** "Upgrade"
- **Layouts:** `app/layout.tsx` > `app/upgrade/layout.tsx`
- **Boundaries:** loading `app/upgrade/loading.tsx`; error `app/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`UpgradeChooser`](../../../apps/web/app/upgrade/UpgradeChooser.tsx)
- **Rendered:** On the server
- **Tests:** in a browser, signed out, by CI `qa-14-public-route-contrast.spec.ts`; in a browser, started by hand `phone-layout-rules.spec.ts`
- **Page file:** [`apps/web/app/upgrade/page.tsx`](../../../apps/web/app/upgrade/page.tsx)
- **Known:** Seen

<a id="page-upgrade-plan"></a>

### `/upgrade/[plan]` Order a plan

The exact charge for one plan, with the agreement a person has to give before anything is bought.

- **A person can:**
  - Choose the capacity
  - Change the payment method
  - Enter a promotion code
  - Agree and subscribe
  - Join the waitlist or enter an access code
- **Needs:** A signed-in account, open paid upgrades or an access code, and the payment provider for the price.
- **On a narrow window:** One column at every width; the two capacities stay side by side.
- **Sign-in:** Yes: the proxy and the page check it.
- **Title:** "Upgrade"
- **Layouts:** `app/layout.tsx` > `app/upgrade/layout.tsx`
- **Boundaries:** loading `app/upgrade/loading.tsx`; error `app/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`UpgradeOrderScreen`](../../../apps/web/app/upgrade/[plan]/UpgradeOrderScreen.tsx)
- **Rendered:** On the server
- **Tests:** beside the page `page.test.tsx`
- **Page file:** [`apps/web/app/upgrade/[plan]/page.tsx`](../../../apps/web/app/upgrade/[plan]/page.tsx)
- **Known:** Seen

<a id="page-welcome"></a>

### `/welcome` First steps

Two short steps for a new account: a name to be called by and a first use with ready prompts.

- **A person can:**
  - Enter a name and a kind of work
  - Choose a first use
  - Open the chat with a ready prompt
  - Skip the steps
- **Needs:** A signed-in account that has not finished the steps, with current terms and a confirmed adult age.
- **On a narrow window:** The card fills the width of the window.
- **Sign-in:** Yes: the proxy and the page check it.
- **Also checked:** the account is not refused; the current terms are accepted; the person is confirmed as an adult.
- **Title:** "Welcome"
- **Layouts:** `app/layout.tsx` > `app/welcome/layout.tsx`
- **Boundaries:** loading `app/welcome/loading.tsx`; error `app/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`OnboardingWizard`](../../../apps/web/features/onboarding/components/OnboardingWizard.tsx)
- **Rendered:** On the server; `dynamic` is `force-dynamic`
- **Tests:** beside the page `page.test.tsx`; in a browser, started by hand `onboarding-first-run.spec.ts`
- **Page file:** [`apps/web/app/welcome/page.tsx`](../../../apps/web/app/welcome/page.tsx)
- **Known:** Seen

<a id="page-workspace"></a>

### `/workspace` Workspace console: Overview

Every control of the workspace with its value and whether it is really enforced, and what to do next.

- **A person can:**
  - Read the state of each control
  - Follow a recommendation
- **Needs:** A selected workspace and the role of owner or admin, or a custom role with this permission. In a personal account it says that no workspace is selected.
- **On a narrow window:** Below 768 px the menu becomes one box that unfolds.
- **Sign-in:** Yes: the proxy and `app/workspace/layout.tsx` check it.
- **Also checked:** the account is not refused; the current terms are accepted; the person is confirmed as an adult; the account is active.
- **Title:** "Workspace overview"
- **Layouts:** `app/layout.tsx` > `app/workspace/layout.tsx`
- **Boundaries:** loading `app/workspace/loading.tsx`; error `app/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`WorkspacePostureOverview`](../../../apps/web/features/workspace-console/components/WorkspacePostureOverview.tsx)
- **Rendered:** On the server
- **Tests:** in a browser, started by hand `phone-layout-rules.spec.ts`, `qa-04-ui-sweep.spec.ts`, `qa-17-authenticated-contrast.spec.ts`, `workspace-console.spec.ts`
- **Page file:** [`apps/web/app/workspace/page.tsx`](../../../apps/web/app/workspace/page.tsx)
- **Known:** Seen

<a id="page-workspace-audit"></a>

### `/workspace/audit` Workspace console: Audit

The record of administrative events, its export and its delivery to another system.

- **A person can:**
  - Filter and export the record
  - Set up delivery
  - Create or revoke a workspace API key
- **Needs:** A selected workspace and the role of owner or admin, or a custom role with this permission. The plan has to include enterprise controls.
- **On a narrow window:** Below 768 px the menu becomes one box that unfolds.
- **Sign-in:** Yes: the proxy and `app/workspace/layout.tsx` check it.
- **Also checked:** the account is not refused; the current terms are accepted; the person is confirmed as an adult; the account is active.
- **Title:** "Audit trail"
- **Layouts:** `app/layout.tsx` > `app/workspace/layout.tsx`
- **Boundaries:** loading `app/workspace/loading.tsx`; error `app/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`ConsolePage`](../../../apps/web/features/workspace-console/components/ConsolePage.tsx), [`WorkspaceAuditSection`](../../../apps/web/features/settings/sections/WorkspaceAuditSection.tsx), [`WorkspaceAuditStreaming`](../../../apps/web/features/workspace-console/components/WorkspaceAuditStreaming.tsx), [`WorkspaceApiKeys`](../../../apps/web/features/workspace-console/components/WorkspaceApiKeys.tsx)
- **Rendered:** On the server
- **Tests:** in a browser, started by hand `qa-04-ui-sweep.spec.ts`, `workspace-console.spec.ts`
- **Page file:** [`apps/web/app/workspace/audit/page.tsx`](../../../apps/web/app/workspace/audit/page.tsx)
- **Known:** Read

<a id="page-workspace-billing"></a>

### `/workspace/billing` Workspace console: Billing

The plan and seats of the workspace, and the terms of a contract.

- **A person can:**
  - Open billing
  - Look at invoices of a contract
- **Needs:** A selected workspace and the role of owner or admin, or a custom role with this permission.
- **On a narrow window:** Below 768 px the menu becomes one box that unfolds.
- **Sign-in:** Yes: the proxy and `app/workspace/layout.tsx` check it.
- **Also checked:** the account is not refused; the current terms are accepted; the person is confirmed as an adult; the account is active.
- **Title:** "Billing"
- **Layouts:** `app/layout.tsx` > `app/workspace/layout.tsx`
- **Boundaries:** loading `app/workspace/loading.tsx`; error `app/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`ConsolePage`](../../../apps/web/features/workspace-console/components/ConsolePage.tsx), [`WorkspaceBillingSummary`](../../../apps/web/features/workspace-console/components/WorkspaceBillingSummary.tsx)
- **Rendered:** On the server
- **Tests:** in a browser, started by hand `qa-04-ui-sweep.spec.ts`, `workspace-console.spec.ts`
- **Page file:** [`apps/web/app/workspace/billing/page.tsx`](../../../apps/web/app/workspace/billing/page.tsx)
- **Known:** Read

<a id="page-workspace-code"></a>

### `/workspace/code` Workspace console: Code

What coding chats may reach and how long their text is kept.

- **A person can:**
  - Turn connections on or off
  - List hosts
  - Set the time chats are kept
- **Needs:** A selected workspace and the role of owner or admin, or a custom role with this permission. Turning something off asks first.
- **On a narrow window:** Below 768 px the menu becomes one box that unfolds.
- **Sign-in:** Yes: the proxy and `app/workspace/layout.tsx` check it.
- **Also checked:** the account is not refused; the current terms are accepted; the person is confirmed as an adult; the account is active.
- **Title:** "Workspace code controls"
- **Layouts:** `app/layout.tsx` > `app/workspace/layout.tsx`
- **Boundaries:** loading `app/workspace/loading.tsx`; error `app/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`ConsolePage`](../../../apps/web/features/workspace-console/components/ConsolePage.tsx), [`WorkspaceCodeControls`](../../../apps/web/features/workspace-console/components/WorkspaceCodeControls.tsx)
- **Rendered:** On the server
- **Tests:** in a browser, started by hand `workspace-code-and-mcp.spec.ts`, `workspace-code-retention.spec.ts`
- **Page file:** [`apps/web/app/workspace/code/page.tsx`](../../../apps/web/app/workspace/code/page.tsx)
- **Known:** Read

<a id="page-workspace-connectors"></a>

### `/workspace/connectors` Workspace console: Connectors

Which connectors, tools, hosts and websites members may use.

- **A person can:**
  - Allow or block connectors and their tools
  - List hosts and websites
  - Save the policy
- **Needs:** A selected workspace and the role of owner or admin, or a custom role with this permission.
- **On a narrow window:** Below 768 px the menu becomes one box that unfolds.
- **Sign-in:** Yes: the proxy and `app/workspace/layout.tsx` check it.
- **Also checked:** the account is not refused; the current terms are accepted; the person is confirmed as an adult; the account is active.
- **Title:** "Connector policy"
- **Layouts:** `app/layout.tsx` > `app/workspace/layout.tsx`
- **Boundaries:** loading `app/workspace/loading.tsx`; error `app/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`ConsolePage`](../../../apps/web/features/workspace-console/components/ConsolePage.tsx), [`WorkspaceConnectorPolicy`](../../../apps/web/features/workspace-console/components/WorkspaceConnectorPolicy.tsx)
- **Rendered:** On the server
- **Tests:** in a browser, started by hand `qa-04-ui-sweep.spec.ts`
- **Page file:** [`apps/web/app/workspace/connectors/page.tsx`](../../../apps/web/app/workspace/connectors/page.tsx)
- **Known:** Read

<a id="page-workspace-data"></a>

### `/workspace/data` Workspace console: Data

Legal holds, what was deleted, how long each kind of data stays, the region and the encryption key.

- **A person can:**
  - Place or release a hold
  - Set times for deletion
  - Ask for another region
  - Connect, rotate or revoke a key
- **Needs:** A selected workspace and the role of owner or admin, or a custom role with this permission. Region and key need an Enterprise plan.
- **On a narrow window:** Below 768 px the menu becomes one box that unfolds.
- **Sign-in:** Yes: the proxy and `app/workspace/layout.tsx` check it.
- **Also checked:** the account is not refused; the current terms are accepted; the person is confirmed as an adult; the account is active.
- **Title:** "Data controls"
- **Layouts:** `app/layout.tsx` > `app/workspace/layout.tsx`
- **Boundaries:** loading `app/workspace/loading.tsx`; error `app/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`ConsolePage`](../../../apps/web/features/workspace-console/components/ConsolePage.tsx), [`WorkspaceDataControls`](../../../apps/web/features/workspace-console/components/WorkspaceDataControls.tsx), [`WorkspaceDomainRetention`](../../../apps/web/features/workspace-console/components/WorkspaceDomainRetention.tsx), [`WorkspaceDataRegion`](../../../apps/web/features/workspace-console/components/WorkspaceDataRegion.tsx), [`WorkspaceEncryptionKey`](../../../apps/web/features/workspace-console/components/WorkspaceEncryptionKey.tsx)
- **Rendered:** On the server
- **Tests:** in a browser, started by hand `qa-04-ui-sweep.spec.ts`, `workspace-console.spec.ts`
- **Page file:** [`apps/web/app/workspace/data/page.tsx`](../../../apps/web/app/workspace/data/page.tsx)
- **Known:** Read

<a id="page-workspace-identity"></a>

### `/workspace/identity` Workspace console: Identity

How people sign in to the workspace, its domains and its directory.

- **A person can:**
  - Verify a domain
  - Look at connections and directory sync
- **Needs:** A selected workspace and the role of owner or admin, or a custom role with this permission. An Enterprise plan for directory sync; sign-on is not released.
- **On a narrow window:** Below 768 px the menu becomes one box that unfolds.
- **Sign-in:** Yes: the proxy and `app/workspace/layout.tsx` check it.
- **Also checked:** the account is not refused; the current terms are accepted; the person is confirmed as an adult; the account is active.
- **Title:** "Identity"
- **Layouts:** `app/layout.tsx` > `app/workspace/layout.tsx`
- **Boundaries:** loading `app/workspace/loading.tsx`; error `app/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`ConsolePage`](../../../apps/web/features/workspace-console/components/ConsolePage.tsx), [`WorkspaceIdentityPanels`](../../../apps/web/features/workspace-console/components/WorkspaceIdentityPanels.tsx)
- **Rendered:** On the server
- **Tests:** in a browser, started by hand `qa-04-ui-sweep.spec.ts`, `workspace-console.spec.ts`
- **Page file:** [`apps/web/app/workspace/identity/page.tsx`](../../../apps/web/app/workspace/identity/page.tsx)
- **Known:** Read

<a id="page-workspace-mcp"></a>

### `/workspace/mcp` Workspace console: MCP servers

Servers the workspace gives to every member.

- **A person can:**
  - Add and check a server
  - Publish, unpublish or retire it
- **Needs:** A selected workspace and the role of owner or admin, or a custom role with this permission.
- **On a narrow window:** Below 768 px the menu becomes one box that unfolds.
- **Sign-in:** Yes: the proxy and `app/workspace/layout.tsx` check it.
- **Also checked:** the account is not refused; the current terms are accepted; the person is confirmed as an adult; the account is active.
- **Title:** "Workspace MCP servers"
- **Layouts:** `app/layout.tsx` > `app/workspace/layout.tsx`
- **Boundaries:** loading `app/workspace/loading.tsx`; error `app/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`ConsolePage`](../../../apps/web/features/workspace-console/components/ConsolePage.tsx), [`WorkspaceMcpServers`](../../../apps/web/features/workspace-console/components/WorkspaceMcpServers.tsx)
- **Rendered:** On the server
- **Tests:** in a browser, started by hand `workspace-code-and-mcp.spec.ts`
- **Page file:** [`apps/web/app/workspace/mcp/page.tsx`](../../../apps/web/app/workspace/mcp/page.tsx)
- **Known:** Read

<a id="page-workspace-models"></a>

### `/workspace/models` Workspace console: Models

Which makers and models members may use.

- **A person can:**
  - Approve or block a maker or model
  - Save the policy
- **Needs:** A selected workspace and the role of owner or admin, or a custom role with this permission.
- **On a narrow window:** Below 768 px the menu becomes one box that unfolds.
- **Sign-in:** Yes: the proxy and `app/workspace/layout.tsx` check it.
- **Also checked:** the account is not refused; the current terms are accepted; the person is confirmed as an adult; the account is active.
- **Title:** "Model policy"
- **Layouts:** `app/layout.tsx` > `app/workspace/layout.tsx`
- **Boundaries:** loading `app/workspace/loading.tsx`; error `app/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`ConsolePage`](../../../apps/web/features/workspace-console/components/ConsolePage.tsx), [`WorkspaceModelPolicy`](../../../apps/web/features/workspace-console/components/WorkspaceModelPolicy.tsx)
- **Rendered:** On the server
- **Tests:** in a browser, started by hand `qa-04-ui-sweep.spec.ts`, `workspace-console.spec.ts`
- **Page file:** [`apps/web/app/workspace/models/page.tsx`](../../../apps/web/app/workspace/models/page.tsx)
- **Known:** Read

<a id="page-workspace-people"></a>

### `/workspace/people` Workspace console: Members

Who belongs to the workspace, with roles, seats and invitations.

- **A person can:**
  - Invite people
  - Change a role or seat
  - Remove a member, after a question
  - Hand over ownership
- **Needs:** A selected workspace and the role of owner or admin, or a custom role with this permission.
- **On a narrow window:** Below 768 px the menu becomes one box that unfolds.
- **Sign-in:** Yes: the proxy and `app/workspace/layout.tsx` check it.
- **Also checked:** the account is not refused; the current terms are accepted; the person is confirmed as an adult; the account is active.
- **Title:** "Members"
- **Layouts:** `app/layout.tsx` > `app/workspace/layout.tsx`
- **Boundaries:** loading `app/workspace/loading.tsx`; error `app/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`ConsolePage`](../../../apps/web/features/workspace-console/components/ConsolePage.tsx), [`TeamSection`](../../../apps/web/features/settings/sections/TeamSection.tsx)
- **Rendered:** On the server
- **Tests:** in a browser, started by hand `phone-layout-rules.spec.ts`, `qa-04-ui-sweep.spec.ts`, `workspace-console.spec.ts`
- **Page file:** [`apps/web/app/workspace/people/page.tsx`](../../../apps/web/app/workspace/people/page.tsx)
- **Known:** Read

<a id="page-workspace-plugins"></a>

### `/workspace/plugins` Workspace console: Plugins

Plugins and skills of the workspace, and who gets each.

- **A person can:**
  - Upload a plugin or skill
  - Choose required, installed, available or hidden
  - Retire a plugin
- **Needs:** A selected workspace and the role of owner or admin, or a custom role with this permission.
- **On a narrow window:** Below 768 px the menu becomes one box that unfolds.
- **Sign-in:** Yes: the proxy and `app/workspace/layout.tsx` check it.
- **Also checked:** the account is not refused; the current terms are accepted; the person is confirmed as an adult; the account is active.
- **Title:** "Workspace plugins"
- **Layouts:** `app/layout.tsx` > `app/workspace/layout.tsx`
- **Boundaries:** loading `app/workspace/loading.tsx`; error `app/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`ConsolePage`](../../../apps/web/features/workspace-console/components/ConsolePage.tsx), [`WorkspacePlugins`](../../../apps/web/features/workspace-console/components/WorkspacePlugins.tsx)
- **Rendered:** On the server
- **Tests:** in a browser, started by hand `signed-in-page-routes.spec.ts`
- **Page file:** [`apps/web/app/workspace/plugins/page.tsx`](../../../apps/web/app/workspace/plugins/page.tsx)
- **Known:** Read

<a id="page-workspace-policy"></a>

### `/workspace/policy` Workspace console: Policy

What members may run, where their chats may go, how long records stay, and exceptions.

- **A person can:**
  - Change and save the policy
  - Turn features on or off
  - Add an exception
  - Explain what applies to one member
- **Needs:** A selected workspace and the role of owner or admin, or a custom role with this permission. Permanent deletion asks first.
- **On a narrow window:** Below 768 px the menu becomes one box that unfolds.
- **Sign-in:** Yes: the proxy and `app/workspace/layout.tsx` check it.
- **Also checked:** the account is not refused; the current terms are accepted; the person is confirmed as an adult; the account is active.
- **Title:** "Workspace policy"
- **Layouts:** `app/layout.tsx` > `app/workspace/layout.tsx`
- **Boundaries:** loading `app/workspace/loading.tsx`; error `app/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`ConsolePage`](../../../apps/web/features/workspace-console/components/ConsolePage.tsx), [`WorkspacePolicySection`](../../../apps/web/features/settings/sections/WorkspacePolicySection.tsx), [`WorkspaceFeatureControls`](../../../apps/web/features/workspace-console/components/WorkspaceFeatureControls.tsx)
- **Rendered:** On the server
- **Tests:** in a browser, started by hand `qa-04-ui-sweep.spec.ts`, `workspace-console.spec.ts`
- **Page file:** [`apps/web/app/workspace/policy/page.tsx`](../../../apps/web/app/workspace/policy/page.tsx)
- **Known:** Read

<a id="page-workspace-roles"></a>

### `/workspace/roles` Workspace console: Roles

What each role may do and who holds it, with custom roles and groups.

- **A person can:**
  - Create, edit or delete a role
  - Give a person or group more roles
  - Create or change a group
- **Needs:** A selected workspace and the role of owner or admin, or a custom role with this permission. A person can only grant what their own role holds.
- **On a narrow window:** Below 768 px the menu becomes one box that unfolds.
- **Sign-in:** Yes: the proxy and `app/workspace/layout.tsx` check it.
- **Also checked:** the account is not refused; the current terms are accepted; the person is confirmed as an adult; the account is active.
- **Title:** "Roles"
- **Layouts:** `app/layout.tsx` > `app/workspace/layout.tsx`
- **Boundaries:** loading `app/workspace/loading.tsx`; error `app/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`ConsolePage`](../../../apps/web/features/workspace-console/components/ConsolePage.tsx), [`WorkspaceRoles`](../../../apps/web/features/workspace-console/components/WorkspaceRoles.tsx)
- **Rendered:** On the server
- **Tests:** in a browser, started by hand `workspace-code-and-mcp.spec.ts`
- **Page file:** [`apps/web/app/workspace/roles/page.tsx`](../../../apps/web/app/workspace/roles/page.tsx)
- **Known:** Read

<a id="page-workspace-sharing"></a>

### `/workspace/sharing` Workspace console: Sharing

What is shared in the workspace, and the way to take it back.

- **A person can:**
  - Share a project or connector
  - Stop sharing, after a question
- **Needs:** A selected workspace and the role of owner or admin, or a custom role that may manage sharing. Members share and take back their own things from a chat or a project.
- **On a narrow window:** Below 768 px the menu becomes one box that unfolds.
- **Sign-in:** Yes: the proxy and `app/workspace/layout.tsx` check it.
- **Also checked:** the account is not refused; the current terms are accepted; the person is confirmed as an adult; the account is active.
- **Title:** "Sharing"
- **Layouts:** `app/layout.tsx` > `app/workspace/layout.tsx`
- **Boundaries:** loading `app/workspace/loading.tsx`; error `app/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`ConsolePage`](../../../apps/web/features/workspace-console/components/ConsolePage.tsx), [`OrganizationSharingSection`](../../../apps/web/features/settings/sections/OrganizationSharingSection.tsx)
- **Rendered:** On the server
- **Tests:** in a browser, started by hand `qa-04-ui-sweep.spec.ts`, `workspace-console.spec.ts`
- **Page file:** [`apps/web/app/workspace/sharing/page.tsx`](../../../apps/web/app/workspace/sharing/page.tsx)
- **Known:** Read

<a id="page-workspace-usage"></a>

### `/workspace/usage` Workspace console: Usage

What the workspace used, by member, product, model and maker.

- **A person can:**
  - Choose 7, 30 or 90 days
  - Download a CSV
  - Set or remove a spending limit
- **Needs:** A selected workspace and the role of owner or admin, or a custom role with this permission. What anybody asked is never shown.
- **On a narrow window:** Below 768 px the menu becomes one box that unfolds.
- **Sign-in:** Yes: the proxy and `app/workspace/layout.tsx` check it.
- **Also checked:** the account is not refused; the current terms are accepted; the person is confirmed as an adult; the account is active.
- **Title:** "Usage"
- **Layouts:** `app/layout.tsx` > `app/workspace/layout.tsx`
- **Boundaries:** loading `app/workspace/loading.tsx`; error `app/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`ConsolePage`](../../../apps/web/features/workspace-console/components/ConsolePage.tsx), [`WorkspaceUsageAnalytics`](../../../apps/web/features/workspace-console/components/WorkspaceUsageAnalytics.tsx)
- **Rendered:** On the server
- **Tests:** in a browser, started by hand `phone-layout-rules.spec.ts`, `qa-04-ui-sweep.spec.ts`, `workspace-console.spec.ts`
- **Page file:** [`apps/web/app/workspace/usage/page.tsx`](../../../apps/web/app/workspace/usage/page.tsx)
- **Known:** Read
