# QA index: the files, the order and who writes them

Status: Current

Owner: Repository maintainers

Last updated: 2026-12-31

Written by `node scripts/qa/write-index.mjs` from `scripts/qa/modules.json` and the code. Change those, not this file. How to run a file is in [README.md](README.md), how to write one in [TEMPLATE.md](TEMPLATE.md).

167 files cover 3146 parts: pages, dialogs, menus, panels, settings, shortcuts, commands and messages. `node scripts/qa/inventory.mjs --module <file>` lists the parts of one, with their words and their source.

## Smoke path, 20 minutes

Before every release and after every change of the machine. Stop at the first FAIL.

| Minutes | Do | File |
| --- | --- | --- |
| 0 to 2 | Home, header menus, Pricing, theme, cookie choice | `public/header-footer-and-consent.md` |
| 2 to 4 | Sign in with a code, wrong code once | `account/sign-in.md` |
| 4 to 7 | Send, stop, attach one file, change the model | `chat/composer-new-chat.md` |
| 7 to 9 | Copy, edit and retry a message; rename and delete the chat | `chat/transcript-and-message-actions.md` |
| 9 to 10 | A tool that asks, allowed once and refused once | `chat/tools-approvals-and-tasks.md` |
| 10 to 12 | Settings opens, theme is kept after a reload, sign-out works | `settings/general-appearance-keyboard.md` |
| 12 to 14 | Upgrade to a plan with the test card, see it in Billing, cancel | `billing/plans-and-upgrade.md` |
| 14 to 15 | A reached limit says when it ends | `chat/limits-and-upgrade-cards.md` |
| 15 to 17 | Desktop opens signed in, new chat, quick ask, quit | `desktop/first-start-sign-in-and-updates.md` |
| 17 to 18 | AGI Code: new thread, one change allowed, seen in the changes panel | `agi-code/composer.md` |
| 18 to 19 | CLI: `agi` answers and a command asks first | `cli/install-sign-in-and-chat.md` |
| 19 to 20 | Phone: sign in, send, see the same chat on the web | `mobile/chat-composer.md` |

## Full run

One app at a time, one tester for each account.

1. All files with risk "first", in the order below, once in light at 1280 by 800.
2. The files of risk "second", then "last".
3. Files of the web app again in dark at 390 by 844: steps and anchors only, without the edge cases.
4. Every FAIL again on a fresh account. Then the smoke path in Safari and in Firefox.

A new version needs the smoke path, every file whose parts the change touched (`node scripts/qa/inventory.mjs --find <source file>` names them), and every file about money or signing in. The full run is for a new machine, a new framework version and a first launch.

## What can be seen where

- **here**: public pages, sign-in and its errors, and `/dev` pages can be watched in a cloud container on `http://localhost:3000`.
- **needs sign-in**: the page exists there but redirects, because a container has no Clerk key. Take the words from the inventory and the string catalogs (`packages/ui/i18n/locales/en/`), the places from the layout code, and leave "First run: to confirm".
- **Mac**, **simulator**, **AGI Code server**: only on a machine with the app. The CLI and the AGI Code agent also run in a container with the test model.

The first run on the Mac goes through every "to confirm" flow, corrects words and places, and sets the date.

## Writer 1: 15 files, 204 parts, 944 labels

| File | What it covers | Risk | Accounts | Seen | Parts | Labels | Source | State |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| [chat/composer-new-chat.md](chat/composer-new-chat.md) | Composer of a new chat: type, send, stop, attach, model, tools, limits | first | `free`, `premium` | needs sign-in | 17 | 137 | `packages/ui/unified-chat/src/lib`, `apps/web/features/chat/components/Composer` and 1 more | 4 flows, 0 confirmed |
| [chat/composer-drafts-queue-and-files.md](chat/composer-drafts-queue-and-files.md) | Composer: files menu, follow-ups, drafts, dictation, media modes | first | `premium` | needs sign-in | 8 | 52 | `apps/web/features/chat/components/Composer`, `apps/web/features/chat/components` and 1 more | 5 flows, 0 confirmed |
| [chat/models-and-effort.md](chat/models-and-effort.md) | Model picker, catalogue, free models, styles, effort | first | `free`, `premium`, `ultra` | needs sign-in | 10 | 83 | `apps/web/features/models/components`, `apps/web/features/chat/components/Composer` and 3 more | 5 flows, 2 confirmed |
| [chat/transcript-and-message-actions.md](chat/transcript-and-message-actions.md) | Transcript: messages, copy, edit, retry, branch, rate, report | first | `free` | needs sign-in | 28 | 88 | `apps/web/features/chat/components/messages`, `packages/ui/unified-chat/src/components` and 3 more | 4 flows, 0 confirmed |
| [chat/tools-approvals-and-tasks.md](chat/tools-approvals-and-tasks.md) | Tool steps, approvals, plans, tasks and research runs | first | `premium` | needs sign-in | 18 | 103 | `apps/web/features/chat/components/research`, `packages/ui/unified-chat/src/components` and 2 more | 4 flows, 0 confirmed |
| [chat/limits-and-upgrade-cards.md](chat/limits-and-upgrade-cards.md) | Usage limits, extra usage, upgrade cards and notices in a chat | first | `free`, `window-full-extra-usage`, `window-nearly-full` | needs sign-in | 8 | 40 | `packages/ui/unified-chat/src/components`, `apps/web/features/chat/components` and 3 more | 4 flows, 0 confirmed |
| [chat/header-and-notices.md](chat/header-and-notices.md) | Header of a chat, plan nudge, offline notice, leaving the page | first | `free`, `premium` | needs sign-in | 8 | 19 | `apps/web/shared/components`, `apps/web/shared/components/layout` and 3 more | 2 flows, 0 confirmed |
| [chat/sidebar-and-shell.md](chat/sidebar-and-shell.md) | Sidebar, app frame, account menu | first | `free`, `premium` | needs sign-in | 12 | 63 | `packages/ui/ui/src/sidebar`, `apps/web/shared/components/layout` and 4 more | 3 flows, 0 confirmed |
| [chat/chats-list-and-conversation-menu.md](chat/chats-list-and-conversation-menu.md) | Chats and tasks list, title menu, rename, move, archive, delete | first | `free` | needs sign-in | 10 | 82 | `packages/ui/unified-chat/src/components/tasks`, `apps/web/features/chat/components` and 4 more | 5 flows, 0 confirmed |
| [chat/share-and-continue.md](chat/share-and-continue.md) | Share a chat, open a shared chat, continue it, revoke it | first | `free`, `none` | needs sign-in | 7 | 25 | `apps/web/features/chat/components/share`, `apps/web/app/chat/from-share/[token]` and 2 more | 3 flows, 0 confirmed |
| [chat/council-setup.md](chat/council-setup.md) | Council: turn it on, choose or build one, saved councils, limits | first | `premium`, `free` | needs sign-in | 7 | 24 | `apps/web/features/council/components` | 3 flows, 0 confirmed |
| [chat/council-run.md](chat/council-run.md) | Council at work: progress, agents, messages, pause, stop, report | first | `premium` | needs sign-in | 9 | 27 | `apps/web/features/council/components` | 4 flows, 0 confirmed |
| [chat/answer-blocks.md](chat/answer-blocks.md) | Answers on screen: tables, code, maps, cards, diagrams, sources | second | `free` | needs sign-in | 42 | 128 | `packages/ui/unified-chat/src/components/markdown`, `apps/web/features/chat/components/messages/cards` and 5 more | 4 flows, 0 confirmed |
| [chat/search-palette-and-shortcuts.md](chat/search-palette-and-shortcuts.md) | Search, command palette, shortcut list, slash commands | second | `free` | needs sign-in | 18 | 64 | `packages/ui/unified-chat/src/lib`, `apps/web/features/chat/components/dialogs` and 3 more | 4 flows, 0 confirmed |
| [chat/guest-chat.md](chat/guest-chat.md) | Chat without an account | second | `none` | here | 2 | 9 | `apps/web/features/chat/guest` | 2 flows, 0 confirmed |

