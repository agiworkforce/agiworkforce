# Apps department

Status: Current
Owner: Platform lead
Last updated: 2026-12-26

The apps department builds what a person sees and uses: the web app, the Desktop app, the phone app,
the Chrome extension, the VS Code extension and the command line app, plus the chat interface they
share. It is measured by which Free journeys work on each app
(`knowledge-base/70-qa/start-here/free-launch-readiness.md`) and by recorded evidence, not by how much
code exists. No target is recorded.

It has nine roles and no lead agent. cross-platform-integration-engineer keeps the six apps one
product; principal-software-architect ([leadership](leadership.md)) settles where a change belongs.
[README.md](README.md) explains how to read this page, and
[organization.md](../organization.md) maps the role names.

One fact saves a newcomer days: **the public Desktop app shows the hosted web app in its window.** A
fault inside that window is usually a web fault, and a change to `apps/desktop/src` never reaches it
(`docs/architecture/desktop.md`).

## Roles

| Role                                                                                                       | Accountable for                                                                                     | Maintains                                                                                                                                    | Needs from others                                           | Done when                                                                                                 |
| ---------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| [web-frontend-engineer](../../../.claude/agents/apps/web-frontend-engineer.md)                             | Web pages, features and components, public pages included                                           | `audit/live-check/chat-rendering-2026-10-30.md`, `audit/live-check/chat-ux-gaps-2026-12-03.md`                                               | A design, approved copy, a route from backend-engineer      | Every state touched was seen at phone and desktop width, light and dark                                   |
| [cross-platform-integration-engineer](../../../.claude/agents/apps/cross-platform-integration-engineer.md) | The shared chat interface in `packages/ui/unified-chat`, and the record of differences between apps | `audit/ledger/feature-surface-map.json`, `audit/flows/cross-product-flows.md`                                                                | A design; the surface engineers, for their side             | Every app that uses the change still compiles, two apps were looked at, and each map cell names its proof |
| [desktop-engineer](../../../.claude/agents/apps/desktop-engineer.md)                                       | The Electron app and its access to the computer; the older Tauri and GPUI code                      | `audit/plan/desktop-gpui-migration.md` and the three desktop files in `audit/flows/`                                                         | A command line build, web fixes                             | The change was seen in the built app, and the report names which of the three it was                      |
| [mobile-engineer](../../../.claude/agents/apps/mobile-engineer.md)                                         | The phone app on iOS, iPadOS and Android; models on the phone; the listing files                    | `audit/live-check/mobile-*.md`, `apps/mobile/store-listing/`                                                                                 | Server contracts; store accounts and keys, from the founder | It was seen on a named device and system. iPhone, iPad and Android count separately                       |
| [ios-engineer](../../../.claude/agents/apps/ios-engineer.md)                                               | Swift modules, widget, share extension, Apple settings                                              | `apps/mobile/native/ios/`                                                                                                                    | Apple portal steps, from the founder                        | A clean prebuild carries the change, and it ran on iPhone and iPad                                        |
| [android-engineer](../../../.claude/agents/apps/android-engineer.md)                                       | Kotlin modules, widget, shortcuts, Android settings                                                 | `apps/mobile/native/android/`                                                                                                                | Play Console steps, from the founder                        | A clean prebuild carries the change, and it ran on a phone and a tablet                                   |
| [chrome-extension-engineer](../../../.claude/agents/apps/chrome-extension-engineer.md)                     | The side panel, browser actions, permissions, pairing with Desktop                                  | `apps/extension/docs/threat-model.md`, `apps/extension/README.md`, `audit/live-check/chrome-assistant-parity-2026-11-03.md`                  | The Desktop side of pairing; a permission review            | It ran unpacked in a clean profile, and the package check passes                                          |
| [vscode-extension-engineer](../../../.claude/agents/apps/vscode-extension-engineer.md)                     | The editor extension, which installs and drives the command line app                                | `apps/extension-vscode/README.md`, `apps/extension-vscode/docs/CONTRIBUTING-NOTES.md`, `audit/live-check/claude-vscode-parity-2026-11-23.md` | A published command line version; protocol types            | It ran in the extension host, and the report names both versions                                          |
| [cli-engineer](../../../.claude/agents/apps/cli-engineer.md)                                               | The `agi` command, the local agent runtime, its protocol, the shared Rust code                      | `apps/cli/README.md`                                                                                                                         | Routing rules from ai-platform-engineer                     | Each bypass has a test that failed first, and the protocol checks agree                                   |

