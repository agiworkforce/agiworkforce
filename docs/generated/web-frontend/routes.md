<!-- GENERATED FILE, do not edit.
     Source: apps/web/app, apps/web/proxy.ts and docs/architecture/web-frontend/routes
     Render: pnpm generate:web-frontend-docs
     Verify: pnpm check:web-frontend-docs -->

# Pages and routes

Every `page.tsx` under `apps/web/app`, by area. Open a page's entry for its actions, dependencies, layouts, components and files. What a page looks like and how its controls behave is described in `docs/architecture/web-frontend/`; the addresses under `/api` are in `docs/standards/http-api-surface.md`.

## How to read this list

- **Sign-in** is read from the code that decides it. First `apps/web/proxy.ts`: `isProtectedAppRoute` sends a visitor without a session cookie to sign in when the address starts with one of `PRODUCT_ROUTE_PREFIXES` in `packages/contracts/types/src/product-routes.ts`. The proxy only looks whether the cookie is there. Then the layouts of the page: one that calls `sessionExpiredRedirect` reads the session on the server and refuses without one. Then the page itself.
- **To finish** means that anybody can open the page and it asks for sign-in at the step that needs one.
- **Known** says how the entry was checked. Seen: somebody looked at the page in the running app. Read: from the code only. Unverified: neither.
- **Boundaries** are the nearest `loading.tsx`, `error.tsx` and `not-found.tsx` in the folder of the page or above it. An error in the root layout itself is caught by `global-error.tsx`.
- **Title** is the one the code writes. What a layout or a helper adds to it, such as the name of the site, is left out.
- **Tests** names test files beside the page and browser tests that contain its address, in `apps/web/e2e`. A test that takes its addresses from a list in the code, as the public matrix does, is not found this way. Naming an address is less than testing a page: open the test to see what it proves, and see `docs/architecture/web-frontend/quality.md` for what each kind is worth. The line is as old as the last render.
- **Layouts** are listed from the root to the page. Their paths, and those of the boundaries, start at `apps/web`.

### What the proxy protects

The prefixes, each with everything below it: `/chat`, `/code`, `/library`, `/models`, `/developers`, `/open`, `/quick-ask`, `/schedules`, `/tasks`, `/settings`, `/billing`, `/upgrade`, `/admin`, `/workspace`, `/operator`, `/welcome`.

Let through although it is on the list: `/chat`.

A signed-in person gets the product at these public addresses, without a change of the address:

| Address | Shows |
| --- | --- |
| `/` | `/chat` |
| `/agi-work` | `/chat` |
| `/agi-code` | `/code` |

## Public pages

Entries: [routes-public.md](routes-public.md).