## Writer 2: 14 files, 155 parts, 940 labels

| File | What it covers | Risk | Accounts | Seen | Parts | Labels | Source | State |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| [chat/artifacts-panel.md](chat/artifacts-panel.md) | Artifact panel: preview, code, edit, versions, comments, publish | first | `premium` | needs sign-in | 20 | 132 | `apps/web/features/chat/components/side-panel`, `apps/web/features/chat/components/artifacts` and 1 more | 4 flows, 0 confirmed |
| [chat/images-and-video.md](chat/images-and-video.md) | Make and edit images and video, lightbox, the Images page | first | `premium` | needs sign-in | 4 | 56 | `apps/web/features/chat/components`, `apps/web/app/chat/images` and 1 more | 5 flows, 0 confirmed |
| [library/library-and-files.md](library/library-and-files.md) | Library: files, images, search, preview, delete, downloads | first | `premium` | needs sign-in | 8 | 53 | `packages/ui/unified-chat/src/components/library`, `packages/ui/unified-chat/src/components` and 3 more | 4 flows, 0 confirmed |
| [projects/projects-list-and-create.md](projects/projects-list-and-create.md) | Projects list, create, rename, archive, delete | first | `free`, `premium` | needs sign-in | 5 | 33 | `packages/ui/unified-chat/src/components`, `apps/web/app/chat/projects` and 2 more | 3 flows, 0 confirmed |
| [projects/project-page-and-sources.md](projects/project-page-and-sources.md) | One project: chats, sources, instructions, memory, notes, studio | first | `premium` | needs sign-in | 16 | 99 | `apps/web/features/projects/components`, `apps/web/features/notebook` and 1 more | 5 flows, 1 confirmed |
| [agents/agents.md](agents/agents.md) | AGI Agents: list, make, edit, publish, share, pause, delete | first | `premium` | needs sign-in | 10 | 75 | `apps/web/features/agents/components`, `apps/web/app/chat/agents/[id]/edit` and 3 more | 3 flows, 0 confirmed |
| [agents/files-schedules-and-chat.md](agents/files-schedules-and-chat.md) | AGI Agents: files, schedules, chat, what it keeps, computer | first | `premium` | needs sign-in | 13 | 26 | `apps/web/features/agents/components`, `packages/ui/unified-chat/src/components/agents` and 3 more | 3 flows, 0 confirmed |
| [code/local-code-in-desktop-sessions.md](code/local-code-in-desktop-sessions.md) | AGI Code in Desktop, web screens: local sessions, folders, trust | first | `lane-desktop` | Mac | 15 | 103 | `apps/web/features/code/components`, `apps/web/app/code/computer` and 1 more | 4 flows, 0 confirmed |
| [chat/artifact-editing.md](chat/artifact-editing.md) | Edit a document: editor, selection, comments, review of changes | second | `premium` | needs sign-in | 6 | 46 | `apps/web/features/chat/components/artifacts`, `apps/web/features/chat/components/artifacts/review` and 1 more | 2 flows, 0 confirmed |
| [chat/artifact-editing-decks-and-study.md](chat/artifact-editing-decks-and-study.md) | Decks and charts, study sets, design briefs, templates | second | `premium` | needs sign-in | 11 | 85 | `apps/web/features/chat/components/artifacts/presentation`, `apps/web/features/chat/components/artifacts/study` and 3 more | 4 flows, 0 confirmed |
| [chat/shared-artifacts-and-gallery.md](chat/shared-artifacts-and-gallery.md) | Published artifacts, live artifacts, gallery, connector consent | second | `premium`, `none` | needs sign-in | 17 | 65 | `apps/web/app/shared-artifact/[token]`, `packages/ui/unified-chat/src/components/artifact-components` and 4 more | 4 flows, 0 confirmed |
| [chat/voice-mode.md](chat/voice-mode.md) | Voice conversation, voice settings, dictation permission | second | `premium` | needs sign-in | 14 | 50 | `apps/web/features/chat/components/Voice`, `scripts/qa` and 3 more | 4 flows, 0 confirmed |
| [projects/project-sharing.md](projects/project-sharing.md) | Share a project, members and rights | second | `team`, `team-member` | needs sign-in | 3 | 17 | `apps/web/features/projects/components`, `apps/web/shared/components/people` | 1 flows, 0 confirmed |
| [code/local-code-in-desktop-panes.md](code/local-code-in-desktop-panes.md) | AGI Code in Desktop, web screens: files, terminal, browser, simulator, review | second | `lane-desktop` | Mac | 13 | 100 | `apps/web/features/code/components`, `packages/ui/unified-chat/src/lib` | 6 flows, 0 confirmed |

## Writer 3: 18 files, 213 parts, 1051 labels