Each app also has a reference page in `knowledge-base/30-surfaces/`. The role that changes the app
corrects that page when its brief grants it. Otherwise it returns the correction. In
`docs/architecture/`, `desktop.md`, `desktop-local-runtime.md` and `extensions.md` describe this
department's code, and technical-documentation-engineer writes them.

## Decisions

Each role decides, inside its own paths, how to build what was asked, once research settles it
(`AGENTS.md` section 10). Where no source gives a role a power, it proposes and the main session
decides. The approval matrix is in [decisions-and-approvals.md](../decisions-and-approvals.md).

| Role                                | Decides alone                                                             | Needs approval from                                                                                                                                                                         | Hands over to                                                    |
| ----------------------------------- | ------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| web-frontend-engineer               | How a screen is built, and its loading, empty, error and offline states   | product-design-engineer: the look of a public page. identity-access-security-engineer: sign-in screens. legal-compliance-reviewer: legal text                                               | frontend-test-engineer                                           |
| cross-platform-integration-engineer | How the shared chat works, and how a difference is classified in the map  | product-manager: whether a difference is wanted. principal-software-architect: a new shared owner                                                                                           | The surface engineer who fixes that app                          |
| desktop-engineer                    | How the app, its bridge and its windows work                              | application-security-engineer: permissions and computer use, before commit. Founder: tag, signing, notarization                                                                             | desktop-test-engineer                                            |
| mobile-engineer                     | App code, shared native settings, whether the listing files match the app | release-manager: build profiles. application-security-engineer: new permissions. Founder: store uploads and signing keys                                                                    | mobile-test-engineer, app-store-release-specialist               |
| ios-engineer                        | How a native iOS module works                                             | application-security-engineer: a new capability. mobile-engineer: anything in the shared app settings. Founder: the Apple portal                                                            | mobile-engineer                                                  |
| android-engineer                    | How a native Android module works                                         | application-security-engineer: a new permission. mobile-engineer: the shared app settings. Founder: the Play Console                                                                        | mobile-engineer                                                  |
| chrome-extension-engineer           | How the panel and the browser actions work                                | application-security-engineer: permissions, site rules, computer use. Founder: the Web Store, and a permission that would switch the extension off for people who have it (D-2026-12-09-13) | cross-platform-e2e-engineer                                      |
| vscode-extension-engineer           | How the extension starts, shows and stops the runtime                     | application-security-engineer: install checks and workspace trust. Founder: the Marketplace                                                                                                 | cross-platform-e2e-engineer                                      |
| cli-engineer                        | The protocol, and how commands are judged, as long as nothing gets looser | application-security-engineer: command safety, sandbox, outbound traffic. Founder: tag and release                                                                                          | vscode-extension-engineer and desktop-engineer, in the same wave |

Three choices look small and are not the engineer's. The words "Available now" come from
`apps/web/lib/surface-status.ts`. They are a public release claim, so the founder decides when they
change, and an app with that label can still have a blocker against announcing it
(`docs/product/definition.md`, "Launch channels"). A price, a plan name or a limit
is read from `packages/contracts/types/src/billing-catalog.ts` and never typed into a screen. The
name of an app comes from `packages/contracts/types/src/product-names.ts`.

## Escalation

The general rule is in [decisions-and-approvals.md](../decisions-and-approvals.md). In this
department, stop when:

