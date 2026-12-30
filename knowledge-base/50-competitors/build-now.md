---
id: "COMP-build-now"
type: "competitor-trace"
title: "Build now: capabilities all three leaders have"
gemini_evidence_checked: "2026-12-07"
basis: "Claude and ChatGPT pages saved 2026-11-22, Gemini pages read 2026-12-07; AGI status re-traced against main on 2026-12-12"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
---
# Build now: capabilities all three leaders have

The owner's rule of 2026-12-12: a capability is not required just because some leaders have it, but a capability that Claude, ChatGPT and Gemini all have and AGI lacks or has only in part is an immediate plan-and-build item. 172 of 1001 capabilities are offered by all three. Of those, 79 are **All three leaders have this: build now**: AGI is partly built or not built, as re-traced against main on 2026-12-12.

| AGI status of the capabilities all three leaders have | Count |
|---|---:|
| built | 88 |
| not built | 2 |
| off by decision | 5 |
| partly built | 77 |

Size of the build-now work (from the re-trace): large 17, medium 34, small 28.

Each row links to the capability, where the three sets of evidence, what is missing and where the code stands are given. "Built" capabilities are not listed here. Capabilities that AGI has off by decision need the owner to confirm or change the decision. Capabilities added by the study that all three leaders have, and whose AGI code has not been traced, are listed last.

## [Agent actions](agent-actions.md)