| File | What it covers | Risk | Accounts | Seen | Parts | Labels | Source | State |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| [schedules/schedules-list-and-form.md](schedules/schedules-list-and-form.md) | Scheduled tasks: create, edit, pause, run now, history | first | `premium` | needs sign-in | 7 | 103 | `apps/web/features/schedules/components`, `apps/web/app/chat/schedules` | 4 flows, 0 confirmed |
| [settings/settings-window-and-search.md](settings/settings-window-and-search.md) | Settings window: open, move, search, save, links to a section | first | `free` | needs sign-in | 22 | 60 | `apps/web/features/settings/components`, `apps/web/app/settings/[section]` and 16 more | 3 flows, 0 confirmed |
| [settings/general-appearance-keyboard.md](settings/general-appearance-keyboard.md) | General, Appearance, Keyboard, language | first | `free` | needs sign-in | 8 | 60 | `apps/web/features/settings/components`, `apps/web/features/settings/lib` and 1 more | 5 flows, 0 confirmed |
| [settings/personalization-and-memory.md](settings/personalization-and-memory.md) | Personalization, instructions, memory | first | `free`, `premium` | needs sign-in | 10 | 72 | `apps/web/features/settings/components`, `apps/web/features/settings/sections` and 4 more | 4 flows, 0 confirmed |
| [settings/account-and-deletion.md](settings/account-and-deletion.md) | Account, email change, API keys, export, delete the account | first | `free`, `new`, `premium` | needs sign-in | 12 | 63 | `apps/web/features/settings/components`, `apps/web/app/settings/account` and 4 more | 5 flows, 0 confirmed |
| [settings/security-and-second-factor.md](settings/security-and-second-factor.md) | Password, second factor, passkeys, sessions, advanced security | first | `free`, `new` | needs sign-in | 15 | 73 | `apps/web/features/account-security/components`, `apps/web/features/settings/components/Settings` and 5 more | 3 flows, 0 confirmed |
| [settings/privacy-safety-and-chat-data.md](settings/privacy-safety-and-chat-data.md) | Privacy, safety, archived, deleted and shared chats | first | `free`, `new`, `premium` | needs sign-in | 16 | 35 | `apps/web/features/settings/sections`, `apps/web/features/settings/lib` and 2 more | 4 flows, 0 confirmed |
| [settings/usage.md](settings/usage.md) | Usage: windows, credits, limits, history | first | `premium`, `window-nearly-full` | needs sign-in | 2 | 26 | `apps/web/features/settings/sections`, `apps/web/features/settings/lib` | 6 flows, 0 confirmed |
| [billing/plans-and-upgrade.md](billing/plans-and-upgrade.md) | Pricing, upgrade, order, codes, waitlist | first | `free`, `stripe-premium` | needs sign-in | 15 | 61 | `apps/web/app/billing`, `apps/web/features/billing/components` and 5 more | 5 flows, 0 confirmed |
| [billing/billing-invoices-and-top-ups.md](billing/billing-invoices-and-top-ups.md) | Billing, invoices, top-ups, auto-reload, credits, referrals | first | `stripe-premium`, `lane-credits` | needs sign-in | 12 | 31 | `apps/web/features/billing/components`, `apps/web/app/billing/invoices` and 4 more | 4 flows, 0 confirmed |
| [billing/auto-reload-and-free-credits.md](billing/auto-reload-and-free-credits.md) | Auto-reload, credit expiry, credits without a plan | first | `free`, `lane-credits` | needs sign-in | 1 | 8 | `apps/web/features/billing/components` | 3 flows, 0 confirmed |
| [billing/cancel-refunds-and-disputes.md](billing/cancel-refunds-and-disputes.md) | Cancel, resume, switch down, failed renewals, refunds and disputes | first | `lane-credits`, `stripe-premium` | needs sign-in | 7 | 27 | `apps/web/app/refund-policy`, `apps/web/app/trial/cancel` and 2 more | 7 flows, 0 confirmed |
| [plugins/connectors.md](plugins/connectors.md) | Connectors: directory, connect, permissions, health, disconnect | first | `premium` | needs sign-in | 20 | 68 | `apps/web/features/connectors/components`, `apps/web/app/connectors/mcp-directory` and 7 more | 5 flows, 0 confirmed |
| [workspace/team-section.md](workspace/team-section.md) | Workspace settings: members, invitations, roles, single sign-on | first | `team`, `team-member` | needs sign-in | 8 | 92 | `apps/web/features/settings/sections`, `apps/web/app/invite` and 4 more | 4 flows, 0 confirmed |
| [schedules/triggers-and-local-routines.md](schedules/triggers-and-local-routines.md) | Event triggers, conditions, local routines, shared schedule | second | `premium`, `lane-desktop` | needs sign-in | 6 | 76 | `apps/web/features/schedules/components`, `apps/web/app/share/schedules/[token]` | 3 flows, 0 confirmed |
| [settings/capabilities-voice-notifications.md](settings/capabilities-voice-notifications.md) | Capabilities, tool approvals, voice, notifications, wellbeing, Slack | second | `premium`, `free`, `new` | needs sign-in | 22 | 70 | `apps/web/features/settings/lib`, `apps/web/features/settings/sections` and 5 more | 5 flows, 0 confirmed |
| [billing/team-dialog-and-waitlist.md](billing/team-dialog-and-waitlist.md) | Team upgrade dialog, upgrade waitlist, access codes | second | `free`, `stripe-premium` | needs sign-in | 2 | 15 | `apps/web/features/billing/components` | 2 flows, 0 confirmed |
| [plugins/plugins-and-skills.md](plugins/plugins-and-skills.md) | Plugins and skills: browse, install, make, upload, marketplaces | second | `premium` | needs sign-in | 28 | 111 | `packages/ui/ui/src/directory`, `apps/web/features/directory/components` and 7 more | 5 flows, 0 confirmed |

## Writer 4: 18 files, 323 parts, 918 labels