- **The fault is in another app or in the server.** Say which layer, with the steps to repeat it, and
  hand it over. Do not work around it in your app.
- **One app cannot do what the others do.** Do not leave the difference silent. Give it to
  cross-platform-integration-engineer for the map. product-manager decides if it may stay.
- **A change touches both sides of a connection.** Desktop with Chrome pairing, or the command line
  protocol with its clients, moves in one plan. If the other side is not free, stop.
- **A store or a signing step is needed.** Return the exact step as a founder action. Nothing is
  uploaded, tagged or signed by an agent.
- **A fix would loosen what the agent may do on a person's computer.** Go to
  application-security-engineer, even if the fix is one line.

## If a person takes over

[organization.md](../organization.md#when-a-person-takes-over-a-role) has the general steps. No
hiring plan is recorded, so the groups below are a suggestion.

| First hire                 | Takes these roles together                                 | Why they fit                                                              |
| -------------------------- | ---------------------------------------------------------- | ------------------------------------------------------------------------- |
| Frontend engineer          | web-frontend-engineer, cross-platform-integration-engineer | Web, Desktop, phone, Chrome and VS Code all use the shared chat interface |
| Mobile engineer            | mobile-engineer, ios-engineer, android-engineer            | One app and one build                                                     |
| Desktop and tools engineer | desktop-engineer, cli-engineer, vscode-extension-engineer  | All three host or drive the same local runtime                            |

chrome-extension-engineer fits the first or the third.

**Access.** Write access to the repository. The Engineering staff role only if the person works with
feature flags or test accounts (`docs/specs/ceo-dashboard/staff-roles.md`). Not needed: the store
consoles, signing keys and production settings. The founder holds those. A mobile or desktop engineer
needs a Mac.

**First week, in this order**

1. `AGENTS.md`, then your app's page in `knowledge-base/30-surfaces/`.
2. The README of your app: `apps/desktop/README.md`, `apps/mobile/README.md`,
   `apps/extension/README.md`, `apps/extension-vscode/README.md` or `apps/cli/README.md`. For the web
   app, `apps/web/AGENTS.md`.
3. `docs/product/experience-contract.md` and `docs/standards/ui-colour-and-interaction.md`. For the
   command line, `docs/standards/cli-command-surface.md`.
4. `docs/development/local-test-accounts.md` and `docs/development/troubleshooting.md`.
5. The agent file of each role taken over.

**First tasks**

1. Start your app against a local web server, and follow the steps for your app in `docs/qa/`.
   `docs/qa/README.md` explains the form, and `docs/qa/INDEX.md` has a 20-minute path over all apps.
2. Read what stops your app from being released:
   `audit/blockers/14-desktop-and-vscode-need-unpublished-cli.md`,
   `audit/blockers/35-chrome-web-store-release-blockers.md`,
   `docs/runbooks/mobile-store-first-release.md` (section 2) or `audit/blockers/38-desktop-public-release.md`.
3. Close one Low or Medium row of your app in `audit/registers/known-flaws.md`, and look for the same
   fault in the other apps.

**What the agents keep doing.** First versions of changes, tests, the search for the same fault in the
other apps, screenshots of each state, and release steps as exact commands. The person looks at the
running app before anything is called done, and reviews permission and command-safety changes.

## Known gaps

- `apps/desktop/electron`, the code of the public Desktop app, is in no lane
  (`docs/agent-context/lanes.json`), so a brief must name it.
- Desktop has not been released (`audit/blockers/38-desktop-public-release.md`). The published command
  line app is older than the fixes on `main` (blocker 14).
- No line of the Free journeys has been recorded as seen working in production on any app
  (`knowledge-base/70-qa/start-here/free-launch-readiness.md`, checked 2026-12-12).
- The older Tauri code, which the public Desktop app does not use, keeps a second copy of part of the
  agent code: DESKTOP-CLI-HARNESS-FRAGMENTATION-01
  in `audit/registers/known-flaws.md`.
