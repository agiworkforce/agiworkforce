# Account pages: the workspace console, the staff console and the support desk

Status: Current
Owner: Repository maintainers
Last updated: 2026-12-27

This page describes the screens of three groups of people who administer something: the owner and admins of a customer's
workspace, our own staff, and the support team. It says how the consoles are laid out, what each page holds, who sees it,
and what asks before it acts.

It does not own who may use a control, what protects it and what it records ([administration.md](../administration.md)), the
operating steps ([admin-surfaces.md](../../runbooks/admin-surfaces.md)), or the test steps
([docs/qa/workspace](../../qa/workspace/console-people-and-policy.md), [docs/qa/admin](../../qa/admin/console-people-and-money.md),
[docs/qa/support](../../qa/support/desk.md)). How each statement is known is explained in
[pages-account.md](pages-account.md#how-to-read-it).

The example account is a platform administrator without a workspace. So the staff console and the support desk are Seen with empty data, and
the workspace console is Read, except for its first screen. A workspace with a member and an admin would settle it.

## What the consoles share

- No list at the left and no message box. One row at the top, 48 px, with "Chat" and an arrow leads back (`BackToChatRow`).
- Pages read their data after they open. A panel that could not read says which data is missing and offers "Try again"; a role that may not read it gets
  a sentence that says so and whom to ask.
- Saving is by a button that is off until something changed. Leaving with changes asks first. "Saving..." stands in the button.
- What cannot be undone asks with a dialog that names the consequence. What reaches everybody asks for a typed phrase or a fresh proof of identity as
  well.
- The page is never the check. A control that is missing is a courtesy, and the server decides again
  ([administration.md](../administration.md#the-path-of-one-change)).

## The workspace console

`/workspace` and fourteen pages below it. Layout: a column of 240 px with the menu, the page at the right, at most the content width of the app. Below 768 px the
menu becomes one box, "Administration" with the name of the page, that unfolds it; choosing a page closes it and puts the focus back on the box.

What the server decides before anything is drawn (`WorkspaceConsoleLayout`, `WorkspaceConsoleShell`):

| The person                               | Sees                                                                                                                  | Known |
| ---------------------------------------- | --------------------------------------------------------------------------------------------------------------------- | ----- |
| In the personal account                  | "No workspace selected", with "Go to Team settings"                                                                   | Seen  |
| A member whose role opens no page        | "You do not administer this workspace", the role in quotes, "Back to chat"                                            | Read  |
| An owner or admin                        | All pages                                                                                                             | Read  |
| A custom role                            | Only the pages its permissions open (`consolePagesFor`); `/workspace` sends them to the first one                     | Read  |
| Anybody, while membership cannot be read | "Workspace administration is temporarily unavailable", which says that it is a fault on our side and not a lost right | Read  |

The menu has four groups, by the question an administrator arrives with (`WORKSPACE_CONSOLE_SECTIONS`).

| Page                                   | Holds                                                                                                                                                                                                                                                                 | Asks before                                                                |
| -------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| **Overview** `/workspace`              | Every control with its value and one of three marks: "Enforced", "Stated position" (recorded, nothing checks it yet) and "Not configured"; recommendations above. The difference is explained at the foot, for a person who has to show it to an auditor              |                                                                            |
| **Members** `/workspace/people`        | The same component as Settings, Workspace ([settings](pages-account-settings.md#workspace))                                                                                                                                                                           | Removing, changing a role, revoking an invitation, handing over            |
| **Roles** `/workspace/roles`           | Built-in and custom roles with their permissions, extra roles for a person, groups. A person can only grant what their own role holds. Groups that come from a directory are read only                                                                                | Deleting a role or group, taking people out of a group                     |
| **Identity** `/workspace/identity`     | Domains, sign-on and directory sync, what removing a person at the directory does, and what is not available yet, named                                                                                                                                               | Removing a connection, a new challenge for a domain                        |
| **Policy** `/workspace/policy`         | Where work may run, which apps may sync, public sharing, memory, analytics, export, retention, secrets typed into a chat, two-factor sign-in, spending, addresses; then features one by one, exceptions for people, groups and roles; and "Explain a member's policy" | Turning on permanent deletion, removing an exception                       |
| **Models** `/workspace/models`         | Makers and models, each to approve or block, with a mark that shows what a member will really get                                                                                                                                                                     |                                                                            |
| **Connectors** `/workspace/connectors` | Connectors, their tools, own connectors, allowed hosts and websites, plugins by key                                                                                                                                                                                   |                                                                            |
| **Code** `/workspace/code`             | What a coding chat may reach, and how long its text is kept                                                                                                                                                                                                           | Turning a connection off, a shorter time                                   |
| **MCP servers** `/workspace/mcp`       | Servers given to every member; checked once before they are published                                                                                                                                                                                                 | Unpublishing, retiring for good                                            |
| **Plugins** `/workspace/plugins`       | Upload, scan, and for each plugin one of four settings: required, installed, available, hidden; for everybody or for a group                                                                                                                                          | Hiding, retiring                                                           |
| **Sharing** `/workspace/sharing`       | Projects, artifacts, conversations and connectors that are shared, and who may take them back                                                                                                                                                                         | Ending each of them                                                        |
| **Audit** `/workspace/audit`           | The record with filters and export; delivery to the customer's own system, with a signing secret shown once; workspace API keys, also shown once                                                                                                                      | A new endpoint or secret, stopping the delivery, revoking a key            |
| **Data** `/workspace/data`             | Legal holds, what the nightly deletion did, a time for each kind of data, the region, the workspace's own encryption key                                                                                                                                              | Releasing a hold, turning on deletion, moving the region, revoking the key |
| **Usage** `/workspace/usage`           | Totals for 7, 30 or 90 days, use by member, product, model and maker, as tables with a CSV, and a monthly spending limit that is off, only reports, or refuses. What anyone asked is never shown                                                                      | Removing the limit                                                         |
| **Billing** `/workspace/billing`       | Plan and seats, a link to billing; for a contract its terms, contacts and invoices                                                                                                                                                                                    |                                                                            |

Two pages for customers live under `/admin` in spite of their address, because the server keeps them there:

- **`/admin/directory-sync`**: connections, tokens (shown once), which directory group gives which role, and recent activity. Without the role it says "Organization owner
  or admin role is required" above empty forms. Seen in that state.
- **`/admin/workspace-deletion`**: the owner types the name of the workspace to schedule its deletion, sees the date, and can cancel until then. Every member is told. An admin who is not the
  owner reads who can do it. A member, and a person of our staff with a role, get the not-found page. Seen without a workspace.

## The staff console

Two forms of it: `/admin` for the platform administrator, and `/admin/staff/<role>` for a member of staff. The frame around them also lets an owner or admin of a
customer's workspace in, for the two pages above; when such a person opens `/admin` itself, the page sends them to `/`. Anybody else gets the not-found page, so that the
console does not confirm that it exists (`AdminLayout`, `AdminPage`). Read; Seen as platform administrator.

### `/admin`

"Founder console", Seen. A column of at most 72rem (1152 px), the title with "Staff access" and "Get help", and one tab for each entry of `TABS` (`OperatorDashboardPage`). The tab is in the address after `#`, and names from earlier
versions still lead to the right one (`LEGACY_TAB`). On a phone the tabs wrap into several lines and the cards become one column.

| Tab                | Panels, in order                                                                                                                                                            |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Today              | What waits for a decision, key numbers, who uses it, what is used, what is broken, reports, sign-ups as a line                                                              |
| Improvement        | A summary of the product improvement engine, with a link to its own page                                                                                                    |
| Feedback           | Everything people sent, with a state for each and "Open a support ticket"                                                                                                   |
| Support            | The queue, with a link to the desk                                                                                                                                          |
| Accounts           | Look up one account: usage, credits, resets, upgrade access, suspension, support access to a workspace. At the foot, clearing the usage of everybody, behind a typed phrase |
| Models and routing | Switches that stop a maker or model, forced restrictions, health, rollout, routes, checks of free quotas                                                                    |
| Plans and Free     | The free program, whether upgrades are open and for whom, usage promotions, the waitlist                                                                                    |
| Features           | Platform levers, ads, feature flags, clean-up of old flags                                                                                                                  |
| Safety and trust   | Security actions, reports about content, copyright notices, removal of published pages, privacy requests                                                                    |
| Money              | A link to refunds, provider cost, operations, economics, routes                                                                                                             |
| Operations         | Moves of data and announcements, the registry of settings, council, background jobs, service health, dashboards, product numbers                                            |

A number that cannot be measured says "Nothing to measure" and not 0 (Seen).

### `/admin/staff` and its role pages

- **`/admin/staff`** (Seen, only for the platform administrator): give someone a role by account id, the present roles, what staff may do on their own as one field for each limit, and the test
  accounts. Without a company email domain it says that nobody can hold a role.
- **`/admin/staff/[role]`** (Seen as support): the same panels as above, one under another without tabs, chosen by what the role may do (`STAFF_PANELS`). A panel a role may only read is drawn without its
  controls.

### Pages of their own

| Route                    | What it is for                                                                                                                                                                                                                        | Seen as                          |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------- |
| `/admin/improvement`     | The product improvement engine: what needs a person, problems, reports, engineering, approvals and the settings of each agent, in six tabs. While it is off the page says that nothing is read or changed                             | Off                              |
| `/admin/refunds`         | For the platform administrator and staff with the right `billing.refund_read`. Requests that wait, and any payment by email or id. Refund in full or in part, decline with a reason, record a store's refund, clear a hold on credits | Empty                            |
| `/admin/plugins`         | Review of submitted plugins and the life of each version: publish, deprecate, suspend, roll back                                                                                                                                      | With the plugins of the registry |
| `/admin/releases`        | What production serves, the last rollback, the ledger of migrations. It only reads, and says that every line is a recorded row                                                                                                        | Without a recorded release       |
| `/admin/support/refunds` | Refund requests that a support case waits for                                                                                                                                                                                         | Empty                            |

Every change in these pages names its reach before it happens: how many accounts, from which moment, and whether it can be taken back. The words of all of them are in the panels; the list with proof, limit and undo is in
[administration.md](../administration.md#operations).

## The support desk

`/admin/support`, Seen without cases. `/operator/support` is its old address and redirects.

Three columns that fill the window: **views** with a count (all open, mine, unassigned, new, overdue, waiting for either side, refund review, escalated, resolved, closed) and below them conversations the assistant
answers, all conversations, reports, review and metrics; the **list** of the chosen view with search and filters; and the **case**.

A case (Read) has the conversation at the left and a panel at the right: the customer with plan and usage, what the assistant tried, refunds, internal notes, engineering, history and tags. Two composers look different
on purpose: "Reply to customer" and "Internal note", with a line under each that says who will see it.

- Sending chooses what happens next: wait for the customer, keep in progress, or resolve. If the customer wrote in the meantime, nothing is sent and the words stay.
- Taking a conversation from the assistant and giving it back each say what the customer notices.
- A case that somebody else changed shows the change and asks to do one's own again.
- Escalating, assigning, resolving, and restoring access ask first. Restoring access (removing two-factor, replacing the sign-in email) also asks for the identity and signs out every device of the account.

The views take 224 px and the list 352 px; the case has the rest. Below 1280 px the panel at the right of a case is a second view of it, chosen above. Below 1024 px one
column shows at a time: the views become a list box, and a case has "Back to the list". Seen at 390 and 768 for the list.

What a customer sees of the same case is the messenger, opened from Settings, Help. Its steps are in [docs/qa/support/messenger.md](../../qa/support/messenger.md).

## Known limits

- **"Skip to main content" leads nowhere on some console pages.** The first link of every page points at `#main-content`, and the main part of these has no such
  id: `/admin`, `/admin/refunds`, `/admin/plugins`, `/admin/releases`, `/admin/workspace-deletion` and the workspace console. The other pages under `/admin` have it. Seen; for the workspace
  pages behind the first screen, Read (`WorkspaceConsoleShell`).
- **The tabs of `/admin` are read as tabs and do not behave as tabs**: the arrow keys do not move between them, and nothing connects a tab with its panel (`OperatorDashboardPage`). Seen and Read.
- **The support desk has no `h1` below 1024 px**, because its title stands in the column that is hidden there. Seen at 768 and 390.
- **"Go to Team settings"** names an entry that Settings calls Workspace. Seen.
- **`/admin/directory-sync` shows its forms to a person who may not use them**, under the sentence that refuses. Seen.
- **Sign-on for a workspace is not released.** The Identity page and [administration.md](../administration.md) say so.

## Related documents

- [administration.md](../administration.md): every administrative control with its owner, proof, record and undo.
- [enterprise-operations.md](../../compliance/enterprise-operations.md): what a customer administers.
- [product-improvement.md](../../runbooks/product-improvement.md): how the engine behind `/admin/improvement` is run.
- [billing-support-and-refunds.md](../../runbooks/billing-support-and-refunds.md): refunds, disputes and credits.