| File | What it covers | Risk | Accounts | Seen | Parts | Labels | Source | State |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| [public/every-page.md](public/every-page.md) | Every page of the sitemap, in one run | first | `none` | here | 1 | 0 | `apps/web/app/sitemap-page` | 1 flows, 0 confirmed |
| [public/header-footer-and-consent.md](public/header-footer-and-consent.md) | Header, menus, footer, theme, cookie choices, skip links | first | `none` | here | 54 | 44 | `apps/web`, `apps/web/features/site/components` and 5 more | 5 flows, 0 confirmed |
| [public/home-and-apps.md](public/home-and-apps.md) | Home and the app pages | first | `none` | here | 30 | 65 | `apps/web/features/site/home`, `apps/web/features/site/apps/chrome` and 17 more | 5 flows, 0 confirmed |
| [public/download-and-status.md](public/download-and-status.md) | Download, status, release notes, offline and maintenance | first | `none` | here | 49 | 87 | `apps/web/app/api/cron/evaluate-slo-burn`, `apps/web/app/download` and 29 more | 4 flows, 0 confirmed |
| [library/sites.md](library/sites.md) | Sites: publish, visits, access, domain, unpublish | second | `premium` | needs sign-in | 10 | 32 | `apps/web/features/sites/components`, `apps/web/app/chat/sites/[token]` and 1 more | 2 flows, 0 confirmed |
| [public/contact-band-and-enterprise.md](public/contact-band-and-enterprise.md) | Contact band above the footer and the Enterprise dialog | second | `none` | here | 5 | 15 | `apps/web/features/marketing/components`, `apps/web/features/site/components` | 2 flows, 0 confirmed |
| [public/models-providers-and-compare.md](public/models-providers-and-compare.md) | Models, cost calculator, providers, compare, your key, local | second | `none` | here | 13 | 42 | `apps/web/features/site/models`, `apps/web/app/ai-models/cost-calculator` and 6 more | 2 flows, 0 confirmed |
| [public/developers-docs-and-api.md](public/developers-docs-and-api.md) | Developer pages, docs, search in docs, API reference | second | `none` | here | 28 | 50 | `apps/web/features/docs/components`, `apps/web/features/site/developers/docs` and 11 more | 5 flows, 0 confirmed |
| [public/developer-console.md](public/developer-console.md) | Developer console: projects, keys, prompts, logs, webhooks | second | `premium` | needs sign-in | 7 | 81 | `apps/web/features/developers/components` | 2 flows, 0 confirmed |
| [public/help-blog-and-library.md](public/help-blog-and-library.md) | Help centre, collections, articles, blog, library pages | second | `none` | here | 18 | 56 | `apps/web/features/site/reading`, `apps/web/app/blog` and 7 more | 4 flows, 0 confirmed |
| [public/requests-and-reports.md](public/requests-and-reports.md) | Forms: rights request, copyright notice, appeal, consent centre | second | `none` | here | 9 | 55 | `apps/web/app/copyright/report`, `apps/web/app/privacy/requests` and 3 more | 2 flows, 0 confirmed |
| [library/study-health-finance.md](library/study-health-finance.md) | Study mode, Health and Finance spaces | last | `premium` | needs sign-in | 8 | 16 | `apps/web/features/study/components`, `apps/web/features/finance/components` and 4 more | 2 flows, 0 confirmed |
| [public/features-and-use-cases.md](public/features-and-use-cases.md) | Feature pages, use cases, integrations | last | `none` | here | 17 | 16 | `apps/web/app/features`, `apps/web/app/customers` and 14 more | 2 flows, 0 confirmed |
| [public/feature-examples.md](public/feature-examples.md) | Working examples on the feature and use case pages | last | `none` | here | 17 | 5 | `apps/web/features/site/features`, `apps/web/features/site/use-cases` | 4 flows, 0 confirmed |
| [public/company-and-organisations.md](public/company-and-organisations.md) | About, founder, press, careers, partners, teams, enterprise, contact | last | `none` | here | 21 | 96 | `apps/web/features/site/company`, `apps/web/app/partners` and 8 more | 3 flows, 0 confirmed |
| [public/organisation-examples.md](public/organisation-examples.md) | Working examples on the organisation, security and trust pages | last | `none` | here | 15 | 40 | `apps/web/features/site/organisations` | 3 flows, 0 confirmed |
| [public/trust-and-security.md](public/trust-and-security.md) | Trust, security, status of claims, accessibility, subprocessors, SLA | last | `none` | here | 7 | 112 | `apps/web/app/accessibility`, `apps/web/app/agent-permissions` and 5 more | 2 flows, 0 confirmed |
| [public/legal.md](public/legal.md) | Terms, privacy, policies, archive, open source | last | `none` | here | 14 | 106 | `apps/web/app/legal/open-source`, `apps/web/app/acceptable-use` and 11 more | 2 flows, 0 confirmed |

## Writer 5: 19 files, 322 parts, 1050 labels

| File | What it covers | Risk | Accounts | Seen | Parts | Labels | Source | State |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| [code/web-code-home-and-session.md](code/web-code-home-and-session.md) | AGI Code on the web: home, sessions, transcript, composer | first | `premium` | needs sign-in | 22 | 106 | `apps/web/features/code/components`, `apps/web/app/chat/code` and 3 more | 4 flows, 0 confirmed |
| [account/sign-in.md](account/sign-in.md) | Sign in: email, code, password, providers, second factor, errors | first | `none`, `free` | here | 27 | 30 | `apps/web/features/auth`, `apps/web/app/login/complete` and 7 more | 3 flows, 0 confirmed |
| [account/sign-up-and-first-run.md](account/sign-up-and-first-run.md) | Sign up, terms, age, onboarding, welcome | first | `none`, `new` | here | 14 | 25 | `apps/web/app/signup`, `apps/web/features/onboarding/components` and 5 more | 3 flows, 0 confirmed |
| [account/device-sign-in-and-pairing.md](account/device-sign-in-and-pairing.md) | Sign in from Desktop, Chrome, the CLI and a phone; pair a phone | first | `free` | needs sign-in | 12 | 29 | `apps/web/app/auth/desktop/complete`, `apps/web/app/auth/desktop` and 6 more | 4 flows, 1 confirmed |
| [support/messenger.md](support/messenger.md) | Support messenger: ask, answer, a person, a refund, rating | first | `none`, `free` | here | 14 | 66 | `apps/web/features/support/components` | 2 flows, 0 confirmed |
| [admin/console-improvement.md](admin/console-improvement.md) | Console: product improvement, approvals, AI employees | first | `staff` | needs sign-in | 16 | 65 | `apps/web/features/improvement/components`, `apps/web/features/admin/components` and 1 more | 3 flows, 0 confirmed |
| [workspace/console-people-and-policy.md](workspace/console-people-and-policy.md) | Workspace console: people, roles, policy, sharing, identity, audit | first | `team` | needs sign-in | 21 | 116 | `apps/web/features/workspace-console/components`, `apps/web/features/settings/sections` and 9 more | 5 flows, 0 confirmed |
| [messages/notifications.md](messages/notifications.md) | Notification bell, browser notifications, pushes | first | `premium` | needs sign-in | 43 | 26 | `apps/web/lib/services`, `apps/web/features/notifications/components` and 8 more | 4 flows, 0 confirmed |
| [code/web-code-changes-and-share.md](code/web-code-changes-and-share.md) | AGI Code on the web: changes, pull request, terminal, share, scan | second | `premium` | needs sign-in | 13 | 62 | `apps/web/features/code/components`, `apps/web/app/code/[sessionId]/security` and 4 more | 3 flows, 0 confirmed |
| [account/recovery-and-suspension.md](account/recovery-and-suspension.md) | Recover an account, change a password, suspended and refused accounts | second | `none`, `free` | here | 7 | 18 | `apps/web/features/auth`, `apps/web/app/auth/error` and 3 more | 3 flows, 0 confirmed |
| [support/desk.md](support/desk.md) | Support desk for staff: inbox, case, replies, refunds, review | second | `staff` | needs sign-in | 18 | 63 | `apps/web/features/support-desk/components`, `apps/web/app/admin/support` and 2 more | 5 flows, 0 confirmed |
| [admin/console-costs-and-operations.md](admin/console-costs-and-operations.md) | Console: costs, economics, data rights, settings, jobs | second | `staff` | needs sign-in | 10 | 78 | `apps/web/features/admin/components` | 2 flows, 0 confirmed |
| [admin/console-people-and-money.md](admin/console-people-and-money.md) | Console: accounts, staff, refunds, feedback, plans | second | `staff` | needs sign-in | 15 | 82 | `apps/web/features/admin/components`, `apps/web/app/admin/staff` and 4 more | 5 flows, 0 confirmed |
| [admin/console-safety-ads-and-release.md](admin/console-safety-ads-and-release.md) | Console: safety queues, ads, plugins, releases, directory | second | `staff`, `enterprise` | needs sign-in | 16 | 84 | `apps/web/features/admin/components`, `apps/web/features/admin/pages` and 4 more | 4 flows, 0 confirmed |
| [admin/console-service-and-safety.md](admin/console-service-and-safety.md) | Console: kill switches, routing, flags, operations | second | `staff` | needs sign-in | 9 | 39 | `apps/web/features/admin/components` | 2 flows, 0 confirmed |
| [workspace/console-usage-keys-and-billing.md](workspace/console-usage-keys-and-billing.md) | Workspace console: usage, spend, billing and keys | second | `team` | needs sign-in | 10 | 51 | `apps/web/features/workspace-console/components`, `apps/web/app/workspace/billing` and 1 more | 2 flows, 0 confirmed |
| [workspace/console-data-models-and-spend.md](workspace/console-data-models-and-spend.md) | Workspace console: models, connectors, code, MCP, plugins, retention | second | `team` | needs sign-in | 13 | 74 | `apps/web/features/workspace-console/components`, `apps/web/app/workspace/code` and 5 more | 5 flows, 0 confirmed |
| [messages/emails.md](messages/emails.md) | Emails a person or the operator receives | second | `free`, `premium`, `team` | needs sign-in | 34 | 22 | `apps/web/lib/services`, `apps/web/lib/server/incident` and 7 more | 5 flows, 0 confirmed |
| [messages/error-pages-and-dialogs.md](messages/error-pages-and-dialogs.md) | Error pages, confirm question, not found, shared building blocks | second | `none`, `free` | here | 8 | 14 | `packages/ui/ui/src/primitives`, `apps/web/shared/components` and 1 more | 5 flows, 0 confirmed |