| ID | Capability | AGI | Size | Missing |
|---|---|---|---|---|
| [CAP-agent-actions-23](agent-actions.md#cap-agent-actions-23) | Computer use in desktop apps with per-app permission | partly built | large | A Windows user cannot use computer use; no native file-dialog support seen. |
| [CAP-agent-actions-28](agent-actions.md#cap-agent-actions-28) | Usage accounting and limits for agent runs | partly built | medium | A user cannot set their own spend or time budget for an agent task (only scheduled tasks have a credit cap); held runs do not resume after an allowance reset (not found in code); Billing renewal text after a limit error is unverified. |

## [Approvals and permissions](approvals-and-permissions.md)

| ID | Capability | AGI | Size | Missing |
|---|---|---|---|---|
| [CAP-approvals-and-permissions-08](approvals-and-permissions.md#cap-approvals-and-permissions-08) | Allow, ask and deny rules | partly built | medium | Rule syntax is narrower than Claude Code and a rule cannot name a subagent to refuse (C116, confirmed: no Agent( pattern in apps/cli/src/permissions.rs). |
| [CAP-approvals-and-permissions-19](approvals-and-permissions.md#cap-approvals-and-permissions-19) | Unattended runs: ask nobody, so deny or wait | partly built | medium | A schedule cannot pre-approve specific tools, so a task that needs a write waits for the user; CLI cannot hand prompts to a host tool (C478, confirmed missing). |

## [Apps, install and updates](apps-and-install.md)

| ID | Capability | AGI | Size | Missing |
|---|---|---|---|---|
| [CAP-apps-and-install-07](apps-and-install.md#cap-apps-and-install-07) | Phone apps from the app stores | partly built | medium | A person cannot install the phone app from the App Store or Google Play. |
| [CAP-apps-and-install-10](apps-and-install.md#cap-apps-and-install-10) | Command-line install paths | partly built | medium | No native Windows installer, no package-manager install (Homebrew, winget, npm), and no uninstall command for the CLI itself. |
| [CAP-apps-and-install-12](apps-and-install.md#cap-apps-and-install-12) | VS Code extension install and editor coverage | partly built | small | A live Marketplace listing is not proven from the repository, and there is no JetBrains or Xcode support. |
| [CAP-apps-and-install-17](apps-and-install.md#cap-apps-and-install-17) | Screenshot and window sharing to chat | partly built | medium | Window capture works on macOS only, and there is no admin switch to turn capture off for a workspace. |
| [CAP-apps-and-install-19](apps-and-install.md#cap-apps-and-install-19) | Computer use and its OS permissions | partly built | large | Mouse and keyboard control works on macOS only, has no background mode or locked-screen use, and no admin-managed app list. |

## [Coding workflows](coding-workflows.md)

| ID | Capability | AGI | Size | Missing |
|---|---|---|---|---|
| [CAP-coding-workflows-06](coding-workflows.md#cap-coding-workflows-06) | Start a cloud coding session | partly built | medium | Cloud sessions run only once the sandbox switch is on in production; no local or cloud choice on mobile, CLI or VS Code (ledger S66.04). |
| [CAP-coding-workflows-08](coding-workflows.md#cap-coding-workflows-08) | Cloud environments: network, setup scripts, secrets | partly built | large | No named environments, cached setup, publish and share, private networking or cloud OIDC (W180, W177, W196, W203, W194, W204 per the study; not re-searched). |
| [CAP-coding-workflows-09](coding-workflows.md#cap-coding-workflows-09) | Review the diff and comment on lines | partly built | medium | Cloud session diffs cannot take line comments; no line comments or hunk accept on mobile, CLI or VS Code. |
| [CAP-coding-workflows-21](coding-workflows.md#cap-coding-workflows-21) | Permission modes in coding sessions | partly built | small | Mobile cannot choose a permission mode; cloud sessions offer plan and a policy but not the full four modes. |
| [CAP-coding-workflows-28](coding-workflows.md#cap-coding-workflows-28) | Coding in CI with an action | not built | large | A user cannot add an AGI action to their own GitHub Actions workflow; only .github/actions/prepare-runner-memory (internal) exists. |

## [Connectors, apps, plugins and skills](connectors-apps-and-extensions.md)

| ID | Capability | AGI | Size | Missing |
|---|---|---|---|---|
| [CAP-connectors-apps-and-extensions-01](connectors-apps-and-extensions.md#cap-connectors-apps-and-extensions-01) | Connector directory with search, categories and detail | partly built | medium | Only the connectors in the selective release list can be connected (13 at this trace; seventeen since 2026-12-19, adding Gmail, Google Calendar, Google Drive and Google Contacts); the rest show Coming soon. |
| [CAP-connectors-apps-and-extensions-03](connectors-apps-and-extensions.md#cap-connectors-apps-and-extensions-03) | Connect an outside app with the user's own sign-in | partly built | large | A person can sign in only to the apps in the selective release list (seventeen since 2026-12-19: Notion, Linear, Jira and similar, plus the four Google connectors, the only ones seen connecting end to end, on a local web build); Microsoft and GitHub chat connectors are Coming soon. Vendor sign-off items are an owner action. |
| [CAP-connectors-apps-and-extensions-04](connectors-apps-and-extensions.md#cap-connectors-apps-and-extensions-04) | Google Workspace connectors | partly built | large | Google has not verified the OAuth app and no production run is recorded; Drive as a project source and connectors in scheduled runs stay on the global release state, which is coming soon. |
| [CAP-connectors-apps-and-extensions-06](connectors-apps-and-extensions.md#cap-connectors-apps-and-extensions-06) | GitHub and developer-tool connectors | partly built | large | GitHub as a chat connector is Coming soon; GitHub Enterprise hosts and repo sync into projects are missing. |
| [CAP-connectors-apps-and-extensions-15](connectors-apps-and-extensions.md#cap-connectors-apps-and-extensions-15) | @ mention and proactive suggestion of connected apps | partly built | medium | Suggestion cards for plugins are missing and unprompted suggestions (CAP-026) are partial-unwired. |
| [CAP-connectors-apps-and-extensions-16](connectors-apps-and-extensions.md#cap-connectors-apps-and-extensions-16) | Connected apps inside other features | partly built | medium | Published-app (artifact) connectors are blocked while connectors are Coming soon; the earlier 'schedule choice missing' note was wrong. |
| [CAP-connectors-apps-and-extensions-26](connectors-apps-and-extensions.md#cap-connectors-apps-and-extensions-26) | Coding-tool MCP, plugin and skill configuration (CLI, VS Code) | partly built | medium | CLI cannot add an MCP server from JSON or deny tools by list or cap MCP output; VS Code has no install scopes. |

## [Context management](context-management.md)

| ID | Capability | AGI | Size | Missing |
|---|---|---|---|---|
| [CAP-context-management-01](context-management.md#cap-context-management-01) | Context window size by model and plan | partly built | medium | Web chat shows no running context percentage. |
| [CAP-context-management-04](context-management.md#cap-context-management-04) | Manual compact with a focus instruction | partly built | medium | A user cannot compact a web chat or cloud code session on demand, or give a focus instruction. |
| [CAP-context-management-12](context-management.md#cap-context-management-12) | Chat attachment limits and plan caps | partly built | small | Per-plan limits are not shown on mobile; Chrome has no sensitive-file refusal (not found). |
| [CAP-context-management-20](context-management.md#cap-context-management-20) | Subagents with their own context | partly built | large | Web chat, cloud code, mobile and Chrome cannot run subagents with their own context. |

## [Conversations and history](conversations-and-history.md)

| ID | Capability | AGI | Size | Missing |
|---|---|---|---|---|
| [CAP-conversations-and-history-18](conversations-and-history.md#cap-conversations-and-history-18) | Export all my data | partly built | medium | An organization owner cannot export all workspace data, and an admin cannot switch member self-export on or off. |

## [Deep research](research.md)

| ID | Capability | AGI | Size | Missing |
|---|---|---|---|---|
| [CAP-research-16](research.md#cap-research-16) | Web search with citations | partly built | medium | Search by image, location-aware search and index-served search are not built; a citation defect remains in Deep Research reports (WEB-RESEARCH-CITATION-RENDER-CAP-01). |
| [CAP-research-17](research.md#cap-research-17) | Citation display and sources panel | partly built | medium | A citation chip can still open a wrong source and a grouped chip opens only the first source; panel titles like 'Iana' and 'References' were not re-checked. |

## [Editing, regeneration and branching](editing-regeneration-and-branching.md)

| ID | Capability | AGI | Size | Missing |
|---|---|---|---|---|
| [CAP-editing-regeneration-and-branching-16](editing-regeneration-and-branching.md#cap-editing-regeneration-and-branching-16) | Rewind conversation and code to an earlier point | partly built | medium | No rewind in cloud code or on mobile, and the CLI has no summarize-from-here or retention setting. |
| [CAP-editing-regeneration-and-branching-17](editing-regeneration-and-branching.md#cap-editing-regeneration-and-branching-17) | Fork or branch a coding session | partly built | medium | No background fork on web, desktop or mobile; fork is unavailable in worktree sessions and cloud code. |

## [Files and attachments](files-and-attachments.md)

| ID | Capability | AGI | Size | Missing |
|---|---|---|---|---|
| [CAP-files-and-attachments-03](files-and-attachments.md#cap-files-and-attachments-03) | Supported file and image types | partly built | small | ODT, RTF, EPUB and ODS files cannot be attached. |
| [CAP-files-and-attachments-04](files-and-attachments.md#cap-files-and-attachments-04) | Size and count limits per message | partly built | small | Mobile caps files at a device limit and cannot use the larger paid limit (not confirmed in code this pass); other surfaces not compared. |
| [CAP-files-and-attachments-12](files-and-attachments.md#cap-files-and-attachments-12) | Screenshot and window capture | partly built | medium | Web chat has no 'capture screen or window' attach; desktop quick capture takes the whole display. |

## [Generated artifacts and documents](artifacts-and-documents.md)

| ID | Capability | AGI | Size | Missing |
|---|---|---|---|---|
| [CAP-artifacts-and-documents-02](artifacts-and-documents.md#cap-artifacts-and-documents-02) | Live preview with source toggle (HTML, React, SVG, Mermaid, Markdown) | partly built | medium | Preview has no device sizes, console, dark theme or dependency list. |
| [CAP-artifacts-and-documents-04](artifacts-and-documents.md#cap-artifacts-and-documents-04) | Selection-based edit requests and edit-in-place | partly built | medium | No spreadsheet range questions; mobile preview is read-only; other surfaces not found. |
| [CAP-artifacts-and-documents-06](artifacts-and-documents.md#cap-artifacts-and-documents-06) | Living documents (rich-text Docs and Pages) | partly built | medium | Mobile is read-only; no slash menu, section collapse, table merge or sort found. |
| [CAP-artifacts-and-documents-07](artifacts-and-documents.md#cap-artifacts-and-documents-07) | Export documents and decks to Word, PDF, Markdown, PowerPoint | partly built | medium | Google export is blocked by the connector release switch; deck to .pptx export not found; export fidelity issues seen on 11-24 not re-checked. |
| [CAP-artifacts-and-documents-10](artifacts-and-documents.md#cap-artifacts-and-documents-10) | Slide decks: build, edit, present, export | partly built | medium | No co-editing; per-slide regenerate and .pptx export of an edited deck not found. |

## [Images and video](images-and-video.md)

| ID | Capability | AGI | Size | Missing |
|---|---|---|---|---|
| [CAP-images-and-video-01](images-and-video.md#cap-images-and-video-01) | Image input: ask about one or several images | partly built | small | Large photos can fail with 413 (known-flaws WEB-MEDIA-REQUEST-BODY-CEILING-01) and a failed upload is only reported after Send (WEB-UPLOAD-FAILURE-AFTER-SEND-01); production live check of the upload scanner still owed. |
| [CAP-images-and-video-04](images-and-video.md#cap-images-and-video-04) | Take a photo with the camera and attach it | partly built | medium | A web or desktop user cannot take a photo with a webcam and attach it; mobile scan gives OCR text, not a multi-page PDF. |
| [CAP-images-and-video-17](images-and-video.md#cap-images-and-video-17) | Safety, reporting and age rules for images | partly built | medium | No image hash-matching pipeline and no workspace switch to turn off image generation (WORKSPACE_FEATURES lists 14 features, none for images). |
| [CAP-images-and-video-24](images-and-video.md#cap-images-and-video-24) | Code-built visuals: diagrams, charts and animations | partly built | small | A user cannot save a Mermaid diagram as an image or SVG file, only copy its source. |

## [Memory and personalization](memory-and-personalization.md)

| ID | Capability | AGI | Size | Missing |
|---|---|---|---|---|
| [CAP-memory-and-personalization-02](memory-and-personalization.md#cap-memory-and-personalization-02) | Memory master switch and default | partly built | small | No first-run memory onboarding on any surface, and Chrome has no switch (it only reads the off state). |
| [CAP-memory-and-personalization-09](memory-and-personalization.md#cap-memory-and-personalization-09) | Reference past chats | partly built | small | No past-chat switch on CLI, VS Code or Chrome. |
| [CAP-memory-and-personalization-23](memory-and-personalization.md#cap-memory-and-personalization-23) | Instruction files for coding agents | partly built | medium | CLI reads AGENTS.md and CLAUDE.md and has /init, but there is no local personal file, no org-managed file and no hook; no screen shows which instructions are in effect. |

## [Model selection](model-selection.md)

| ID | Capability | AGI | Size | Missing |
|---|---|---|---|---|
| [CAP-model-selection-09](model-selection.md#cap-model-selection-09) | Heavier models use the allowance faster | partly built | small | Mobile and Chrome model pickers show no cost cue on a heavier model. |
| [CAP-model-selection-23](model-selection.md#cap-model-selection-23) | Context window shown per model | partly built | small | Mobile shows the plan window only, and a long-context variant cannot be picked. |

## [Privacy and data controls](privacy-and-data-controls.md)

| ID | Capability | AGI | Size | Missing |
|---|---|---|---|---|
| [CAP-privacy-and-data-controls-02](privacy-and-data-controls.md#cap-privacy-and-data-controls-02) | Training exceptions: feedback, safety flags and trusted programs | partly built | small | No text says whether feedback or safety-flagged content is ever used for training, and the user has no list of feedback they sent. |
| [CAP-privacy-and-data-controls-03](privacy-and-data-controls.md#cap-privacy-and-data-controls-03) | Business and workspace data not trained on by default | partly built | medium | No workspace-specific default that keeps Team and Enterprise content off provider-trained models, and the wording is not published for business plans. |
| [CAP-privacy-and-data-controls-07](privacy-and-data-controls.md#cap-privacy-and-data-controls-07) | Temporary or incognito chat | partly built | small | Same as CAP-settings-24: no temporary chat in the CLI or VS Code. |
| [CAP-privacy-and-data-controls-15](privacy-and-data-controls.md#cap-privacy-and-data-controls-15) | Delete account | partly built | large | Deletion works, but full purge is not accepted: nine open High rows say erasure leaves cleanup, backup and provider-deletion paths unproven. |
| [CAP-privacy-and-data-controls-18](privacy-and-data-controls.md#cap-privacy-and-data-controls-18) | Voice and dictation audio handling | partly built | small | The product does not state how long the speech provider keeps audio, and there is no audio-history screen (none is needed because no audio is stored). |
| [CAP-privacy-and-data-controls-32](privacy-and-data-controls.md#cap-privacy-and-data-controls-32) | Admin audit log and compliance export | partly built | large | No content-level compliance API (CAP-017 is In Progress); the CLI writes no audit export. |

## [Projects](projects.md)

| ID | Capability | AGI | Size | Missing |
|---|---|---|---|---|
| [CAP-projects-03](projects.md#cap-projects-03) | Project files (knowledge) with limits | partly built | small | CLI and Chrome cannot manage project files; mobile shows no per-plan count; the upload fix is not seen working. |
| [CAP-projects-16](projects.md#cap-projects-16) | Tools and modes inside projects | partly built | small | Only three default tools exist; web search, connectors and other modes are not project defaults. Mobile and desktop reach it through the same contract (not checked). |

## [Responsive and devices](responsive-and-devices.md)

| ID | Capability | AGI | Size | Missing |
|---|---|---|---|---|
| [CAP-responsive-and-devices-05](responsive-and-devices.md#cap-responsive-and-devices-05) | Desktop apps | partly built | large | No Windows or Linux desktop installer is published or configured (download page states no release date). |

## [Rich content rendering](rich-content-rendering.md)

| ID | Capability | AGI | Size | Missing |
|---|---|---|---|---|
| [CAP-rich-content-rendering-12](rich-content-rendering.md#cap-rich-content-rendering-12) | Inline custom visuals written by the model | partly built | small | Save-as-artifact from a visual is partial; extensions and VS Code show no inline visuals. |
| [CAP-rich-content-rendering-17](rich-content-rendering.md#cap-rich-content-rendering-17) | Citations and sources | partly built | medium | On web a citation chip can open a different source than the one cited and markers past the stored sources show as plain [n]; the CLI and VS Code show no citation chips. |

## [Settings](settings.md)

| ID | Capability | AGI | Size | Missing |
|---|---|---|---|---|
| [CAP-settings-07](settings.md#cap-settings-07) | Interface language | partly built | large | Two interface languages offered versus 11 to about 60 in Claude, ChatGPT and Gemini; Chrome has no interface language selector. |
| [CAP-settings-14](settings.md#cap-settings-14) | Global quick-access shortcut (desktop) | partly built | small | A user can pick only from preset chords, not record any key combination (DP125). |
| [CAP-settings-24](settings.md#cap-settings-24) | Temporary or incognito chat | partly built | small | A user cannot start a temporary chat in the CLI or VS Code. The difference is not recorded in audit/ledger/feature-surface-map.json. |

## [Sharing and collaboration](sharing-and-collaboration.md)

| ID | Capability | AGI | Size | Missing |
|---|---|---|---|---|
| [CAP-sharing-and-collaboration-01](sharing-and-collaboration.md#cap-sharing-and-collaboration-01) | Share a chat as a public snapshot link | partly built | small | Every link expires (at most 30 days); Claude and ChatGPT links last until the user unshares. CLI cannot create a link. Local chat behavior not established. |

## [Streaming and response states](streaming-and-response-states.md)

| ID | Capability | AGI | Size | Missing |
|---|---|---|---|---|
| [CAP-streaming-and-response-states-15](streaming-and-response-states.md#cap-streaming-and-response-states-15) | Interrupt by voice | partly built | medium | Speaking over the assistant is not confirmed to stop it on web; no spoken test on any surface. |

## [Subscriptions and plans](subscriptions-and-plans.md)

| ID | Capability | AGI | Size | Missing |
|---|---|---|---|---|
| [CAP-subscriptions-and-plans-23](subscriptions-and-plans.md#cap-subscriptions-and-plans-23) | Enterprise plan with contract and invoice billing | partly built | large | No self-serve Enterprise purchase or adding seats mid-term (CAP-061 Deferred); SSO enforcement is open. |
| [CAP-subscriptions-and-plans-25](subscriptions-and-plans.md#cap-subscriptions-and-plans-25) | Education, teacher, nonprofit and verified-user programs | not built | large | No discount or program for students, teachers, nonprofits or other verified groups. |
| [CAP-subscriptions-and-plans-26](subscriptions-and-plans.md#cap-subscriptions-and-plans-26) | Monthly API credits bundled with top plans | partly built | small | No separate bundled API credit and no step to link an API organization. Paid API use draws on the plan allowance instead. |

## [Tasks and schedules](scheduled-tasks.md)

| ID | Capability | AGI | Size | Missing |
|---|---|---|---|---|
| [CAP-scheduled-tasks-07](scheduled-tasks.md#cap-scheduled-tasks-07) | Manage tasks: run now, pause, resume, edit, delete | partly built | small | Duplicate a task is not offered (the Copy icon in SchedulesPage is Copy link, S63.28). |
| [CAP-scheduled-tasks-22](scheduled-tasks.md#cap-scheduled-tasks-22) | Plan limits and run caps | partly built | small | Mobile does not show how many scheduled tasks the plan allows (the server still refuses past it). |

## [Tools and code execution](tools-and-code-execution.md)

| ID | Capability | AGI | Size | Missing |
|---|---|---|---|---|
| [CAP-tools-and-code-execution-19](tools-and-code-execution.md#cap-tools-and-code-execution-19) | Agent browser and computer use | partly built | large | A web or phone chat cannot drive a browser or computer; it works on the Desktop app and in the Chrome extension. |
| [CAP-tools-and-code-execution-21](tools-and-code-execution.md#cap-tools-and-code-execution-21) | OS sandbox for shell commands in coding tools | partly built | large | On Windows the CLI runs commands with no OS sandbox, and open sandbox rows remain (CLI-SANDBOX-* in known-flaws). |
| [CAP-tools-and-code-execution-22](tools-and-code-execution.md#cap-tools-and-code-execution-22) | Hooks that guard or change tool calls | partly built | medium | Web and desktop users cannot add hooks; some events present in Claude Code are absent in the CLI. |
| [CAP-tools-and-code-execution-28](tools-and-code-execution.md#cap-tools-and-code-execution-28) | Usage accounting for tool and code use | partly built | medium | Sandbox compute is metered only when the rate card declares a rate, and the Usage pane shows no percent on Enterprise; production switch-on is unverified. |

## [Usage limits](usage-limits.md)

| ID | Capability | AGI | Size | Missing |
|---|---|---|---|---|
| [CAP-usage-limits-11](usage-limits.md#cap-usage-limits-11) | Limit reached message with reset and options | partly built | small | Some limit notices still hide or omit the reset time, and the recovery option differs by surface. |
| [CAP-usage-limits-15](usage-limits.md#cap-usage-limits-15) | Buy extra usage credits | partly built | small | Top-ups need an active paid plan, and paid plans are open only by access code until purchasing opens. Purchase happens on web only. |
| [CAP-usage-limits-22](usage-limits.md#cap-usage-limits-22) | Usage in the terminal and editor | partly built | small | No plan window in the CLI status line and no last-known usage when the service is down were not found. |

## [Voice](voice.md)

| ID | Capability | AGI | Size | Missing |
|---|---|---|---|---|
| [CAP-voice-01](voice.md#cap-voice-01) | Live voice conversation | partly built | large | Live voice runs only on the managed cloud route; no BYOK or Local voice path; no voice conversation in Chrome or VS Code. |
| [CAP-voice-05](voice.md#cap-voice-05) | Voice choice with preview | partly built | small | A user cannot hear a voice sample before choosing it, because the sample files have not been generated and committed. |
| [CAP-voice-24](voice.md#cap-voice-24) | Voice recording privacy and training consent | partly built | medium | No way to delete already-shared recordings found in code; no per-call or first-use voice consent sheet on mobile beyond the cloud-send consent. |

## [Web search](search.md)

| ID | Capability | AGI | Size | Missing |
|---|---|---|---|---|
| [CAP-search-13](search.md#cap-search-13) | Search limits and usage accounting | partly built | small | The CLI has no search cap or usage count, and the earlier amber-row and wrong red banner defects have not been re-seen as fixed. |

## Off by decision, all three leaders have them (5)

AGI has these off by an owner or product decision. The decision stands until the owner changes it.

- [CAP-tools-and-code-execution-16](tools-and-code-execution.md#cap-tools-and-code-execution-16): Custom connectors and MCP tools
- [CAP-agent-actions-15](agent-actions.md#cap-agent-actions-15): Cloud browser for the agent
- [CAP-coding-workflows-04](coding-workflows.md#cap-coding-workflows-04): GitHub repository as chat context
- [CAP-synchronization-and-continuity-13](synchronization-and-continuity.md#cap-synchronization-and-continuity-13): Remote Control: drive a session on your own computer from a phone or browser
- [CAP-subscriptions-and-plans-05](subscriptions-and-plans.md#cap-subscriptions-and-plans-05): Buying or upgrading a paid plan

## Not traced yet, all three leaders have them (0)

Added by the study after the 2026-11-24 trace. No AGI code has been read for them, so whether they are build-now items is unknown.

- none