| Path | Page | Sign-in | Known |
| --- | --- | --- | --- |
| [`/`](routes-public.md#page-home) | Home | No | Seen |
| [`/403`](routes-public.md#page-403) | No access | No | Seen |
| [`/about`](routes-public.md#page-about) | About | No | Seen |
| [`/acceptable-use`](routes-public.md#page-acceptable-use) | Acceptable use | No | Seen |
| [`/accessibility`](routes-public.md#page-accessibility) | Accessibility | No | Seen |
| [`/agent-permissions`](routes-public.md#page-agent-permissions) | Approvals | No | Seen |
| [`/agi-code`](routes-public.md#page-agi-code) | AGI Code | No | Seen |
| [`/agi-work`](routes-public.md#page-agi-work) | Multi-step tasks | No | Seen |
| [`/ai-models`](routes-public.md#page-ai-models) | AI models | No | Seen |
| [`/ai-models/cost-calculator`](routes-public.md#page-ai-models-cost-calculator) | API cost calculator | No | Seen |
| [`/api-docs`](routes-public.md#page-api-docs) | API | No | Seen |
| [`/appeal`](routes-public.md#page-appeal) | Appeal a suspension | No | Seen |
| [`/apps`](routes-public.md#page-apps) | Apps | No | Read |
| [`/beta`](routes-public.md#page-beta) | Beta programme | No | Seen |
| [`/blog`](routes-public.md#page-blog) | Blog | No | Seen |
| [`/blog/[slug]`](routes-public.md#page-blog-slug) | Blog article | No | Read |
| [`/blog/multi-model-ai-vs-separate-subscriptions`](routes-public.md#page-blog-multi-model-ai-vs-separate-subscriptions) | Subscription guide | No | Seen |
| [`/byok`](routes-public.md#page-byok) | Bring your own key | No | Seen |
| [`/careers`](routes-public.md#page-careers) | Careers | No | Seen |
| [`/chrome-extension`](routes-public.md#page-chrome-extension) | AGI Extension for Chrome | No | Seen |
| [`/cli`](routes-public.md#page-cli) | AGI CLI | No | Seen |
| [`/compare`](routes-public.md#page-compare) | Compare AI apps | No | Seen |
| [`/compare/[slug]`](routes-public.md#page-compare-slug) | One comparison | No | Seen |
| [`/connectors`](routes-public.md#page-connectors) | Connectors | No | Read |
| [`/connectors/mcp-directory`](routes-public.md#page-connectors-mcp-directory) | MCP server directory | No | Seen |
| [`/connectors/mcp-directory/[...id]`](routes-public.md#page-connectors-mcp-directory-id) | One MCP server | No | Read |
| [`/contact`](routes-public.md#page-contact) | Contact | No | Seen |
| [`/contact-sales`](routes-public.md#page-contact-sales) | Contact sales | No | Seen |
| [`/cookies`](routes-public.md#page-cookies) | Cookies | No | Seen |
| [`/copyright`](routes-public.md#page-copyright) | Copyright | No | Seen |
| [`/copyright/report`](routes-public.md#page-copyright-report) | Report content | No | Seen |
| [`/customers`](routes-public.md#page-customers) | Customers | No | Seen |
| [`/data-use`](routes-public.md#page-data-use) | How we use your data | No | Seen |
| [`/desktop`](routes-public.md#page-desktop) | AGI Desktop | No | Seen |
| [`/disclaimer`](routes-public.md#page-disclaimer) | Disclaimer | No | Seen |
| [`/docs`](routes-public.md#page-docs) | Documentation | No | Seen |
| [`/docs/[...slug]`](routes-public.md#page-docs-slug) | One documentation page | No | Seen |
| [`/docs/byok-env`](routes-public.md#page-docs-byok-env) | Provider key configuration | No | Seen |
| [`/download`](routes-public.md#page-download) | Download the apps | No | Seen |
| [`/dpa`](routes-public.md#page-dpa) | Data processing addendum | No | Seen |
| [`/enterprise`](routes-public.md#page-enterprise) | Enterprise | No | Seen |
| [`/faq`](routes-public.md#page-faq) | Frequently asked questions | No | Seen |
| [`/features`](routes-public.md#page-features) | Features | No | Seen |
| [`/features/agents`](routes-public.md#page-features-agents) | Coding agents | No | Seen |
| [`/features/ai-chat`](routes-public.md#page-features-ai-chat) | AI chat | No | Seen |
| [`/features/artifacts`](routes-public.md#page-features-artifacts) | Artifacts | No | Seen |
| [`/features/deep-research`](routes-public.md#page-features-deep-research) | Deep research | No | Seen |
| [`/features/images`](routes-public.md#page-features-images) | Image generation | No | Seen |
| [`/features/memory`](routes-public.md#page-features-memory) | Memory | No | Seen |
| [`/features/projects`](routes-public.md#page-features-projects) | Projects | No | Seen |
| [`/features/tools`](routes-public.md#page-features-tools) | Tool permissions | No | Seen |
| [`/features/video`](routes-public.md#page-features-video) | Video generation | No | Seen |
| [`/features/voice`](routes-public.md#page-features-voice) | Voice | No | Seen |
| [`/founder`](routes-public.md#page-founder) | Founder | No | Seen |
| [`/gallery`](routes-public.md#page-gallery) | Artifact gallery | To finish | Seen |
| [`/gallery/[templateId]`](routes-public.md#page-gallery-templateId) | Gallery example | No | Seen |
| [`/get-started`](routes-public.md#page-get-started) | Get started | No | Seen |
| [`/help`](routes-public.md#page-help) | Help center | No | Seen |
| [`/help/[slug]`](routes-public.md#page-help-slug) | Help article | No | Seen |
| [`/help/collections/[id]`](routes-public.md#page-help-collections-id) | Help collection | No | Seen |
| [`/integrations`](routes-public.md#page-integrations) | Integrations | No | Seen |
| [`/legal`](routes-public.md#page-legal) | Legal index | No | Seen |
| [`/legal/archive/[policy]`](routes-public.md#page-legal-archive-policy) | Policy history | No | Seen |
| [`/legal/archive/[policy]/[date]`](routes-public.md#page-legal-archive-policy-date) | Earlier policy version | No | Seen |
| [`/legal/eu-representative`](routes-public.md#page-legal-eu-representative) | EU representative | No | Seen |
| [`/legal/government-requests`](routes-public.md#page-legal-government-requests) | Government requests | No | Seen |
| [`/legal/open-source`](routes-public.md#page-legal-open-source) | Open source licenses | No | Read |
| [`/local`](routes-public.md#page-local) | Local models | No | Seen |
| [`/maintenance`](routes-public.md#page-maintenance) | Planned maintenance | No | Seen |
| [`/mobile`](routes-public.md#page-mobile) | AGI Mobile | No | Seen |
| [`/mobile/legal`](routes-public.md#page-mobile-legal) | Mobile legal | No | Seen |
| [`/model-licenses`](routes-public.md#page-model-licenses) | Model licenses | No | Seen |
| [`/offline`](routes-public.md#page-offline) | No connection | No | Seen |
| [`/partners`](routes-public.md#page-partners) | Partners | No | Seen |
| [`/payment-failure`](routes-public.md#page-payment-failure) | Payment did not go through | No | Seen |
| [`/plugins`](routes-public.md#page-plugins) | Plugins | To finish | Seen |
| [`/plugins/[id]`](routes-public.md#page-plugins-id) | One plugin pack | No | Seen |
| [`/press`](routes-public.md#page-press) | Press | No | Seen |
| [`/pricing`](routes-public.md#page-pricing) | Pricing | No | Seen |
| [`/privacy`](routes-public.md#page-privacy) | Privacy policy | No | Seen |
| [`/privacy/india`](routes-public.md#page-privacy-india) | Privacy notice for India | No | Seen |
| [`/privacy/requests`](routes-public.md#page-privacy-requests) | Data rights and consent | No | Seen |
| [`/providers`](routes-public.md#page-providers) | Providers | No | Seen |
| [`/r/welcome`](routes-public.md#page-r-welcome) | Invitation | No | Seen |
| [`/recover`](routes-public.md#page-recover) | Account recovery | No | Seen |
| [`/referral-terms`](routes-public.md#page-referral-terms) | Referral terms | No | Seen |
| [`/refund-policy`](routes-public.md#page-refund-policy) | Refund policy | To finish | Seen |
| [`/region-unavailable`](routes-public.md#page-region-unavailable) | Region not served | No | Seen |
| [`/release-notes`](routes-public.md#page-release-notes) | Release notes | No | Seen |
| [`/release-notes/[slug]`](routes-public.md#page-release-notes-slug) | One release | No | Seen |
| [`/security`](routes-public.md#page-security) | Security | No | Seen |
| [`/sitemap-page`](routes-public.md#page-sitemap-page) | Sitemap | No | Seen |
| [`/skills`](routes-public.md#page-skills) | Skills | No | Read |
| [`/sla`](routes-public.md#page-sla) | Service levels | No | Seen |
| [`/status`](routes-public.md#page-status) | Service status | No | Seen |
| [`/subprocessors`](routes-public.md#page-subprocessors) | Subprocessors | No | Seen |
| [`/support`](routes-public.md#page-support) | Support | No | Seen |
| [`/supported-countries`](routes-public.md#page-supported-countries) | Supported countries | No | Seen |
| [`/teams`](routes-public.md#page-teams) | Teams | No | Seen |
| [`/terms`](routes-public.md#page-terms) | Terms of service | No | Seen |
| [`/trust`](routes-public.md#page-trust) | Trust center | No | Seen |
| [`/use-cases`](routes-public.md#page-use-cases) | Use cases | No | Seen |
| [`/use-cases/[slug]`](routes-public.md#page-use-cases-slug) | One use case | No | Seen |
| [`/vscode-extension`](routes-public.md#page-vscode-extension) | AGI Code for VS Code | No | Seen |
| [`/waitlist`](routes-public.md#page-waitlist) | Enterprise contact list | No | Seen |
| [`/web`](routes-public.md#page-web) | AGI Chat on the web | No | Seen |

## Chat pages

Entries: [routes-chat.md](routes-chat.md).

| Path | Page | Sign-in | Known |
| --- | --- | --- | --- |
| [`/chat`](routes-chat.md#page-chat) | New chat (start page) | Not always | Seen |
| [`/chat/[sessionId]`](routes-chat.md#page-chat-sessionId) | A chat | Yes | Seen |
| [`/chat/agents`](routes-chat.md#page-chat-agents) | Agents | Yes | Seen |
| [`/chat/agents/[id]`](routes-chat.md#page-chat-agents-id) | Open an agent | Yes | Read |
| [`/chat/agents/[id]/edit`](routes-chat.md#page-chat-agents-id-edit) | Agent settings | Yes | Read |
| [`/chat/agents/new`](routes-chat.md#page-chat-agents-new) | New agent | Yes | Seen |
| [`/chat/artifacts`](routes-chat.md#page-chat-artifacts) | Goes to /chat/library?surface=artifact | Yes | Redirect |
| [`/chat/chats`](routes-chat.md#page-chat-chats) | Chats and tasks | Yes | Seen |
| [`/chat/code`](routes-chat.md#page-chat-code) | Goes to /code | Yes | Redirect |
| [`/chat/computer/[agentId]`](routes-chat.md#page-chat-computer-agentId) | Agent computer | Yes | Read |
| [`/chat/customize`](routes-chat.md#page-chat-customize) | Goes to /settings/skills, /settings/connectors or /settings/plugins by the section in the address, otherwise /settings/general | Yes | Redirect |
| [`/chat/finance`](routes-chat.md#page-chat-finance) | Finances | Yes | Seen |
| [`/chat/from-share/[token]`](routes-chat.md#page-chat-from-share-token) | Continue a shared chat | Yes | Read |
| [`/chat/health`](routes-chat.md#page-chat-health) | Health | Yes | Seen |
| [`/chat/images`](routes-chat.md#page-chat-images) | Goes to /chat/library?tab=images | Yes | Redirect |
| [`/chat/library`](routes-chat.md#page-chat-library) | Library | Yes | Seen |
| [`/chat/live-artifacts`](routes-chat.md#page-chat-live-artifacts) | Live artifacts | Yes | Seen |
| [`/chat/projects`](routes-chat.md#page-chat-projects) | Projects | Yes | Seen |
| [`/chat/projects/[id]`](routes-chat.md#page-chat-projects-id) | A project | Yes | Seen |
| [`/chat/schedules`](routes-chat.md#page-chat-schedules) | Scheduled | Yes | Seen |
| [`/chat/sites`](routes-chat.md#page-chat-sites) | Sites | Yes | Seen |
| [`/chat/sites/[token]`](routes-chat.md#page-chat-sites-token) | A published site | Yes | Read |
| [`/chat/study`](routes-chat.md#page-chat-study) | Study | Yes | Seen |
| [`/quick-ask`](routes-chat.md#page-quick-ask) | Quick ask | Yes | Seen |
| [`/quick-ask/[sessionId]`](routes-chat.md#page-quick-ask-sessionId) | Quick ask, a chat | Yes | Seen |
| [`/quick-ask/dictate`](routes-chat.md#page-quick-ask-dictate) | Dictation bar | Yes | Seen |
| [`/share/[token]`](routes-chat.md#page-share-token) | Shared chat | No | Read |
| [`/share/schedules/[token]`](routes-chat.md#page-share-schedules-token) | Shared schedule | No | Read |
| [`/shared-artifact/[token]`](routes-chat.md#page-shared-artifact-token) | Published artifact | To finish | Read |

## Account, settings, workspace, admin and Code pages

Entries: [routes-account.md](routes-account.md).

| Path | Page | Sign-in | Known |
| --- | --- | --- | --- |
| [`/admin`](routes-account.md#page-admin) | Founder console | Yes | Seen |
| [`/admin/directory-sync`](routes-account.md#page-admin-directory-sync) | Directory sync | Yes | Seen |
| [`/admin/improvement`](routes-account.md#page-admin-improvement) | Product improvement | Yes | Seen |
| [`/admin/plugins`](routes-account.md#page-admin-plugins) | Plugin moderation | Yes | Seen |
| [`/admin/refunds`](routes-account.md#page-admin-refunds) | Refunds and disputes | Yes | Seen |
| [`/admin/releases`](routes-account.md#page-admin-releases) | Releases | Yes | Seen |
| [`/admin/staff`](routes-account.md#page-admin-staff) | Staff access | Yes | Seen |
| [`/admin/staff/[role]`](routes-account.md#page-admin-staff-role) | Staff console of a role | Yes | Seen |
| [`/admin/support`](routes-account.md#page-admin-support) | Support desk | Yes | Seen |
| [`/admin/support/refunds`](routes-account.md#page-admin-support-refunds) | Refund review | Yes | Seen |
| [`/admin/workspace-deletion`](routes-account.md#page-admin-workspace-deletion) | Delete a workspace | Yes | Seen |
| [`/auth/chrome-extension`](routes-account.md#page-auth-chrome-extension) | Sign in for the Chrome extension | To finish | Seen |
| [`/auth/desktop`](routes-account.md#page-auth-desktop) | Hand over to the desktop app | To finish | Seen |
| [`/auth/desktop/complete`](routes-account.md#page-auth-desktop-complete) | Finish in the desktop app | No | Read |
| [`/auth/device`](routes-account.md#page-auth-device) | Approve an app | To finish | Seen |
| [`/auth/error`](routes-account.md#page-auth-error) | Sign-in error | No | Seen |
| [`/auth/reset-password`](routes-account.md#page-auth-reset-password) | Goes to /login | No | Redirect |
| [`/auth/sso-callback`](routes-account.md#page-auth-sso-callback) | Return from a provider | No | Seen |
| [`/auth/update-password`](routes-account.md#page-auth-update-password) | Goes to /login | No | Redirect |
| [`/billing`](routes-account.md#page-billing) | Welcome after a purchase | Yes | Read |
| [`/billing/invoices`](routes-account.md#page-billing-invoices) | Invoices and receipts | Yes | Seen |
| [`/code`](routes-account.md#page-code) | Code | Yes | Seen |
| [`/code/[sessionId]`](routes-account.md#page-code-sessionId) | A chat in Code | Yes | Read |
| [`/code/[sessionId]/security`](routes-account.md#page-code-sessionId-security) | Security scan | Yes | Read |
| [`/code/computer`](routes-account.md#page-code-computer) | Your computer | Yes | Seen |
| [`/code/shared/[token]`](routes-account.md#page-code-shared-token) | A shared Code chat | Yes | Read |
| [`/connect/[deviceType]`](routes-account.md#page-connect-deviceType) | Connect an app | No | Seen |
| [`/dev/agi-code-prompts`](routes-account.md#page-dev-agi-code-prompts) | Preview: questions of Code | No | Read |
| [`/dev/inline-toolcall-demo`](routes-account.md#page-dev-inline-toolcall-demo) | Preview: tool calls | No | Read |
| [`/dev/mockup-fidelity`](routes-account.md#page-dev-mockup-fidelity) | Preview: small pictures of the apps | No | Read |
| [`/dev/renderer-probe`](routes-account.md#page-dev-renderer-probe) | Preview: text of answers | No | Read |
| [`/dev/rich-blocks-probe`](routes-account.md#page-dev-rich-blocks-probe) | Preview: long cards | No | Read |
| [`/dev/token-probe`](routes-account.md#page-dev-token-probe) | Preview: tokens | No | Read |
| [`/developers`](routes-account.md#page-developers) | Developer console | Yes | Seen |
| [`/device-auth`](routes-account.md#page-device-auth) | Goes to /auth/device | No | Redirect |
| [`/github/connect`](routes-account.md#page-github-connect) | Check before connecting GitHub | No | Seen |
| [`/github/installed`](routes-account.md#page-github-installed) | Finish on the phone | No | Seen |
| [`/invite`](routes-account.md#page-invite) | Workspace invitation | To finish | Seen |
| [`/login`](routes-account.md#page-login) | Sign in | No | Read |
| [`/login/complete`](routes-account.md#page-login-complete) | Finish signing in | No | Read |
| [`/login/not-me`](routes-account.md#page-login-not-me) | Turn off Advanced Account Security | No | Seen |
| [`/login/verify`](routes-account.md#page-login-verify) | Verify with a passkey | Yes | Read |
| [`/models`](routes-account.md#page-models) | Models | Yes | Seen |
| [`/models/compare`](routes-account.md#page-models-compare) | Compare answers | Yes | Seen |
| [`/open/[target]/[id]`](routes-account.md#page-open-target-id) | Open a link from a notification | Yes | Read |
| [`/operator/support`](routes-account.md#page-operator-support) | Goes to /admin/support | Yes | Redirect |
| [`/pair`](routes-account.md#page-pair) | Pair a phone | No | Seen |
| [`/pair/[code]`](routes-account.md#page-pair-code) | Pair a phone with a code | No | Seen |
| [`/session-expired`](routes-account.md#page-session-expired) | Session expired | No | Seen |
| [`/settings`](routes-account.md#page-settings) | Settings | Yes | Seen |
| [`/settings/[section]`](routes-account.md#page-settings-section) | Settings: any other section | Yes | Seen |
| [`/settings/account`](routes-account.md#page-settings-account) | Settings: Account and security | Yes | Seen |
| [`/settings/ads`](routes-account.md#page-settings-ads) | Ads controls | Yes | Read |
| [`/settings/archived`](routes-account.md#page-settings-archived) | Settings: Archived chats | Yes | Seen |
| [`/settings/billing`](routes-account.md#page-settings-billing) | Settings: Billing | Yes | Seen |
| [`/settings/capabilities`](routes-account.md#page-settings-capabilities) | Settings: Capabilities | Yes | Seen |
| [`/settings/connections`](routes-account.md#page-settings-connections) | Settings: Connectors | Yes | Seen |
| [`/settings/deleted-chats`](routes-account.md#page-settings-deleted-chats) | Settings: Recently deleted | Yes | Seen |
| [`/settings/general`](routes-account.md#page-settings-general) | Settings: General | Yes | Seen |
| [`/settings/memory`](routes-account.md#page-settings-memory) | Settings: Memory | Yes | Seen |
| [`/settings/notifications`](routes-account.md#page-settings-notifications) | Settings: Notifications | Yes | Seen |
| [`/settings/privacy`](routes-account.md#page-settings-privacy) | Settings: Privacy | Yes | Seen |
| [`/settings/profile`](routes-account.md#page-settings-profile) | Goes to /settings/general | Yes | Redirect |
| [`/settings/referrals`](routes-account.md#page-settings-referrals) | Settings: Referrals | Yes | Seen |
| [`/settings/reflect`](routes-account.md#page-settings-reflect) | Settings: Reflect | Yes | Seen |
| [`/settings/safety`](routes-account.md#page-settings-safety) | Settings: Safety | Yes | Seen |
| [`/settings/security`](routes-account.md#page-settings-security) | Settings: Security | Yes | Seen |
| [`/settings/shared-links`](routes-account.md#page-settings-shared-links) | Settings: Shared links | Yes | Seen |
| [`/settings/team`](routes-account.md#page-settings-team) | Settings: Workspace | Yes | Read |
| [`/settings/time-focus`](routes-account.md#page-settings-time-focus) | Settings: Time and focus | Yes | Seen |
| [`/settings/usage`](routes-account.md#page-settings-usage) | Settings: Usage | Yes | Seen |
| [`/settings/voice`](routes-account.md#page-settings-voice) | Settings: Voice | Yes | Seen |
| [`/signup`](routes-account.md#page-signup) | Create account | No | Read |
| [`/signup/complete`](routes-account.md#page-signup-complete) | Finish creating the account | No | Read |
| [`/slack/link`](routes-account.md#page-slack-link) | Connect a Slack account | To finish | Seen |
| [`/tasks`](routes-account.md#page-tasks) | Tasks | Yes | Seen |
| [`/trial/cancel`](routes-account.md#page-trial-cancel) | Cancel a trial | No | Seen |
| [`/upgrade`](routes-account.md#page-upgrade) | Upgrade | Yes | Seen |
| [`/upgrade/[plan]`](routes-account.md#page-upgrade-plan) | Order a plan | Yes | Seen |
| [`/welcome`](routes-account.md#page-welcome) | First steps | Yes | Seen |
| [`/workspace`](routes-account.md#page-workspace) | Workspace console: Overview | Yes | Seen |
| [`/workspace/audit`](routes-account.md#page-workspace-audit) | Workspace console: Audit | Yes | Read |
| [`/workspace/billing`](routes-account.md#page-workspace-billing) | Workspace console: Billing | Yes | Read |
| [`/workspace/code`](routes-account.md#page-workspace-code) | Workspace console: Code | Yes | Read |
| [`/workspace/connectors`](routes-account.md#page-workspace-connectors) | Workspace console: Connectors | Yes | Read |
| [`/workspace/data`](routes-account.md#page-workspace-data) | Workspace console: Data | Yes | Read |
| [`/workspace/identity`](routes-account.md#page-workspace-identity) | Workspace console: Identity | Yes | Read |
| [`/workspace/mcp`](routes-account.md#page-workspace-mcp) | Workspace console: MCP servers | Yes | Read |
| [`/workspace/models`](routes-account.md#page-workspace-models) | Workspace console: Models | Yes | Read |
| [`/workspace/people`](routes-account.md#page-workspace-people) | Workspace console: Members | Yes | Read |
| [`/workspace/plugins`](routes-account.md#page-workspace-plugins) | Workspace console: Plugins | Yes | Read |
| [`/workspace/policy`](routes-account.md#page-workspace-policy) | Workspace console: Policy | Yes | Read |
| [`/workspace/roles`](routes-account.md#page-workspace-roles) | Workspace console: Roles | Yes | Read |
| [`/workspace/sharing`](routes-account.md#page-workspace-sharing) | Workspace console: Sharing | Yes | Read |
| [`/workspace/usage`](routes-account.md#page-workspace-usage) | Workspace console: Usage | Yes | Read |

## Old and short addresses

Answered by `redirects()` in `apps/web/next.config.ts` before any page. Permanent ones are cached by browsers and search engines.

| Address | Goes to | Permanent |
| --- | --- | --- |
| `chat.agiworkforce.com/:path*` | `https://agiworkforce.com/:path*` | Yes |
| `/cowork` | `/agi-work` | Yes |
| `/chats` | `/chat` | No |
| `/chat-multi` | `/chat` | No |
| `/projects` | `/chat/projects` | No |
| `/projects/:id` | `/chat/projects/:id` | No |
| `/library` | `/chat/library` | No |
| `/schedules` | `/chat/schedules` | No |
| `/sites` | `/chat/sites` | No |
| `/sites/:token` | `/chat/sites/:token` | No |
| `/customize` | `/chat/customize` | No |
| `/terms-of-service` | `/terms` | Yes |
| `/privacy-policy` | `/privacy` | Yes |
| `/cookie-policy` | `/cookies` | Yes |
| `/aup` | `/acceptable-use` | Yes |
| `/acceptable-use-policy` | `/acceptable-use` | Yes |
| `/register` | `/signup` | Yes |
| `/sign-up` | `/signup` | Yes |
| `/sign-in` | `/login` | Yes |
| `/auth/login` | `/login` | Yes |
| `/forgot-password` | `/login` | Yes |
| `/downloads` | `/download` | Yes |
| `/documentation` | `/docs` | Yes |
| `/api-reference` | `/api-docs` | Yes |
| `/marketplace` | `/apps` | Yes |
| `/features/ai-skills` | `/skills` | Yes |
| `/use-cases/consulting-businesses` | `/use-cases/consulting` | Yes |
| `/use-cases/it-service-providers` | `/use-cases/it-providers` | Yes |
| `/user` | `/settings` | No |
| `/settings/skills` | `/skills` | No |
| `/connectors/new` | `/connectors` | No |
| `/resources` | `/help` | Yes |
| `/ai-skills` | `/skills` | Yes |
| `/changelog` | `/release-notes` | Yes |
| `/solutions` | `/use-cases` | Yes |
| `/business` | `/teams` | Yes |
| `/features/plugins` | `/plugins` | Yes |
| `/community` | `/contact` | Yes |