## Writer 6: 30 files, 895 parts, 1390 labels

| File | What it covers | Risk | Accounts | Seen | Parts | Labels | Source | State |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| [desktop/first-start-sign-in-and-updates.md](desktop/first-start-sign-in-and-updates.md) | Install, first start, sign in, updates, crash and offline screens | first | `lane-desktop` | Mac | 31 | 55 | `apps/desktop/electron`, `apps/web/features/desktop-host/components` and 1 more | 6 flows, 0 confirmed |
| [desktop/menu-bar-symbol-and-global-keys.md](desktop/menu-bar-symbol-and-global-keys.md) | AGI symbol in the menu bar, keys that work everywhere | first | `lane-desktop` | Mac | 17 | 20 | `apps/desktop/electron` | 1 flows, 0 confirmed |
| [desktop/menus-tray-and-shortcuts.md](desktop/menus-tray-and-shortcuts.md) | Menu bar, Dock menu, menu shortcuts | first | `lane-desktop` | Mac | 28 | 119 | `packages/contracts/local-runtime/src`, `apps/desktop/electron` | 3 flows, 0 confirmed |
| [desktop/windows-tabs-and-panes.md](desktop/windows-tabs-and-panes.md) | Windows, tabs, find, side chat, browser pane, preview, quick ask | first | `lane-desktop` | Mac | 20 | 50 | `apps/desktop/electron`, `apps/web/features/desktop-host/components` and 3 more | 5 flows, 0 confirmed |
| [desktop/desktop-settings.md](desktop/desktop-settings.md) | Desktop settings: general, computer use, browser, storage, MCP | first | `lane-desktop` | Mac | 14 | 47 | `apps/web/features/desktop-host/components`, `apps/web/features/settings/lib` | 6 flows, 0 confirmed |
| [desktop/permissions-computer-use-and-dialogs.md](desktop/permissions-computer-use-and-dialogs.md) | Native questions, computer use, folders, terminal, dictation, pairing | first | `lane-desktop` | Mac | 47 | 111 | `apps/desktop/electron/runtime`, `apps/desktop/electron` and 4 more | 5 flows, 0 confirmed |
| [desktop/quick-write.md](desktop/quick-write.md) | Quick Write: turn on, dictate, write and change text in any app | first | `lane-desktop` | Mac | 8 | 36 | `apps/web/features/desktop-host/components`, `apps/desktop/electron` and 2 more | 4 flows, 0 confirmed |
| [desktop/quick-write-answers-windows-apps-and-keys.md](desktop/quick-write-answers-windows-apps-and-keys.md) | Quick Write: answers, reading windows, refused apps and keys | first | `lane-desktop` | Mac | 2 | 7 | `apps/web/features/desktop-host/components`, `apps/desktop/electron` | 4 flows, 0 confirmed |
| [desktop/quick-write-list-and-paste-last.md](desktop/quick-write-list-and-paste-last.md) | Quick Write: the saved list, and pasting the last text again | first | `lane-desktop` | Mac | 3 | 14 | `apps/web/features/desktop-host/components`, `apps/desktop/electron/quickWrite` and 1 more | 2 flows, 0 confirmed |
| [chrome/install-sign-in-and-panel.md](chrome/install-sign-in-and-panel.md) | Install, first run, sign in, side panel, chat, history | first | `lane-chrome` | Mac | 34 | 79 | `apps/extension/src`, `apps/extension` and 3 more | 5 flows, 0 confirmed |
| [chrome/page-control-and-approvals.md](chrome/page-control-and-approvals.md) | Reading and acting on a page, approvals, autofill, context menu | first | `lane-chrome` | Mac | 25 | 59 | `apps/extension/src/features/side-panel`, `apps/extension/src` and 3 more | 7 flows, 0 confirmed |
| [vscode/chat-view.md](vscode/chat-view.md) | VS Code: AGI Code view, message box, sessions, sign in | first | `lane-vscode` | Mac | 10 | 83 | `apps/extension-vscode`, `apps/extension-vscode/src/features/sidebar-webview` and 1 more | 4 flows, 0 confirmed |
| [vscode/approvals-and-panels.md](vscode/approvals-and-panels.md) | VS Code: approvals, questions, plans, @agi, dictation | first | `lane-vscode` | Mac | 9 | 4 | `apps/extension-vscode`, `apps/extension-vscode/src/features/model-picker` and 2 more | 3 flows, 0 confirmed |
| [vscode/commands-editing-and-review.md](vscode/commands-editing-and-review.md) | VS Code commands: chat, code, diffs, review, git, terminal | first | `lane-vscode` | Mac | 60 | 60 | `apps/extension-vscode` | 4 flows, 0 confirmed |
| [vscode/council.md](vscode/council.md) | VS Code: ask a council and follow it | first | `lane-vscode` | Mac | 2 | 2 | `apps/extension-vscode` | 1 flows, 0 confirmed |
| [cli/install-sign-in-and-chat.md](cli/install-sign-in-and-chat.md) | CLI: install, sign in, chat screen, keys, first slash commands | first | `lane-cli` | Mac | 49 | 47 | `crates/agiworkforce-command-registry/src`, `apps/cli/src` | 5 flows, 0 confirmed |
| [cli/flags-and-one-shot-runs.md](cli/flags-and-one-shot-runs.md) | CLI: flags, one-shot runs, output formats, limits | first | `lane-cli` | Mac | 70 | 73 | `apps/cli/src` | 7 flows, 0 confirmed |
| [chrome/answers-artifacts-and-files.md](chrome/answers-artifacts-and-files.md) | Answers, artifacts, memory, tasks, schedules, Council in the side panel | second | `lane-chrome` | Mac | 52 | 86 | `apps/extension/src/features/side-panel`, `apps/extension/src` | 6 flows, 0 confirmed |
| [chrome/options.md](chrome/options.md) | Extension options and site rules | second | `lane-chrome` | Mac | 26 | 73 | `apps/extension/src/features/options`, `apps/extension/src` and 2 more | 6 flows, 0 confirmed |
| [vscode/commands-account-and-lists.md](vscode/commands-account-and-lists.md) | VS Code commands: account, memory, projects, artifacts, add-ons | second | `lane-vscode` | Mac | 52 | 52 | `apps/extension-vscode` | 3 flows, 0 confirmed |
| [vscode/commands-cloud-work.md](vscode/commands-cloud-work.md) | VS Code commands: cloud tasks, schedules, AGI Code sessions, Cloud models | second | `lane-vscode` | Mac | 19 | 19 | `apps/extension-vscode` | 3 flows, 0 confirmed |
| [vscode/commands-sessions-and-context.md](vscode/commands-sessions-and-context.md) | VS Code commands: chats, permissions, worktrees, context | second | `lane-vscode` | Mac | 30 | 30 | `apps/extension-vscode` | 2 flows, 0 confirmed |
| [vscode/settings.md](vscode/settings.md) | VS Code settings and the settings page | second | `lane-vscode` | Mac | 39 | 44 | `apps/extension-vscode`, `apps/extension-vscode/src/features/settings` | 4 flows, 0 confirmed |
| [cli/slash-commands.md](cli/slash-commands.md) | CLI: slash commands about the session, tools and account | second | `lane-cli` | Mac | 72 | 72 | `crates/agiworkforce-command-registry/src` | 4 flows, 0 confirmed |
| [cli/commands-tools-and-rules.md](cli/commands-tools-and-rules.md) | CLI: servers, hooks, triggers and approvals | second | `local` | Mac | 37 | 30 | `apps/cli/src` | 2 flows, 0 confirmed |
| [cli/commands-sessions-and-background.md](cli/commands-sessions-and-background.md) | CLI: saved sessions, history and background runs | second | `local` | Mac | 20 | 15 | `apps/cli/src` | 2 flows, 0 confirmed |
| [cli/commands-models-and-plugins.md](cli/commands-models-and-plugins.md) | CLI: models, plugins, other tools and servers | second | `local` | Mac | 34 | 26 | `apps/cli/src` | 2 flows, 0 confirmed |
| [cli/commands-account-and-memory.md](cli/commands-account-and-memory.md) | CLI: allowance, keys, files, devices and memory | second | `lane-cli` | Mac | 29 | 19 | `apps/cli/src` | 2 flows, 0 confirmed |
| [cli/commands-projects-artifacts-and-images.md](cli/commands-projects-artifacts-and-images.md) | CLI: projects, artifacts and pictures | second | `lane-cli` | Mac | 19 | 31 | `apps/cli/src` | 3 flows, 0 confirmed |
| [cli/commands-schedules-marketplaces-and-code.md](cli/commands-schedules-marketplaces-and-code.md) | CLI: schedules, marketplaces and cloud Code | second | `lane-cli` | Mac | 37 | 27 | `apps/cli/src` | 4 flows, 0 confirmed |

## Writer 7: 11 files, 229 parts, 1009 labels

| File | What it covers | Risk | Accounts | Seen | Parts | Labels | Source | State |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| [mobile/first-run-sign-in-and-age.md](mobile/first-run-sign-in-and-age.md) | First run, age, sign in, sign up, reset, app lock | first | `none`, `lane-mobile` | simulator | 29 | 88 | `apps/mobile/src/features/auth/components`, `apps/mobile/app/(auth)` and 8 more | 5 flows, 0 confirmed |
| [mobile/chat-composer.md](mobile/chat-composer.md) | Phone chat: composer, attach, modes, model, effort | first | `lane-mobile`, `free` | simulator | 29 | 136 | `apps/mobile/src/features/chat/components`, `apps/mobile/src/features/model-picker/components` and 4 more | 5 flows, 0 confirmed |
| [mobile/council.md](mobile/council.md) | Phone: ask a council, follow it, read its report | first | `lane-mobile`, `free` | simulator | 7 | 16 | `apps/mobile/src/features/council/components` | 3 flows, 0 confirmed |
| [mobile/chat-messages.md](mobile/chat-messages.md) | Phone chat: messages, actions, edit, retry, share, export | first | `lane-mobile` | simulator | 24 | 144 | `apps/mobile/src/features/chat/components`, `apps/mobile/app/(app)/chat` and 3 more | 5 flows, 0 confirmed |
| [mobile/drawer-lists-and-search.md](mobile/drawer-lists-and-search.md) | Phone: drawer, tabs, chats list, search, library, notifications | first | `lane-mobile` | simulator | 19 | 100 | `apps/mobile/src/shared/components`, `apps/mobile/src/features/library` and 10 more | 5 flows, 0 confirmed |
| [mobile/projects.md](mobile/projects.md) | Phone: projects, sources, instructions, notebook, sharing | first | `lane-mobile` | simulator | 25 | 96 | `apps/mobile/src/features/projects/components`, `apps/mobile/app/(app)/(tabs)` and 5 more | 4 flows, 0 confirmed |
| [mobile/limits-and-plans.md](mobile/limits-and-plans.md) | Phone: limits, paywall, plans, billing | first | `free`, `lane-mobile` | simulator | 11 | 49 | `apps/mobile/src/features/chat/components`, `apps/mobile/app/(app)/settings` and 2 more | 4 flows, 0 confirmed |
| [mobile/chat-answers-and-cards.md](mobile/chat-answers-and-cards.md) | Phone chat: tables, code, cards, maps, sources, tools | second | `lane-mobile` | simulator | 37 | 132 | `apps/mobile/src/features/chat/components`, `apps/mobile/src/features/chat/components/cards` | 3 flows, 0 confirmed |
| [mobile/artifacts-and-files.md](mobile/artifacts-and-files.md) | Phone: artifacts, viewers, study sets, generated files | second | `lane-mobile` | simulator | 23 | 103 | `apps/mobile/src/features/chat/components`, `apps/mobile/src/features/chat/components/artifact-viewers` and 4 more | 4 flows, 0 confirmed |
| [mobile/images-video-camera-and-scan.md](mobile/images-video-camera-and-scan.md) | Phone: images, video, camera, scan, translate | second | `lane-mobile` | simulator | 14 | 76 | `apps/mobile/src/features/chat/components`, `apps/mobile/app/(app)` and 2 more | 4 flows, 0 confirmed |
| [mobile/voice.md](mobile/voice.md) | Phone: voice conversation, voices, languages | second | `lane-mobile` | simulator | 11 | 69 | `apps/mobile/src/features/voice/components`, `apps/mobile/app/(app)/settings` and 3 more | 3 flows, 0 confirmed |

## Writer 8: 21 files, 236 parts, 1071 labels

| File | What it covers | Risk | Accounts | Seen | Parts | Labels | Source | State |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| [mobile/schedules-and-reminders.md](mobile/schedules-and-reminders.md) | Phone: schedules, reminders | first | `lane-mobile` | simulator | 14 | 88 | `apps/mobile/src/features/schedules/components`, `apps/mobile/app/(app)/schedules` and 2 more | 4 flows, 0 confirmed |
| [mobile/remote-control-companion.md](mobile/remote-control-companion.md) | Phone: pair a computer, follow and steer it | first | `lane-mobile` | simulator | 21 | 122 | `apps/mobile/src/features/companion/components`, `apps/mobile/app/(app)/companion/agent` and 3 more | 2 flows, 0 confirmed |
| [mobile/cloud-code.md](mobile/cloud-code.md) | Phone: AGI Code sessions in the cloud, GitHub | first | `lane-mobile` | simulator | 19 | 78 | `apps/mobile/src/features/cloud-code/components`, `apps/mobile/src/features/settings/code` and 4 more | 3 flows, 0 confirmed |
| [mobile/settings-general-and-look.md](mobile/settings-general-and-look.md) | Phone settings: list, search, general, appearance | first | `lane-mobile` | simulator | 14 | 52 | `apps/mobile/app/(app)/settings`, `apps/mobile/src/features/settings` and 3 more | 3 flows, 0 confirmed |
| [mobile/settings-account-and-security.md](mobile/settings-account-and-security.md) | Phone settings: account, security, passkeys, delete the account | first | `lane-mobile` | simulator | 15 | 60 | `apps/mobile/src/features/settings/account-security`, `apps/mobile/app/(app)/settings` and 4 more | 5 flows, 0 confirmed |
| [mobile/settings-workspace.md](mobile/settings-workspace.md) | Phone settings: workspace, members, invitations | first | `lane-mobile` | simulator | 3 | 23 | `apps/mobile/src/features/team`, `apps/mobile/app/(app)/settings` | 2 flows, 0 confirmed |
| [mobile/settings-privacy-and-data.md](mobile/settings-privacy-and-data.md) | Phone settings: privacy, data controls, archived chats | first | `lane-mobile` | simulator | 16 | 55 | `apps/mobile/src/features/settings/cloud-privacy`, `apps/mobile/app/(app)/settings` and 1 more | 3 flows, 0 confirmed |
| [mobile/settings-storage-and-shared-links.md](mobile/settings-storage-and-shared-links.md) | Phone settings: shared links, storage, erase the phone | first | `lane-mobile` | simulator | 2 | 18 | `apps/mobile/app/(app)/settings` | 3 flows, 0 confirmed |
| [mobile/tasks-research-and-reports.md](mobile/tasks-research-and-reports.md) | Phone: tasks, research runs, reports | second | `lane-mobile` | simulator | 17 | 85 | `apps/mobile/src/features/tasks/components`, `apps/mobile/src/features/chat/components/research` and 4 more | 4 flows, 0 confirmed |
| [mobile/study-mode.md](mobile/study-mode.md) | Phone: study mode | second | `lane-mobile` | simulator | 3 | 11 | `apps/mobile/src/features/study`, `apps/mobile/app/(app)` | 1 flows, 0 confirmed |
| [mobile/schedule-triggers.md](mobile/schedule-triggers.md) | Phone: event triggers of a schedule | second | `lane-mobile` | simulator | 2 | 25 | `apps/mobile/app/(app)/schedules/triggers`, `apps/mobile/src/features/schedules` | 1 flows, 0 confirmed |
| [mobile/agents-and-sites.md](mobile/agents-and-sites.md) | Phone: agents, sites | second | `lane-mobile` | simulator | 11 | 73 | `apps/mobile/src/features/sites`, `apps/mobile/app/(app)/agents` and 3 more | 4 flows, 0 confirmed |
| [mobile/connectors.md](mobile/connectors.md) | Phone: connectors, API keys, banks, trust | second | `lane-mobile` | simulator | 14 | 63 | `apps/mobile/src/features/settings/cloud-connectors`, `apps/mobile/app/(app)/connectors` and 1 more | 4 flows, 0 confirmed |
| [mobile/plugins-and-skills.md](mobile/plugins-and-skills.md) | Phone: plugins, skills, customize | second | `lane-mobile` | simulator | 18 | 92 | `apps/mobile/src/features/plugins`, `apps/mobile/app/(app)/plugins` and 4 more | 4 flows, 0 confirmed |
| [mobile/settings-media-and-performance.md](mobile/settings-media-and-performance.md) | Phone settings: image model, performance, cloud file sizes | second | `lane-mobile` | simulator | 4 | 22 | `apps/mobile/app/(app)/settings`, `apps/mobile/src/features/settings/media` and 1 more | 3 flows, 0 confirmed |
| [mobile/settings-memory-and-personalization.md](mobile/settings-memory-and-personalization.md) | Phone settings: personalization, memory | second | `lane-mobile` | simulator | 8 | 58 | `apps/mobile/app/(app)/settings`, `apps/mobile/src/features/settings/components` and 2 more | 3 flows, 0 confirmed |
| [mobile/settings-memory-import-and-reflect.md](mobile/settings-memory-import-and-reflect.md) | Phone settings: import memories, summary, Reflect | second | `lane-mobile` | simulator | 4 | 23 | `apps/mobile/app/(app)/settings` | 3 flows, 0 confirmed |
| [mobile/settings-notifications-and-permissions.md](mobile/settings-notifications-and-permissions.md) | Phone settings: notifications, focus, permissions | second | `lane-mobile` | simulator | 13 | 43 | `apps/mobile/src/features/settings/notifications`, `apps/mobile/app/(app)/settings` and 4 more | 4 flows, 0 confirmed |
| [mobile/settings-capabilities-and-approvals.md](mobile/settings-capabilities-and-approvals.md) | Phone settings: capabilities, action approvals | second | `lane-mobile` | simulator | 5 | 19 | `apps/mobile/app/(app)/settings`, `apps/mobile/src/features/settings/capabilities` and 1 more | 2 flows, 0 confirmed |
| [mobile/support-legal-and-phone-extras.md](mobile/support-legal-and-phone-extras.md) | Phone: about, legal, feedback, support tickets | second | `lane-mobile` | simulator | 14 | 44 | `apps/mobile/src/features/feedback`, `apps/mobile/src/features/support` and 4 more | 3 flows, 0 confirmed |
| [mobile/share-sheet-widget-and-siri.md](mobile/share-sheet-widget-and-siri.md) | Phone: share sheet, widget, app shortcuts, Siri | second | `lane-mobile` | simulator | 19 | 17 | `apps/mobile/native/ios/AGIAppIntents`, `apps/mobile/native/android/shortcuts` and 6 more | 3 flows, 0 confirmed |

## Writer 9: 9 files, 353 parts, 1070 labels

| File | What it covers | Risk | Accounts | Seen | Parts | Labels | Source | State |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| [agi-code/first-run-and-pairing.md](agi-code/first-run-and-pairing.md) | First run, agent set-up, sign in, pairing, guests | first | `local` | AGI Code server | 27 | 88 | AGI Code checkout: apps/web/src/routes, apps/web/src/components/cloud and 6 more | 4 flows, 0 confirmed |
| [agi-code/projects-and-new-thread.md](agi-code/projects-and-new-thread.md) | Projects, new thread, branch and worktree, scripts | first | `local` | AGI Code server | 21 | 84 | AGI Code checkout: apps/web/src/components, apps/web/src/routes and 1 more | 4 flows, 0 confirmed |
| [agi-code/composer.md](agi-code/composer.md) | Composer: type, attach, mention, stash, model, effort, permissions | first | `local` | AGI Code server | 54 | 92 | AGI Code checkout: packages/contracts/src, apps/web/src/components/chat and 1 more | 4 flows, 0 confirmed |
| [agi-code/thread-timeline.md](agi-code/thread-timeline.md) | Thread: messages, work steps, questions, approvals, errors | first | `local` | AGI Code server | 46 | 102 | AGI Code checkout: apps/web/src/components/chat, apps/web/src/routes and 1 more | 4 flows, 0 confirmed |
| [agi-code/sidebar-and-command-palette.md](agi-code/sidebar-and-command-palette.md) | Sidebar, groups, snooze, command palette, search, shortcuts | first | `local` | AGI Code server | 80 | 137 | AGI Code checkout: packages/contracts/src, apps/web/src/components and 5 more | 4 flows, 0 confirmed |
| [agi-code/files-diffs-and-terminal.md](agi-code/files-diffs-and-terminal.md) | Right panel: files, viewers, changes, terminal | first | `local` | AGI Code server | 42 | 132 | AGI Code checkout: apps/web/src/components/files, packages/contracts/src and 4 more | 4 flows, 0 confirmed |
| [agi-code/thread-details-and-sharing.md](agi-code/thread-details-and-sharing.md) | Thread details, side threads, hand-off, automations, guests | second | `local` | AGI Code server | 49 | 169 | AGI Code checkout: apps/web/src/components/chat, apps/web/src/components | 4 flows, 0 confirmed |
| [agi-code/browser-and-device.md](agi-code/browser-and-device.md) | Browser preview, phone and simulator tools | second | `local` | AGI Code server | 23 | 157 | AGI Code checkout: apps/web/src/components/device, packages/contracts/src and 2 more | 3 flows, 0 confirmed |
| [agi-code/settings-tools-secrets-and-schedules.md](agi-code/settings-tools-secrets-and-schedules.md) | Settings: tools, servers, secrets, scheduled tasks, browser import | second | `local` | AGI Code server | 11 | 109 | AGI Code checkout: apps/web/src/components/settings, apps/web/src/routes and 1 more | 4 flows, 0 confirmed |

## Writer 10: 12 files, 220 parts, 1192 labels

| File | What it covers | Risk | Accounts | Seen | Parts | Labels | Source | State |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| [agi-code/pull-requests-list-and-detail.md](agi-code/pull-requests-list-and-detail.md) | Pull requests: list, filters, detail, actions, checks | first | `local` | AGI Code server | 27 | 141 | AGI Code checkout: apps/web/src/components/pullRequest, apps/web/src/routes and 1 more | 4 flows, 0 confirmed |
| [agi-code/settings-general-and-threads.md](agi-code/settings-general-and-threads.md) | Settings: general, chat, threads, sidebar, labs, archived | first | `local` | AGI Code server | 12 | 47 | AGI Code checkout: apps/web/src/components/settings, apps/web/src/routes | 3 flows, 0 confirmed |
| [agi-code/settings-threads-labs-and-archive.md](agi-code/settings-threads-labs-and-archive.md) | Settings: threads, labs, archived | first | `local` | AGI Code server | 14 | 72 | AGI Code checkout: apps/web/src/components/settings, apps/web/src/routes | 3 flows, 0 confirmed |
| [agi-code/settings-agents-and-models.md](agi-code/settings-agents-and-models.md) | Settings: agents, models, accounts, usage sources, text writers | first | `local` | AGI Code server | 22 | 146 | AGI Code checkout: apps/web/src/components/settings, apps/web/src/routes | 4 flows, 0 confirmed |
| [agi-code/pull-requests-review-and-guide.md](agi-code/pull-requests-review-and-guide.md) | Pull requests: review, comments, stacks, guide | second | `local` | AGI Code server | 21 | 88 | AGI Code checkout: apps/web/src/components/pullRequest, apps/web/src/components/pullRequest/guide | 3 flows, 0 confirmed |
| [agi-code/issues-workflows-and-usage.md](agi-code/issues-workflows-and-usage.md) | Issues, workflows, usage and limits | second | `local` | AGI Code server | 29 | 114 | AGI Code checkout: packages/contracts/src, apps/web/src/components/issue and 3 more | 5 flows, 0 confirmed |
| [agi-code/settings-appearance-and-keys.md](agi-code/settings-appearance-and-keys.md) | Settings: appearance, themes, fonts, keyboard shortcuts | second | `local` | AGI Code server | 14 | 134 | AGI Code checkout: apps/web/src/components/settings, apps/web/src/routes | 5 flows, 0 confirmed |
| [agi-code/settings-text-writers-and-usage-sources.md](agi-code/settings-text-writers-and-usage-sources.md) | Settings: text writers, usage sources | second | `local` | AGI Code server | 3 | 30 | AGI Code checkout: apps/web/src/components/settings | 2 flows, 0 confirmed |
| [agi-code/settings-projects-and-source-control.md](agi-code/settings-projects-and-source-control.md) | Settings: projects, worktrees, branches, source control, integrations | second | `local` | AGI Code server | 24 | 113 | AGI Code checkout: apps/web/src/components/settings, apps/web/src/routes | 5 flows, 0 confirmed |
| [agi-code/settings-connections-and-access.md](agi-code/settings-connections-and-access.md) | Settings: machines, environments, access, devices | second | `local` | AGI Code server | 26 | 144 | AGI Code checkout: apps/web/src/components/settings, apps/web/src/routes | 5 flows, 0 confirmed |
| [agi-code/settings-voice-and-screen-capture.md](agi-code/settings-voice-and-screen-capture.md) | Settings: voice, read aloud, microphones, screen capture | second | `local` | AGI Code server | 13 | 117 | AGI Code checkout: apps/web/src/components/settings, apps/web/src/routes | 4 flows, 0 confirmed |
| [agi-code/settings-diagnostics-storage-and-about.md](agi-code/settings-diagnostics-storage-and-about.md) | Settings: diagnostics, storage, maintenance, licenses, about | last | `local` | AGI Code server | 15 | 46 | AGI Code checkout: apps/web/src/components/settings, apps/web/src/routes | 3 flows, 0 confirmed |
