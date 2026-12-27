---
id: "CATALOG-features"
type: "catalog"
title: "Feature catalog"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
---
# Feature catalog

1159 features in 106 product areas. Each has a stable identifier that never changes. Columns give the state of the code per app: built, partly, no (not built), n/a. Whether a person has seen it work is on each feature's page.

Machine-readable copy: [catalog.json](catalog.json). Identifier registry: [registry.json](registry.json).

**Catalog and capability ledger, reconciled on 2026-12-05.** Against the ledger as it stands now, the catalog and the ledger differ on whether a feature exists on an app in 472 cells; on 2026-12-12 the ledger moved to agree with the page in 204 of them (re-trace of the leader study and an existence review), which left 268; on 2026-12-25 one more settled (F060-02 on mobile, both now say partly built), which left 267; on 2026-12-26 two more settled (F070-12 on desktop, both now say partly built, and F062-09 on web, where the ledger now says partly built because of Council), which leaves 265 (473 was reported on 2026-11-24; the catalog file held 474). Each cell carries a class in `existence_resolution` in [catalog.json](catalog.json), and `existence_review` there holds the totals. The code is the owner of what exists (AGENTS.md section 2), so each class names the evidence used. Nothing here was run in an app; the highest level reached is statically checked, and a string found in a file is not a read of the feature.

| Class | Cells | State | What it means | Catalog shows |
|---|---:|---|---|---|
| spot-check-page-right | 14 | closed | A separate reader decided the cell from the code on 2026-11-24 and the feature page was right. | the page's value. Ledger fix proposed |
| spot-check-ledger-right | 5 | closed | The same spot check decided the ledger was right. | the ledger's value |
| spot-check-neither | 1 | closed | The same spot check decided neither side was right: the feature partly exists. | the reader's verdict (partly built) |
| ledger-unverified-only | 30 | closed | The ledger cells are "not verified" or "not built", which the roll-up counted as partly built. The ledger never said it exists. | not built, as the page read it |
| ledger-records-reason | 5 | closed | The ledger records in words why the requirement is not met even though related code exists, and the reason still holds. | not built, as the ledger |
| ledger-reason-stale | 4 | closed | The ledger records a reason that the code now contradicts (the Study page sends the CSRF token and the chat path reads the study instruction). | the page's value. Ledger fix proposed |
| page-text-says-absent | 1 | closed | The page's own text says the feature exists on no app; its table reading came from related code. | not built, as the ledger |
| ledger-evidence-gone | 4 | open | The strings the ledger cites are no longer in the app's code. A string match only. | the page's value. Open: ledger fix proposed after a per-item read |
| ledger-states-no-reason | 1 | open | The ledger says not built, records no reason, and the page reads partly built from other items. | the page's value. Open |
| unresolved-evidence-partly-found | 28 | open | Some of the ledger's cited strings are present and some are gone. | the page's value. Open: no side declared wrong |
| ledger-strings-present-unread | 39 | open | The ledger cites code strings and they are present, but a string match does not show the feature exists on that app: some cite only web code for a non-web app. Not read per item. | the page's value. Open: no side declared wrong |
| page-cites-existing-code | 133 | open | The page names code that exists today and the ledger cell is a bare "missing" with no evidence. The check was a file and string match, not a per-item read. | the page's value. Open: ledger fix proposed after a per-item read |

60 cells are closed (the side that is right is known); 205 stay open. Only the classes that rest on a separate reader, on a ledger reason checked against the code, or on a page's own text are closed; the classes that rest on a string match are not. The status table on each feature page marks the open ones. The ledger fixes proposed by the closed classes are the 14 spot-check cells where the page was right and S38.08, S38.09, S38.14, S38.19 and S38.20, whose recorded reason the code contradicts.

The ledger column reads "not verified" in 87 cells whose ledger items are only "not verified" or "not built" with at least one "not verified". Of these, 33 are cells in the table above, 47 are cells where the page reads built or partly built (the catalog follows the page) and 7 are cells where the page says nothing (the catalog shows not built and the cell is open; they are listed in `existence_review.unverified_without_page_reading`).

The build reads this resolution from `data/existence-resolution.json` (`tools/01_build_registry.py` applies it to the registry, `tools/02_render_features.py` writes it into `catalog.json` and this section). Change the file, not the pages: a rebuild reproduces them from it.

## 2. Public website and acquisition screens

[Area page](002-public-website-and-acquisition-screens/README.md)

| ID | Feature | Web | Desktop | Mobile | CLI | VS Code | Chrome |
|---|---|---|---|---|---|---|---|
| [F002-01](002-public-website-and-acquisition-screens/F002-01-product-entry-and-sign-in-redirect.md) | Product entry and sign-in redirect | built | n/a | n/a | n/a | n/a | n/a |
| [F002-02](002-public-website-and-acquisition-screens/F002-02-product-pages-for-the-chat-research-images-video-a.md) | Product pages for the chat, research, images, video and voice | partly | n/a | n/a | n/a | n/a | n/a |
| [F002-03](002-public-website-and-acquisition-screens/F002-03-apps-and-install-pages-desktop-mobile-cli-ide-brow.md) | Apps and install pages (desktop, mobile, CLI, IDE, browser) | partly | n/a | n/a | n/a | n/a | n/a |
| [F002-04](002-public-website-and-acquisition-screens/F002-04-download-center.md) | Download center | built | n/a | n/a | n/a | n/a | n/a |
| [F002-05](002-public-website-and-acquisition-screens/F002-05-integration-and-plugin-directories.md) | Integration and plugin directories | partly | n/a | n/a | n/a | n/a | n/a |
| [F002-06](002-public-website-and-acquisition-screens/F002-06-skill-template-and-assistant-directories.md) | Skill, template and assistant directories | partly | n/a | n/a | n/a | n/a | n/a |
| [F002-07](002-public-website-and-acquisition-screens/F002-07-pricing-plans-and-usage-explanations.md) | Pricing, plans and usage explanations | built | n/a | n/a | n/a | n/a | n/a |
| [F002-08](002-public-website-and-acquisition-screens/F002-08-enterprise-and-sales-contact.md) | Enterprise and sales contact | partly | n/a | partly | no | n/a | n/a |
| [F002-09](002-public-website-and-acquisition-screens/F002-09-release-notes-and-changelog.md) | Release notes and changelog | built | n/a | n/a | built | n/a | n/a |
| [F002-10](002-public-website-and-acquisition-screens/F002-10-docs-help-and-service-status.md) | Docs, help and service status | built | n/a | n/a | n/a | n/a | n/a |
| [F002-11](002-public-website-and-acquisition-screens/F002-11-company-legal-and-cookies.md) | Company, legal and cookies | built | n/a | built | n/a | n/a | n/a |
| [F002-12](002-public-website-and-acquisition-screens/F002-12-shared-content-previews.md) | Shared content previews | built | n/a | n/a | n/a | n/a | n/a |

## 3. Authentication and onboarding screens

[Area page](003-authentication-and-onboarding-screens/README.md)

| ID | Feature | Web | Desktop | Mobile | CLI | VS Code | Chrome |
|---|---|---|---|---|---|---|---|
| [F003-01](003-authentication-and-onboarding-screens/F003-01-sign-in-to-your-account.md) | Sign in to your account | built | built | partly | built | built | built |
| [F003-02](003-authentication-and-onboarding-screens/F003-02-create-an-account-and-confirm-your-email.md) | Create an account and confirm your email | built | built | partly | no | no | no |
| [F003-03](003-authentication-and-onboarding-screens/F003-03-email-sign-in-by-magic-link.md) | Email sign-in by magic link | no | no | no | no | no | no |
| [F003-04](003-authentication-and-onboarding-screens/F003-04-password-reset.md) | Password reset | built | built | partly | n/a | n/a | n/a |
| [F003-05](003-authentication-and-onboarding-screens/F003-05-social-and-work-sign-in.md) | Social and work sign-in | built | built | partly | n/a | n/a | n/a |
| [F003-06](003-authentication-and-onboarding-screens/F003-06-passkey-sign-in-and-passkey-setup.md) | Passkey sign-in and passkey setup | built | partly | partly | n/a | n/a | n/a |
| [F003-07](003-authentication-and-onboarding-screens/F003-07-two-step-sign-in-and-recovery-codes.md) | Two-step sign-in and recovery codes | built | built | partly | n/a | n/a | n/a |
| [F003-08](003-authentication-and-onboarding-screens/F003-08-terms-acceptance-and-age-check.md) | Terms acceptance and age check | built | partly | built | no | no | partly |
| [F003-09](003-authentication-and-onboarding-screens/F003-09-profile-and-first-chat-setup.md) | Profile and first-chat setup | partly | partly | partly | partly | built | partly |
| [F003-10](003-authentication-and-onboarding-screens/F003-10-memory-apps-permissions-and-notifications-setup.md) | Memory, apps, permissions and notifications setup | partly | partly | partly | partly | partly | partly |
| [F003-11](003-authentication-and-onboarding-screens/F003-11-pair-the-browser-extension-and-the-phone.md) | Pair the browser extension and the phone | n/a | built | built | n/a | built | built |
| [F003-12](003-authentication-and-onboarding-screens/F003-12-guest-use-plans-and-trials.md) | Guest use, plans and trials | partly | no | built | built | built | no |

## 4. Signed-in application destinations

[Area page](004-signed-in-application-destinations/README.md)

| ID | Feature | Web | Desktop | Mobile | CLI | VS Code | Chrome |
|---|---|---|---|---|---|---|---|
| [F004-01](004-signed-in-application-destinations/F004-01-new-chat-and-past-chats.md) | New chat and past chats | built | built | built | built | built | built |
| [F004-02](004-signed-in-application-destinations/F004-02-search-archived-and-pinned-chats.md) | Search, archived and pinned chats | built | built | built | partly | partly | no |
| [F004-03](004-signed-in-application-destinations/F004-03-projects-list-overview-chats-instructions.md) | Projects: list, overview, chats, instructions | built | built | built | partly | built | partly |
| [F004-04](004-signed-in-application-destinations/F004-04-project-sources-members-memory-and-notebook.md) | Project sources, members, memory and notebook | built | built | partly | partly | no | no |
| [F004-05](004-signed-in-application-destinations/F004-05-tasks-approvals-and-details.md) | Tasks, approvals and details | built | built | built | no | built | partly |
| [F004-06](004-signed-in-application-destinations/F004-06-scheduled-tasks-and-routine-details.md) | Scheduled tasks and routine details | built | built | built | built | built | built |
| [F004-07](004-signed-in-application-destinations/F004-07-coding-sessions.md) | Coding sessions | built | built | built | built | built | no |
| [F004-08](004-signed-in-application-destinations/F004-08-devices-and-remote-sessions.md) | Devices and remote sessions | partly | partly | built | partly | no | no |
| [F004-09](004-signed-in-application-destinations/F004-09-library-artifacts-images-and-media-jobs.md) | Library, artifacts, images and media jobs | partly | partly | partly | partly | no | no |
| [F004-10](004-signed-in-application-destinations/F004-10-shared-items.md) | Shared items | built | built | no | no | no | no |
| [F004-11](004-signed-in-application-destinations/F004-11-agents-custom-assistants.md) | Agents (custom assistants) | partly | partly | partly | no | no | no |
| [F004-12](004-signed-in-application-destinations/F004-12-skills-plugins-and-connected-accounts.md) | Skills, plugins and connected accounts | built | built | partly | partly | built | no |
| [F004-13](004-signed-in-application-destinations/F004-13-models-usage-billing-and-settings.md) | Models, usage, billing and settings | partly | partly | partly | partly | built | built |
| [F004-14](004-signed-in-application-destinations/F004-14-workspace-admin-developer-console-and-help.md) | Workspace admin, developer console and help | built | built | built | partly | partly | no |
| [F004-99](004-signed-in-application-destinations/F004-99-other-items.md) | Other items in Signed-in application destinations | built | built | built | no | no | no |

## 5. Application shell and navigation components

[Area page](005-application-shell-and-navigation-components/README.md)

| ID | Feature | Web | Desktop | Mobile | CLI | VS Code | Chrome |
|---|---|---|---|---|---|---|---|
| [F005-01](005-application-shell-and-navigation-components/F005-01-header-and-layout-by-screen-size.md) | Header and layout by screen size | partly | partly | partly | built | built | built |
| [F005-02](005-application-shell-and-navigation-components/F005-02-switch-between-modes-and-workspaces.md) | Switch between modes and workspaces | partly | partly | partly | no | no | partly |
| [F005-03](005-application-shell-and-navigation-components/F005-03-search-and-new-chat-in-the-sidebar.md) | Search and new chat in the sidebar | built | built | built | built | built | built |
| [F005-04](005-application-shell-and-navigation-components/F005-04-sidebar-lists-pinned-recents-projects-and-date-gro.md) | Sidebar lists: pinned, recents, projects and date groups | built | built | built | partly | partly | partly |
| [F005-05](005-application-shell-and-navigation-components/F005-05-conversation-and-task-rows.md) | Conversation and task rows | built | built | built | partly | partly | partly |
| [F005-06](005-application-shell-and-navigation-components/F005-06-row-actions-menu-rename-reorder-and-move.md) | Row actions: menu, rename, reorder and move | partly | partly | partly | built | partly | partly |
| [F005-07](005-application-shell-and-navigation-components/F005-07-breadcrumbs-back-and-forward-and-links.md) | Breadcrumbs, back and forward, and links | partly | partly | built | n/a | built | n/a |
| [F005-08](005-application-shell-and-navigation-components/F005-08-command-palette-and-keyboard-shortcut-help.md) | Command palette and keyboard shortcut help | built | built | n/a | built | built | built |
| [F005-09](005-application-shell-and-navigation-components/F005-09-notification-center.md) | Notification center | built | built | built | no | no | no |
| [F005-10](005-application-shell-and-navigation-components/F005-10-profile-help-and-upgrade-menus.md) | Profile, help and upgrade menus | partly | partly | partly | built | partly | partly |
| [F005-11](005-application-shell-and-navigation-components/F005-11-connection-offline-and-release-status.md) | Connection, offline and release status | partly | built | partly | partly | partly | partly |
| [F005-99](005-application-shell-and-navigation-components/F005-99-other-items.md) | Other items in Application shell and navigation components | no | n/a | n/a | n/a | n/a | n/a |

## 6. Visual foundations and spacing conventions

[Area page](006-visual-foundations-and-spacing-conventions/README.md)

| ID | Feature | Web | Desktop | Mobile | CLI | VS Code | Chrome |
|---|---|---|---|---|---|---|---|
| [F006-01](006-visual-foundations-and-spacing-conventions/F006-01-colour-roles.md) | Colour roles | built | built | built | built | built | built |
| [F006-02](006-visual-foundations-and-spacing-conventions/F006-02-type-scale-and-fonts.md) | Type scale and fonts | built | built | built | built | built | built |
| [F006-03](006-visual-foundations-and-spacing-conventions/F006-03-reply-content-spacing.md) | Reply content spacing | built | built | built | built | built | built |
| [F006-04](006-visual-foundations-and-spacing-conventions/F006-04-chat-layout-spacing.md) | Chat layout spacing | built | built | built | built | built | built |
| [F006-05](006-visual-foundations-and-spacing-conventions/F006-05-row-menu-dialog-and-form-sizes.md) | Row, menu, dialog and form sizes | built | built | built | built | built | built |
| [F006-06](006-visual-foundations-and-spacing-conventions/F006-06-buttons-and-icons.md) | Buttons and icons | built | built | built | n/a | built | built |
| [F006-07](006-visual-foundations-and-spacing-conventions/F006-07-corners-shadows-and-stacking.md) | Corners, shadows and stacking | built | built | built | n/a | built | built |
| [F006-08](006-visual-foundations-and-spacing-conventions/F006-08-motion-and-reduced-motion.md) | Motion and reduced motion | built | built | built | built | built | built |
| [F006-09](006-visual-foundations-and-spacing-conventions/F006-09-light-dark-and-system-themes.md) | Light, dark and system themes | built | built | built | built | built | built |
| [F006-10](006-visual-foundations-and-spacing-conventions/F006-10-high-contrast.md) | High contrast | built | built | built | built | built | built |
| [F006-11](006-visual-foundations-and-spacing-conventions/F006-11-control-states.md) | Control states | built | built | built | built | built | built |
| [F006-12](006-visual-foundations-and-spacing-conventions/F006-12-brand-marks-and-app-icons.md) | Brand marks and app icons | built | built | built | no | built | built |

## 7. Layout systems

[Area page](007-layout-systems/README.md)

| ID | Feature | Web | Desktop | Mobile | CLI | VS Code | Chrome |
|---|---|---|---|---|---|---|---|
| [F007-01](007-layout-systems/F007-01-start-view-and-reading-column.md) | Start view and reading column | built | built | partly | built | partly | partly |
| [F007-02](007-layout-systems/F007-02-side-panels-beside-the-chat-artifact-sources-work.md) | Side panels beside the chat (artifact, sources, work) | built | built | built | no | partly | partly |
| [F007-03](007-layout-systems/F007-03-code-workspace-and-several-sessions-at-once.md) | Code workspace and several sessions at once | partly | partly | n/a | built | built | n/a |
| [F007-04](007-layout-systems/F007-04-collapsible-navigation-and-responsive-shell.md) | Collapsible navigation and responsive shell | partly | partly | partly | n/a | built | partly |
| [F007-05](007-layout-systems/F007-05-composer-at-the-bottom-growing-and-full-screen-edi.md) | Composer at the bottom, growing and full-screen editing | built | built | built | built | built | built |
| [F007-06](007-layout-systems/F007-06-full-screen-readers-and-viewers.md) | Full-screen readers and viewers | built | built | built | no | no | partly |
| [F007-07](007-layout-systems/F007-07-detachable-panels-and-floating-quick-ask.md) | Detachable panels and floating Quick Ask | n/a | built | n/a | n/a | no | built |
| [F007-08](007-layout-systems/F007-08-browser-beside-the-conversation.md) | Browser beside the conversation | no | no | no | n/a | no | built |
| [F007-09](007-layout-systems/F007-09-layout-memory-and-window-restoration.md) | Layout memory and window restoration | built | built | n/a | n/a | built | n/a |
| [F007-10](007-layout-systems/F007-10-printing.md) | Printing | built | built | built | n/a | n/a | n/a |

## 8. Basic interactive elements

[Area page](008-basic-interactive-elements/README.md)

| ID | Feature | Web | Desktop | Mobile | CLI | VS Code | Chrome |
|---|---|---|---|---|---|---|---|
| [F008-01](008-basic-interactive-elements/F008-01-action-buttons.md) | Action buttons | partly | partly | partly | built | partly | partly |
| [F008-02](008-basic-interactive-elements/F008-02-text-links.md) | Text links | built | built | built | built | built | built |
| [F008-03](008-basic-interactive-elements/F008-03-text-fields-and-search.md) | Text fields and search | built | built | partly | built | built | built |
| [F008-04](008-basic-interactive-elements/F008-04-switches-checkboxes-and-toggle-buttons.md) | Switches, checkboxes and toggle buttons | built | built | built | built | partly | partly |
| [F008-05](008-basic-interactive-elements/F008-05-choose-one-or-more-from-a-list.md) | Choose one or more from a list | built | built | partly | built | partly | partly |
| [F008-06](008-basic-interactive-elements/F008-06-numeric-values-and-sliders.md) | Numeric values and sliders | partly | partly | partly | n/a | partly | partly |
| [F008-07](008-basic-interactive-elements/F008-07-date-time-zone-and-colour-pickers.md) | Date, time, zone and colour pickers | built | built | built | n/a | no | partly |
| [F008-08](008-basic-interactive-elements/F008-08-files-and-drop-areas.md) | Files and drop areas | built | built | built | built | built | built |
| [F008-09](008-basic-interactive-elements/F008-09-tabs-accordions-and-disclosure.md) | Tabs, accordions and disclosure | built | built | built | partly | partly | partly |
| [F008-10](008-basic-interactive-elements/F008-10-menus.md) | Menus | partly | partly | partly | partly | partly | partly |
| [F008-11](008-basic-interactive-elements/F008-11-hints-tags-and-status-markers.md) | Hints, tags and status markers | built | built | built | built | partly | partly |
| [F008-12](008-basic-interactive-elements/F008-12-progress-loading-and-feedback-messages.md) | Progress, loading and feedback messages | built | built | built | built | partly | partly |

## 9. Compound interface components

[Area page](009-compound-interface-components/README.md)

| ID | Feature | Web | Desktop | Mobile | CLI | VS Code | Chrome |
|---|---|---|---|---|---|---|---|
| [F009-01](009-compound-interface-components/F009-01-model-picker-and-file-picker-in-the-chat-box.md) | Model picker and file picker in the chat box | built | built | built | built | built | built |
| [F009-02](009-compound-interface-components/F009-02-source-project-and-connected-account-pickers.md) | Source, project and connected-account pickers | partly | partly | partly | partly | partly | partly |
| [F009-03](009-compound-interface-components/F009-03-workspace-switcher-and-member-picker.md) | Workspace switcher and member picker | built | built | partly | no | no | no |
| [F009-04](009-compound-interface-components/F009-04-repository-and-branch-pickers-code.md) | Repository and branch pickers (Code) | partly | built | built | partly | built | n/a |
| [F009-05](009-compound-interface-components/F009-05-device-permission-scope-and-approval-controls.md) | Device, permission-scope and approval controls | built | built | built | partly | built | partly |
| [F009-06](009-compound-interface-components/F009-06-schedule-recurrence-step-indicator-and-setup-wizar.md) | Schedule recurrence, step indicator and setup wizard | built | built | built | partly | no | built |
| [F009-07](009-compound-interface-components/F009-07-library-file-browser-folders-grid-gallery-and-imag.md) | Library: file browser, folders, grid, gallery and image comparison | partly | partly | partly | partly | n/a | no |
| [F009-08](009-compound-interface-components/F009-08-run-progress-task-board-versions-diffs-widgets-and.md) | Run progress, task board, versions, diffs, widgets and layout | partly | partly | built | partly | partly | no |
| [F009-09](009-compound-interface-components/F009-09-source-inspector-and-model-warning.md) | Source inspector and model warning | built | built | built | no | no | partly |
| [F009-10](009-compound-interface-components/F009-10-usage-meter-and-credit-balance.md) | Usage meter and credit balance | built | built | partly | built | built | built |
| [F009-11](009-compound-interface-components/F009-11-activity-feed-notification-inbox-command-palette-a.md) | Activity feed, notification inbox, command palette and integration cards | built | built | partly | partly | no | partly |

## 10. Modal and dialog inventory

[Area page](010-modal-and-dialog-inventory/README.md)

| ID | Feature | Web | Desktop | Mobile | CLI | VS Code | Chrome |
|---|---|---|---|---|---|---|---|
| [F010-01](010-modal-and-dialog-inventory/F010-01-create-and-rename.md) | Create and rename | built | built | built | built | partly | partly |
| [F010-02](010-modal-and-dialog-inventory/F010-02-move-and-duplicate.md) | Move and duplicate | built | built | built | partly | partly | partly |
| [F010-03](010-modal-and-dialog-inventory/F010-03-archive-and-delete.md) | Archive and delete | built | built | built | built | built | partly |
| [F010-04](010-modal-and-dialog-inventory/F010-04-sharing-links.md) | Sharing links | built | built | built | partly | no | partly |
| [F010-05](010-modal-and-dialog-inventory/F010-05-team-and-roles.md) | Team and roles | built | built | partly | no | n/a | n/a |
| [F010-06](010-modal-and-dialog-inventory/F010-06-sources-uploads-and-screen-share.md) | Sources, uploads and screen share | built | built | partly | partly | partly | partly |
| [F010-07](010-modal-and-dialog-inventory/F010-07-connectors-plugins-and-skills.md) | Connectors, plugins and skills | partly | built | partly | partly | no | no |
| [F010-08](010-modal-and-dialog-inventory/F010-08-model-choice-usage-limits-and-billing.md) | Model choice, usage limits and billing | partly | partly | partly | partly | built | partly |
| [F010-09](010-modal-and-dialog-inventory/F010-09-identity-check-and-sensitive-actions.md) | Identity check and sensitive actions | built | built | built | no | n/a | built |
| [F010-10](010-modal-and-dialog-inventory/F010-10-device-permissions-and-approvals.md) | Device permissions and approvals | partly | partly | built | built | built | built |
| [F010-11](010-modal-and-dialog-inventory/F010-11-unsaved-changes-and-conflicts.md) | Unsaved changes and conflicts | built | built | partly | built | no | no |
| [F010-12](010-modal-and-dialog-inventory/F010-12-export-feedback-privacy-and-account.md) | Export, feedback, privacy and account | built | built | built | partly | partly | partly |

## 11. Accessibility and localization components

[Area page](011-accessibility-and-localization-components/README.md)

| ID | Feature | Web | Desktop | Mobile | CLI | VS Code | Chrome |
|---|---|---|---|---|---|---|---|
| [F011-01](011-accessibility-and-localization-components/F011-01-screen-reader-names-labels-and-headings.md) | Screen-reader names, labels and headings | partly | partly | built | n/a | built | partly |
| [F011-02](011-accessibility-and-localization-components/F011-02-keyboard-operation-of-menus-dialogs-and-focus.md) | Keyboard operation of menus, dialogs and focus | built | built | partly | built | built | built |
| [F011-03](011-accessibility-and-localization-components/F011-03-touch-and-drag-alternatives.md) | Touch and drag alternatives | built | built | n/a | n/a | built | built |
| [F011-04](011-accessibility-and-localization-components/F011-04-screen-reader-announcements-for-finished-work-and.md) | Screen-reader announcements for finished work and streaming replies | built | built | partly | n/a | partly | partly |
| [F011-05](011-accessibility-and-localization-components/F011-05-text-size-zoom-and-long-text-layout.md) | Text size, zoom and long-text layout | partly | partly | partly | built | partly | partly |
| [F011-06](011-accessibility-and-localization-components/F011-06-reduced-motion.md) | Reduced motion | built | built | built | built | built | built |
| [F011-07](011-accessibility-and-localization-components/F011-07-voice-captions-and-transcripts.md) | Voice captions and transcripts | built | built | built | built | n/a | n/a |
| [F011-08](011-accessibility-and-localization-components/F011-08-chart-descriptions-and-data-tables.md) | Chart descriptions and data tables | partly | partly | n/a | n/a | n/a | n/a |
| [F011-09](011-accessibility-and-localization-components/F011-09-right-to-left-and-mixed-direction-text-and-typing.md) | Right-to-left and mixed-direction text, and typing with input methods | built | built | partly | n/a | partly | partly |
| [F011-10](011-accessibility-and-localization-components/F011-10-languages-and-translated-messages.md) | Languages and translated messages | built | built | partly | no | built | built |
| [F011-11](011-accessibility-and-localization-components/F011-11-locale-aware-dates-numbers-and-money.md) | Locale-aware dates, numbers and money | built | built | built | partly | built | partly |
| [F011-12](011-accessibility-and-localization-components/F011-12-plain-terminal-output.md) | Plain terminal output | n/a | n/a | n/a | built | n/a | n/a |

## 12. New-chat experience

[Area page](012-new-chat-experience/README.md)

| ID | Feature | Web | Desktop | Mobile | CLI | VS Code | Chrome |
|---|---|---|---|---|---|---|---|
| [F012-01](012-new-chat-experience/F012-01-new-chat-screen-and-greeting.md) | New chat screen and greeting | built | built | built | partly | partly | partly |
| [F012-02](012-new-chat-experience/F012-02-suggested-prompts-and-recommendations.md) | Suggested prompts and recommendations | partly | partly | partly | no | partly | no |
| [F012-03](012-new-chat-experience/F012-03-recent-projects-and-files.md) | Recent projects and files | built | built | built | built | built | no |
| [F012-04](012-new-chat-experience/F012-04-task-shortcuts-and-mode-explanation.md) | Task shortcuts and mode explanation | partly | partly | built | built | built | built |
| [F012-05](012-new-chat-experience/F012-05-search-research-agentic-and-coding-entries.md) | Search, research, agentic and coding entries | built | built | built | partly | partly | partly |
| [F012-06](012-new-chat-experience/F012-06-image-and-video-entries.md) | Image and video entries | built | built | built | partly | no | no |
| [F012-07](012-new-chat-experience/F012-07-voice-entry.md) | Voice entry | built | built | built | built | no | n/a |
| [F012-08](012-new-chat-experience/F012-08-temporary-chat.md) | Temporary chat | built | built | built | built | no | built |
| [F012-09](012-new-chat-experience/F012-09-model-workspace-and-project-for-the-next-message.md) | Model, workspace and project for the next message | built | built | built | partly | built | partly |
| [F012-10](012-new-chat-experience/F012-10-first-use-introduction.md) | First-use introduction | built | built | built | built | built | built |
| [F012-11](012-new-chat-experience/F012-11-unsent-draft-restore.md) | Unsent draft restore | built | built | built | no | built | built |
| [F012-12](012-new-chat-experience/F012-12-guest-use-and-sign-in-prompt.md) | Guest use and sign-in prompt | partly | no | built | built | n/a | n/a |

## 13. Composer text interaction

[Area page](013-composer-text-interaction/README.md)

| ID | Feature | Web | Desktop | Mobile | CLI | VS Code | Chrome |
|---|---|---|---|---|---|---|---|
| [F013-01](013-composer-text-interaction/F013-01-typing-new-lines-and-height.md) | Typing, new lines and height | built | built | built | built | built | built |
| [F013-02](013-composer-text-interaction/F013-02-send-and-stop-buttons.md) | Send and Stop buttons | built | built | built | built | built | built |
| [F013-03](013-composer-text-interaction/F013-03-enter-key-choice-and-shortcuts.md) | Enter key choice and shortcuts | partly | partly | partly | partly | partly | partly |
| [F013-04](013-composer-text-interaction/F013-04-manual-expand-and-full-screen-editing.md) | Manual expand and full-screen editing | built | built | built | partly | no | no |
| [F013-05](013-composer-text-interaction/F013-05-paste-handling.md) | Paste handling | built | built | partly | partly | partly | partly |
| [F013-06](013-composer-text-interaction/F013-06-length-counter-and-context-warning.md) | Length counter and context warning | built | built | built | built | built | no |
| [F013-07](013-composer-text-interaction/F013-07-drafts-autosave-recovery-isolation.md) | Drafts: autosave, recovery, isolation | built | built | built | partly | partly | partly |
| [F013-08](013-composer-text-interaction/F013-08-prompt-history-and-prompt-suggestions.md) | Prompt history and prompt suggestions | partly | partly | built | partly | built | no |
| [F013-09](013-composer-text-interaction/F013-09-slash-commands-templates-and-skills.md) | Slash commands, templates and skills | built | built | partly | built | built | partly |
| [F013-10](013-composer-text-interaction/F013-10-mentions-of-projects-files-folders-apps-tabs-and-a.md) | @ mentions of projects, files, folders, apps, tabs and agents | partly | partly | partly | partly | partly | partly |
| [F013-11](013-composer-text-interaction/F013-11-context-chips-selected-sources-and-tools.md) | Context chips, selected sources and tools | built | built | built | partly | built | partly |
| [F013-12](013-composer-text-interaction/F013-12-menu-output-format-dictation-and-voice.md) | + menu, output format, dictation and voice | built | built | built | built | partly | partly |
| [F013-13](013-composer-text-interaction/F013-13-queued-and-steering-messages-side-questions.md) | Queued and steering messages, side questions | partly | partly | partly | partly | partly | partly |

## 14. Attachment intake components

[Area page](014-attachment-intake-components/README.md)

| ID | Feature | Web | Desktop | Mobile | CLI | VS Code | Chrome |
|---|---|---|---|---|---|---|---|
| [F014-01](014-attachment-intake-components/F014-01-pick-files-from-the-device.md) | Pick files from the device | built | built | built | built | built | built |
| [F014-02](014-attachment-intake-components/F014-02-drag-drop-and-paste-into-the-composer.md) | Drag, drop and paste into the composer | built | built | partly | built | built | built |
| [F014-03](014-attachment-intake-components/F014-03-take-a-photo-with-the-camera.md) | Take a photo with the camera | no | no | built | n/a | n/a | no |
| [F014-04](014-attachment-intake-components/F014-04-choose-photos-from-the-photo-library.md) | Choose photos from the photo library | built | built | built | n/a | n/a | built |
| [F014-05](014-attachment-intake-components/F014-05-screenshot-and-window-capture.md) | Screenshot and window capture | no | built | n/a | no | no | built |
| [F014-06](014-attachment-intake-components/F014-06-attach-a-web-page-by-its-link.md) | Attach a web page by its link | n/a | n/a | n/a | built | built | built |
| [F014-07](014-attachment-intake-components/F014-07-attach-from-the-library-a-repository-or-a-folder.md) | Attach from the Library, a repository or a folder | built | built | partly | partly | partly | no |
| [F014-08](014-attachment-intake-components/F014-08-cloud-drives-audio-and-video.md) | Cloud drives, audio and video | no | no | no | no | no | no |
| [F014-09](014-attachment-intake-components/F014-09-see-preview-remove-and-replace-attachments.md) | See, preview, remove and replace attachments | partly | partly | partly | partly | partly | partly |
| [F014-10](014-attachment-intake-components/F014-10-upload-progress-retry-and-cancel.md) | Upload progress, retry and cancel | partly | partly | partly | n/a | n/a | n/a |
| [F014-11](014-attachment-intake-components/F014-11-limits-duplicates-and-refusals.md) | Limits, duplicates and refusals | built | built | built | built | partly | partly |
| [F014-12](014-attachment-intake-components/F014-12-retention-and-model-fit.md) | Retention and model fit | built | built | partly | partly | no | partly |

## 15. Model-selector interface

[Area page](015-model-selector-interface/README.md)

| ID | Feature | Web | Desktop | Mobile | CLI | VS Code | Chrome |
|---|---|---|---|---|---|---|---|
| [F015-01](015-model-selector-interface/F015-01-see-the-model-the-next-message-will-use.md) | See the model the next message will use | built | built | built | built | built | built |
| [F015-02](015-model-selector-interface/F015-02-browse-and-search-the-model-list.md) | Browse and search the model list | built | built | built | built | built | partly |
| [F015-03](015-model-selector-interface/F015-03-favourites-recent-models-and-recommended-list.md) | Favourites, recent models and recommended list | built | built | built | no | no | partly |
| [F015-04](015-model-selector-interface/F015-04-auto-and-default-for-new-chats.md) | Auto and default for new chats | built | built | built | built | built | built |
| [F015-05](015-model-selector-interface/F015-05-pick-a-model-and-keep-it.md) | Pick a model and keep it | built | built | built | built | built | built |
| [F015-06](015-model-selector-interface/F015-06-per-message-model-override.md) | Per-message model override | built | built | no | no | no | no |
| [F015-07](015-model-selector-interface/F015-07-capability-and-cost-badges.md) | Capability and cost badges | built | built | partly | partly | partly | partly |
| [F015-08](015-model-selector-interface/F015-08-speed-status-and-plan-labels.md) | Speed, status and plan labels | built | built | partly | partly | partly | partly |
| [F015-09](015-model-selector-interface/F015-09-reasoning-effort-fast-mode-and-response-style.md) | Reasoning effort, fast mode and response style | built | built | partly | partly | partly | partly |
| [F015-10](015-model-selector-interface/F015-10-sampling-and-provider-route-developer-controls.md) | Sampling and provider route (developer controls) | no | no | no | built | no | no |
| [F015-11](015-model-selector-interface/F015-11-local-and-own-key-routes.md) | Local and own-key routes | n/a | no | built | built | built | no |
| [F015-12](015-model-selector-interface/F015-12-switch-safety-fallback-and-substitution-notices.md) | Switch safety, fallback and substitution notices | built | built | partly | partly | partly | no |

## 16. User-message components

[Area page](016-user-message-components/README.md)

| ID | Feature | Web | Desktop | Mobile | CLI | VS Code | Chrome |
|---|---|---|---|---|---|---|---|
| [F016-01](016-user-message-components/F016-01-who-sent-it-identity.md) | Who sent it (identity) | built | built | built | built | built | built |
| [F016-02](016-user-message-components/F016-02-message-text-attachments-and-context-chips.md) | Message text, attachments and context chips | built | built | built | built | built | built |
| [F016-03](016-user-message-components/F016-03-timestamp-and-edited-marker.md) | Timestamp and edited marker | built | built | partly | no | no | partly |
| [F016-04](016-user-message-components/F016-04-copy.md) | Copy | built | built | built | no | no | built |
| [F016-05](016-user-message-components/F016-05-edit-in-place-and-version-paging.md) | Edit in place and version paging | built | built | built | no | no | no |
| [F016-06](016-user-message-components/F016-06-resend-retry.md) | Resend / Retry | built | built | built | no | built | built |
| [F016-07](016-user-message-components/F016-07-branch-from-here.md) | Branch from here | built | built | n/a | built | built | no |
| [F016-08](016-user-message-components/F016-08-long-message-collapse.md) | Long message collapse | built | built | no | no | no | no |
| [F016-09](016-user-message-components/F016-09-sending-state-queued-pending-draft.md) | Sending state: queued, pending, draft | built | built | built | partly | partly | partly |
| [F016-10](016-user-message-components/F016-10-voice-and-imported-attribution.md) | Voice and imported attribution | no | no | no | built | no | no |
| [F016-11](016-user-message-components/F016-11-group-author-and-message-link-not-built.md) | Group author and message link (not built) | partly | no | no | no | no | no |

## 17. Assistant-message components

[Area page](017-assistant-message-components/README.md)

| ID | Feature | Web | Desktop | Mobile | CLI | VS Code | Chrome |
|---|---|---|---|---|---|---|---|
| [F017-01](017-assistant-message-components/F017-01-who-answered-and-live-status.md) | Who answered and live status | built | built | built | built | built | built |
| [F017-02](017-assistant-message-components/F017-02-work-and-sources-shown-under-the-answer.md) | Work and sources shown under the answer | built | built | built | partly | partly | built |
| [F017-03](017-assistant-message-components/F017-03-files-images-video-and-widgets-the-answer-made.md) | Files, images, video and widgets the answer made | partly | partly | partly | partly | no | partly |
| [F017-04](017-assistant-message-components/F017-04-follow-up-suggestions.md) | Follow-up suggestions | partly | partly | built | no | n/a | no |
| [F017-05](017-assistant-message-components/F017-05-copy-read-aloud-share-export-and-save.md) | Copy, read aloud, share, export and save | partly | partly | partly | partly | partly | partly |
| [F017-06](017-assistant-message-components/F017-06-regenerate-retry-continue-branch-and-answer-versio.md) | Regenerate, retry, continue, branch and answer versions | built | built | built | partly | partly | partly |
| [F017-07](017-assistant-message-components/F017-07-rewrite-the-answer-shorter-longer-tone-and-revise.md) | Rewrite the answer (shorter, longer, tone) and revise a selected part | no | no | partly | no | no | no |
| [F017-08](017-assistant-message-components/F017-08-feedback-and-report.md) | Feedback and report | built | built | built | no | partly | no |
| [F017-09](017-assistant-message-components/F017-09-stopped-failed-and-refused-answers.md) | Stopped, failed and refused answers | built | built | built | built | built | partly |

## 18. Conversation-level controls

[Area page](018-conversation-level-controls/README.md)

| ID | Feature | Web | Desktop | Mobile | CLI | VS Code | Chrome |
|---|---|---|---|---|---|---|---|
| [F018-01](018-conversation-level-controls/F018-01-test.md) | Test | built | built | built | built | built | built |
| [F018-99](018-conversation-level-controls/F018-99-other-items.md) | Other items in Conversation-level controls | partly | partly | partly | partly | partly | partly |

## 19. Streaming and response-presentation states

[Area page](019-streaming-and-response-presentation-states/README.md)

| ID | Feature | Web | Desktop | Mobile | CLI | VS Code | Chrome |
|---|---|---|---|---|---|---|---|
| [F019-01](019-streaming-and-response-presentation-states/F019-01-turn-accepted-queued-and-preparing.md) | Turn accepted, queued and preparing | built | built | built | partly | built | built |
| [F019-02](019-streaming-and-response-presentation-states/F019-02-live-progress-search-code-connected-services-media.md) | Live progress: search, code, connected services, media and files | built | built | partly | built | partly | partly |
| [F019-03](019-streaming-and-response-presentation-states/F019-03-pauses-that-need-you-approval-input-and-device.md) | Pauses that need you: approval, input and device | built | built | built | built | partly | built |
| [F019-04](019-streaming-and-response-presentation-states/F019-04-streaming-the-answer.md) | Streaming the answer | built | built | built | built | built | built |
| [F019-05](019-streaming-and-response-presentation-states/F019-05-how-a-turn-ends-completed-partly-done-stopped.md) | How a turn ends: completed, partly done, stopped | built | built | built | built | built | built |
| [F019-06](019-streaming-and-response-presentation-states/F019-06-failure-notices-with-a-next-step.md) | Failure notices with a next step | built | built | built | built | built | built |
| [F019-07](019-streaming-and-response-presentation-states/F019-07-reconnect-resume-and-background-work.md) | Reconnect, resume and background work | built | built | partly | partly | partly | built |
| [F019-08](019-streaming-and-response-presentation-states/F019-08-saving-and-restoring-results.md) | Saving and restoring results | built | built | built | partly | partly | built |

## 20. Markdown and text rendering

[Area page](020-markdown-and-text-rendering/README.md)

| ID | Feature | Web | Desktop | Mobile | CLI | VS Code | Chrome |
|---|---|---|---|---|---|---|---|
| [F020-01](020-markdown-and-text-rendering/F020-01-text-formatting.md) | Text formatting | built | built | built | built | built | built |
| [F020-02](020-markdown-and-text-rendering/F020-02-code-blocks.md) | Code blocks | built | built | built | built | built | built |
| [F020-03](020-markdown-and-text-rendering/F020-03-links-images-and-link-safety.md) | Links, images and link safety | built | built | built | partly | built | built |
| [F020-04](020-markdown-and-text-rendering/F020-04-footnotes.md) | Footnotes | built | built | built | no | no | built |
| [F020-05](020-markdown-and-text-rendering/F020-05-tables-and-table-actions.md) | Tables and table actions | partly | partly | partly | partly | partly | partly |
| [F020-06](020-markdown-and-text-rendering/F020-06-math-formulas.md) | Math formulas | built | built | built | no | built | built |
| [F020-07](020-markdown-and-text-rendering/F020-07-live-rendering-while-the-answer-streams-in.md) | Live rendering while the answer streams in | built | built | built | built | built | built |
| [F020-08](020-markdown-and-text-rendering/F020-08-select-find-and-export.md) | Select, find and export | built | built | partly | partly | partly | partly |
| [F020-09](020-markdown-and-text-rendering/F020-09-right-to-left-text-and-fallback-blocks.md) | Right-to-left text and fallback blocks | built | built | partly | partly | partly | partly |

## 21. Code blocks and executable code presentation

[Area page](021-code-blocks-and-executable-code-presentation/README.md)

| ID | Feature | Web | Desktop | Mobile | CLI | VS Code | Chrome |
|---|---|---|---|---|---|---|---|
| [F021-01](021-code-blocks-and-executable-code-presentation/F021-01-language-label-and-syntax-colours.md) | Language label and syntax colours | built | built | built | built | no | built |
| [F021-02](021-code-blocks-and-executable-code-presentation/F021-02-copy-and-download-a-code-block.md) | Copy and download a code block | built | built | built | partly | partly | partly |
| [F021-03](021-code-blocks-and-executable-code-presentation/F021-03-open-a-code-block-full-screen.md) | Open a code block full screen | built | built | n/a | no | no | no |
| [F021-04](021-code-blocks-and-executable-code-presentation/F021-04-diff-changed-lines-and-error-line-highlight.md) | Diff, changed lines and error-line highlight | partly | partly | partly | partly | partly | no |
| [F021-05](021-code-blocks-and-executable-code-presentation/F021-05-explain-edit-beside-chat-and-open-in-coding-worksp.md) | Explain, edit beside chat, and open in coding workspace | partly | partly | partly | no | partly | no |
| [F021-06](021-code-blocks-and-executable-code-presentation/F021-06-apply-suggested-code-to-repository-files.md) | Apply suggested code to repository files | no | no | no | built | built | no |
| [F021-07](021-code-blocks-and-executable-code-presentation/F021-07-run-code-from-the-chat.md) | Run code from the chat | partly | partly | partly | partly | partly | no |
| [F021-08](021-code-blocks-and-executable-code-presentation/F021-08-execution-output-panel.md) | Execution output panel | partly | partly | partly | partly | partly | partly |
| [F021-09](021-code-blocks-and-executable-code-presentation/F021-09-generated-files-and-plots.md) | Generated files and plots | built | built | partly | no | no | partly |
| [F021-10](021-code-blocks-and-executable-code-presentation/F021-10-retry-stop-and-reset-a-run.md) | Retry, stop and reset a run | partly | partly | partly | partly | built | no |
| [F021-11](021-code-blocks-and-executable-code-presentation/F021-11-line-numbers-line-wrapping-and-collapsing-long-blo.md) | Line numbers, line wrapping and collapsing long blocks | partly | partly | partly | no | no | no |

## 22. Rich answers and structured result widgets

[Area page](022-rich-answers-and-structured-result-widgets/README.md)

| ID | Feature | Web | Desktop | Mobile | CLI | VS Code | Chrome |
|---|---|---|---|---|---|---|---|
| [F022-01](022-rich-answers-and-structured-result-widgets/F022-01-citations-and-source-previews.md) | Citations and source previews | built | built | built | no | partly | built |
| [F022-02](022-rich-answers-and-structured-result-widgets/F022-02-media-results-news-images-video-audio.md) | Media results (news, images, video, audio) | partly | partly | partly | no | no | partly |
| [F022-03](022-rich-answers-and-structured-result-widgets/F022-03-charts-and-chart-data.md) | Charts and chart data | built | built | built | no | no | no |
| [F022-04](022-rich-answers-and-structured-result-widgets/F022-04-maps-and-places.md) | Maps and places | partly | partly | partly | no | no | partly |
| [F022-05](022-rich-answers-and-structured-result-widgets/F022-05-live-information-cards-weather-sports-markets-comp.md) | Live information cards (weather, sports, markets, company, flights, packages) | no | no | no | no | no | no |
| [F022-06](022-rich-answers-and-structured-result-widgets/F022-06-shopping-travel-and-booking.md) | Shopping, travel and booking | partly | partly | partly | no | no | partly |
| [F022-07](022-rich-answers-and-structured-result-widgets/F022-07-drafts-contacts-and-tasks.md) | Drafts, contacts and tasks | partly | partly | partly | no | partly | partly |
| [F022-08](022-rich-answers-and-structured-result-widgets/F022-08-approvals-and-questions.md) | Approvals and questions | built | built | partly | built | partly | partly |
| [F022-09](022-rich-answers-and-structured-result-widgets/F022-09-tables-diagrams-and-mind-maps.md) | Tables, diagrams and mind maps | built | built | built | partly | partly | partly |
| [F022-10](022-rich-answers-and-structured-result-widgets/F022-10-study-cards-and-quizzes.md) | Study cards and quizzes | built | built | built | no | no | no |
| [F022-11](022-rich-answers-and-structured-result-widgets/F022-11-live-previews-and-embedded-apps.md) | Live previews and embedded apps | built | built | partly | no | no | no |

## 23. Project workspace

[Area page](023-project-workspace/README.md)

| ID | Feature | Web | Desktop | Mobile | CLI | VS Code | Chrome |
|---|---|---|---|---|---|---|---|
| [F023-01](023-project-workspace/F023-01-create-and-set-up-a-project.md) | Create and set up a project | built | built | built | built | built | partly |
| [F023-02](023-project-workspace/F023-02-project-overview-and-search.md) | Project overview and search | built | built | built | partly | partly | partly |
| [F023-03](023-project-workspace/F023-03-project-chats-files-sources-notes-and-artifacts-co.md) | Project chats, files, sources, notes and artifacts content | partly | partly | partly | partly | partly | no |
| [F023-04](023-project-workspace/F023-04-instructions-memory-and-project-defaults.md) | Instructions, memory and project defaults | partly | partly | partly | partly | partly | no |
| [F023-05](023-project-workspace/F023-05-local-folders-and-coding-sessions.md) | Local folders and coding sessions | no | no | no | built | partly | n/a |
| [F023-06](023-project-workspace/F023-06-work-tasks-and-routines.md) | Work tasks and routines | partly | partly | partly | partly | no | no |
| [F023-07](023-project-workspace/F023-07-sharing-members-and-roles.md) | Sharing, members and roles | partly | partly | partly | no | no | no |
| [F023-08](023-project-workspace/F023-08-lifecycle-archive-duplicate-delete-import-and-expo.md) | Lifecycle: archive, duplicate, delete, import and export | partly | partly | partly | partly | partly | no |
| [F023-09](023-project-workspace/F023-09-project-activity-history.md) | Project activity history | no | no | no | no | no | no |

## 24. Library and file-management experience

[Area page](024-library-and-file-management-experience/README.md)

| ID | Feature | Web | Desktop | Mobile | CLI | VS Code | Chrome |
|---|---|---|---|---|---|---|---|
| [F024-01](024-library-and-file-management-experience/F024-01-browse-by-source-all-files-uploads-generated-files.md) | Browse by source: All files, Uploads, Generated files, Artifacts | built | built | built | partly | partly | partly |
| [F024-02](024-library-and-file-management-experience/F024-02-browse-by-media-type-images-videos-documents-audio.md) | Browse by media type: Images, Videos, Documents, Audio | partly | partly | partly | no | no | no |
| [F024-03](024-library-and-file-management-experience/F024-03-recent-favourite-shared-and-folder-views.md) | Recent, favourite, shared and folder views | partly | partly | no | no | no | no |
| [F024-04](024-library-and-file-management-experience/F024-04-search-sort-and-layout.md) | Search, sort and layout | built | built | partly | no | no | no |
| [F024-05](024-library-and-file-management-experience/F024-05-filter-by-origin-owner-project-or-date.md) | Filter by origin, owner, project or date | partly | partly | partly | no | no | no |
| [F024-06](024-library-and-file-management-experience/F024-06-select-and-act-on-several-files.md) | Select and act on several files | no | no | partly | no | no | no |
| [F024-07](024-library-and-file-management-experience/F024-07-rename-duplicate-and-move-a-file.md) | Rename, duplicate and move a file | no | no | no | no | no | no |
| [F024-08](024-library-and-file-management-experience/F024-08-use-a-file-in-a-chat-or-a-project.md) | Use a file in a chat or a project | built | built | partly | no | no | no |
| [F024-09](024-library-and-file-management-experience/F024-09-recently-deleted-and-restore.md) | Recently deleted and restore | built | built | built | no | no | no |
| [F024-10](024-library-and-file-management-experience/F024-10-file-details-version-history-and-the-original-sour.md) | File details, version history and the original source | no | no | no | no | no | no |
| [F024-11](024-library-and-file-management-experience/F024-11-storage-use-and-file-status.md) | Storage use and file status | built | built | partly | no | no | no |
| [F024-12](024-library-and-file-management-experience/F024-12-connected-storage-and-external-files.md) | Connected storage and external files | no | no | no | no | no | no |

## 25. File previews and readers

[Area page](025-file-previews-and-readers/README.md)

| ID | Feature | Web | Desktop | Mobile | CLI | VS Code | Chrome |
|---|---|---|---|---|---|---|---|
| [F025-01](025-file-previews-and-readers/F025-01-read-a-pdf-and-move-through-its-pages.md) | Read a PDF and move through its pages | partly | partly | partly | n/a | no | no |
| [F025-02](025-file-previews-and-readers/F025-02-read-plain-text-markdown-and-source-code.md) | Read plain text, Markdown and source code | built | built | n/a | built | built | no |
| [F025-03](025-file-previews-and-readers/F025-03-preview-office-files-and-archives.md) | Preview Office files and archives | partly | partly | partly | partly | no | no |
| [F025-04](025-file-previews-and-readers/F025-04-view-an-image.md) | View an image | built | built | built | n/a | no | built |
| [F025-05](025-file-previews-and-readers/F025-05-play-audio-and-video-with-transcripts-and-timestam.md) | Play audio and video, with transcripts and timestamps | partly | partly | partly | no | no | partly |
| [F025-06](025-file-previews-and-readers/F025-06-zoom-and-full-screen-view.md) | Zoom and full-screen view | built | built | built | n/a | no | no |
| [F025-07](025-file-previews-and-readers/F025-07-save-copy-or-open-a-file-outside-the-viewer.md) | Save, copy or open a file outside the viewer | partly | partly | partly | partly | partly | no |
| [F025-08](025-file-previews-and-readers/F025-08-search-inside-a-file.md) | Search inside a file | no | no | no | no | no | no |
| [F025-09](025-file-previews-and-readers/F025-09-ask-about-a-selected-passage-or-the-whole-file.md) | Ask about a selected passage or the whole file | partly | partly | no | no | partly | no |
| [F025-10](025-file-previews-and-readers/F025-10-show-a-clear-message-when-a-file-cannot-be-preview.md) | Show a clear message when a file cannot be previewed or only partly loaded | partly | partly | partly | built | no | no |

## 26. Artifact container and panel

[Area page](026-artifact-container-and-panel/README.md)

| ID | Feature | Web | Desktop | Mobile | CLI | VS Code | Chrome |
|---|---|---|---|---|---|---|---|
| [F026-01](026-artifact-container-and-panel/F026-01-artifact-cards-in-chat-opening-closing-reopening.md) | Artifact cards in chat, opening, closing, reopening | built | built | built | partly | partly | partly |
| [F026-02](026-artifact-container-and-panel/F026-02-lifecycle-state-live-updates-error-and-recovery-pa.md) | Lifecycle state, live updates, error and recovery panels | built | built | partly | no | no | partly |
| [F026-03](026-artifact-container-and-panel/F026-03-viewer-layout-docked-panel-resize-full-screen-deta.md) | Viewer layout: docked panel, resize, full screen, detached window, tabs, switching | built | built | partly | built | built | partly |
| [F026-04](026-artifact-container-and-panel/F026-04-preview-source-view-and-read-only-mode.md) | Preview, source view and read-only mode | built | built | partly | partly | partly | partly |
| [F026-05](026-artifact-container-and-panel/F026-05-versions-pick-step-compare-restore.md) | Versions: pick, step, compare, restore | partly | partly | partly | no | no | no |
| [F026-06](026-artifact-container-and-panel/F026-06-copy-and-export.md) | Copy and export | built | built | built | built | built | partly |
| [F026-07](026-artifact-container-and-panel/F026-07-sharing-and-visibility.md) | Sharing and visibility | built | built | built | built | built | no |
| [F026-08](026-artifact-container-and-panel/F026-08-library-projects-copies-and-handoff-to-another-cha.md) | Library, projects, copies, and handoff to another chat | partly | partly | partly | partly | no | partly |
| [F026-09](026-artifact-container-and-panel/F026-09-edit-requests-selection-comments-collected-request.md) | Edit requests: selection, comments, collected requests (not built per brief) | partly | built | partly | no | no | no |
| [F026-10](026-artifact-container-and-panel/F026-10-connected-data-status-refresh-and-artifact-usage-n.md) | Connected-data status, refresh, and artifact usage (not built per brief) | partly | partly | no | no | no | no |

## 27. Document and writing editor

[Area page](027-document-and-writing-editor/README.md)

| ID | Feature | Web | Desktop | Mobile | CLI | VS Code | Chrome |
|---|---|---|---|---|---|---|---|
| [F027-01](027-document-and-writing-editor/F027-01-document-title.md) | Document title | built | built | built | built | built | partly |
| [F027-02](027-document-and-writing-editor/F027-02-outline-of-headings.md) | Outline of headings | built | built | partly | n/a | n/a | no |
| [F027-03](027-document-and-writing-editor/F027-03-rich-text-editing-find-and-word-count.md) | Rich text editing, find and word count | partly | partly | no | n/a | n/a | no |
| [F027-04](027-document-and-writing-editor/F027-04-text-and-block-formatting.md) | Text and block formatting | partly | partly | no | n/a | n/a | no |
| [F027-05](027-document-and-writing-editor/F027-05-tables-and-images.md) | Tables and images | built | built | no | n/a | n/a | no |
| [F027-06](027-document-and-writing-editor/F027-06-markdown-source-saving-and-undo.md) | Markdown source, saving and undo | built | built | partly | no | no | no |
| [F027-07](027-document-and-writing-editor/F027-07-version-history.md) | Version history | built | built | built | no | no | no |
| [F027-08](027-document-and-writing-editor/F027-08-selection-actions.md) | Selection actions | partly | partly | no | n/a | partly | partly |
| [F027-09](027-document-and-writing-editor/F027-09-suggestions-tracked-changes-comments-and-presence.md) | Suggestions, tracked changes, comments and presence | partly | partly | no | no | no | no |
| [F027-10](027-document-and-writing-editor/F027-10-page-layout-print-templates-brand-and-citations.md) | Page layout, print, templates, brand and citations | partly | partly | no | n/a | n/a | no |
| [F027-11](027-document-and-writing-editor/F027-11-export-and-save-out.md) | Export and save out | partly | partly | partly | partly | partly | no |
| [F027-12](027-document-and-writing-editor/F027-12-email-drafts.md) | Email drafts | n/a | n/a | n/a | partly | partly | partly |

## 28. Code Canvas and application preview

[Area page](028-code-canvas-and-application-preview/README.md)

| ID | Feature | Web | Desktop | Mobile | CLI | VS Code | Chrome |
|---|---|---|---|---|---|---|---|
| [F028-01](028-code-canvas-and-application-preview/F028-01-edit-the-generated-source.md) | Edit the generated source | partly | partly | partly | n/a | no | no |
| [F028-02](028-code-canvas-and-application-preview/F028-02-project-files-tree-create-delete-rename-search.md) | Project files: tree, create, delete, rename, search | no | no | no | no | no | no |
| [F028-03](028-code-canvas-and-application-preview/F028-03-preview-view-options.md) | Preview view options | partly | partly | partly | n/a | n/a | partly |
| [F028-04](028-code-canvas-and-application-preview/F028-04-element-picking-for-edit-requests.md) | Element picking for edit requests | partly | partly | no | n/a | n/a | no |
| [F028-05](028-code-canvas-and-application-preview/F028-05-preview-errors-and-reload.md) | Preview errors and reload | partly | partly | partly | n/a | n/a | partly |
| [F028-06](028-code-canvas-and-application-preview/F028-06-app-dependencies-network-and-secrets.md) | App dependencies, network and secrets | no | no | no | n/a | n/a | no |
| [F028-07](028-code-canvas-and-application-preview/F028-07-ai-and-saved-data-inside-a-published-app.md) | AI and saved data inside a published app | built | no | no | n/a | n/a | no |
| [F028-08](028-code-canvas-and-application-preview/F028-08-download-and-export.md) | Download and export | built | built | partly | partly | partly | partly |
| [F028-09](028-code-canvas-and-application-preview/F028-09-open-in-a-coding-workspace.md) | Open in a coding workspace | no | no | no | built | built | no |
| [F028-10](028-code-canvas-and-application-preview/F028-10-publish-a-preview-link.md) | Publish a preview link | built | built | built | built | no | no |
| [F028-11](028-code-canvas-and-application-preview/F028-11-version-history-compare-and-roll-back.md) | Version history: compare and roll back | partly | partly | partly | no | no | no |
| [F028-12](028-code-canvas-and-application-preview/F028-12-shared-apps-fork-and-viewer-sign-in.md) | Shared apps: fork and viewer sign-in | partly | no | no | no | no | no |

## 29. Spreadsheet and data-analysis workspace

[Area page](029-spreadsheet-and-data-analysis-workspace/README.md)

| ID | Feature | Web | Desktop | Mobile | CLI | VS Code | Chrome |
|---|---|---|---|---|---|---|---|
| [F029-01](029-spreadsheet-and-data-analysis-workspace/F029-01-workbook-structure-title-metadata-sheets.md) | Workbook structure: title, metadata, sheets | n/a | n/a | n/a | no | no | n/a |
| [F029-02](029-spreadsheet-and-data-analysis-workspace/F029-02-grid-view-and-cell-editing.md) | Grid view and cell editing | partly | partly | partly | no | no | no |
| [F029-03](029-spreadsheet-and-data-analysis-workspace/F029-03-formulas-and-named-ranges.md) | Formulas and named ranges | partly | partly | partly | no | no | no |
| [F029-04](029-spreadsheet-and-data-analysis-workspace/F029-04-tables-sort-and-filter.md) | Tables, sort and filter | partly | partly | partly | no | no | no |
| [F029-05](029-spreadsheet-and-data-analysis-workspace/F029-05-number-date-and-currency-formats-conditional-forma.md) | Number, date and currency formats, conditional formatting, data validation, protection | partly | partly | partly | no | no | no |
| [F029-06](029-spreadsheet-and-data-analysis-workspace/F029-06-charts.md) | Charts | built | built | built | no | no | no |
| [F029-07](029-spreadsheet-and-data-analysis-workspace/F029-07-pivot-tables-data-cleaning-and-data-profiling.md) | Pivot tables, data cleaning and data profiling | no | no | no | no | no | no |
| [F029-08](029-spreadsheet-and-data-analysis-workspace/F029-08-analysis-history-assumptions-and-templates.md) | Analysis history, assumptions and templates | no | no | no | no | no | no |
| [F029-09](029-spreadsheet-and-data-analysis-workspace/F029-09-sql-and-python-analysis.md) | SQL and Python analysis | partly | partly | partly | no | no | no |
| [F029-10](029-spreadsheet-and-data-analysis-workspace/F029-10-connected-data-source-details-and-refresh.md) | Connected data: source details and refresh | no | no | no | no | no | no |
| [F029-11](029-spreadsheet-and-data-analysis-workspace/F029-11-assistant-changes-to-a-sheet-preview-and-accept-or.md) | Assistant changes to a sheet: preview and accept or reject | no | no | no | no | no | no |
| [F029-12](029-spreadsheet-and-data-analysis-workspace/F029-12-export-and-reports-workbook-csv-chart-report-and-s.md) | Export and reports: workbook, CSV, chart, report and slides | built | built | built | no | no | built |

## 30. Presentation workspace

[Area page](030-presentation-workspace/README.md)

| ID | Feature | Web | Desktop | Mobile | CLI | VS Code | Chrome |
|---|---|---|---|---|---|---|---|
| [F030-01](030-presentation-workspace/F030-01-slide-rail-and-navigation.md) | Slide rail and navigation | built | built | partly | n/a | no | no |
| [F030-02](030-presentation-workspace/F030-02-add-duplicate-move-and-delete-slides.md) | Add, duplicate, move and delete slides | built | no | built | no | no | no |
| [F030-03](030-presentation-workspace/F030-03-deck-theme-and-brand.md) | Deck theme and brand | built | no | no | no | no | no |
| [F030-04](030-presentation-workspace/F030-04-slide-content-editing-and-layout.md) | Slide content editing and layout | partly | no | partly | no | no | no |
| [F030-05](030-presentation-workspace/F030-05-arranging-shapes-on-a-slide.md) | Arranging shapes on a slide | partly | no | no | n/a | no | no |
| [F030-06](030-presentation-workspace/F030-06-speaker-notes-and-speaker-view.md) | Speaker notes and speaker view | no | no | no | no | no | no |
| [F030-07](030-presentation-workspace/F030-07-ai-edits-to-slides.md) | AI edits to slides | partly | partly | partly | no | no | no |
| [F030-08](030-presentation-workspace/F030-08-slide-comments.md) | Slide comments | built | built | no | no | no | no |
| [F030-09](030-presentation-workspace/F030-09-presenting-full-screen.md) | Presenting full screen | n/a | n/a | n/a | n/a | no | no |
| [F030-10](030-presentation-workspace/F030-10-export.md) | Export | partly | partly | partly | no | no | partly |
| [F030-11](030-presentation-workspace/F030-11-versions-templates-and-sharing.md) | Versions, templates and sharing | built | built | partly | no | no | no |
| [F030-12](030-presentation-workspace/F030-12-connected-documents-and-spreadsheets.md) | Connected documents and spreadsheets | no | no | no | no | no | no |

## 31. PDF and document-transformation products

[Area page](031-pdf-and-document-transformation-products/README.md)

| ID | Feature | Web | Desktop | Mobile | CLI | VS Code | Chrome |
|---|---|---|---|---|---|---|---|
| [F031-01](031-pdf-and-document-transformation-products/F031-01-ask-about-an-attached-pdf-summary-questions-page-q.md) | Ask about an attached PDF (summary, questions, page questions) | built | built | built | no | no | no |
| [F031-02](031-pdf-and-document-transformation-products/F031-02-plain-text-and-table-extraction-from-a-pdf.md) | Plain text and table extraction from a PDF | built | built | built | no | no | no |
| [F031-03](031-pdf-and-document-transformation-products/F031-03-read-scanned-image-only-pdfs.md) | Read scanned (image-only) PDFs | built | built | no | no | no | no |
| [F031-04](031-pdf-and-document-transformation-products/F031-04-create-a-pdf-or-other-document-from-text.md) | Create a PDF or other document from text | partly | partly | partly | no | no | no |
| [F031-05](031-pdf-and-document-transformation-products/F031-05-preview-a-file-before-it-is-exported.md) | Preview a file before it is exported | built | built | no | no | no | no |
| [F031-06](031-pdf-and-document-transformation-products/F031-06-compare-documents-and-original-versus-transformed.md) | Compare documents and original versus transformed | no | no | no | no | no | no |
| [F031-07](031-pdf-and-document-transformation-products/F031-07-annotate-highlight-and-comment-on-a-pdf.md) | Annotate, highlight and comment on a PDF | no | no | no | no | no | no |
| [F031-08](031-pdf-and-document-transformation-products/F031-08-fill-pdf-forms.md) | Fill PDF forms | no | no | no | no | no | no |
| [F031-09](031-pdf-and-document-transformation-products/F031-09-insert-remove-reorder-merge-and-split-pages.md) | Insert, remove, reorder, merge and split pages | no | no | no | no | no | no |
| [F031-10](031-pdf-and-document-transformation-products/F031-10-shrink-redact-and-edit-metadata.md) | Shrink, redact and edit metadata | no | no | no | no | no | no |
| [F031-11](031-pdf-and-document-transformation-products/F031-11-searchable-and-accessible-pdf-output.md) | Searchable and accessible PDF output | no | no | no | no | no | no |
| [F031-12](031-pdf-and-document-transformation-products/F031-12-send-a-document-for-e-signature.md) | Send a document for e-signature | partly | partly | no | no | no | no |
| [F031-99](031-pdf-and-document-transformation-products/F031-99-other-items.md) | Other items in PDF and document-transformation products | n/a | n/a | partly | n/a | n/a | n/a |

## 32. Design workspace

[Area page](032-design-workspace/README.md)

| ID | Feature | Web | Desktop | Mobile | CLI | VS Code | Chrome |
|---|---|---|---|---|---|---|---|
| [F032-01](032-design-workspace/F032-01-start-a-design-from-a-brief.md) | Start a design from a brief | built | built | no | n/a | n/a | no |
| [F032-02](032-design-workspace/F032-02-generate-alternatives.md) | Generate alternatives | no | no | no | n/a | n/a | no |
| [F032-03](032-design-workspace/F032-03-canvas-and-page-or-frame-list.md) | Canvas and page or frame list | no | no | no | n/a | n/a | no |
| [F032-04](032-design-workspace/F032-04-select-and-change-an-element.md) | Select and change an element | partly | partly | no | n/a | n/a | no |
| [F032-05](032-design-workspace/F032-05-position-layout-and-style-controls.md) | Position, layout and style controls | no | no | no | n/a | n/a | no |
| [F032-06](032-design-workspace/F032-06-alternatives-and-live-sliders.md) | Alternatives and live sliders | no | no | no | n/a | n/a | no |
| [F032-07](032-design-workspace/F032-07-comments-on-the-design.md) | Comments on the design | partly | partly | no | n/a | n/a | no |
| [F032-08](032-design-workspace/F032-08-design-system-and-brand-library.md) | Design system and brand library | partly | partly | no | n/a | n/a | no |
| [F032-09](032-design-workspace/F032-09-prototype-and-interactive-states.md) | Prototype and interactive states | n/a | n/a | n/a | n/a | n/a | no |
| [F032-10](032-design-workspace/F032-10-handoff-and-sync-with-code-and-figma.md) | Handoff and sync with code and Figma | partly | no | no | partly | n/a | no |
| [F032-11](032-design-workspace/F032-11-export-the-design.md) | Export the design | built | built | partly | built | built | partly |
| [F032-12](032-design-workspace/F032-12-version-comparison-and-restore.md) | Version comparison and restore | built | built | built | n/a | n/a | no |

## 33. Generated Sites and published applications

[Area page](033-generated-sites-and-published-applications/README.md)

| ID | Feature | Web | Desktop | Mobile | CLI | VS Code | Chrome |
|---|---|---|---|---|---|---|---|
| [F033-01](033-generated-sites-and-published-applications/F033-01-publish-an-artifact-from-chat.md) | Publish an artifact from chat | built | built | built | n/a | no | no |
| [F033-02](033-generated-sites-and-published-applications/F033-02-share-link-and-public-page.md) | Share link and public page | built | built | built | built | no | no |
| [F033-03](033-generated-sites-and-published-applications/F033-03-who-can-open-a-published-app.md) | Who can open a published app | partly | partly | partly | partly | no | no |
| [F033-04](033-generated-sites-and-published-applications/F033-04-your-published-apps-list.md) | Your published apps list | built | built | built | built | no | no |
| [F033-05](033-generated-sites-and-published-applications/F033-05-unpublish-and-delete.md) | Unpublish and delete | built | built | built | built | no | no |
| [F033-06](033-generated-sites-and-published-applications/F033-06-version-history-and-rollback.md) | Version history and rollback | built | built | built | no | no | no |
| [F033-07](033-generated-sites-and-published-applications/F033-07-copy-duplicate-and-download-source.md) | Copy, duplicate and download source | built | built | partly | partly | partly | partly |
| [F033-08](033-generated-sites-and-published-applications/F033-08-ai-calls-from-inside-an-app.md) | AI calls from inside an app | built | no | no | no | no | no |
| [F033-09](033-generated-sites-and-published-applications/F033-09-report-and-moderation.md) | Report and moderation | built | built | n/a | n/a | n/a | n/a |
| [F033-10](033-generated-sites-and-published-applications/F033-10-not-yet-built.md) | Not yet built | no | no | no | no | no | no |

## 34. Search experiences

[Area page](034-search-experiences/README.md)

| ID | Feature | Web | Desktop | Mobile | CLI | VS Code | Chrome |
|---|---|---|---|---|---|---|---|
| [F034-01](034-search-experiences/F034-01-find-inside-the-open-chat.md) | Find inside the open chat | built | built | no | built | no | no |
| [F034-02](034-search-experiences/F034-02-global-search-dialog-and-chat-history-search.md) | Global search dialog and chat history search | built | built | partly | partly | partly | partly |
| [F034-03](034-search-experiences/F034-03-search-projects-library-and-artifacts.md) | Search Projects, Library and artifacts | built | built | built | no | partly | no |
| [F034-04](034-search-experiences/F034-04-assistant-searches-the-public-web.md) | Assistant searches the public web | built | built | built | partly | partly | partly |
| [F034-05](034-search-experiences/F034-05-search-connected-company-sources.md) | Search connected company sources | built | built | built | built | no | no |
| [F034-06](034-search-experiences/F034-06-project-knowledge-collections.md) | Project knowledge collections | built | built | built | built | built | n/a |
| [F034-07](034-search-experiences/F034-07-follow-up-questions-and-clarification-choices.md) | Follow-up questions and clarification choices | built | built | partly | partly | no | partly |
| [F034-08](034-search-experiences/F034-08-source-cards-citations-and-source-lists.md) | Source cards, citations and source lists | built | built | built | partly | partly | partly |
| [F034-09](034-search-experiences/F034-09-empty-and-unavailable-search-states.md) | Empty and unavailable search states | no | no | no | no | no | no |

## 35. Research workspace

[Area page](035-research-workspace/README.md)

| ID | Feature | Web | Desktop | Mobile | CLI | VS Code | Chrome |
|---|---|---|---|---|---|---|---|
| [F035-01](035-research-workspace/F035-01-start-a-research-run-and-see-what-it-may-cost.md) | Start a research run and see what it may cost | built | built | partly | no | no | no |
| [F035-02](035-research-workspace/F035-02-plan-review-questions-and-deliverable.md) | Plan review, questions and deliverable | partly | partly | partly | no | no | no |
| [F035-03](035-research-workspace/F035-03-choose-and-restrict-sources.md) | Choose and restrict sources | partly | partly | partly | no | no | no |
| [F035-04](035-research-workspace/F035-04-watch-the-run-progress-timeline-sources-and-findin.md) | Watch the run: progress, timeline, sources and findings | partly | partly | partly | no | no | no |
| [F035-05](035-research-workspace/F035-05-steer-pause-resume-and-cancel.md) | Steer, pause, resume and cancel | built | built | partly | no | partly | no |
| [F035-06](035-research-workspace/F035-06-partial-report.md) | Partial report | built | built | built | no | no | no |
| [F035-07](035-research-workspace/F035-07-report-reader.md) | Report reader | partly | partly | partly | no | no | no |
| [F035-08](035-research-workspace/F035-08-history-run-again-and-compare.md) | History, run again and compare | partly | partly | partly | no | no | no |
| [F035-09](035-research-workspace/F035-09-export-and-convert-a-report.md) | Export and convert a report | partly | partly | built | no | no | no |
| [F035-10](035-research-workspace/F035-10-schedule-and-notify.md) | Schedule and notify | partly | partly | partly | no | no | no |

## 36. Sources and grounding interface

[Area page](036-sources-and-grounding-interface/README.md)

| ID | Feature | Web | Desktop | Mobile | CLI | VS Code | Chrome |
|---|---|---|---|---|---|---|---|
| [F036-01](036-sources-and-grounding-interface/F036-01-inline-citation-markers.md) | Inline citation markers | built | built | partly | no | no | partly |
| [F036-02](036-sources-and-grounding-interface/F036-02-source-card-details.md) | Source card details | built | built | built | no | no | partly |
| [F036-03](036-sources-and-grounding-interface/F036-03-source-link-and-type-icon.md) | Source link and type icon | built | built | built | partly | partly | built |
| [F036-04](036-sources-and-grounding-interface/F036-04-locators-inside-files-and-chats.md) | Locators inside files and chats | built | built | built | no | no | no |
| [F036-05](036-sources-and-grounding-interface/F036-05-locators-for-lines-cells-slides-and-media.md) | Locators for lines, cells, slides and media | no | no | no | no | no | no |
| [F036-06](036-sources-and-grounding-interface/F036-06-conflicting-source-presentation.md) | Conflicting-source presentation | no | no | no | no | no | no |
| [F036-07](036-sources-and-grounding-interface/F036-07-unavailable-restricted-and-stale-source-notices.md) | Unavailable, restricted and stale source notices | partly | partly | partly | no | no | no |
| [F036-08](036-sources-and-grounding-interface/F036-08-source-correction-and-replacement.md) | Source correction and replacement | no | no | no | no | no | no |
| [F036-09](036-sources-and-grounding-interface/F036-09-user-controlled-evidence-set.md) | User-controlled evidence set | n/a | n/a | n/a | n/a | n/a | n/a |
| [F036-10](036-sources-and-grounding-interface/F036-10-source-viewer-highlight.md) | Source viewer highlight | n/a | n/a | n/a | n/a | n/a | n/a |
| [F036-11](036-sources-and-grounding-interface/F036-11-citation-preserving-export.md) | Citation-preserving export | built | built | built | no | no | no |

## 37. Notebook and knowledge-workspace product

[Area page](037-notebook-and-knowledge-workspace-product/README.md)

| ID | Feature | Web | Desktop | Mobile | CLI | VS Code | Chrome |
|---|---|---|---|---|---|---|---|
| [F037-01](037-notebook-and-knowledge-workspace-product/F037-01-notebook-list-and-creation.md) | Notebook list and creation | built | built | built | built | built | partly |
| [F037-02](037-notebook-and-knowledge-workspace-product/F037-02-title-description-and-instructions.md) | Title, description and instructions | built | built | built | built | built | no |
| [F037-03](037-notebook-and-knowledge-workspace-product/F037-03-sharing-and-cross-app-sync.md) | Sharing and cross-app sync | built | built | partly | partly | no | no |
| [F037-04](037-notebook-and-knowledge-workspace-product/F037-04-source-list-search-and-source-rail.md) | Source list, search and source rail | partly | partly | partly | partly | partly | no |
| [F037-05](037-notebook-and-knowledge-workspace-product/F037-05-add-files-and-text-sources.md) | Add files and text sources | built | built | partly | built | n/a | no |
| [F037-06](037-notebook-and-knowledge-workspace-product/F037-06-website-video-audio-and-connected-documents.md) | Website, video, audio and connected documents | partly | partly | no | no | no | no |
| [F037-07](037-notebook-and-knowledge-workspace-product/F037-07-source-guide-and-refresh.md) | Source guide and refresh | no | no | partly | no | no | no |
| [F037-08](037-notebook-and-knowledge-workspace-product/F037-08-source-grounded-chat-and-citation-links.md) | Source-grounded chat and citation links | built | built | partly | partly | partly | partly |
| [F037-09](037-notebook-and-knowledge-workspace-product/F037-09-notebook-notes.md) | Notebook notes | partly | partly | no | no | no | no |
| [F037-10](037-notebook-and-knowledge-workspace-product/F037-10-studio-one-click-outputs.md) | Studio one-click outputs | partly | partly | partly | no | no | no |
| [F037-11](037-notebook-and-knowledge-workspace-product/F037-11-audio-video-quiz-flashcards-and-learning-overview.md) | Audio, video, quiz, flashcards and learning overview | partly | partly | partly | no | no | no |
| [F037-12](037-notebook-and-knowledge-workspace-product/F037-12-notebook-allowance-storage-and-export.md) | Notebook allowance, storage and export | partly | partly | no | no | no | no |

## 38. Learning and study products

[Area page](038-learning-and-study-products/README.md)

| ID | Feature | Web | Desktop | Mobile | CLI | VS Code | Chrome |
|---|---|---|---|---|---|---|---|
| [F038-01](038-learning-and-study-products/F038-01-start-a-study-session.md) | Start a study session | built | built | built | partly | partly | no |
| [F038-02](038-learning-and-study-products/F038-02-course-material-for-the-session.md) | Course material for the session | partly | partly | no | no | no | no |
| [F038-03](038-learning-and-study-products/F038-03-study-plan-and-diagnostic.md) | Study plan and diagnostic | partly | partly | no | no | no | no |
| [F038-04](038-learning-and-study-products/F038-04-guided-teaching-style.md) | Guided teaching style | partly | partly | partly | partly | partly | no |
| [F038-05](038-learning-and-study-products/F038-05-practice-questions-and-answer-feedback.md) | Practice questions and answer feedback | built | built | built | no | no | no |
| [F038-06](038-learning-and-study-products/F038-06-quiz-question-types-and-quiz-editing.md) | Quiz question types and quiz editing | partly | partly | partly | no | no | no |
| [F038-07](038-learning-and-study-products/F038-07-flashcards.md) | Flashcards | built | built | partly | no | no | no |
| [F038-08](038-learning-and-study-products/F038-08-progress-and-weak-topics.md) | Progress and weak topics | partly | partly | partly | no | no | no |
| [F038-09](038-learning-and-study-products/F038-09-spoken-explanation-and-language-exercises.md) | Spoken explanation and language exercises | partly | partly | partly | partly | no | no |
| [F038-10](038-learning-and-study-products/F038-10-narrated-and-illustrated-stories.md) | Narrated and illustrated stories | no | no | no | no | no | no |
| [F038-11](038-learning-and-study-products/F038-11-print-and-share-study-materials.md) | Print and share study materials | built | built | no | no | no | no |
| [F038-12](038-learning-and-study-products/F038-12-follow-up-questions-after-a-quiz.md) | Follow-up questions after a quiz | built | built | built | no | no | no |

## 39. Memory product

[Area page](039-memory-product/README.md)

| ID | Feature | Web | Desktop | Mobile | CLI | VS Code | Chrome |
|---|---|---|---|---|---|---|---|
| [F039-01](039-memory-product/F039-01-turn-memory-on-or-off.md) | Turn Memory on or off | partly | partly | partly | partly | partly | no |
| [F039-02](039-memory-product/F039-02-automatic-saving-after-chats.md) | Automatic saving after chats | built | built | built | built | built | built |
| [F039-03](039-memory-product/F039-03-add-a-memory-by-hand-or-by-asking.md) | Add a memory by hand or by asking | built | built | built | built | built | built |
| [F039-04](039-memory-product/F039-04-review-the-saved-memory-list.md) | Review the Saved Memory list | built | built | built | partly | built | partly |
| [F039-05](039-memory-product/F039-05-edit-delete-and-reset-memory.md) | Edit, delete and reset memory | built | built | built | partly | built | partly |
| [F039-06](039-memory-product/F039-06-pin-correct-stale-facts-and-settle-conflicts.md) | Pin, correct stale facts and settle conflicts | built | built | built | partly | no | no |
| [F039-07](039-memory-product/F039-07-summaries-of-what-the-assistant-knows.md) | Summaries of what the assistant knows | partly | partly | partly | no | no | no |
| [F039-08](039-memory-product/F039-08-project-scoped-and-agent-scoped-memory.md) | Project-scoped and agent-scoped memory | built | partly | partly | partly | no | no |
| [F039-09](039-memory-product/F039-09-work-and-organization-knowledge-kept-apart.md) | Work and organization knowledge kept apart | built | built | built | built | built | built |
| [F039-10](039-memory-product/F039-10-import-and-export-memories.md) | Import and export memories | built | built | built | built | no | no |
| [F039-11](039-memory-product/F039-11-capacity-display.md) | Capacity display | no | no | no | built | no | no |
| [F039-12](039-memory-product/F039-12-privacy-rules-temporary-chats-and-where-memory-app.md) | Privacy rules, temporary chats and where memory applies | built | built | partly | partly | partly | partly |

## 40. Instructions, preferences, and personal style

[Area page](040-instructions-preferences-and-personal-style/README.md)

| ID | Feature | Web | Desktop | Mobile | CLI | VS Code | Chrome |
|---|---|---|---|---|---|---|---|
| [F040-01](040-instructions-preferences-and-personal-style/F040-01-about-you-name-background-role.md) | About you (name, background, role) | built | built | built | built | built | no |
| [F040-02](040-instructions-preferences-and-personal-style/F040-02-response-style-presets-per-chat.md) | Response style presets (per chat) | built | built | partly | built | partly | no |
| [F040-03](040-instructions-preferences-and-personal-style/F040-03-fine-tune-replies-warmth-enthusiasm-formality-leng.md) | Fine-tune replies (warmth, enthusiasm, formality, length, headings, emoji, technical depth) | built | built | built | partly | partly | partly |
| [F040-04](040-instructions-preferences-and-personal-style/F040-04-language-preference.md) | Language preference | partly | partly | partly | partly | partly | no |
| [F040-05](040-instructions-preferences-and-personal-style/F040-05-standing-custom-instructions-and-project-instructi.md) | Standing custom instructions and project instructions | built | built | partly | partly | partly | no |
| [F040-06](040-instructions-preferences-and-personal-style/F040-06-agent-instructions-cli.md) | Agent instructions (CLI) | no | no | no | built | no | no |
| [F040-07](040-instructions-preferences-and-personal-style/F040-07-per-conversation-override.md) | Per-conversation override | built | built | built | built | no | no |
| [F040-08](040-instructions-preferences-and-personal-style/F040-08-learn-style-from-writing-samples.md) | Learn style from writing samples | partly | partly | no | no | no | no |
| [F040-09](040-instructions-preferences-and-personal-style/F040-09-custom-output-styles.md) | Custom output styles | built | built | no | built | partly | no |
| [F040-10](040-instructions-preferences-and-personal-style/F040-10-goals-and-interests.md) | Goals and interests | no | no | no | no | no | no |
| [F040-11](040-instructions-preferences-and-personal-style/F040-11-see-and-import-effective-instructions.md) | See and import effective instructions | no | no | no | built | partly | no |

## 41. Temporary and private experiences

[Area page](041-temporary-and-private-experiences/README.md)

| ID | Feature | Web | Desktop | Mobile | CLI | VS Code | Chrome |
|---|---|---|---|---|---|---|---|
| [F041-01](041-temporary-and-private-experiences/F041-01-start-a-temporary-chat.md) | Start a temporary chat | built | built | built | no | no | built |
| [F041-02](041-temporary-and-private-experiences/F041-02-temporary-mode-indicator-and-explainer.md) | Temporary-mode indicator and explainer | built | built | built | no | no | partly |
| [F041-03](041-temporary-and-private-experiences/F041-03-memory-and-custom-instruction-choices-in-temporary.md) | Memory and custom-instruction choices in temporary chat | built | built | built | no | no | partly |
| [F041-04](041-temporary-and-private-experiences/F041-04-plugins-and-connectors-in-temporary-chat.md) | Plugins and connectors in temporary chat | built | built | no | no | no | partly |
| [F041-05](041-temporary-and-private-experiences/F041-05-files-and-generated-images-in-temporary-chats.md) | Files and generated images in temporary chats | built | built | partly | no | no | partly |
| [F041-06](041-temporary-and-private-experiences/F041-06-save-a-temporary-chat-to-history.md) | Save a temporary chat to history | built | built | partly | no | no | no |
| [F041-07](041-temporary-and-private-experiences/F041-07-private-search-and-private-browsing-not-built.md) | Private search and private browsing (not built) | no | no | no | no | no | no |
| [F041-08](041-temporary-and-private-experiences/F041-08-local-only-conversations-and-files.md) | Local-only conversations and files | no | no | built | built | partly | partly |
| [F041-09](041-temporary-and-private-experiences/F041-09-local-only-memory.md) | Local-only memory | no | no | built | built | no | no |
| [F041-10](041-temporary-and-private-experiences/F041-10-clear-all-data-on-this-device.md) | Clear all data on this device | no | no | built | no | no | no |
| [F041-11](041-temporary-and-private-experiences/F041-11-privacy-controls-and-where-data-is-processed.md) | Privacy controls and where data is processed | built | built | built | built | built | built |

## 42. Proactive assistance, briefings, and reflection

[Area page](042-proactive-assistance-briefings-and-reflection/README.md)

| ID | Feature | Web | Desktop | Mobile | CLI | VS Code | Chrome |
|---|---|---|---|---|---|---|---|
| [F042-01](042-proactive-assistance-briefings-and-reflection/F042-01-set-up-a-daily-briefing.md) | Set up a daily briefing | built | built | built | built | n/a | built |
| [F042-02](042-proactive-assistance-briefings-and-reflection/F042-02-choose-briefing-topics-and-sources.md) | Choose briefing topics and sources | partly | partly | no | no | no | no |
| [F042-03](042-proactive-assistance-briefings-and-reflection/F042-03-briefing-home-and-content.md) | Briefing home and content | no | no | no | no | no | no |
| [F042-04](042-proactive-assistance-briefings-and-reflection/F042-04-ask-listen-to-and-rate-a-briefing.md) | Ask, listen to and rate a briefing | no | no | no | no | no | no |
| [F042-05](042-proactive-assistance-briefings-and-reflection/F042-05-pause-and-resume-schedules.md) | Pause and resume schedules | built | built | built | built | built | built |
| [F042-06](042-proactive-assistance-briefings-and-reflection/F042-06-quiet-hours.md) | Quiet hours | built | built | built | no | no | no |
| [F042-07](042-proactive-assistance-briefings-and-reflection/F042-07-work-completion-notices.md) | Work-completion notices | built | built | built | built | no | built |
| [F042-08](042-proactive-assistance-briefings-and-reflection/F042-08-important-change-alerts.md) | Important-change alerts | no | no | no | no | no | no |
| [F042-09](042-proactive-assistance-briefings-and-reflection/F042-09-reflection-and-annual-recap.md) | Reflection and annual recap | built | built | built | no | no | no |
| [F042-10](042-proactive-assistance-briefings-and-reflection/F042-10-break-reminders-and-time-and-focus-settings.md) | Break reminders and Time and focus settings | built | built | built | no | no | no |
| [F042-11](042-proactive-assistance-briefings-and-reflection/F042-11-briefing-history.md) | Briefing history | built | built | built | n/a | n/a | built |

## 43. Image and visual understanding

[Area page](043-image-and-visual-understanding/README.md)

| ID | Feature | Web | Desktop | Mobile | CLI | VS Code | Chrome |
|---|---|---|---|---|---|---|---|
| [F043-01](043-image-and-visual-understanding/F043-01-ask-a-question-about-one-or-more-attached-images.md) | Ask a question about one or more attached images | partly | partly | partly | built | built | built |
| [F043-02](043-image-and-visual-understanding/F043-02-read-documents-charts-diagrams-and-handwriting-in.md) | Read documents, charts, diagrams and handwriting in an image | partly | partly | partly | built | built | built |
| [F043-03](043-image-and-visual-understanding/F043-03-read-the-scene-troubleshoot-from-a-photo-and-count.md) | Read the scene, troubleshoot from a photo and count objects | partly | partly | partly | built | built | built |
| [F043-04](043-image-and-visual-understanding/F043-04-copy-text-out-of-an-image-ocr-on-mobile.md) | Copy text out of an image (OCR, on mobile) | no | no | built | no | no | no |
| [F043-05](043-image-and-visual-understanding/F043-05-turn-an-image-into-structured-data-api.md) | Turn an image into structured data (API) | n/a | n/a | n/a | n/a | n/a | n/a |
| [F043-06](043-image-and-visual-understanding/F043-06-use-an-existing-image-as-the-reference-for-a-new-t.md) | Use an existing image as the reference for a new task | built | built | built | no | n/a | no |
| [F043-07](043-image-and-visual-understanding/F043-07-choose-how-much-detail-the-model-sees.md) | Choose how much detail the model sees | no | no | no | built | n/a | no |
| [F043-08](043-image-and-visual-understanding/F043-08-image-region-crop-and-annotated-answers-not-built.md) | Image region, crop and annotated answers (not built) | no | no | no | n/a | no | no |
| [F043-09](043-image-and-visual-understanding/F043-09-quality-warnings-and-uncertainty-flags-not-built.md) | Quality warnings and uncertainty flags (not built) | no | no | no | no | no | no |

## 44. Image-generation studio

[Area page](044-image-generation-studio/README.md)

| ID | Feature | Web | Desktop | Mobile | CLI | VS Code | Chrome |
|---|---|---|---|---|---|---|---|
| [F044-01](044-image-generation-studio/F044-01-make-an-image-from-a-prompt.md) | Make an image from a prompt | built | built | built | built | n/a | no |
| [F044-02](044-image-generation-studio/F044-02-image-settings-style-shape-and-count.md) | Image settings: style, shape and count | built | built | partly | partly | n/a | no |
| [F044-03](044-image-generation-studio/F044-03-reference-images-and-edits.md) | Reference images and edits | built | built | built | no | n/a | no |
| [F044-04](044-image-generation-studio/F044-04-prompt-help.md) | Prompt help | no | no | no | no | n/a | no |
| [F044-05](044-image-generation-studio/F044-05-repeatable-results-seed-and-negative-prompt.md) | Repeatable results: seed and negative prompt | no | no | no | no | n/a | no |
| [F044-06](044-image-generation-studio/F044-06-cost-and-allowance.md) | Cost and allowance | n/a | n/a | n/a | n/a | n/a | n/a |
| [F044-07](044-image-generation-studio/F044-07-progress-cancel-and-retry.md) | Progress, cancel and retry | partly | partly | partly | partly | n/a | no |
| [F044-08](044-image-generation-studio/F044-08-variations-remix-and-reuse.md) | Variations, remix and reuse | partly | partly | partly | partly | n/a | no |
| [F044-09](044-image-generation-studio/F044-09-library-grid-and-save.md) | Library: grid and save | partly | partly | partly | partly | n/a | no |
| [F044-10](044-image-generation-studio/F044-10-viewer-and-details.md) | Viewer and details | built | built | built | built | n/a | no |
| [F044-11](044-image-generation-studio/F044-11-save-download-copy-and-share.md) | Save, download, copy and share | built | built | built | partly | n/a | no |
| [F044-12](044-image-generation-studio/F044-12-safety-reporting-and-ai-labels.md) | Safety, reporting and AI labels | built | built | built | partly | n/a | no |

## 45. Image editor

[Area page](045-image-editor/README.md)

| ID | Feature | Web | Desktop | Mobile | CLI | VS Code | Chrome |
|---|---|---|---|---|---|---|---|
| [F045-01](045-image-editor/F045-01-attach-a-photo-and-describe-a-change.md) | Attach a photo and describe a change | built | built | built | no | n/a | no |
| [F045-02](045-image-editor/F045-02-remix-an-earlier-image.md) | Remix an earlier image | built | built | built | no | n/a | no |
| [F045-03](045-image-editor/F045-03-paint-the-area-to-change-mask-and-selection.md) | Paint the area to change (mask and selection) | partly | partly | partly | n/a | n/a | no |
| [F045-04](045-image-editor/F045-04-click-a-spot-to-comment.md) | Click a spot to comment | no | no | no | n/a | n/a | no |
| [F045-05](045-image-editor/F045-05-transparent-background.md) | Transparent background | built | built | built | built | n/a | no |
| [F045-06](045-image-editor/F045-06-extend-and-reframe.md) | Extend and reframe | built | built | partly | no | n/a | no |
| [F045-07](045-image-editor/F045-07-reference-images.md) | Reference images | partly | partly | partly | no | n/a | no |
| [F045-08](045-image-editor/F045-08-keep-the-original-and-see-earlier-versions.md) | Keep the original and see earlier versions | partly | partly | partly | no | n/a | no |
| [F045-09](045-image-editor/F045-09-crop-resize-and-export-format.md) | Crop, resize and export format | no | no | no | no | n/a | no |
| [F045-10](045-image-editor/F045-10-brand-avatar-and-sticker-features.md) | Brand, avatar and sticker features | no | no | no | no | n/a | no |
| [F045-11](045-image-editor/F045-11-operations-no-app-offers.md) | Operations no app offers | n/a | n/a | n/a | n/a | n/a | n/a |

## 46. Video-generation studio

[Area page](046-video-generation-studio/README.md)

| ID | Feature | Web | Desktop | Mobile | CLI | VS Code | Chrome |
|---|---|---|---|---|---|---|---|
| [F046-01](046-video-generation-studio/F046-01-write-a-prompt-and-pick-the-clip-options.md) | Write a prompt and pick the clip options | built | built | built | n/a | n/a | partly |
| [F046-02](046-video-generation-studio/F046-02-cost-estimate.md) | Cost estimate | built | built | built | n/a | n/a | no |
| [F046-03](046-video-generation-studio/F046-03-progress-and-stop.md) | Progress and stop | built | built | built | n/a | n/a | partly |
| [F046-04](046-video-generation-studio/F046-04-try-again-after-a-failure.md) | Try again after a failure | built | built | built | n/a | n/a | built |
| [F046-05](046-video-generation-studio/F046-05-clip-library-playback-download-and-share.md) | Clip library, playback, download and share | partly | partly | built | n/a | n/a | partly |
| [F046-06](046-video-generation-studio/F046-06-start-from-an-image-or-video.md) | Start from an image or video | partly | partly | no | n/a | n/a | no |
| [F046-07](046-video-generation-studio/F046-07-reference-audio-and-frame-rate.md) | Reference audio and frame rate | no | no | no | n/a | n/a | no |
| [F046-08](046-video-generation-studio/F046-08-style-presets-and-templates.md) | Style presets and templates | no | no | no | n/a | n/a | no |
| [F046-09](046-video-generation-studio/F046-09-saved-characters-and-references.md) | Saved characters and references | partly | no | no | n/a | n/a | no |
| [F046-10](046-video-generation-studio/F046-10-storyboard-and-shots.md) | Storyboard and shots | no | no | no | n/a | n/a | no |
| [F046-11](046-video-generation-studio/F046-11-remix-extend-and-regenerate-a-segment.md) | Remix, extend and regenerate a segment | no | no | no | n/a | n/a | no |
| [F046-12](046-video-generation-studio/F046-12-items-that-do-not-apply.md) | Items that do not apply | n/a | n/a | n/a | n/a | n/a | n/a |

## 47. Video editing and media continuity

[Area page](047-video-editing-and-media-continuity/README.md)

| ID | Feature | Web | Desktop | Mobile | CLI | VS Code | Chrome |
|---|---|---|---|---|---|---|---|
| [F047-01](047-video-editing-and-media-continuity/F047-01-trim-a-clip.md) | Trim a clip | no | no | no | n/a | n/a | no |
| [F047-02](047-video-editing-and-media-continuity/F047-02-join-clips-and-extend-a-scene.md) | Join clips and extend a scene | no | no | no | n/a | n/a | no |
| [F047-03](047-video-editing-and-media-continuity/F047-03-change-a-clip-with-a-request.md) | Change a clip with a request | no | no | no | n/a | n/a | no |
| [F047-04](047-video-editing-and-media-continuity/F047-04-keep-characters-and-frames-consistent.md) | Keep characters and frames consistent | partly | partly | no | n/a | n/a | no |
| [F047-05](047-video-editing-and-media-continuity/F047-05-sound-and-dialogue.md) | Sound and dialogue | partly | no | no | n/a | n/a | no |
| [F047-06](047-video-editing-and-media-continuity/F047-06-captions.md) | Captions | no | no | no | n/a | n/a | no |
| [F047-07](047-video-editing-and-media-continuity/F047-07-thumbnail-and-cover-image.md) | Thumbnail and cover image | partly | no | partly | n/a | n/a | no |
| [F047-08](047-video-editing-and-media-continuity/F047-08-compare-and-history.md) | Compare and history | no | no | no | n/a | n/a | no |
| [F047-09](047-video-editing-and-media-continuity/F047-09-export-options.md) | Export options | no | no | no | n/a | n/a | no |
| [F047-10](047-video-editing-and-media-continuity/F047-10-likeness-avatar-or-cameo.md) | Likeness: avatar or cameo | no | no | no | n/a | n/a | no |
| [F047-11](047-video-editing-and-media-continuity/F047-11-collection-privacy-and-remix.md) | Collection privacy and remix | no | no | no | n/a | n/a | no |

## 48. Voice conversation interface

[Area page](048-voice-conversation-interface/README.md)

| ID | Feature | Web | Desktop | Mobile | CLI | VS Code | Chrome |
|---|---|---|---|---|---|---|---|
| [F048-01](048-voice-conversation-interface/F048-01-start-or-resume-a-voice-conversation.md) | Start or resume a voice conversation | built | built | built | built | no | no |
| [F048-02](048-voice-conversation-interface/F048-02-transcript-captions-and-full-screen-layout.md) | Transcript, captions and full-screen layout | built | built | built | built | n/a | n/a |
| [F048-03](048-voice-conversation-interface/F048-03-listening-speaking-and-working-indicators.md) | Listening, speaking and working indicators | built | built | built | built | n/a | n/a |
| [F048-04](048-voice-conversation-interface/F048-04-microphone-and-call-controls.md) | Microphone and call controls | built | built | built | partly | n/a | n/a |
| [F048-05](048-voice-conversation-interface/F048-05-push-to-talk-and-interrupting-the-reply.md) | Push-to-talk and interrupting the reply | partly | partly | partly | built | n/a | n/a |
| [F048-06](048-voice-conversation-interface/F048-06-voice-language-and-voice-preview.md) | Voice, language and voice preview | partly | partly | partly | built | n/a | n/a |
| [F048-07](048-voice-conversation-interface/F048-07-audio-devices-microphone-and-speaker.md) | Audio devices (microphone and speaker) | partly | partly | n/a | no | n/a | n/a |
| [F048-08](048-voice-conversation-interface/F048-08-typing-alongside-voice.md) | Typing alongside voice | built | built | built | built | n/a | n/a |
| [F048-09](048-voice-conversation-interface/F048-09-tool-activity-approvals-and-documents-during-voice.md) | Tool activity, approvals and documents during voice | built | built | partly | built | n/a | n/a |
| [F048-10](048-voice-conversation-interface/F048-10-reconnection-and-usage-limit.md) | Reconnection and usage limit | built | built | built | n/a | n/a | n/a |
| [F048-11](048-voice-conversation-interface/F048-11-camera-screen-images-picture-in-picture-and-backgr.md) | Camera, screen, images, picture-in-picture and background | no | no | no | n/a | n/a | n/a |
| [F048-12](048-voice-conversation-interface/F048-12-remote-coding-session-voice-control.md) | Remote coding session voice control | built | built | no | n/a | n/a | n/a |

## 49. Dictation, transcription, and recording

[Area page](049-dictation-transcription-and-recording/README.md)

| ID | Feature | Web | Desktop | Mobile | CLI | VS Code | Chrome |
|---|---|---|---|---|---|---|---|
| [F049-01](049-dictation-transcription-and-recording/F049-01-dictate-into-the-message-box.md) | Dictate into the message box | partly | partly | partly | built | partly | partly |
| [F049-02](049-dictation-transcription-and-recording/F049-02-choose-the-dictation-language.md) | Choose the dictation language | built | built | built | built | built | built |
| [F049-03](049-dictation-transcription-and-recording/F049-03-stop-discard-and-retry-a-recording.md) | Stop, discard and retry a recording | partly | partly | partly | partly | partly | partly |
| [F049-04](049-dictation-transcription-and-recording/F049-04-batch-and-file-transcription.md) | Batch and file transcription | partly | partly | built | partly | partly | no |
| [F049-05](049-dictation-transcription-and-recording/F049-05-live-voice-with-streaming-text.md) | Live voice with streaming text | built | built | built | no | no | no |
| [F049-06](049-dictation-transcription-and-recording/F049-06-transcript-timestamps-speakers-search-and-seek.md) | Transcript timestamps, speakers, search and seek | no | no | no | no | no | no |
| [F049-07](049-dictation-transcription-and-recording/F049-07-meeting-recording-notes-and-follow-ups.md) | Meeting recording, notes and follow-ups | no | no | no | no | no | no |
| [F049-08](049-dictation-transcription-and-recording/F049-08-transcript-export-audio-download-and-recording-ret.md) | Transcript export, audio download and recording retention | partly | partly | partly | partly | partly | no |
| [F049-09](049-dictation-transcription-and-recording/F049-09-recording-notice-and-consent.md) | Recording notice and consent | no | partly | built | built | partly | built |
| [F049-10](049-dictation-transcription-and-recording/F049-10-desktop-dictation-into-other-apps.md) | Desktop dictation into other apps | n/a | built | no | n/a | n/a | no |
| [F049-11](049-dictation-transcription-and-recording/F049-11-spoken-rewrite-of-selected-text.md) | Spoken rewrite of selected text | no | built | no | no | no | no |

## 50. Audio overviews, speech generation, and music

[Area page](050-audio-overviews-speech-generation-and-music/README.md)

| ID | Feature | Web | Desktop | Mobile | CLI | VS Code | Chrome |
|---|---|---|---|---|---|---|---|
| [F050-01](050-audio-overviews-speech-generation-and-music/F050-01-read-aloud-a-reply.md) | Read aloud a reply | built | built | built | no | no | built |
| [F050-02](050-audio-overviews-speech-generation-and-music/F050-02-voice-language-and-speed-for-playback.md) | Voice, language and speed for playback | built | built | built | no | no | built |
| [F050-03](050-audio-overviews-speech-generation-and-music/F050-03-download-generated-speech.md) | Download generated speech | n/a | n/a | n/a | n/a | n/a | n/a |
| [F050-04](050-audio-overviews-speech-generation-and-music/F050-04-audio-overview-from-sources.md) | Audio overview from sources | no | no | no | no | no | no |
| [F050-05](050-audio-overviews-speech-generation-and-music/F050-05-overview-transcript-and-source-links.md) | Overview transcript and source links | no | no | no | no | no | no |
| [F050-06](050-audio-overviews-speech-generation-and-music/F050-06-interrupt-an-overview.md) | Interrupt an overview | no | no | no | no | no | no |
| [F050-07](050-audio-overviews-speech-generation-and-music/F050-07-music-generation-and-style.md) | Music generation and style | no | no | no | no | no | no |
| [F050-08](050-audio-overviews-speech-generation-and-music/F050-08-lyrics-song-structure-and-length.md) | Lyrics, song structure and length | no | no | no | no | no | no |
| [F050-09](050-audio-overviews-speech-generation-and-music/F050-09-music-templates-and-remix.md) | Music templates and remix | no | no | no | no | no | no |
| [F050-10](050-audio-overviews-speech-generation-and-music/F050-10-track-output-cover-art-metadata-playback-sharing.md) | Track output: cover art, metadata, playback, sharing | no | no | no | no | no | no |
| [F050-11](050-audio-overviews-speech-generation-and-music/F050-11-music-service-playback.md) | Music-service playback | no | no | no | no | no | no |
| [F050-12](050-audio-overviews-speech-generation-and-music/F050-12-custom-voices-and-voice-consent.md) | Custom voices and voice consent | no | no | no | no | no | no |

## 51. Voice-agent builder and telephony extensions

[Area page](051-voice-agent-builder-and-telephony-extensions/README.md)

| ID | Feature | Web | Desktop | Mobile | CLI | VS Code | Chrome |
|---|---|---|---|---|---|---|---|
| [F051-01](051-voice-agent-builder-and-telephony-extensions/F051-01-create-and-configure-a-voice-agent.md) | Create and configure a voice agent | no | no | no | n/a | n/a | n/a |
| [F051-02](051-voice-agent-builder-and-telephony-extensions/F051-02-knowledge-sources-and-tools-for-a-voice-agent.md) | Knowledge sources and tools for a voice agent | no | no | no | n/a | n/a | n/a |
| [F051-03](051-voice-agent-builder-and-telephony-extensions/F051-03-guardrails-business-hours-and-fallback.md) | Guardrails, business hours and fallback | no | no | no | n/a | n/a | n/a |
| [F051-04](051-voice-agent-builder-and-telephony-extensions/F051-04-transfer-a-live-call-to-a-human.md) | Transfer a live call to a human | no | no | no | n/a | n/a | n/a |
| [F051-05](051-voice-agent-builder-and-telephony-extensions/F051-05-test-a-draft-voice-agent.md) | Test a draft voice agent | no | no | no | n/a | n/a | n/a |
| [F051-06](051-voice-agent-builder-and-telephony-extensions/F051-06-embed-a-voice-agent-on-a-website.md) | Embed a voice agent on a website | no | no | no | n/a | n/a | n/a |
| [F051-07](051-voice-agent-builder-and-telephony-extensions/F051-07-phone-numbers-and-call-routing.md) | Phone numbers and call routing | no | no | no | n/a | n/a | n/a |
| [F051-08](051-voice-agent-builder-and-telephony-extensions/F051-08-outbound-calls.md) | Outbound calls | no | no | no | n/a | n/a | n/a |
| [F051-09](051-voice-agent-builder-and-telephony-extensions/F051-09-call-records-transcripts-recordings-and-outcomes.md) | Call records: transcripts, recordings and outcomes | no | no | no | n/a | n/a | n/a |
| [F051-10](051-voice-agent-builder-and-telephony-extensions/F051-10-latency-failure-and-usage-dashboards.md) | Latency, failure and usage dashboards | no | no | no | n/a | n/a | n/a |
| [F051-11](051-voice-agent-builder-and-telephony-extensions/F051-11-versions-publish-and-rollback.md) | Versions, publish and rollback | no | no | no | n/a | n/a | n/a |

## 52. Custom-assistant builder

[Area page](052-custom-assistant-builder/README.md)

| ID | Feature | Web | Desktop | Mobile | CLI | VS Code | Chrome |
|---|---|---|---|---|---|---|---|
| [F052-01](052-custom-assistant-builder/F052-01-assistant-list-and-manage.md) | Assistant list and manage | built | partly | built | built | no | no |
| [F052-02](052-custom-assistant-builder/F052-02-create-and-edit-an-assistant.md) | Create and edit an assistant | built | built | built | built | no | no |
| [F052-03](052-custom-assistant-builder/F052-03-guided-builder-live-preview-and-tool-testing.md) | Guided builder, live preview and tool testing | no | no | no | partly | no | no |
| [F052-04](052-custom-assistant-builder/F052-04-identity-name-icon-colour-and-descriptions.md) | Identity: name, icon, colour and descriptions | partly | partly | partly | partly | no | no |
| [F052-05](052-custom-assistant-builder/F052-05-instructions-starters-and-examples.md) | Instructions, starters and examples | partly | partly | partly | partly | no | no |
| [F052-06](052-custom-assistant-builder/F052-06-knowledge-reference-files-and-connected-sources.md) | Knowledge: reference files and connected sources | partly | no | partly | no | no | no |
| [F052-07](052-custom-assistant-builder/F052-07-model-and-tool-switches.md) | Model and tool switches | built | built | built | partly | no | no |
| [F052-08](052-custom-assistant-builder/F052-08-custom-actions-from-an-api-schema.md) | Custom actions from an API schema | no | no | no | no | no | no |
| [F052-09](052-custom-assistant-builder/F052-09-drafts-publishing-and-versions.md) | Drafts, publishing and versions | built | no | built | no | no | no |
| [F052-10](052-custom-assistant-builder/F052-10-who-can-use-it-sharing.md) | Who can use it (sharing) | partly | no | partly | partly | no | no |
| [F052-11](052-custom-assistant-builder/F052-11-creator-identity-and-usage.md) | Creator identity and usage | partly | no | partly | no | no | no |
| [F052-12](052-custom-assistant-builder/F052-12-copy-move-and-retire.md) | Copy, move and retire | partly | partly | partly | partly | no | no |

## 53. Skill creation and management

[Area page](053-skill-creation-and-management/README.md)

| ID | Feature | Web | Desktop | Mobile | CLI | VS Code | Chrome |
|---|---|---|---|---|---|---|---|
| [F053-01](053-skill-creation-and-management/F053-01-skill-directory-and-installed-list.md) | Skill directory and installed list | built | built | built | partly | partly | partly |
| [F053-02](053-skill-creation-and-management/F053-02-skill-detail-page-and-requirements.md) | Skill detail page and requirements | built | built | partly | partly | partly | no |
| [F053-03](053-skill-creation-and-management/F053-03-using-a-skill-in-chat-manual-and-automatic.md) | Using a skill in chat (manual and automatic) | built | built | built | built | partly | partly |
| [F053-04](053-skill-creation-and-management/F053-04-install-turn-on-and-off.md) | Install, turn on and off | built | built | built | built | built | no |
| [F053-05](053-skill-creation-and-management/F053-05-personal-skills-create-edit-delete.md) | Personal skills (create, edit, delete) | built | built | partly | built | partly | no |
| [F053-06](053-skill-creation-and-management/F053-06-upload-import-and-export.md) | Upload, import and export | built | built | partly | partly | partly | no |
| [F053-07](053-skill-creation-and-management/F053-07-bundled-files-and-scripts.md) | Bundled files and scripts | built | built | partly | built | built | no |
| [F053-08](053-skill-creation-and-management/F053-08-project-and-organisation-scope.md) | Project and organisation scope | partly | partly | no | partly | partly | no |
| [F053-09](053-skill-creation-and-management/F053-09-input-and-output-declarations-and-surfaces.md) | Input and output declarations and surfaces | no | no | no | no | no | no |
| [F053-10](053-skill-creation-and-management/F053-10-skill-composition-and-versions.md) | Skill composition and versions | partly | partly | partly | no | no | no |
| [F053-11](053-skill-creation-and-management/F053-11-recorded-skills-demonstration-and-voice-teaching.md) | Recorded skills (demonstration and voice teaching) | partly | partly | no | partly | no | no |
| [F053-12](053-skill-creation-and-management/F053-12-testing-results-and-measurement.md) | Testing, results and measurement | no | no | no | no | no | no |

## 54. Plugin marketplace and customization

[Area page](054-plugin-marketplace-and-customization/README.md)

| ID | Feature | Web | Desktop | Mobile | CLI | VS Code | Chrome |
|---|---|---|---|---|---|---|---|
| [F054-01](054-plugin-marketplace-and-customization/F054-01-customize-area-and-tabs.md) | Customize area and tabs | built | built | partly | partly | built | no |
| [F054-02](054-plugin-marketplace-and-customization/F054-02-browse-and-search-the-marketplace.md) | Browse and search the marketplace | built | built | built | partly | partly | no |
| [F054-03](054-plugin-marketplace-and-customization/F054-03-add-a-git-repository-as-a-marketplace.md) | Add a git repository as a marketplace | built | built | partly | built | partly | no |
| [F054-04](054-plugin-marketplace-and-customization/F054-04-organization-private-marketplace-and-admin-assignm.md) | Organization private marketplace and admin assignment | partly | partly | partly | no | no | no |
| [F054-05](054-plugin-marketplace-and-customization/F054-05-featured-recommended-and-categories.md) | Featured, recommended and categories | partly | partly | partly | partly | no | no |
| [F054-06](054-plugin-marketplace-and-customization/F054-06-plugin-detail-what-it-includes-and-what-it-needs.md) | Plugin detail: what it includes and what it needs | built | built | partly | partly | partly | no |
| [F054-07](054-plugin-marketplace-and-customization/F054-07-safety-before-install-permissions-scan-compatibili.md) | Safety before install: permissions, scan, compatibility, dependencies | built | built | built | partly | partly | no |
| [F054-08](054-plugin-marketplace-and-customization/F054-08-install-configure-and-bundled-connections.md) | Install, configure and bundled connections | built | built | partly | partly | partly | no |
| [F054-09](054-plugin-marketplace-and-customization/F054-09-turn-off-update-pin-uninstall.md) | Turn off, update, pin, uninstall | built | built | partly | built | partly | no |
| [F054-10](054-plugin-marketplace-and-customization/F054-10-customize-a-plugin-copy-its-skills.md) | Customize a plugin (copy its skills) | built | built | no | no | no | no |
| [F054-11](054-plugin-marketplace-and-customization/F054-11-publish-review-and-moderate.md) | Publish, review and moderate | partly | partly | no | no | no | no |

## 55. Connector setup and account management

[Area page](055-connector-setup-and-account-management/README.md)

| ID | Feature | Web | Desktop | Mobile | CLI | VS Code | Chrome |
|---|---|---|---|---|---|---|---|
| [F055-01](055-connector-setup-and-account-management/F055-01-browse-the-connector-catalogue.md) | Browse the connector catalogue | built | built | built | no | n/a | n/a |
| [F055-02](055-connector-setup-and-account-management/F055-02-connector-detail-page.md) | Connector detail page | built | built | partly | partly | partly | n/a |
| [F055-03](055-connector-setup-and-account-management/F055-03-connect-with-sign-in-or-api-key.md) | Connect with sign-in or API key | built | built | built | built | n/a | n/a |
| [F055-04](055-connector-setup-and-account-management/F055-04-organization-shared-connectors.md) | Organization-shared connectors | built | built | n/a | n/a | n/a | n/a |
| [F055-05](055-connector-setup-and-account-management/F055-05-account-name-identity-and-granted-permissions.md) | Account name, identity and granted permissions | built | built | partly | no | partly | n/a |
| [F055-06](055-connector-setup-and-account-management/F055-06-connection-health-test-and-reconnect.md) | Connection health, test and reconnect | partly | partly | partly | built | partly | n/a |
| [F055-07](055-connector-setup-and-account-management/F055-07-disconnect-and-revoke.md) | Disconnect and revoke | built | built | built | built | n/a | n/a |
| [F055-08](055-connector-setup-and-account-management/F055-08-tool-permissions-and-write-approval.md) | Tool permissions and write approval | built | built | built | partly | n/a | n/a |
| [F055-09](055-connector-setup-and-account-management/F055-09-folder-or-repository-limits.md) | Folder or repository limits | built | built | no | no | n/a | n/a |
| [F055-10](055-connector-setup-and-account-management/F055-10-missing-permission-request-and-source-attribution.md) | Missing-permission request and source attribution | built | built | n/a | built | n/a | built |
| [F055-11](055-connector-setup-and-account-management/F055-11-private-network-connectors.md) | Private-network connectors | no | no | no | built | n/a | no |
| [F055-12](055-connector-setup-and-account-management/F055-12-not-built-or-not-applicable.md) | Not built or not applicable | no | no | no | no | no | no |

## 56. Concrete integration families

[Area page](056-concrete-integration-families/README.md)

| ID | Feature | Web | Desktop | Mobile | CLI | VS Code | Chrome |
|---|---|---|---|---|---|---|---|
| [F056-01](056-concrete-integration-families/F056-01-email-search-read-draft-attach-send.md) | Email (search, read, draft, attach, send) | partly | partly | partly | partly | partly | partly |
| [F056-02](056-concrete-integration-families/F056-02-calendar-search-free-busy-create-edit-invitations.md) | Calendar (search, free/busy, create, edit, invitations) | partly | partly | partly | partly | partly | partly |
| [F056-03](056-concrete-integration-families/F056-03-contacts-lookup.md) | Contacts lookup | partly | partly | built | no | no | partly |
| [F056-04](056-concrete-integration-families/F056-04-cloud-files-search-download-create-edit-folders-an.md) | Cloud files (search, download, create, edit, folders and sharing) | partly | partly | partly | partly | built | partly |
| [F056-05](056-concrete-integration-families/F056-05-documents-spreadsheets-presentations-and-design-fi.md) | Documents, spreadsheets, presentations and design files | built | built | built | partly | partly | built |
| [F056-06](056-concrete-integration-families/F056-06-team-chat-and-knowledge-bases.md) | Team chat and knowledge bases | partly | partly | partly | partly | partly | partly |
| [F056-07](056-concrete-integration-families/F056-07-tickets-issues-boards-and-crm-records.md) | Tickets, issues, boards and CRM records | built | built | built | no | no | built |
| [F056-08](056-concrete-integration-families/F056-08-code-pull-requests-ci-and-deployments.md) | Code, pull requests, CI and deployments | partly | partly | partly | built | partly | partly |
| [F056-09](056-concrete-integration-families/F056-09-databases-warehouses-and-dashboards.md) | Databases, warehouses and dashboards | partly | partly | partly | no | no | partly |
| [F056-10](056-concrete-integration-families/F056-10-personal-data-bank-health-and-device-notes.md) | Personal data: bank, health and device notes | partly | partly | partly | no | no | partly |
| [F056-11](056-concrete-integration-families/F056-11-consumer-services-not-built-yet.md) | Consumer services not built yet | partly | partly | partly | no | no | partly |

## 57. Tool catalog and invocation experience

[Area page](057-tool-catalog-and-invocation-experience/README.md)

| ID | Feature | Web | Desktop | Mobile | CLI | VS Code | Chrome |
|---|---|---|---|---|---|---|---|
| [F057-01](057-tool-catalog-and-invocation-experience/F057-01-web-search-and-page-reading.md) | Web search and page reading | partly | partly | partly | built | built | partly |
| [F057-02](057-tool-catalog-and-invocation-experience/F057-02-your-files-find-read-write-and-edit.md) | Your files: find, read, write and edit | partly | built | partly | built | built | partly |
| [F057-03](057-tool-catalog-and-invocation-experience/F057-03-running-code-and-shell-commands.md) | Running code and shell commands | partly | built | partly | built | built | partly |
| [F057-04](057-tool-catalog-and-invocation-experience/F057-04-browser-and-computer-control.md) | Browser and computer control | no | built | no | partly | partly | built |
| [F057-05](057-tool-catalog-and-invocation-experience/F057-05-office-documents-and-spreadsheets.md) | Office documents and spreadsheets | built | built | built | no | no | built |
| [F057-06](057-tool-catalog-and-invocation-experience/F057-06-images-and-video.md) | Images and video | built | built | built | partly | no | no |
| [F057-07](057-tool-catalog-and-invocation-experience/F057-07-speech-in-and-out.md) | Speech in and out | n/a | n/a | n/a | n/a | n/a | n/a |
| [F057-08](057-tool-catalog-and-invocation-experience/F057-08-memory-and-scheduled-tasks.md) | Memory and scheduled tasks | built | built | built | built | built | built |
| [F057-09](057-tool-catalog-and-invocation-experience/F057-09-connected-services-calendar-and-messages.md) | Connected services: calendar and messages | partly | partly | partly | built | built | partly |
| [F057-10](057-tool-catalog-and-invocation-experience/F057-10-agents-questions-and-approvals.md) | Agents, questions and approvals | built | built | built | partly | built | built |
| [F057-11](057-tool-catalog-and-invocation-experience/F057-11-finding-tools.md) | Finding tools | built | built | built | built | built | built |
| [F057-12](057-tool-catalog-and-invocation-experience/F057-12-tool-call-records-cards-details-errors-and-receipt.md) | Tool call records: cards, details, errors and receipts | built | built | built | built | built | built |

## 58. MCP and interactive extension products

[Area page](058-mcp-and-interactive-extension-products/README.md)

| ID | Feature | Web | Desktop | Mobile | CLI | VS Code | Chrome |
|---|---|---|---|---|---|---|---|
| [F058-01](058-mcp-and-interactive-extension-products/F058-01-see-your-servers-and-their-tools.md) | See your servers and their tools | built | built | partly | partly | partly | n/a |
| [F058-02](058-mcp-and-interactive-extension-products/F058-02-add-a-server-remote-or-local.md) | Add a server (remote or local) | partly | partly | partly | built | partly | no |
| [F058-03](058-mcp-and-interactive-extension-products/F058-03-configure-a-server.md) | Configure a server | partly | partly | partly | built | partly | n/a |
| [F058-04](058-mcp-and-interactive-extension-products/F058-04-test-a-connection-and-read-health-and-logs.md) | Test a connection and read health and logs | built | built | built | built | built | n/a |
| [F058-05](058-mcp-and-interactive-extension-products/F058-05-turn-a-server-on-or-off.md) | Turn a server on or off | built | built | no | built | built | n/a |
| [F058-06](058-mcp-and-interactive-extension-products/F058-06-resources-and-prompts.md) | Resources and prompts | built | built | no | partly | partly | n/a |
| [F058-07](058-mcp-and-interactive-extension-products/F058-07-organization-approved-server-catalog.md) | Organization-approved server catalog | built | built | n/a | n/a | n/a | n/a |
| [F058-08](058-mcp-and-interactive-extension-products/F058-08-interactive-mcp-app-panels-in-chat.md) | Interactive MCP App panels in chat | built | built | no | n/a | no | no |
| [F058-09](058-mcp-and-interactive-extension-products/F058-09-site-provided-tools-in-the-browser-extension.md) | Site-provided tools in the browser extension | n/a | n/a | n/a | no | n/a | built |
| [F058-10](058-mcp-and-interactive-extension-products/F058-10-developer-debugging-console.md) | Developer debugging console | no | no | no | n/a | no | no |

## 59. Approvals and human-in-the-loop UI

[Area page](059-approvals-and-human-in-the-loop-ui/README.md)

| ID | Feature | Web | Desktop | Mobile | CLI | VS Code | Chrome |
|---|---|---|---|---|---|---|---|
| [F059-01](059-approvals-and-human-in-the-loop-ui/F059-01-approve-or-deny-one-action.md) | Approve or deny one action | built | built | built | built | built | built |
| [F059-02](059-approvals-and-human-in-the-loop-ui/F059-02-approve-several-calls-at-once.md) | Approve several calls at once | built | built | built | built | built | partly |
| [F059-03](059-approvals-and-human-in-the-loop-ui/F059-03-remember-a-decision-review-saved-rules-and-see-his.md) | Remember a decision, review saved rules, and see history | built | built | built | built | built | built |
| [F059-04](059-approvals-and-human-in-the-loop-ui/F059-04-folder-and-website-limits.md) | Folder and website limits | built | partly | no | built | built | built |
| [F059-05](059-approvals-and-human-in-the-loop-ui/F059-05-permission-modes.md) | Permission modes | built | built | built | built | built | built |
| [F059-06](059-approvals-and-human-in-the-loop-ui/F059-06-what-the-approval-shows-and-stronger-checks-for-ri.md) | What the approval shows, and stronger checks for risky actions | built | built | built | built | built | built |
| [F059-07](059-approvals-and-human-in-the-loop-ui/F059-07-edit-or-redirect-a-pending-action.md) | Edit or redirect a pending action | partly | partly | partly | partly | partly | partly |
| [F059-08](059-approvals-and-human-in-the-loop-ui/F059-08-approval-timing-and-resuming-a-run.md) | Approval timing and resuming a run | built | built | built | built | built | built |
| [F059-09](059-approvals-and-human-in-the-loop-ui/F059-09-approve-from-another-device-or-from-a-notification.md) | Approve from another device or from a notification | built | built | built | built | built | no |
| [F059-10](059-approvals-and-human-in-the-loop-ui/F059-10-take-over-the-agent-s-screen-or-browser.md) | Take over the agent's screen or browser | n/a | built | n/a | n/a | n/a | built |

## 60. Agentic work product

[Area page](060-agentic-work-product/README.md)

| ID | Feature | Web | Desktop | Mobile | CLI | VS Code | Chrome |
|---|---|---|---|---|---|---|---|
| [F060-01](060-agentic-work-product/F060-01-start-a-task-from-a-goal.md) | Start a task from a goal | built | built | built | partly | partly | partly |
| [F060-02](060-agentic-work-product/F060-02-choose-sources-tools-place-model-and-effort.md) | Choose sources, tools, place, model and effort | partly | partly | partly | no | no | partly |
| [F060-03](060-agentic-work-product/F060-03-spend-time-and-completion-limits.md) | Spend, time and completion limits | no | no | no | partly | no | no |
| [F060-04](060-agentic-work-product/F060-04-review-the-plan-before-it-acts.md) | Review the plan before it acts | built | built | built | built | no | partly |
| [F060-05](060-agentic-work-product/F060-05-follow-progress.md) | Follow progress | partly | partly | partly | partly | partly | no |
| [F060-06](060-agentic-work-product/F060-06-answer-questions-and-approvals.md) | Answer questions and approvals | built | built | built | built | partly | partly |
| [F060-07](060-agentic-work-product/F060-07-steer-pause-resume-and-stop.md) | Steer, pause, resume and stop | built | built | partly | partly | partly | partly |
| [F060-08](060-agentic-work-product/F060-08-retry-restart-and-duplicate.md) | Retry, restart and duplicate | built | built | partly | partly | no | no |
| [F060-09](060-agentic-work-product/F060-09-save-a-task-as-a-routine-or-a-skill.md) | Save a task as a routine or a skill | partly | partly | partly | partly | no | no |
| [F060-10](060-agentic-work-product/F060-10-results-deliverables-and-partial-outcome.md) | Results, deliverables and partial outcome | built | built | built | partly | built | partly |
| [F060-11](060-agentic-work-product/F060-11-task-list-history-sharing-and-handoff.md) | Task list, history, sharing and handoff | built | built | partly | partly | partly | partly |

## 61. Persistent agents and agent rosters

[Area page](061-persistent-agents-and-agent-rosters/README.md)

| ID | Feature | Web | Desktop | Mobile | CLI | VS Code | Chrome |
|---|---|---|---|---|---|---|---|
| [F061-01](061-persistent-agents-and-agent-rosters/F061-01-agent-roster-and-identity.md) | Agent roster and identity | built | built | built | built | no | no |
| [F061-02](061-persistent-agents-and-agent-rosters/F061-02-create-and-manage-agents.md) | Create and manage agents | built | partly | built | partly | no | no |
| [F061-03](061-persistent-agents-and-agent-rosters/F061-03-agent-instructions-and-agent-conversation.md) | Agent instructions and agent conversation | built | no | built | built | no | no |
| [F061-04](061-persistent-agents-and-agent-rosters/F061-04-shared-tools-skills-and-per-agent-limits.md) | Shared tools, skills and per-agent limits | built | no | built | built | no | no |
| [F061-05](061-persistent-agents-and-agent-rosters/F061-05-agent-memory-workspace-routines-and-responsibiliti.md) | Agent memory, workspace, routines and responsibilities | partly | no | partly | no | no | no |
| [F061-06](061-persistent-agents-and-agent-rosters/F061-06-agent-teams-delegation-and-coordinator.md) | Agent teams, delegation and coordinator | no | no | no | built | no | no |
| [F061-07](061-persistent-agents-and-agent-rosters/F061-07-presence-indicator-and-pause-or-disable.md) | Presence indicator and pause or disable | no | no | n/a | partly | no | no |
| [F061-08](061-persistent-agents-and-agent-rosters/F061-08-escalation-to-the-user.md) | Escalation to the user | partly | no | built | built | no | no |
| [F061-09](061-persistent-agents-and-agent-rosters/F061-09-agent-activity-history.md) | Agent activity history | no | no | n/a | built | no | no |

## 62. Multi-agent and multi-model interfaces

[Area page](062-multi-agent-and-multi-model-interfaces/README.md)

| ID | Feature | Web | Desktop | Mobile | CLI | VS Code | Chrome |
|---|---|---|---|---|---|---|---|
| [F062-01](062-multi-agent-and-multi-model-interfaces/F062-01-parent-task-and-child-agent-list.md) | Parent task and child agent list | partly | no | no | built | partly | no |
| [F062-02](062-multi-agent-and-multi-model-interfaces/F062-02-per-agent-status-model-and-result.md) | Per-agent status, model and result | partly | partly | built | built | no | no |
| [F062-03](062-multi-agent-and-multi-model-interfaces/F062-03-per-agent-transcript-and-drill-down.md) | Per-agent transcript and drill-down | partly | partly | built | partly | built | no |
| [F062-04](062-multi-agent-and-multi-model-interfaces/F062-04-concurrent-task-overview-with-needs-input-first.md) | Concurrent task overview with needs-input first | built | built | built | partly | built | partly |
| [F062-05](062-multi-agent-and-multi-model-interfaces/F062-05-workspace-sharing-indicator.md) | Workspace sharing indicator | no | no | no | no | no | no |
| [F062-06](062-multi-agent-and-multi-model-interfaces/F062-06-agent-handoff-with-summary.md) | Agent handoff with summary | no | no | no | no | partly | no |
| [F062-07](062-multi-agent-and-multi-model-interfaces/F062-07-background-fork-and-conversation-branch.md) | Background fork and conversation branch | partly | partly | partly | built | partly | no |
| [F062-08](062-multi-agent-and-multi-model-interfaces/F062-08-advisor-consultation.md) | Advisor consultation | no | no | no | built | no | no |
| [F062-09](062-multi-agent-and-multi-model-interfaces/F062-09-side-by-side-model-comparison.md) | Side-by-side model comparison | built | built | built | partly | partly | partly |
| [F062-10](062-multi-agent-and-multi-model-interfaces/F062-10-synthesis-agreement-and-unique-findings.md) | Synthesis, agreement and unique findings | partly | partly | partly | partly | partly | partly |
| [F062-11](062-multi-agent-and-multi-model-interfaces/F062-11-comparison-sources-cost-rerun-and-save.md) | Comparison sources, cost, rerun and save | partly | partly | partly | partly | partly | partly |
| [F062-12](062-multi-agent-and-multi-model-interfaces/F062-12-council.md) | Council | built | built | partly | partly | partly | partly |

## 63. Routines, schedules, and triggers

[Area page](063-routines-schedules-and-triggers/README.md)

| ID | Feature | Web | Desktop | Mobile | CLI | VS Code | Chrome |
|---|---|---|---|---|---|---|---|
| [F063-01](063-routines-schedules-and-triggers/F063-01-routine-gallery-templates.md) | Routine gallery (templates) | built | built | built | no | n/a | built |
| [F063-02](063-routines-schedules-and-triggers/F063-02-create-a-routine-from-a-prompt-from-a-chat-turn-fr.md) | Create a routine (from a prompt, from a chat turn, from a share link) | built | built | partly | built | no | partly |
| [F063-03](063-routines-schedules-and-triggers/F063-03-what-a-run-may-use-sources-connectors-agent-model.md) | What a run may use: sources, connectors, agent, model | partly | partly | partly | partly | no | partly |
| [F063-04](063-routines-schedules-and-triggers/F063-04-when-it-runs-one-time-repeating-time-zone-advanced.md) | When it runs: one-time, repeating, time zone, advanced rules | built | built | built | partly | n/a | partly |
| [F063-05](063-routines-schedules-and-triggers/F063-05-event-triggers-and-webhooks.md) | Event triggers and webhooks | built | built | partly | built | n/a | no |
| [F063-06](063-routines-schedules-and-triggers/F063-06-run-now-and-run-results.md) | Run now and run results | built | built | built | built | built | partly |
| [F063-07](063-routines-schedules-and-triggers/F063-07-pause-resume-edit-delete-share.md) | Pause, resume, edit, delete, share | partly | partly | partly | partly | partly | partly |
| [F063-08](063-routines-schedules-and-triggers/F063-08-cost-and-safety-controls-caps-notifications-approv.md) | Cost and safety controls: caps, notifications, approvals | built | built | partly | partly | built | partly |
| [F063-09](063-routines-schedules-and-triggers/F063-09-missed-runs-retries-and-held-runs.md) | Missed runs, retries and held runs | partly | partly | partly | partly | partly | partly |

## 64. Browser-assistant experience

[Area page](064-browser-assistant-experience/README.md)

| ID | Feature | Web | Desktop | Mobile | CLI | VS Code | Chrome |
|---|---|---|---|---|---|---|---|
| [F064-01](064-browser-assistant-experience/F064-01-ask-about-the-page-you-are-on.md) | Ask about the page you are on | n/a | built | built | built | built | built |
| [F064-02](064-browser-assistant-experience/F064-02-use-selected-text.md) | Use selected text | n/a | built | built | built | built | built |
| [F064-03](064-browser-assistant-experience/F064-03-pick-and-compare-open-tabs.md) | Pick and compare open tabs | n/a | partly | n/a | no | n/a | partly |
| [F064-04](064-browser-assistant-experience/F064-04-ask-about-a-video-transcript.md) | Ask about a video transcript | n/a | no | no | no | n/a | built |
| [F064-05](064-browser-assistant-experience/F064-05-side-chat-beside-the-page.md) | Side chat beside the page | n/a | n/a | n/a | n/a | n/a | built |
| [F064-06](064-browser-assistant-experience/F064-06-search-browsing-history-opt-in.md) | Search browsing history (opt-in) | n/a | no | n/a | no | n/a | built |
| [F064-07](064-browser-assistant-experience/F064-07-open-pages-and-manage-tabs.md) | Open pages and manage tabs | no | partly | no | partly | partly | partly |
| [F064-08](064-browser-assistant-experience/F064-08-act-on-a-website.md) | Act on a website | no | partly | no | partly | partly | built |
| [F064-09](064-browser-assistant-experience/F064-09-see-and-control-a-run.md) | See and control a run | no | partly | no | built | built | built |
| [F064-10](064-browser-assistant-experience/F064-10-hand-off-sign-in-human-checks-and-takeover.md) | Hand off sign-in, human checks and takeover | no | no | no | no | no | built |
| [F064-11](064-browser-assistant-experience/F064-11-approve-downloads-and-uploads.md) | Approve downloads and uploads | no | partly | no | no | n/a | built |
| [F064-12](064-browser-assistant-experience/F064-12-website-permissions-and-browser-data.md) | Website permissions and browser data | no | partly | no | no | no | partly |

## 65. Computer-use experience

[Area page](065-computer-use-experience/README.md)

| ID | Feature | Web | Desktop | Mobile | CLI | VS Code | Chrome |
|---|---|---|---|---|---|---|---|
| [F065-01](065-computer-use-experience/F065-01-turn-on-and-permissions.md) | Turn on and permissions | no | built | n/a | no | n/a | built |
| [F065-99](065-computer-use-experience/F065-99-other-items.md) | Other items in Computer-use experience | partly | partly | partly | no | no | partly |

## 66. Coding-workspace frontend

[Area page](066-coding-workspace-frontend/README.md)

| ID | Feature | Web | Desktop | Mobile | CLI | VS Code | Chrome |
|---|---|---|---|---|---|---|---|
| [F066-01](066-coding-workspace-frontend/F066-01-start-a-session-in-a-folder-branch-or-worktree.md) | Start a session in a folder, branch or worktree | partly | partly | no | partly | partly | n/a |
| [F066-02](066-coding-workspace-frontend/F066-02-session-list-titles-and-status.md) | Session list, titles and status | partly | built | built | built | built | n/a |
| [F066-03](066-coding-workspace-frontend/F066-03-files-search-editor-diagnostics-and-selected-code.md) | Files, search, editor, diagnostics and selected-code context | partly | partly | no | partly | built | n/a |
| [F066-04](066-coding-workspace-frontend/F066-04-terminal-and-command-history.md) | Terminal and command history | partly | partly | partly | partly | built | n/a |
| [F066-05](066-coding-workspace-frontend/F066-05-review-the-agent-s-changes.md) | Review the agent's changes | partly | partly | partly | partly | partly | n/a |
| [F066-06](066-coding-workspace-frontend/F066-06-checkpoints-and-rewind.md) | Checkpoints and rewind | partly | built | no | built | built | n/a |
| [F066-07](066-coding-workspace-frontend/F066-07-plan-mode-edit-mode-and-permission-control.md) | Plan mode, edit mode and permission control | partly | built | partly | built | built | n/a |
| [F066-08](066-coding-workspace-frontend/F066-08-usage-and-context-window-indicator.md) | Usage and context-window indicator | partly | built | partly | built | built | n/a |
| [F066-09](066-coding-workspace-frontend/F066-09-background-tasks-subagents-and-running-servers.md) | Background tasks, subagents and running servers | no | partly | no | partly | built | n/a |
| [F066-10](066-coding-workspace-frontend/F066-10-live-browser-preview-and-simulator.md) | Live browser preview and simulator | no | partly | no | no | no | n/a |
| [F066-11](066-coding-workspace-frontend/F066-11-pull-request-checks-test-results-recap.md) | Pull request, checks, test results, recap | partly | partly | partly | partly | no | n/a |
| [F066-12](066-coding-workspace-frontend/F066-12-continue-share-and-move-sessions.md) | Continue, share and move sessions | partly | built | partly | built | partly | n/a |
| [F066-99](066-coding-workspace-frontend/F066-99-other-items.md) | Other items in Coding-workspace frontend | no | n/a | no | no | n/a | n/a |

## 67. Coding capabilities and developer workflows

[Area page](067-coding-capabilities-and-developer-workflows/README.md)

| ID | Feature | Web | Desktop | Mobile | CLI | VS Code | Chrome |
|---|---|---|---|---|---|---|---|
| [F067-01](067-coding-capabilities-and-developer-workflows/F067-01-understand-the-repository.md) | Understand the repository | partly | built | built | built | built | n/a |
| [F067-02](067-coding-capabilities-and-developer-workflows/F067-02-change-code-implement-fix-refactor-write-tests-and.md) | Change code: implement, fix, refactor, write tests and docs, migrate, upgrade | partly | built | built | built | built | n/a |
| [F067-03](067-coding-capabilities-and-developer-workflows/F067-03-run-checks-tests-type-checker-linter-build.md) | Run checks: tests, type checker, linter, build | partly | built | built | built | built | n/a |
| [F067-04](067-coding-capabilities-and-developer-workflows/F067-04-start-dev-servers-and-inspect-a-running-app.md) | Start dev servers and inspect a running app | no | partly | no | partly | partly | built |
| [F067-05](067-coding-capabilities-and-developer-workflows/F067-05-review-code-changes-pull-requests-and-security.md) | Review code changes, pull requests and security | partly | partly | partly | partly | partly | n/a |
| [F067-06](067-coding-capabilities-and-developer-workflows/F067-06-propose-and-apply-patches.md) | Propose and apply patches | partly | built | built | built | built | n/a |
| [F067-07](067-coding-capabilities-and-developer-workflows/F067-07-git-work-commits-branches-pull-requests.md) | Git work: commits, branches, pull requests | partly | built | no | built | built | n/a |
| [F067-08](067-coding-capabilities-and-developer-workflows/F067-08-work-from-an-issue-or-a-team-mention.md) | Work from an issue or a team mention | partly | partly | no | no | no | n/a |
| [F067-09](067-coding-capabilities-and-developer-workflows/F067-09-bounded-goal-loops.md) | Bounded goal loops | partly | n/a | no | built | n/a | n/a |
| [F067-10](067-coding-capabilities-and-developer-workflows/F067-10-repository-memory-instruction-files-and-skills.md) | Repository memory, instruction files and skills | no | built | no | built | built | n/a |
| [F067-11](067-coding-capabilities-and-developer-workflows/F067-11-reports-slides-and-designs-from-the-repository.md) | Reports, slides and designs from the repository | no | no | no | no | no | n/a |
| [F067-99](067-coding-capabilities-and-developer-workflows/F067-99-other-items.md) | Other items in Coding capabilities and developer workflows | n/a | n/a | n/a | no | n/a | n/a |

## 68. Session continuity and remote-session product

[Area page](068-session-continuity-and-remote-session-product/README.md)

| ID | Feature | Web | Desktop | Mobile | CLI | VS Code | Chrome |
|---|---|---|---|---|---|---|---|
| [F068-01](068-session-continuity-and-remote-session-product/F068-01-one-session-on-every-client.md) | One session on every client | partly | partly | partly | built | built | n/a |
| [F068-02](068-session-continuity-and-remote-session-product/F068-02-live-view-of-a-running-turn.md) | Live view of a running turn | partly | built | built | built | built | n/a |
| [F068-03](068-session-continuity-and-remote-session-product/F068-03-answer-approvals-and-drive-a-session-from-another.md) | Answer approvals and drive a session from another client | partly | n/a | built | built | built | n/a |
| [F068-04](068-session-continuity-and-remote-session-product/F068-04-who-owns-execution-and-handing-control.md) | Who owns execution and handing control | partly | partly | no | built | partly | n/a |
| [F068-05](068-session-continuity-and-remote-session-product/F068-05-hand-a-local-session-to-the-cloud.md) | Hand a local session to the cloud | no | no | no | built | partly | n/a |
| [F068-06](068-session-continuity-and-remote-session-product/F068-06-bring-cloud-results-back-and-continue-cloud-work-f.md) | Bring cloud results back and continue cloud work from desktop | partly | partly | n/a | built | built | n/a |
| [F068-07](068-session-continuity-and-remote-session-product/F068-07-continue-local-work-from-the-phone-and-start-a-tas.md) | Continue local work from the phone and start a task in an allowed folder | no | partly | partly | partly | partly | n/a |
| [F068-08](068-session-continuity-and-remote-session-product/F068-08-your-machines.md) | Your machines | built | built | built | partly | no | n/a |
| [F068-09](068-session-continuity-and-remote-session-product/F068-09-pair-and-revoke-a-device.md) | Pair and revoke a device | partly | partly | built | built | built | n/a |
| [F068-10](068-session-continuity-and-remote-session-product/F068-10-activity-alerts-on-other-clients.md) | Activity alerts on other clients | n/a | built | built | partly | built | n/a |
| [F068-11](068-session-continuity-and-remote-session-product/F068-11-export-a-session.md) | Export a session | no | no | no | built | partly | n/a |

## 69. Web application

[Area page](069-web-application/README.md)

| ID | Feature | Web | Desktop | Mobile | CLI | VS Code | Chrome |
|---|---|---|---|---|---|---|---|
| [F069-01](069-web-application/F069-01-chat-page.md) | Chat page | built | n/a | n/a | n/a | n/a | n/a |
| [F069-02](069-web-application/F069-02-responsive-layout.md) | Responsive layout | built | n/a | n/a | n/a | n/a | n/a |
| [F069-03](069-web-application/F069-03-links-history-refresh-and-other-tabs.md) | Links, history, refresh and other tabs | built | n/a | n/a | n/a | n/a | n/a |
| [F069-04](069-web-application/F069-04-drag-drop-paste-and-copy.md) | Drag, drop, paste and copy | built | n/a | n/a | n/a | n/a | n/a |
| [F069-05](069-web-application/F069-05-microphone-camera-and-screen-access.md) | Microphone, camera and screen access | built | n/a | n/a | n/a | n/a | n/a |
| [F069-06](069-web-application/F069-06-cloud-code-execution.md) | Cloud code execution | built | n/a | n/a | n/a | n/a | n/a |
| [F069-07](069-web-application/F069-07-cloud-browser-and-desktop-control.md) | Cloud browser and desktop control | partly | n/a | n/a | n/a | n/a | n/a |
| [F069-08](069-web-application/F069-08-browser-notifications.md) | Browser notifications | built | n/a | n/a | n/a | n/a | n/a |
| [F069-09](069-web-application/F069-09-install-and-offline.md) | Install and offline | n/a | n/a | n/a | n/a | n/a | n/a |
| [F069-10](069-web-application/F069-10-export-and-download.md) | Export and download | built | n/a | n/a | n/a | n/a | n/a |
| [F069-11](069-web-application/F069-11-browser-checks-and-support-message.md) | Browser checks and support message | built | n/a | n/a | n/a | n/a | n/a |
| [F069-12](069-web-application/F069-12-public-share-and-preview-pages.md) | Public share and preview pages | built | n/a | n/a | n/a | n/a | n/a |

## 70. Desktop application

[Area page](070-desktop-application/README.md)

| ID | Feature | Web | Desktop | Mobile | CLI | VS Code | Chrome |
|---|---|---|---|---|---|---|---|
| [F070-01](070-desktop-application/F070-01-app-window-and-lifecycle.md) | App window and lifecycle | n/a | built | n/a | n/a | n/a | n/a |
| [F070-02](070-desktop-application/F070-02-menu-bar-dock-and-tray-icon.md) | Menu bar, Dock and tray icon | n/a | built | n/a | n/a | n/a | n/a |
| [F070-03](070-desktop-application/F070-03-global-shortcuts.md) | Global shortcuts | n/a | built | n/a | n/a | n/a | n/a |
| [F070-04](070-desktop-application/F070-04-window-management.md) | Window management | n/a | partly | n/a | n/a | n/a | n/a |
| [F070-05](070-desktop-application/F070-05-screen-capture-and-computer-use.md) | Screen capture and computer use | n/a | built | n/a | n/a | n/a | n/a |
| [F070-06](070-desktop-application/F070-06-local-folders-and-files.md) | Local folders and files | n/a | built | n/a | n/a | n/a | n/a |
| [F070-07](070-desktop-application/F070-07-local-shell-commands.md) | Local shell commands | n/a | built | n/a | n/a | n/a | n/a |
| [F070-08](070-desktop-application/F070-08-phone-remote-control.md) | Phone remote control | n/a | built | n/a | n/a | n/a | n/a |
| [F070-09](070-desktop-application/F070-09-background-work-launch-at-login-and-sleep.md) | Background work, launch at login and sleep | n/a | partly | n/a | n/a | n/a | n/a |
| [F070-10](070-desktop-application/F070-10-updates-and-diagnostics.md) | Updates and diagnostics | n/a | partly | n/a | n/a | n/a | n/a |
| [F070-11](070-desktop-application/F070-11-local-storage-privacy-and-links.md) | Local storage, privacy and links | n/a | built | n/a | n/a | n/a | n/a |
| [F070-12](070-desktop-application/F070-12-planned-or-not-applicable-items.md) | Planned or not applicable items | n/a | partly | n/a | n/a | n/a | n/a |

## 71. Mobile application

[Area page](071-mobile-application/README.md)

| ID | Feature | Web | Desktop | Mobile | CLI | VS Code | Chrome |
|---|---|---|---|---|---|---|---|
| [F071-01](071-mobile-application/F071-01-moving-around-and-screen-layout.md) | Moving around and screen layout | n/a | n/a | built | n/a | n/a | n/a |
| [F071-02](071-mobile-application/F071-02-writing-a-message-in-the-composer.md) | Writing a message in the composer | n/a | n/a | built | n/a | n/a | n/a |
| [F071-03](071-mobile-application/F071-03-message-actions-tap-buttons-and-long-press-menu.md) | Message actions (tap buttons and long-press menu) | n/a | n/a | built | n/a | n/a | n/a |
| [F071-04](071-mobile-application/F071-04-attaching-photos-camera-files-and-shared-content.md) | Attaching photos, camera, files and shared content | n/a | n/a | built | n/a | n/a | n/a |
| [F071-05](071-mobile-application/F071-05-voice-conversation.md) | Voice conversation | n/a | n/a | built | n/a | n/a | n/a |
| [F071-06](071-mobile-application/F071-06-push-notifications.md) | Push notifications | n/a | n/a | built | n/a | n/a | n/a |
| [F071-07](071-mobile-application/F071-07-cloud-tasks-agent-answers-and-approvals.md) | Cloud tasks, agent answers and approvals | n/a | n/a | built | n/a | n/a | n/a |
| [F071-08](071-mobile-application/F071-08-home-screen-lock-screen-and-os-shortcuts.md) | Home screen, lock screen and OS shortcuts | n/a | n/a | partly | n/a | n/a | n/a |
| [F071-09](071-mobile-application/F071-09-local-models-and-device-storage.md) | Local models and device storage | n/a | n/a | built | n/a | n/a | n/a |
| [F071-10](071-mobile-application/F071-10-keeping-your-place-after-the-app-closes.md) | Keeping your place after the app closes | n/a | n/a | built | n/a | n/a | n/a |
| [F071-11](071-mobile-application/F071-11-buying-plans-and-credits-in-the-store.md) | Buying plans and credits in the store | n/a | n/a | partly | n/a | n/a | n/a |
| [F071-12](071-mobile-application/F071-12-app-lock-and-privacy-controls.md) | App lock and privacy controls | n/a | n/a | built | n/a | n/a | n/a |

## 72. CLI and terminal application

[Area page](072-cli-and-terminal-application/README.md)

| ID | Feature | Web | Desktop | Mobile | CLI | VS Code | Chrome |
|---|---|---|---|---|---|---|---|
| [F072-01](072-cli-and-terminal-application/F072-01-full-screen-terminal-chat-screen.md) | Full-screen terminal chat screen | n/a | n/a | n/a | built | n/a | n/a |
| [F072-02](072-cli-and-terminal-application/F072-02-keys-composer-and-file-mentions.md) | Keys, composer and @ file mentions | n/a | n/a | n/a | built | n/a | n/a |
| [F072-03](072-cli-and-terminal-application/F072-03-saved-sessions-list-resume-fork-export.md) | Saved sessions: list, resume, fork, export | n/a | n/a | n/a | built | n/a | n/a |
| [F072-04](072-cli-and-terminal-application/F072-04-model-effort-and-permission-controls.md) | Model, effort and permission controls | n/a | n/a | n/a | built | n/a | n/a |
| [F072-05](072-cli-and-terminal-application/F072-05-context-usage-and-compaction.md) | Context, usage and compaction | n/a | n/a | n/a | built | n/a | n/a |
| [F072-06](072-cli-and-terminal-application/F072-06-tools-skills-plugins-and-background-runs.md) | Tools, skills, plugins and background runs | n/a | n/a | n/a | built | n/a | n/a |
| [F072-07](072-cli-and-terminal-application/F072-07-one-shot-and-scripted-runs-with-output-formats.md) | One-shot and scripted runs with output formats | n/a | n/a | n/a | built | n/a | n/a |
| [F072-08](072-cli-and-terminal-application/F072-08-exit-codes-and-ci-automation.md) | Exit codes and CI automation | n/a | n/a | n/a | built | n/a | n/a |
| [F072-09](072-cli-and-terminal-application/F072-09-plain-and-screen-reader-output-no-colour.md) | Plain and screen-reader output, no colour | n/a | n/a | n/a | built | n/a | n/a |
| [F072-10](072-cli-and-terminal-application/F072-10-sign-in-settings-folders-and-environment.md) | Sign-in, settings, folders and environment | n/a | n/a | n/a | built | n/a | n/a |
| [F072-11](072-cli-and-terminal-application/F072-11-install-update-diagnostics-and-shell-completion.md) | Install, update, diagnostics and shell completion | n/a | n/a | n/a | partly | n/a | n/a |
| [F072-12](072-cli-and-terminal-application/F072-12-remote-session-attachment.md) | Remote session attachment | n/a | n/a | n/a | built | n/a | n/a |
| [F072-99](072-cli-and-terminal-application/F072-99-other-items.md) | Other items in CLI and terminal application | n/a | n/a | n/a | no | n/a | n/a |

## 73. VS Code and IDE extension

[Area page](073-vs-code-and-ide-extension/README.md)

| ID | Feature | Web | Desktop | Mobile | CLI | VS Code | Chrome |
|---|---|---|---|---|---|---|---|
| [F073-01](073-vs-code-and-ide-extension/F073-01-chat-in-the-sidebar-and-in-an-editor-tab.md) | Chat in the sidebar and in an editor tab | n/a | n/a | n/a | n/a | built | n/a |
| [F073-02](073-vs-code-and-ide-extension/F073-02-context-from-the-editor-open-file-selection-proble.md) | Context from the editor (open file, selection, problems, unsaved text) | n/a | n/a | n/a | n/a | built | n/a |
| [F073-03](073-vs-code-and-ide-extension/F073-03-file-and-symbol-mentions-with.md) | File and symbol mentions with @ | n/a | n/a | n/a | n/a | built | n/a |
| [F073-04](073-vs-code-and-ide-extension/F073-04-inline-suggestions-and-inline-fix-or-refactor.md) | Inline suggestions and inline fix or refactor | n/a | n/a | n/a | n/a | built | n/a |
| [F073-05](073-vs-code-and-ide-extension/F073-05-review-and-apply-changes-in-the-editor-diff.md) | Review and apply changes in the editor diff | n/a | n/a | n/a | n/a | built | n/a |
| [F073-06](073-vs-code-and-ide-extension/F073-06-previous-sessions-and-session-search.md) | Previous sessions and session search | n/a | n/a | n/a | n/a | built | n/a |
| [F073-07](073-vs-code-and-ide-extension/F073-07-terminal-help.md) | Terminal help | n/a | n/a | n/a | n/a | built | n/a |
| [F073-08](073-vs-code-and-ide-extension/F073-08-commands-keyboard-shortcuts-model-and-mode-control.md) | Commands, keyboard shortcuts, model and mode controls, status bar | n/a | n/a | n/a | n/a | built | n/a |
| [F073-09](073-vs-code-and-ide-extension/F073-09-approvals-and-task-notices.md) | Approvals and task notices | n/a | n/a | n/a | n/a | built | n/a |
| [F073-10](073-vs-code-and-ide-extension/F073-10-project-instructions-skills-and-mcp-servers.md) | Project instructions, skills and MCP servers | n/a | n/a | n/a | n/a | built | n/a |
| [F073-11](073-vs-code-and-ide-extension/F073-11-works-in-remote-and-container-windows.md) | Works in remote and container windows | n/a | n/a | n/a | n/a | built | n/a |
| [F073-12](073-vs-code-and-ide-extension/F073-12-workspace-trust-updates-and-version-notices.md) | Workspace trust, updates and version notices | n/a | n/a | n/a | n/a | built | n/a |

## 74. Browser extension

[Area page](074-browser-extension/README.md)

| ID | Feature | Web | Desktop | Mobile | CLI | VS Code | Chrome |
|---|---|---|---|---|---|---|---|
| [F074-01](074-browser-extension/F074-01-open-the-assistant.md) | Open the assistant | n/a | n/a | n/a | n/a | n/a | partly |
| [F074-02](074-browser-extension/F074-02-ask-about-selected-text-and-right-click-actions.md) | Ask about selected text and right-click actions | n/a | n/a | n/a | n/a | n/a | built |
| [F074-03](074-browser-extension/F074-03-ask-about-the-page-summaries-and-videos.md) | Ask about the page, summaries and videos | n/a | n/a | n/a | n/a | n/a | built |
| [F074-04](074-browser-extension/F074-04-attach-tabs-and-page-chips.md) | Attach tabs and page chips | n/a | n/a | n/a | n/a | n/a | partly |
| [F074-05](074-browser-extension/F074-05-conversations.md) | Conversations | n/a | n/a | n/a | n/a | n/a | built |
| [F074-06](074-browser-extension/F074-06-site-access-and-site-permissions.md) | Site access and site permissions | n/a | n/a | n/a | n/a | n/a | built |
| [F074-07](074-browser-extension/F074-07-browser-control-the-assistant-acts-on-a-page.md) | Browser control (the assistant acts on a page) | n/a | n/a | n/a | n/a | n/a | built |
| [F074-08](074-browser-extension/F074-08-desktop-app-pairing-and-connection-status.md) | Desktop app pairing and connection status | n/a | built | n/a | built | n/a | built |
| [F074-09](074-browser-extension/F074-09-voice-dictation.md) | Voice dictation | n/a | n/a | n/a | n/a | n/a | built |
| [F074-10](074-browser-extension/F074-10-save-a-page-to-a-project-or-library.md) | Save a page to a Project or Library | n/a | n/a | n/a | n/a | n/a | no |
| [F074-11](074-browser-extension/F074-11-limits-recovery-updates-and-accounts.md) | Limits, recovery, updates and accounts | n/a | n/a | n/a | n/a | n/a | partly |

## 76. Model-capability registry

[Area page](076-model-capability-registry/README.md)

| ID | Feature | Web | Desktop | Mobile | CLI | VS Code | Chrome |
|---|---|---|---|---|---|---|---|
| [F076-01](076-model-capability-registry/F076-01-text-chat-input-and-output.md) | Text chat input and output | built | built | built | built | built | built |
| [F076-02](076-model-capability-registry/F076-02-picture-and-document-input.md) | Picture and document input | built | built | built | built | built | built |
| [F076-03](076-model-capability-registry/F076-03-voice-input-and-spoken-replies.md) | Voice input and spoken replies | built | built | partly | partly | no | no |
| [F076-04](076-model-capability-registry/F076-04-tool-calls-and-multi-step-tool-use.md) | Tool calls and multi-step tool use | built | built | built | built | built | built |
| [F076-05](076-model-capability-registry/F076-05-structured-json-and-schema-answers.md) | Structured JSON and schema answers | n/a | n/a | n/a | n/a | n/a | n/a |
| [F076-06](076-model-capability-registry/F076-06-reasoning-effort-and-sampling-controls.md) | Reasoning effort and sampling controls | built | built | built | built | built | built |
| [F076-07](076-model-capability-registry/F076-07-context-window-and-output-limits.md) | Context window and output limits | partly | partly | partly | partly | partly | no |
| [F076-08](076-model-capability-registry/F076-08-image-creation-and-editing.md) | Image creation and editing | partly | partly | partly | partly | no | no |
| [F076-09](076-model-capability-registry/F076-09-video-understanding-and-timestamps.md) | Video understanding and timestamps | no | no | no | no | no | no |
| [F076-10](076-model-capability-registry/F076-10-video-and-music-creation.md) | Video and music creation | partly | partly | partly | no | no | no |
| [F076-11](076-model-capability-registry/F076-11-streaming-and-prompt-caching.md) | Streaming and prompt caching | built | built | built | built | built | built |
| [F076-12](076-model-capability-registry/F076-12-serving-speed-and-batch.md) | Serving speed and batch | partly | partly | partly | no | no | no |
| [F076-13](076-model-capability-registry/F076-13-regions-data-retention-routes-and-model-lifecycle.md) | Regions, data retention, routes and model lifecycle | built | built | built | built | built | built |

## 78. UI gating and adaptation components

[Area page](078-ui-gating-and-adaptation-components/README.md)

| ID | Feature | Web | Desktop | Mobile | CLI | VS Code | Chrome |
|---|---|---|---|---|---|---|---|
| [F078-01](078-ui-gating-and-adaptation-components/F078-01-who-may-use-what-and-where-it-runs.md) | Who may use what, and where it runs | built | built | built | built | built | built |
| [F078-02](078-ui-gating-and-adaptation-components/F078-02-model-matched-composer-controls.md) | Model-matched composer controls | built | built | partly | partly | partly | partly |
| [F078-03](078-ui-gating-and-adaptation-components/F078-03-hidden-and-disabled-controls.md) | Hidden and disabled controls | built | built | built | built | built | built |
| [F078-04](078-ui-gating-and-adaptation-components/F078-04-plan-allowance-shown-to-the-user.md) | Plan allowance shown to the user | built | built | built | built | built | built |
| [F078-05](078-ui-gating-and-adaptation-components/F078-05-why-something-is-blocked-and-what-unlocks-it.md) | Why something is blocked, and what unlocks it | built | built | built | built | built | built |
| [F078-06](078-ui-gating-and-adaptation-components/F078-06-connections-devices-and-runtimes.md) | Connections, devices and runtimes | built | built | partly | partly | partly | no |
| [F078-07](078-ui-gating-and-adaptation-components/F078-07-permission-explanations.md) | Permission explanations | built | built | built | built | built | built |
| [F078-08](078-ui-gating-and-adaptation-components/F078-08-live-refresh-after-a-change.md) | Live refresh after a change | built | built | built | built | built | built |
| [F078-99](078-ui-gating-and-adaptation-components/F078-99-other-items.md) | Other items in UI gating and adaptation components | n/a | n/a | n/a | no | n/a | n/a |

## 79. Routing and model-neutral orchestration

[Area page](079-routing-and-model-neutral-orchestration/README.md)

| ID | Feature | Web | Desktop | Mobile | CLI | VS Code | Chrome |
|---|---|---|---|---|---|---|---|
| [F079-01](079-routing-and-model-neutral-orchestration/F079-01-auto-picks-the-model.md) | Auto picks the model | built | built | built | built | built | built |
| [F079-02](079-routing-and-model-neutral-orchestration/F079-02-fast-best-and-economy-choices.md) | Fast, Best and Economy choices | built | built | no | built | built | built |
| [F079-03](079-routing-and-model-neutral-orchestration/F079-03-understanding-the-request.md) | Understanding the request | built | built | built | built | built | built |
| [F079-04](079-routing-and-model-neutral-orchestration/F079-04-pick-a-model-yourself-and-locks.md) | Pick a model yourself, and locks | built | built | partly | built | partly | partly |
| [F079-05](079-routing-and-model-neutral-orchestration/F079-05-project-default-model.md) | Project default model | built | built | built | no | built | no |
| [F079-06](079-routing-and-model-neutral-orchestration/F079-06-privacy-first-routing.md) | Privacy-first routing | built | built | built | built | built | n/a |
| [F079-07](079-routing-and-model-neutral-orchestration/F079-07-health-fallback-and-switch-offers.md) | Health, fallback and switch offers | built | built | built | built | built | built |
| [F079-08](079-routing-and-model-neutral-orchestration/F079-08-which-model-answered-and-why.md) | Which model answered, and why | built | built | built | built | partly | built |
| [F079-09](079-routing-and-model-neutral-orchestration/F079-09-compare-models-side-by-side.md) | Compare models side by side | built | built | built | no | no | no |
| [F079-10](079-routing-and-model-neutral-orchestration/F079-10-specialist-workers-with-their-own-model.md) | Specialist workers with their own model | n/a | n/a | no | built | n/a | no |
| [F079-11](079-routing-and-model-neutral-orchestration/F079-11-not-built.md) | Not built | n/a | n/a | n/a | n/a | n/a | n/a |

## 81. Free / Basic / Pro / Max 5x / Max 20x planning structure

[Area page](081-free-basic-pro-max-5x-max-20x-planning-structure/README.md)

| ID | Feature | Web | Desktop | Mobile | CLI | VS Code | Chrome |
|---|---|---|---|---|---|---|---|
| [F081-01](081-free-basic-pro-max-5x-max-20x-planning-structure/F081-01-plan-catalog-and-plan-lineup.md) | Plan catalog and plan lineup | built | built | built | built | built | partly |
| [F081-02](081-free-basic-pro-max-5x-max-20x-planning-structure/F081-02-usage-allowance-and-the-multiplier-baseline-5x-15x.md) | Usage allowance and the multiplier baseline (5x, 15x) | built | built | built | built | built | partly |
| [F081-03](081-free-basic-pro-max-5x-max-20x-planning-structure/F081-03-per-plan-limits.md) | Per-plan limits | partly | partly | built | built | built | built |
| [F081-04](081-free-basic-pro-max-5x-max-20x-planning-structure/F081-04-feature-access-by-plan.md) | Feature access by plan | built | built | built | built | built | partly |
| [F081-05](081-free-basic-pro-max-5x-max-20x-planning-structure/F081-05-shared-or-dedicated-usage-pools.md) | Shared or dedicated usage pools | built | built | n/a | n/a | n/a | n/a |
| [F081-06](081-free-basic-pro-max-5x-max-20x-planning-structure/F081-06-pricing-billing-cadence-upgrades-and-downgrades.md) | Pricing, billing cadence, upgrades and downgrades | built | built | partly | built | built | built |
| [F081-07](081-free-basic-pro-max-5x-max-20x-planning-structure/F081-07-trials-promotions-credits-and-overage.md) | Trials, promotions, credits and overage | built | built | n/a | n/a | n/a | no |

## 82. Usage dashboard and limit UI

[Area page](082-usage-dashboard-and-limit-ui/README.md)

| ID | Feature | Web | Desktop | Mobile | CLI | VS Code | Chrome |
|---|---|---|---|---|---|---|---|
| [F082-01](082-usage-dashboard-and-limit-ui/F082-01-plan-and-billing-period.md) | Plan and billing period | built | built | built | built | built | built |
| [F082-02](082-usage-dashboard-and-limit-ui/F082-02-usage-meters-and-reset-times.md) | Usage meters and reset times | built | built | built | built | built | no |
| [F082-03](082-usage-dashboard-and-limit-ui/F082-03-usage-by-model-feature-work-and-project.md) | Usage by model, feature, work and project | built | built | partly | built | built | no |
| [F082-04](082-usage-dashboard-and-limit-ui/F082-04-usage-by-task-and-by-device-or-surface.md) | Usage by task and by device or surface | partly | partly | partly | built | built | n/a |
| [F082-05](082-usage-dashboard-and-limit-ui/F082-05-voice-image-video-research-storage-and-running-job.md) | Voice, image, video, research, storage and running jobs | built | built | built | n/a | n/a | n/a |
| [F082-06](082-usage-dashboard-and-limit-ui/F082-06-credit-balances-included-purchased-bonus-and-expir.md) | Credit balances: included, purchased, bonus and expiry | built | built | built | built | built | no |
| [F082-07](082-usage-dashboard-and-limit-ui/F082-07-usage-history-export-and-discrepancy-report.md) | Usage history, export and discrepancy report | built | built | built | n/a | n/a | n/a |
| [F082-08](082-usage-dashboard-and-limit-ui/F082-08-task-cost-estimate-and-actual-cost.md) | Task cost estimate and actual cost | built | built | built | built | built | n/a |
| [F082-09](082-usage-dashboard-and-limit-ui/F082-09-limit-warnings-and-blocked-state.md) | Limit warnings and blocked state | built | built | built | built | built | built |
| [F082-10](082-usage-dashboard-and-limit-ui/F082-10-buying-extra-usage-and-auto-reload.md) | Buying extra usage and auto-reload | built | built | n/a | n/a | n/a | n/a |
| [F082-11](082-usage-dashboard-and-limit-ui/F082-11-workspace-spending-cap.md) | Workspace spending cap | built | built | n/a | n/a | n/a | n/a |
| [F082-12](082-usage-dashboard-and-limit-ui/F082-12-resume-after-reset-preference.md) | Resume-after-reset preference | built | partly | built | n/a | n/a | n/a |

## 83. Billing and subscription screens

[Area page](083-billing-and-subscription-screens/README.md)

| ID | Feature | Web | Desktop | Mobile | CLI | VS Code | Chrome |
|---|---|---|---|---|---|---|---|
| [F083-01](083-billing-and-subscription-screens/F083-01-compare-plans-and-pick-monthly-or-yearly.md) | Compare plans and pick monthly or yearly | built | built | built | n/a | n/a | n/a |
| [F083-02](083-billing-and-subscription-screens/F083-02-start-a-paid-plan-checkout-access-gate-confirmatio.md) | Start a paid plan (checkout, access gate, confirmation) | built | built | partly | n/a | n/a | n/a |
| [F083-03](083-billing-and-subscription-screens/F083-03-upgrade-a-live-plan-with-proration-and-promotion-c.md) | Upgrade a live plan with proration and promotion code | built | built | built | n/a | n/a | n/a |
| [F083-04](083-billing-and-subscription-screens/F083-04-tax-billing-address-and-tax-id.md) | Tax, billing address and tax ID | built | built | partly | n/a | n/a | n/a |
| [F083-05](083-billing-and-subscription-screens/F083-05-trial-terms.md) | Trial terms | built | built | built | n/a | n/a | n/a |
| [F083-06](083-billing-and-subscription-screens/F083-06-payment-methods.md) | Payment methods | built | built | n/a | n/a | n/a | n/a |
| [F083-07](083-billing-and-subscription-screens/F083-07-payment-failure-and-retry.md) | Payment failure and retry | built | built | built | built | built | built |
| [F083-08](083-billing-and-subscription-screens/F083-08-billing-history-invoices-receipts-refunds-and-cred.md) | Billing history, invoices, receipts, refunds and credit purchases | partly | partly | no | n/a | n/a | n/a |
| [F083-09](083-billing-and-subscription-screens/F083-09-cancel-resume-downgrade-and-end-of-term.md) | Cancel, resume, downgrade and end-of-term | built | built | built | n/a | built | n/a |
| [F083-10](083-billing-and-subscription-screens/F083-10-store-billed-plans-duplicate-subscription-warning.md) | Store-billed plans, duplicate-subscription warning and purchase restore | built | built | partly | n/a | n/a | n/a |
| [F083-11](083-billing-and-subscription-screens/F083-11-team-seats-and-enterprise-billing.md) | Team seats and enterprise billing | built | partly | built | n/a | n/a | n/a |

## 84. General and appearance settings

[Area page](084-general-and-appearance-settings/README.md)

| ID | Feature | Web | Desktop | Mobile | CLI | VS Code | Chrome |
|---|---|---|---|---|---|---|---|
| [F084-01](084-general-and-appearance-settings/F084-01-theme-light-dark-or-system.md) | Theme (light, dark or system) | built | built | built | built | n/a | built |
| [F084-02](084-general-and-appearance-settings/F084-02-accent-colour.md) | Accent colour | built | built | built | no | no | no |
| [F084-03](084-general-and-appearance-settings/F084-03-chat-text-size-interface-density-and-motion.md) | Chat text size, interface density and motion | partly | partly | no | built | n/a | partly |
| [F084-04](084-general-and-appearance-settings/F084-04-code-blocks-syntax-theme-and-line-wrapping.md) | Code blocks: syntax theme and line wrapping | built | built | no | no | n/a | no |
| [F084-05](084-general-and-appearance-settings/F084-05-display-language.md) | Display language | built | built | n/a | no | no | n/a |
| [F084-06](084-general-and-appearance-settings/F084-06-new-chat-defaults-model-reasoning-effort-mode-and.md) | New chat defaults: model, reasoning effort, mode and workspace | partly | partly | partly | partly | partly | partly |
| [F084-07](084-general-and-appearance-settings/F084-07-send-key-and-keyboard-shortcuts.md) | Send key and keyboard shortcuts | built | built | n/a | partly | partly | partly |
| [F084-08](084-general-and-appearance-settings/F084-08-sound-effects-and-haptics.md) | Sound effects and haptics | no | partly | partly | no | no | no |
| [F084-09](084-general-and-appearance-settings/F084-09-notifications-quiet-hours-and-timezone.md) | Notifications, quiet hours and timezone | built | built | built | n/a | no | no |
| [F084-10](084-general-and-appearance-settings/F084-10-sidebar-items-and-layout-reset.md) | Sidebar items and layout reset | partly | partly | no | n/a | n/a | n/a |
| [F084-11](084-general-and-appearance-settings/F084-11-desktop-launch-and-quick-access.md) | Desktop launch and quick access | no | partly | no | n/a | no | no |
| [F084-12](084-general-and-appearance-settings/F084-12-experimental-features-and-restore-defaults.md) | Experimental features and restore defaults | partly | partly | no | n/a | no | no |
| [F084-99](084-general-and-appearance-settings/F084-99-other-items.md) | Other items in General and appearance settings | partly | n/a | n/a | n/a | n/a | n/a |

## 85. Personalization and data settings

[Area page](085-personalization-and-data-settings/README.md)

| ID | Feature | Web | Desktop | Mobile | CLI | VS Code | Chrome |
|---|---|---|---|---|---|---|---|
| [F085-01](085-personalization-and-data-settings/F085-01-profile-and-account-deletion.md) | Profile and account deletion | built | built | built | no | built | partly |
| [F085-02](085-personalization-and-data-settings/F085-02-custom-instructions-and-reply-style.md) | Custom instructions and reply style | built | built | built | built | partly | no |
| [F085-03](085-personalization-and-data-settings/F085-03-writing-style-sample.md) | Writing-style sample | built | built | no | n/a | no | no |
| [F085-04](085-personalization-and-data-settings/F085-04-saved-memory.md) | Saved memory | built | built | partly | partly | partly | partly |
| [F085-05](085-personalization-and-data-settings/F085-05-past-chat-reference.md) | Past-chat reference | built | built | built | no | no | built |
| [F085-06](085-personalization-and-data-settings/F085-06-chat-history-and-temporary-chats.md) | Chat history and temporary chats | built | built | built | built | no | partly |
| [F085-07](085-personalization-and-data-settings/F085-07-archived-and-deleted-chats.md) | Archived and deleted chats | built | built | built | partly | built | no |
| [F085-08](085-personalization-and-data-settings/F085-08-shared-links.md) | Shared links | built | built | built | built | no | no |
| [F085-09](085-personalization-and-data-settings/F085-09-data-export-and-history-import.md) | Data export and history import | partly | partly | partly | partly | no | no |
| [F085-10](085-personalization-and-data-settings/F085-10-privacy-choices-training-crash-reports-feedback.md) | Privacy choices: training, crash reports, feedback | built | built | built | built | built | built |
| [F085-11](085-personalization-and-data-settings/F085-11-browsing-access.md) | Browsing access | n/a | built | n/a | n/a | n/a | built |
| [F085-12](085-personalization-and-data-settings/F085-12-clear-device-data-and-options-that-are-not-offered.md) | Clear device data, and options that are not offered | n/a | partly | built | no | no | n/a |
| [F085-99](085-personalization-and-data-settings/F085-99-other-items.md) | Other items in Personalization and data settings | built | partly | no | no | no | no |

## 86. Security and connected-access settings

[Area page](086-security-and-connected-access-settings/README.md)

| ID | Feature | Web | Desktop | Mobile | CLI | VS Code | Chrome |
|---|---|---|---|---|---|---|---|
| [F086-01](086-security-and-connected-access-settings/F086-01-sign-in-methods-and-password.md) | Sign-in methods and password | built | built | built | n/a | no | no |
| [F086-02](086-security-and-connected-access-settings/F086-02-passkeys.md) | Passkeys | built | built | partly | n/a | n/a | n/a |
| [F086-03](086-security-and-connected-access-settings/F086-03-two-step-sign-in-and-recovery-codes.md) | Two-step sign-in and recovery codes | built | built | built | n/a | n/a | n/a |
| [F086-04](086-security-and-connected-access-settings/F086-04-advanced-account-security.md) | Advanced Account Security | built | built | built | no | built | built |
| [F086-05](086-security-and-connected-access-settings/F086-05-active-sessions-and-sign-out.md) | Active sessions and sign-out | built | built | built | partly | partly | partly |
| [F086-06](086-security-and-connected-access-settings/F086-06-linked-and-remote-devices.md) | Linked and remote devices | built | built | built | n/a | built | built |
| [F086-07](086-security-and-connected-access-settings/F086-07-security-notices.md) | Security notices | built | built | n/a | no | no | no |
| [F086-08](086-security-and-connected-access-settings/F086-08-connected-accounts-and-their-granted-permissions.md) | Connected accounts and their granted permissions | built | built | partly | partly | n/a | no |
| [F086-09](086-security-and-connected-access-settings/F086-09-api-keys.md) | API keys | built | built | no | built | n/a | no |
| [F086-10](086-security-and-connected-access-settings/F086-10-agent-approval-rules.md) | Agent approval rules | built | built | built | built | built | built |
| [F086-11](086-security-and-connected-access-settings/F086-11-local-folders-websites-apps-clipboard-and-screen.md) | Local folders, websites, apps, clipboard and screen | n/a | built | n/a | built | n/a | built |
| [F086-12](086-security-and-connected-access-settings/F086-12-phone-microphone-and-camera.md) | Phone microphone and camera | n/a | n/a | built | n/a | n/a | n/a |

## 87. Enterprise administration screens

[Area page](087-enterprise-administration-screens/README.md)

| ID | Feature | Web | Desktop | Mobile | CLI | VS Code | Chrome |
|---|---|---|---|---|---|---|---|
| [F087-01](087-enterprise-administration-screens/F087-01-overview-and-policy-diagnostics.md) | Overview and policy diagnostics | built | built | built | no | n/a | n/a |
| [F087-02](087-enterprise-administration-screens/F087-02-members-invitations-seats-and-ownership.md) | Members, invitations, seats and ownership | built | built | built | no | n/a | n/a |
| [F087-03](087-enterprise-administration-screens/F087-03-roles-custom-roles-and-groups.md) | Roles, custom roles and groups | built | built | built | no | n/a | n/a |
| [F087-04](087-enterprise-administration-screens/F087-04-sign-in-domains-and-directory-sync.md) | Sign-in, domains and directory sync | built | built | n/a | no | n/a | n/a |
| [F087-05](087-enterprise-administration-screens/F087-05-service-accounts-and-admin-api-keys.md) | Service accounts and admin API keys | built | built | n/a | no | n/a | n/a |
| [F087-06](087-enterprise-administration-screens/F087-06-model-feature-and-tool-access.md) | Model, feature and tool access | built | built | n/a | partly | n/a | n/a |
| [F087-07](087-enterprise-administration-screens/F087-07-connectors-skills-and-private-marketplace.md) | Connectors, skills and private marketplace | built | built | n/a | partly | n/a | n/a |
| [F087-08](087-enterprise-administration-screens/F087-08-sharing-publishing-and-memory.md) | Sharing, publishing and memory | built | built | n/a | no | n/a | n/a |
| [F087-09](087-enterprise-administration-screens/F087-09-data-retention-region-keys-network-and-managed-cli.md) | Data retention, region, keys, network and managed client settings | partly | partly | no | partly | n/a | built |
| [F087-10](087-enterprise-administration-screens/F087-10-audit-trail-and-exports.md) | Audit trail and exports | built | built | n/a | no | n/a | n/a |
| [F087-11](087-enterprise-administration-screens/F087-11-usage-budgets-and-spend-limits.md) | Usage, budgets and spend limits | partly | partly | no | no | no | n/a |
| [F087-12](087-enterprise-administration-screens/F087-12-billing-compliance-legal-holds-and-support-access.md) | Billing, compliance, legal holds and support access | partly | partly | no | no | no | n/a |
| [F087-99](087-enterprise-administration-screens/F087-99-other-items.md) | Other items in Enterprise administration screens | n/a | n/a | n/a | no | n/a | n/a |

## 88. Support, trust, and policy product

[Area page](088-support-trust-and-policy-product/README.md)

| ID | Feature | Web | Desktop | Mobile | CLI | VS Code | Chrome |
|---|---|---|---|---|---|---|---|
| [F088-01](088-support-trust-and-policy-product/F088-01-help-centre-and-help-links.md) | Help centre and help links | built | built | built | no | built | partly |
| [F088-02](088-support-trust-and-policy-product/F088-02-contact-support-and-support-tickets.md) | Contact support and support tickets | built | built | built | no | n/a | no |
| [F088-03](088-support-trust-and-policy-product/F088-03-bug-reports-and-diagnostic-bundle.md) | Bug reports and diagnostic bundle | built | built | built | built | built | partly |
| [F088-04](088-support-trust-and-policy-product/F088-04-product-feedback-and-feature-requests.md) | Product feedback and feature requests | built | built | built | built | built | no |
| [F088-05](088-support-trust-and-policy-product/F088-05-reference-ids-for-failed-requests.md) | Reference ids for failed requests | built | built | built | built | built | built |
| [F088-06](088-support-trust-and-policy-product/F088-06-service-status-incidents-and-maintenance-notices.md) | Service status, incidents and maintenance notices | partly | partly | partly | no | partly | no |
| [F088-07](088-support-trust-and-policy-product/F088-07-release-and-model-retirement-notices-and-migration.md) | Release and model-retirement notices, and migration help | built | built | built | built | no | no |
| [F088-08](088-support-trust-and-policy-product/F088-08-privacy-requests-cookie-choices-and-jurisdiction-n.md) | Privacy requests, cookie choices and jurisdiction notices | built | built | built | no | n/a | n/a |
| [F088-09](088-support-trust-and-policy-product/F088-09-reports-and-appeals-content-copyright-safety-refus.md) | Reports and appeals (content, copyright, safety refusal, suspension) | built | built | partly | no | no | no |
| [F088-10](088-support-trust-and-policy-product/F088-10-security-accessibility-and-policy-pages.md) | Security, accessibility and policy pages | partly | partly | no | no | no | no |
| [F088-11](088-support-trust-and-policy-product/F088-11-support-assistant-answers-email-and-whatsapp-langu.md) | Support assistant (answers, email and WhatsApp, languages, analytics) | partly | n/a | n/a | n/a | n/a | n/a |
| [F088-99](088-support-trust-and-policy-product/F088-99-other-items.md) | Other items in Support, trust, and policy product | n/a | n/a | n/a | no | n/a | n/a |

## 89. Account and access components

[Area page](089-account-and-access-components/README.md)

| ID | Feature | Web | Desktop | Mobile | CLI | VS Code | Chrome |
|---|---|---|---|---|---|---|---|
| [F089-01](089-account-and-access-components/F089-01-sign-in-and-account-standing.md) | Sign-in and account standing | n/a | n/a | n/a | n/a | n/a | n/a |
| [F089-02](089-account-and-access-components/F089-02-sessions-and-device-sign-in-credentials.md) | Sessions and device sign-in credentials | n/a | n/a | n/a | n/a | n/a | n/a |
| [F089-03](089-account-and-access-components/F089-03-account-recovery-through-support.md) | Account recovery through support | n/a | n/a | n/a | n/a | n/a | n/a |
| [F089-04](089-account-and-access-components/F089-04-profile-preferences-terms-and-consent.md) | Profile, preferences, terms and consent | n/a | n/a | n/a | n/a | n/a | n/a |
| [F089-05](089-account-and-access-components/F089-05-workspaces-personal-and-team.md) | Workspaces (personal and team) | n/a | n/a | n/a | n/a | n/a | n/a |
| [F089-06](089-account-and-access-components/F089-06-members-invitations-groups-and-roles.md) | Members, invitations, groups and roles | n/a | n/a | n/a | n/a | n/a | n/a |
| [F089-07](089-account-and-access-components/F089-07-workspace-policy-enforcement.md) | Workspace policy enforcement | n/a | n/a | n/a | n/a | n/a | n/a |
| [F089-08](089-account-and-access-components/F089-08-enterprise-sign-in-and-directory-sync.md) | Enterprise sign-in and directory sync | n/a | n/a | n/a | n/a | n/a | n/a |
| [F089-09](089-account-and-access-components/F089-09-service-accounts-and-api-keys.md) | Service accounts and API keys | n/a | n/a | n/a | n/a | n/a | n/a |
| [F089-10](089-account-and-access-components/F089-10-pairing-a-second-device.md) | Pairing a second device | n/a | n/a | n/a | n/a | n/a | n/a |
| [F089-11](089-account-and-access-components/F089-11-deleting-and-exporting-account-data.md) | Deleting and exporting account data | n/a | n/a | n/a | n/a | n/a | n/a |
| [F089-12](089-account-and-access-components/F089-12-support-staff-access-to-customer-data.md) | Support staff access to customer data | n/a | n/a | n/a | n/a | n/a | n/a |
| [F089-99](089-account-and-access-components/F089-99-other-items.md) | Other items in Account and access components | n/a | n/a | n/a | no | n/a | n/a |

## 90. Conversation and synchronization components

[Area page](090-conversation-and-synchronization-components/README.md)

| ID | Feature | Web | Desktop | Mobile | CLI | VS Code | Chrome |
|---|---|---|---|---|---|---|---|
| [F090-01](090-conversation-and-synchronization-components/F090-01-saved-conversations-and-messages.md) | Saved conversations and messages | n/a | n/a | n/a | n/a | n/a | n/a |
| [F090-02](090-conversation-and-synchronization-components/F090-02-versions-branches-and-forks.md) | Versions, branches and forks | n/a | n/a | n/a | n/a | n/a | n/a |
| [F090-03](090-conversation-and-synchronization-components/F090-03-pin-star-archive-and-chat-settings.md) | Pin, star, archive and chat settings | n/a | n/a | n/a | n/a | n/a | n/a |
| [F090-04](090-conversation-and-synchronization-components/F090-04-automatic-chat-titles.md) | Automatic chat titles | n/a | n/a | n/a | n/a | n/a | n/a |
| [F090-05](090-conversation-and-synchronization-components/F090-05-composer-drafts.md) | Composer drafts | n/a | n/a | n/a | n/a | n/a | n/a |
| [F090-06](090-conversation-and-synchronization-components/F090-06-search-export-and-import.md) | Search, export and import | n/a | n/a | n/a | n/a | n/a | n/a |
| [F090-07](090-conversation-and-synchronization-components/F090-07-sharing-a-chat-by-link.md) | Sharing a chat by link | n/a | n/a | n/a | n/a | n/a | n/a |
| [F090-08](090-conversation-and-synchronization-components/F090-08-live-answer-stream-and-resume.md) | Live answer stream and resume | n/a | n/a | n/a | n/a | n/a | n/a |
| [F090-09](090-conversation-and-synchronization-components/F090-09-attempt-record-for-each-answer.md) | Attempt record for each answer | n/a | n/a | n/a | n/a | n/a | n/a |
| [F090-10](090-conversation-and-synchronization-components/F090-10-sync-between-devices.md) | Sync between devices | n/a | n/a | n/a | n/a | n/a | n/a |
| [F090-11](090-conversation-and-synchronization-components/F090-11-notifications-when-a-run-finishes.md) | Notifications when a run finishes | n/a | n/a | n/a | n/a | n/a | n/a |
| [F090-12](090-conversation-and-synchronization-components/F090-12-opening-a-link-to-a-chat-or-item.md) | Opening a link to a chat or item | n/a | n/a | n/a | n/a | n/a | n/a |

## 91. Model and inference components

[Area page](091-model-and-inference-components/README.md)

| ID | Feature | Web | Desktop | Mobile | CLI | VS Code | Chrome |
|---|---|---|---|---|---|---|---|
| [F091-01](091-model-and-inference-components/F091-01-model-catalog-providers-and-lifecycle.md) | Model catalog, providers and lifecycle | n/a | n/a | n/a | n/a | n/a | n/a |
| [F091-02](091-model-and-inference-components/F091-02-automatic-and-chosen-model-routing.md) | Automatic and chosen model routing | n/a | n/a | n/a | n/a | n/a | n/a |
| [F091-03](091-model-and-inference-components/F091-03-provider-calls-and-request-translation.md) | Provider calls and request translation | n/a | n/a | n/a | n/a | n/a | n/a |
| [F091-04](091-model-and-inference-components/F091-04-streaming-cancellation-and-time-limits.md) | Streaming, cancellation and time limits | n/a | n/a | n/a | n/a | n/a | n/a |
| [F091-05](091-model-and-inference-components/F091-05-retries-fallback-and-provider-errors.md) | Retries, fallback and provider errors | n/a | n/a | n/a | n/a | n/a | n/a |
| [F091-06](091-model-and-inference-components/F091-06-context-fitting-and-token-counting.md) | Context fitting and token counting | n/a | n/a | n/a | n/a | n/a | n/a |
| [F091-07](091-model-and-inference-components/F091-07-usage-cost-and-telemetry.md) | Usage, cost and telemetry | n/a | n/a | n/a | n/a | n/a | n/a |
| [F091-08](091-model-and-inference-components/F091-08-prompt-versions-and-prompt-caching.md) | Prompt versions and prompt caching | n/a | n/a | n/a | n/a | n/a | n/a |
| [F091-09](091-model-and-inference-components/F091-09-model-evaluation-and-rollout-gate.md) | Model evaluation and rollout gate | n/a | n/a | n/a | n/a | n/a | n/a |
| [F091-10](091-model-and-inference-components/F091-10-batch-and-deferred-inference.md) | Batch and deferred inference | n/a | n/a | n/a | n/a | n/a | n/a |

## 92. Tool-calling and agent-loop components

[Area page](092-tool-calling-and-agent-loop-components/README.md)

| ID | Feature | Web | Desktop | Mobile | CLI | VS Code | Chrome |
|---|---|---|---|---|---|---|---|
| [F092-01](092-tool-calling-and-agent-loop-components/F092-01-tool-list-risk-labels-and-tool-search.md) | Tool list, risk labels and tool search | n/a | n/a | n/a | n/a | n/a | n/a |
| [F092-02](092-tool-calling-and-agent-loop-components/F092-02-checking-tool-arguments-and-reading-tool-calls.md) | Checking tool arguments and reading tool calls | n/a | n/a | n/a | n/a | n/a | n/a |
| [F092-03](092-tool-calling-and-agent-loop-components/F092-03-running-tools-in-a-turn.md) | Running tools in a turn | n/a | n/a | n/a | n/a | n/a | n/a |
| [F092-04](092-tool-calling-and-agent-loop-components/F092-04-large-tool-results.md) | Large tool results | n/a | n/a | n/a | n/a | n/a | n/a |
| [F092-05](092-tool-calling-and-agent-loop-components/F092-05-approvals-and-pauses.md) | Approvals and pauses | n/a | n/a | n/a | n/a | n/a | n/a |
| [F092-06](092-tool-calling-and-agent-loop-components/F092-06-receipts-retries-and-outcome-checks.md) | Receipts, retries and outcome checks | n/a | n/a | n/a | n/a | n/a | n/a |
| [F092-07](092-tool-calling-and-agent-loop-components/F092-07-durable-runs-and-recovery.md) | Durable runs and recovery | n/a | n/a | n/a | n/a | n/a | n/a |
| [F092-08](092-tool-calling-and-agent-loop-components/F092-08-budgets-and-loop-limits.md) | Budgets and loop limits | n/a | n/a | n/a | n/a | n/a | n/a |
| [F092-09](092-tool-calling-and-agent-loop-components/F092-09-scheduled-unattended-runs.md) | Scheduled unattended runs | n/a | n/a | n/a | n/a | n/a | n/a |
| [F092-10](092-tool-calling-and-agent-loop-components/F092-10-agent-definitions-and-subagents.md) | Agent definitions and subagents | n/a | n/a | n/a | n/a | n/a | n/a |

## 93. Search, retrieval, and context components

[Area page](093-search-retrieval-and-context-components/README.md)

| ID | Feature | Web | Desktop | Mobile | CLI | VS Code | Chrome |
|---|---|---|---|---|---|---|---|
| [F093-01](093-search-retrieval-and-context-components/F093-01-per-turn-context-assembly.md) | Per-turn context assembly | n/a | n/a | n/a | n/a | n/a | n/a |
| [F093-02](093-search-retrieval-and-context-components/F093-02-instruction-order.md) | Instruction order | n/a | n/a | n/a | n/a | n/a | n/a |
| [F093-03](093-search-retrieval-and-context-components/F093-03-long-chat-summaries.md) | Long-chat summaries | n/a | n/a | n/a | n/a | n/a | n/a |
| [F093-04](093-search-retrieval-and-context-components/F093-04-recall-of-past-chats-and-project-files.md) | Recall of past chats and project files | n/a | n/a | n/a | n/a | n/a | n/a |
| [F093-05](093-search-retrieval-and-context-components/F093-05-building-the-search-index.md) | Building the search index | n/a | n/a | n/a | n/a | n/a | n/a |
| [F093-06](093-search-retrieval-and-context-components/F093-06-searching-your-indexed-content.md) | Searching your indexed content | n/a | n/a | n/a | n/a | n/a | n/a |
| [F093-07](093-search-retrieval-and-context-components/F093-07-web-search.md) | Web search | n/a | n/a | n/a | n/a | n/a | n/a |
| [F093-08](093-search-retrieval-and-context-components/F093-08-reading-a-web-page.md) | Reading a web page | n/a | n/a | n/a | n/a | n/a | n/a |
| [F093-09](093-search-retrieval-and-context-components/F093-09-ranking-and-de-duplicating-sources.md) | Ranking and de-duplicating sources | n/a | n/a | n/a | n/a | n/a | n/a |
| [F093-10](093-search-retrieval-and-context-components/F093-10-citations.md) | Citations | n/a | n/a | n/a | n/a | n/a | n/a |
| [F093-11](093-search-retrieval-and-context-components/F093-11-deep-research-runs.md) | Deep Research runs | n/a | n/a | n/a | n/a | n/a | n/a |
| [F093-12](093-search-retrieval-and-context-components/F093-12-knowledge-graph-or-wiki.md) | Knowledge graph or wiki | n/a | n/a | n/a | n/a | n/a | n/a |

## 94. Memory and personalization components

[Area page](094-memory-and-personalization-components/README.md)

| ID | Feature | Web | Desktop | Mobile | CLI | VS Code | Chrome |
|---|---|---|---|---|---|---|---|
| [F094-01](094-memory-and-personalization-components/F094-01-learn-facts-from-chats.md) | Learn facts from chats | n/a | n/a | n/a | n/a | n/a | n/a |
| [F094-02](094-memory-and-personalization-components/F094-02-explicit-remember-and-forget-commands.md) | Explicit remember and forget commands | n/a | n/a | n/a | n/a | n/a | n/a |
| [F094-03](094-memory-and-personalization-components/F094-03-manage-saved-memories-list-pin-delete.md) | Manage saved memories (list, pin, delete) | n/a | n/a | n/a | n/a | n/a | n/a |
| [F094-04](094-memory-and-personalization-components/F094-04-expiry-and-background-upkeep.md) | Expiry and background upkeep | n/a | n/a | n/a | n/a | n/a | n/a |
| [F094-05](094-memory-and-personalization-components/F094-05-use-memories-in-replies-retrieval-ranking-scope.md) | Use memories in replies (retrieval, ranking, scope) | n/a | n/a | n/a | n/a | n/a | n/a |
| [F094-06](094-memory-and-personalization-components/F094-06-import-and-export-memories.md) | Import and export memories | n/a | n/a | n/a | n/a | n/a | n/a |
| [F094-07](094-memory-and-personalization-components/F094-07-personalization-source-choices-and-never-remember.md) | Personalization source choices and never-remember rules | n/a | n/a | n/a | n/a | n/a | n/a |
| [F094-08](094-memory-and-personalization-components/F094-08-attribution-of-replies-to-memories-and-past-chats.md) | Attribution of replies to memories and past chats | n/a | n/a | n/a | n/a | n/a | n/a |
| [F094-09](094-memory-and-personalization-components/F094-09-personal-recap-and-scheduled-run-context.md) | Personal recap and scheduled-run context | n/a | n/a | n/a | n/a | n/a | n/a |
| [F094-10](094-memory-and-personalization-components/F094-10-agent-specific-memory-and-writing-style-profile-no.md) | Agent-specific memory and writing-style profile (not built) | n/a | n/a | n/a | n/a | n/a | n/a |

## 95. File and Library components

[Area page](095-file-and-library-components/README.md)

| ID | Feature | Web | Desktop | Mobile | CLI | VS Code | Chrome |
|---|---|---|---|---|---|---|---|
| [F095-01](095-file-and-library-components/F095-01-upload-a-file-two-steps-resumable-for-large-files.md) | Upload a file (two steps, resumable for large files) | n/a | n/a | n/a | n/a | n/a | n/a |
| [F095-02](095-file-and-library-components/F095-02-safety-checks-on-uploads-content-inspection-and-ma.md) | Safety checks on uploads (content inspection and malware scan) | n/a | n/a | n/a | n/a | n/a | n/a |
| [F095-03](095-file-and-library-components/F095-03-reading-files-for-the-model-text-scanned-pages-pic.md) | Reading files for the model (text, scanned pages, pictures) | n/a | n/a | n/a | n/a | n/a | n/a |
| [F095-04](095-file-and-library-components/F095-04-audio-and-video.md) | Audio and video | n/a | n/a | n/a | n/a | n/a | n/a |
| [F095-05](095-file-and-library-components/F095-05-library-catalog-and-storage-use.md) | Library catalog and storage use | n/a | n/a | n/a | n/a | n/a | n/a |
| [F095-06](095-file-and-library-components/F095-06-folders-and-connected-sources.md) | Folders and connected sources | n/a | n/a | n/a | n/a | n/a | n/a |
| [F095-07](095-file-and-library-components/F095-07-versions-sharing-and-access.md) | Versions, sharing and access | n/a | n/a | n/a | n/a | n/a | n/a |
| [F095-08](095-file-and-library-components/F095-08-delete-trash-and-restore.md) | Delete, trash and restore | n/a | n/a | n/a | n/a | n/a | n/a |
| [F095-09](095-file-and-library-components/F095-09-download-and-export.md) | Download and export | n/a | n/a | n/a | n/a | n/a | n/a |

## 96. Artifact and generated-application components

[Area page](096-artifact-and-generated-application-components/README.md)

| ID | Feature | Web | Desktop | Mobile | CLI | VS Code | Chrome |
|---|---|---|---|---|---|---|---|
| [F096-01](096-artifact-and-generated-application-components/F096-01-account-wide-artifact-index.md) | Account-wide artifact index | n/a | n/a | n/a | n/a | n/a | n/a |
| [F096-02](096-artifact-and-generated-application-components/F096-02-artifact-version-store.md) | Artifact version store | n/a | n/a | n/a | n/a | n/a | n/a |
| [F096-03](096-artifact-and-generated-application-components/F096-03-collaboration-comments-and-edit-suggestions.md) | Collaboration, comments and edit suggestions | n/a | n/a | n/a | n/a | n/a | n/a |
| [F096-04](096-artifact-and-generated-application-components/F096-04-office-and-pdf-file-generation.md) | Office and PDF file generation | n/a | n/a | n/a | n/a | n/a | n/a |
| [F096-05](096-artifact-and-generated-application-components/F096-05-export-to-markdown-pdf-and-word-in-the-browser.md) | Export to Markdown, PDF and Word in the browser | n/a | n/a | n/a | n/a | n/a | n/a |
| [F096-06](096-artifact-and-generated-application-components/F096-06-live-preview-in-an-isolated-sandbox.md) | Live preview in an isolated sandbox | n/a | n/a | n/a | n/a | n/a | n/a |
| [F096-07](096-artifact-and-generated-application-components/F096-07-app-data-storage.md) | App data storage | n/a | n/a | n/a | n/a | n/a | n/a |
| [F096-08](096-artifact-and-generated-application-components/F096-08-connected-data-for-apps-services-and-viewer-sign-i.md) | Connected data for apps (services and viewer sign-in) | n/a | n/a | n/a | n/a | n/a | n/a |
| [F096-09](096-artifact-and-generated-application-components/F096-09-publishing-to-a-hosted-link.md) | Publishing to a hosted link | n/a | n/a | n/a | n/a | n/a | n/a |
| [F096-10](096-artifact-and-generated-application-components/F096-10-templates-and-design-system-assets.md) | Templates and design-system assets | n/a | n/a | n/a | n/a | n/a | n/a |

## 97. Media and realtime components

[Area page](097-media-and-realtime-components/README.md)

| ID | Feature | Web | Desktop | Mobile | CLI | VS Code | Chrome |
|---|---|---|---|---|---|---|---|
| [F097-99](097-media-and-realtime-components/F097-99-other-items.md) | Other items in Media and realtime components | n/a | n/a | n/a | n/a | n/a | n/a |

## 98. Integration and extensibility components

[Area page](098-integration-and-extensibility-components/README.md)

| ID | Feature | Web | Desktop | Mobile | CLI | VS Code | Chrome |
|---|---|---|---|---|---|---|---|
| [F098-01](098-integration-and-extensibility-components/F098-01-connect-a-service-account.md) | Connect a service account | n/a | n/a | n/a | n/a | n/a | n/a |
| [F098-02](098-integration-and-extensibility-components/F098-02-keep-connections-working.md) | Keep connections working | n/a | n/a | n/a | n/a | n/a | n/a |
| [F098-03](098-integration-and-extensibility-components/F098-03-use-a-connected-service-in-chat.md) | Use a connected service in chat | n/a | n/a | n/a | n/a | n/a | n/a |
| [F098-04](098-integration-and-extensibility-components/F098-04-connect-mcp-servers-and-show-their-interactive-app.md) | Connect MCP servers and show their interactive apps | n/a | n/a | n/a | n/a | n/a | n/a |
| [F098-05](098-integration-and-extensibility-components/F098-05-let-other-tools-use-this-product.md) | Let other tools use this product | n/a | n/a | n/a | n/a | n/a | n/a |
| [F098-06](098-integration-and-extensibility-components/F098-06-receive-events-from-outside-services.md) | Receive events from outside services | n/a | n/a | n/a | n/a | n/a | n/a |
| [F098-07](098-integration-and-extensibility-components/F098-07-connector-search-index-and-private-network-bridge.md) | Connector search index and private network bridge (not built) | n/a | n/a | n/a | n/a | n/a | n/a |
| [F098-08](098-integration-and-extensibility-components/F098-08-find-and-install-plugins.md) | Find and install plugins | n/a | n/a | n/a | n/a | n/a | n/a |
| [F098-09](098-integration-and-extensibility-components/F098-09-plugin-trust-and-organization-rollout.md) | Plugin trust and organization rollout | n/a | n/a | n/a | n/a | n/a | n/a |
| [F098-10](098-integration-and-extensibility-components/F098-10-skills-and-commands.md) | Skills and commands | n/a | n/a | n/a | n/a | n/a | n/a |
| [F098-11](098-integration-and-extensibility-components/F098-11-automation-hooks.md) | Automation hooks | n/a | n/a | n/a | n/a | n/a | n/a |

## 99. Coding and local-runtime components

[Area page](099-coding-and-local-runtime-components/README.md)

| ID | Feature | Web | Desktop | Mobile | CLI | VS Code | Chrome |
|---|---|---|---|---|---|---|---|
| [F099-01](099-coding-and-local-runtime-components/F099-01-a.md) | a | n/a | n/a | n/a | n/a | n/a | n/a |
| [F099-99](099-coding-and-local-runtime-components/F099-99-other-items.md) | Other items in Coding and local-runtime components | n/a | n/a | n/a | n/a | n/a | n/a |

## 100. Commercial and administrative components

[Area page](100-commercial-and-administrative-components/README.md)

| ID | Feature | Web | Desktop | Mobile | CLI | VS Code | Chrome |
|---|---|---|---|---|---|---|---|
| [F100-01](100-commercial-and-administrative-components/F100-01-plans-prices-and-what-a-plan-allows.md) | Plans, prices and what a plan allows | n/a | n/a | n/a | n/a | n/a | n/a |
| [F100-02](100-commercial-and-administrative-components/F100-02-limits-rate-and-spend-controls.md) | Limits, rate and spend controls | n/a | n/a | n/a | n/a | n/a | n/a |
| [F100-03](100-commercial-and-administrative-components/F100-03-metered-usage-ledger-reserve-settle-release-cost.md) | Metered usage ledger (reserve, settle, release, cost) | n/a | n/a | n/a | n/a | n/a | n/a |
| [F100-04](100-commercial-and-administrative-components/F100-04-buying-a-plan-and-paying.md) | Buying a plan and paying | n/a | n/a | n/a | n/a | n/a | n/a |
| [F100-05](100-commercial-and-administrative-components/F100-05-mobile-store-purchases-apple-and-google.md) | Mobile store purchases (Apple and Google) | n/a | n/a | n/a | n/a | n/a | n/a |
| [F100-06](100-commercial-and-administrative-components/F100-06-invoices-refunds-and-disputes.md) | Invoices, refunds and disputes | n/a | n/a | n/a | n/a | n/a | n/a |
| [F100-07](100-commercial-and-administrative-components/F100-07-promotions-and-referrals.md) | Promotions and referrals | n/a | n/a | n/a | n/a | n/a | n/a |
| [F100-08](100-commercial-and-administrative-components/F100-08-seats-team-admin-and-admin-api.md) | Seats, team admin and admin API | n/a | n/a | n/a | n/a | n/a | n/a |
| [F100-09](100-commercial-and-administrative-components/F100-09-usage-reporting-and-export.md) | Usage reporting and export | n/a | n/a | n/a | n/a | n/a | n/a |
| [F100-10](100-commercial-and-administrative-components/F100-10-enterprise-contracts.md) | Enterprise contracts | n/a | n/a | n/a | n/a | n/a | n/a |
| [F100-11](100-commercial-and-administrative-components/F100-11-support-cases.md) | Support cases | n/a | n/a | n/a | n/a | n/a | n/a |
| [F100-12](100-commercial-and-administrative-components/F100-12-audit-trail.md) | Audit trail | n/a | n/a | n/a | n/a | n/a | n/a |

## 101. Shared package boundaries

[Area page](101-shared-package-boundaries/README.md)

| ID | Feature | Web | Desktop | Mobile | CLI | VS Code | Chrome |
|---|---|---|---|---|---|---|---|
| [F101-01](101-shared-package-boundaries/F101-01-shared-request-and-response-shapes.md) | Shared request and response shapes | n/a | n/a | n/a | n/a | n/a | n/a |
| [F101-02](101-shared-package-boundaries/F101-02-shared-events-notifications-content-blocks-errors.md) | Shared events, notifications, content blocks, errors and identifiers | n/a | n/a | n/a | n/a | n/a | n/a |
| [F101-03](101-shared-package-boundaries/F101-03-plan-capability-model-and-policy-decisions.md) | Plan, capability, model and policy decisions | n/a | n/a | n/a | n/a | n/a | n/a |
| [F101-04](101-shared-package-boundaries/F101-04-sign-in-api-and-streaming-clients.md) | Sign-in, API and streaming clients | n/a | n/a | n/a | n/a | n/a | n/a |
| [F101-05](101-shared-package-boundaries/F101-05-conversation-state-sync-and-agent-tasks.md) | Conversation state, sync and agent tasks | n/a | n/a | n/a | n/a | n/a | n/a |
| [F101-06](101-shared-package-boundaries/F101-06-tools-approvals-skills-and-the-coding-session-prot.md) | Tools, approvals, skills and the coding-session protocol | n/a | n/a | n/a | n/a | n/a | n/a |
| [F101-07](101-shared-package-boundaries/F101-07-design-tokens-ui-primitives-text-and-markdown.md) | Design tokens, UI primitives, text and Markdown | n/a | n/a | n/a | n/a | n/a | n/a |
| [F101-08](101-shared-package-boundaries/F101-08-telemetry-configuration-security-helpers-and-packa.md) | Telemetry, configuration, security helpers and package runtimes | n/a | n/a | n/a | n/a | n/a | n/a |
| [F101-99](101-shared-package-boundaries/F101-99-other-items.md) | Other items in Shared package boundaries | n/a | n/a | n/a | no | partly | n/a |

## 102. Runtime inventory

[Area page](102-runtime-inventory/README.md)

| ID | Feature | Web | Desktop | Mobile | CLI | VS Code | Chrome |
|---|---|---|---|---|---|---|---|
| [F102-01](102-runtime-inventory/F102-01-cloud-chat-answers-streamed.md) | Cloud chat answers, streamed | n/a | n/a | n/a | n/a | n/a | n/a |
| [F102-02](102-runtime-inventory/F102-02-durable-agent-runs-and-deep-research.md) | Durable agent runs and deep research | n/a | n/a | n/a | n/a | n/a | n/a |
| [F102-03](102-runtime-inventory/F102-03-background-jobs-schedules-connector-sync-and-index.md) | Background jobs, schedules, connector sync and indexing | n/a | n/a | n/a | n/a | n/a | n/a |
| [F102-04](102-runtime-inventory/F102-04-cloud-code-sandbox-cloud-browser-and-cloud-compute.md) | Cloud code sandbox, cloud browser and cloud computer | n/a | n/a | n/a | n/a | n/a | n/a |
| [F102-05](102-runtime-inventory/F102-05-desktop-app-shell-and-its-local-helper.md) | Desktop app shell and its local helper | n/a | n/a | n/a | n/a | n/a | n/a |
| [F102-06](102-runtime-inventory/F102-06-local-commands-and-their-sandbox.md) | Local commands and their sandbox | n/a | n/a | n/a | n/a | n/a | n/a |
| [F102-07](102-runtime-inventory/F102-07-command-line-app.md) | Command-line app | n/a | n/a | n/a | n/a | n/a | n/a |
| [F102-08](102-runtime-inventory/F102-08-on-device-model-on-the-phone.md) | On-device model on the phone | n/a | n/a | n/a | n/a | n/a | n/a |
| [F102-09](102-runtime-inventory/F102-09-editor-and-browser-extensions.md) | Editor and browser extensions | n/a | n/a | n/a | n/a | n/a | n/a |
| [F102-10](102-runtime-inventory/F102-10-mobile-app-and-phone-to-desktop-relay.md) | Mobile app and phone-to-desktop relay | n/a | n/a | n/a | n/a | n/a | n/a |
| [F102-11](102-runtime-inventory/F102-11-live-voice-sessions.md) | Live voice sessions | n/a | n/a | n/a | n/a | n/a | n/a |
| [F102-12](102-runtime-inventory/F102-12-published-artifacts-and-their-sandbox.md) | Published artifacts and their sandbox | n/a | n/a | n/a | n/a | n/a | n/a |

## 103. Data and persistence categories

[Area page](103-data-and-persistence-categories/README.md)

| ID | Feature | Web | Desktop | Mobile | CLI | VS Code | Chrome |
|---|---|---|---|---|---|---|---|
| [F103-01](103-data-and-persistence-categories/F103-01-account-and-sign-in-identity.md) | Account and sign-in identity | n/a | n/a | n/a | n/a | n/a | n/a |
| [F103-02](103-data-and-persistence-categories/F103-02-workspaces-members-and-policy.md) | Workspaces, members and policy | n/a | n/a | n/a | n/a | n/a | n/a |
| [F103-03](103-data-and-persistence-categories/F103-03-chats-branches-and-memory.md) | Chats, branches and memory | n/a | n/a | n/a | n/a | n/a | n/a |
| [F103-04](103-data-and-persistence-categories/F103-04-projects-files-and-library.md) | Projects, files and Library | n/a | n/a | n/a | n/a | n/a | n/a |
| [F103-05](103-data-and-persistence-categories/F103-05-generated-content-sharing-and-publishing.md) | Generated content, sharing and publishing | n/a | n/a | n/a | n/a | n/a | n/a |
| [F103-06](103-data-and-persistence-categories/F103-06-agent-runs-tasks-and-automation.md) | Agent runs, tasks and automation | n/a | n/a | n/a | n/a | n/a | n/a |
| [F103-07](103-data-and-persistence-categories/F103-07-connectors-and-credentials.md) | Connectors and credentials | n/a | n/a | n/a | n/a | n/a | n/a |
| [F103-08](103-data-and-persistence-categories/F103-08-notifications-and-feedback.md) | Notifications and feedback | n/a | n/a | n/a | n/a | n/a | n/a |
| [F103-09](103-data-and-persistence-categories/F103-09-billing-plans-and-usage.md) | Billing, plans and usage | n/a | n/a | n/a | n/a | n/a | n/a |
| [F103-10](103-data-and-persistence-categories/F103-10-audit-consent-data-rights-and-erasure.md) | Audit, consent, data rights and erasure | n/a | n/a | n/a | n/a | n/a | n/a |

## 104. Named technology options-not claims about competitor internals

[Area page](104-named-technology-options-not-claims-about-competitor-interna/README.md)

| ID | Feature | Web | Desktop | Mobile | CLI | VS Code | Chrome |
|---|---|---|---|---|---|---|---|
| [F104-01](104-named-technology-options-not-claims-about-competitor-interna/F104-01-chat-answers-formatting-code-math-diagrams-and-emb.md) | Chat answers: formatting, code, math, diagrams and embedded app cards | n/a | n/a | n/a | n/a | n/a | n/a |
| [F104-02](104-named-technology-options-not-claims-about-competitor-interna/F104-02-artifacts-documents-code-charts-slides-images-and.md) | Artifacts: documents, code, charts, slides, images, and two items not built | n/a | n/a | n/a | n/a | n/a | n/a |
| [F104-03](104-named-technology-options-not-claims-about-competitor-interna/F104-03-files-and-pdfs-reading-pdfs-and-storing-uploads.md) | Files and PDFs: reading PDFs and storing uploads | n/a | n/a | n/a | n/a | n/a | n/a |
| [F104-04](104-named-technology-options-not-claims-about-competitor-interna/F104-04-live-updates-live-voice-and-co-editing-not-built.md) | Live updates, live voice and co-editing (not built) | n/a | n/a | n/a | n/a | n/a | n/a |
| [F104-05](104-named-technology-options-not-claims-about-competitor-interna/F104-05-native-apps-and-cli-shells.md) | Native apps and CLI shells | n/a | n/a | n/a | n/a | n/a | n/a |
| [F104-06](104-named-technology-options-not-claims-about-competitor-interna/F104-06-on-device-data-and-on-device-models.md) | On-device data and on-device models | n/a | n/a | n/a | n/a | n/a | n/a |
| [F104-07](104-named-technology-options-not-claims-about-competitor-interna/F104-07-search-and-stored-knowledge.md) | Search and stored knowledge | n/a | n/a | n/a | n/a | n/a | n/a |
| [F104-08](104-named-technology-options-not-claims-about-competitor-interna/F104-08-background-jobs-and-durable-agent-runs.md) | Background jobs and durable agent runs | n/a | n/a | n/a | n/a | n/a | n/a |
| [F104-09](104-named-technology-options-not-claims-about-competitor-interna/F104-09-cloud-code-sandbox-and-browser-automation.md) | Cloud code sandbox and browser automation | n/a | n/a | n/a | n/a | n/a | n/a |
| [F104-10](104-named-technology-options-not-claims-about-competitor-interna/F104-10-accounts-payments-encryption-keys-monitoring-and-r.md) | Accounts, payments, encryption keys, monitoring and release builds | n/a | n/a | n/a | n/a | n/a | n/a |
| [F104-99](104-named-technology-options-not-claims-about-competitor-interna/F104-99-other-items.md) | Other items in Named technology options-not claims about competitor internals | n/a | n/a | n/a | n/a | n/a | n/a |

## 105. Developer platform and console

[Area page](105-developer-platform-and-console/README.md)

| ID | Feature | Web | Desktop | Mobile | CLI | VS Code | Chrome |
|---|---|---|---|---|---|---|---|
| [F105-01](105-developer-platform-and-console/F105-01-projects-with-monthly-credit-limits.md) | Projects with monthly credit limits | built | built | n/a | n/a | n/a | n/a |
| [F105-02](105-developer-platform-and-console/F105-02-api-keys.md) | API keys | built | built | n/a | n/a | n/a | n/a |
| [F105-03](105-developer-platform-and-console/F105-03-service-accounts-workspace-admin.md) | Service accounts (workspace admin) | built | built | n/a | n/a | n/a | n/a |
| [F105-04](105-developer-platform-and-console/F105-04-model-list-and-deprecation-notices.md) | Model list and deprecation notices | built | built | n/a | built | n/a | n/a |
| [F105-05](105-developer-platform-and-console/F105-05-try-a-request-in-the-browser.md) | Try a request in the browser | built | built | n/a | n/a | n/a | n/a |
| [F105-06](105-developer-platform-and-console/F105-06-prompt-templates-versions-and-test-cases.md) | Prompt templates, versions and test cases | partly | partly | n/a | partly | n/a | n/a |
| [F105-07](105-developer-platform-and-console/F105-07-request-logs-and-usage.md) | Request logs and usage | partly | partly | n/a | built | n/a | n/a |
| [F105-08](105-developer-platform-and-console/F105-08-rate-limits-and-budget-caps.md) | Rate limits and budget caps | built | built | n/a | built | n/a | n/a |
| [F105-09](105-developer-platform-and-console/F105-09-webhooks.md) | Webhooks | built | built | n/a | n/a | n/a | n/a |
| [F105-10](105-developer-platform-and-console/F105-10-docs-reference-and-support.md) | Docs, reference and support | built | built | n/a | partly | n/a | n/a |
| [F105-11](105-developer-platform-and-console/F105-11-plugin-testing-and-publishing.md) | Plugin testing and publishing | built | built | n/a | built | n/a | n/a |
| [F105-12](105-developer-platform-and-console/F105-12-inspectors-and-data-tools-not-built.md) | Inspectors and data tools (not built) | partly | partly | n/a | n/a | n/a | n/a |

## 106. Office, collaboration-channel, and email surfaces

[Area page](106-office-collaboration-channel-and-email-surfaces/README.md)

| ID | Feature | Web | Desktop | Mobile | CLI | VS Code | Chrome |
|---|---|---|---|---|---|---|---|
| [F106-01](106-office-collaboration-channel-and-email-surfaces/F106-01-office-add-in-assistant-pane-word-excel-powerpoint.md) | Office add-in assistant pane (Word, Excel, PowerPoint, Outlook) | no | no | n/a | n/a | n/a | n/a |
| [F106-02](106-office-collaboration-channel-and-email-surfaces/F106-02-google-docs-sheets-and-slides-assistant.md) | Google Docs, Sheets and Slides assistant | no | no | n/a | n/a | n/a | n/a |
| [F106-03](106-office-collaboration-channel-and-email-surfaces/F106-03-selection-tracked-edits-protected-ranges-and-cross.md) | Selection, tracked edits, protected ranges and cross-file references in host documents | no | no | n/a | n/a | n/a | no |
| [F106-04](106-office-collaboration-channel-and-email-surfaces/F106-04-handoff-between-host-apps-and-the-standalone-app.md) | Handoff between host apps and the standalone app | no | no | n/a | n/a | n/a | no |
| [F106-05](106-office-collaboration-channel-and-email-surfaces/F106-05-slack-direct-message-assistant.md) | Slack direct-message assistant | partly | no | n/a | n/a | n/a | n/a |
| [F106-06](106-office-collaboration-channel-and-email-surfaces/F106-06-slack-channel-agent-and-mention-to-task.md) | Slack channel agent and mention-to-task | partly | no | n/a | n/a | n/a | n/a |
| [F106-07](106-office-collaboration-channel-and-email-surfaces/F106-07-per-channel-controls-and-approvals-in-slack.md) | Per-channel controls and approvals in Slack | built | built | n/a | n/a | n/a | n/a |
| [F106-08](106-office-collaboration-channel-and-email-surfaces/F106-08-thread-continuity.md) | Thread continuity | built | built | n/a | n/a | n/a | n/a |
| [F106-09](106-office-collaboration-channel-and-email-surfaces/F106-09-microsoft-teams-assistant.md) | Microsoft Teams assistant | no | no | n/a | n/a | n/a | n/a |
| [F106-10](106-office-collaboration-channel-and-email-surfaces/F106-10-email-to-agent.md) | Email-to-agent | no | no | n/a | n/a | n/a | n/a |
| [F106-11](106-office-collaboration-channel-and-email-surfaces/F106-11-results-in-the-main-app.md) | Results in the main app | built | built | n/a | n/a | n/a | n/a |

## 107. Discovery, social, and public-content products

[Area page](107-discovery-social-and-public-content-products/README.md)

| ID | Feature | Web | Desktop | Mobile | CLI | VS Code | Chrome |
|---|---|---|---|---|---|---|---|
| [F107-01](107-discovery-social-and-public-content-products/F107-01-personal-discovery-feed-topics-and-feed-tuning.md) | Personal discovery feed, topics and feed tuning | no | no | no | n/a | n/a | n/a |
| [F107-02](107-discovery-social-and-public-content-products/F107-02-news-and-research-collections-licensed-content.md) | News and research collections, licensed content | no | no | no | n/a | n/a | n/a |
| [F107-03](107-discovery-social-and-public-content-products/F107-03-curated-gallery-examples-and-prompt-reuse.md) | Curated gallery examples and prompt reuse | built | n/a | no | n/a | n/a | n/a |
| [F107-04](107-discovery-social-and-public-content-products/F107-04-public-gallery-of-user-work-artifacts-generated-ap.md) | Public gallery of user work (artifacts, generated apps, images and video) | no | no | no | n/a | n/a | n/a |
| [F107-05](107-discovery-social-and-public-content-products/F107-05-creator-profiles-and-following.md) | Creator profiles and following | no | no | no | n/a | n/a | n/a |
| [F107-06](107-discovery-social-and-public-content-products/F107-06-favorites-and-saved-items.md) | Favorites and saved items | no | no | no | n/a | n/a | n/a |
| [F107-07](107-discovery-social-and-public-content-products/F107-07-shared-chats-read-copy-into-my-account-and-attribu.md) | Shared chats: read, copy into my account, and attribution | built | built | built | partly | n/a | n/a |
| [F107-08](107-discovery-social-and-public-content-products/F107-08-comments-blocking-and-muting.md) | Comments, blocking and muting | no | no | partly | n/a | n/a | n/a |
| [F107-09](107-discovery-social-and-public-content-products/F107-09-reporting-harmful-content.md) | Reporting harmful content | built | built | built | no | no | no |
| [F107-10](107-discovery-social-and-public-content-products/F107-10-sponsored-content-labels-and-paid-ranking-rules.md) | Sponsored content labels and paid ranking rules | n/a | n/a | n/a | n/a | n/a | n/a |
| [F107-11](107-discovery-social-and-public-content-products/F107-11-publisher-and-partner-programs.md) | Publisher and partner programs | partly | partly | no | built | n/a | n/a |
| [F107-12](107-discovery-social-and-public-content-products/F107-12-moderation-queue-for-platform-staff.md) | Moderation queue for platform staff | built | built | n/a | n/a | n/a | n/a |

## 108. Specialist workspaces

[Area page](108-specialist-workspaces/README.md)

| ID | Feature | Web | Desktop | Mobile | CLI | VS Code | Chrome |
|---|---|---|---|---|---|---|---|
| [F108-01](108-specialist-workspaces/F108-01-bank-accounts-and-spending-dashboard.md) | Bank accounts and spending dashboard | partly | partly | partly | n/a | n/a | no |
| [F108-02](108-specialist-workspaces/F108-02-budgets-net-worth-credit-and-financial-document-ex.md) | Budgets, net worth, credit and financial document explanation (not built) | no | no | no | n/a | n/a | no |
| [F108-03](108-specialist-workspaces/F108-03-deep-research-workspaces-finance-company-legal-sci.md) | Deep research workspaces (finance, company, legal, science) | built | built | built | n/a | n/a | no |
| [F108-04](108-specialist-workspaces/F108-04-financial-filings-analysis-and-source-library-not.md) | Financial filings analysis and source library (not built) | no | no | no | n/a | n/a | no |
| [F108-05](108-specialist-workspaces/F108-05-health-record-workspace-health-space-healthex.md) | Health-record workspace (Health space, HealthEx) | partly | partly | no | n/a | n/a | no |
| [F108-06](108-specialist-workspaces/F108-06-health-features-not-built-timeline-lab-explanation.md) | Health features not built (timeline, lab explanation, wearables, appointment prep) | no | no | no | n/a | n/a | no |
| [F108-07](108-specialist-workspaces/F108-07-contract-review-and-legal-matters.md) | Contract review and legal matters | partly | partly | partly | n/a | n/a | partly |
| [F108-08](108-specialist-workspaces/F108-08-reproducible-research-environments-code-and-notebo.md) | Reproducible research environments (code and notebooks) | built | built | no | n/a | n/a | no |
| [F108-09](108-specialist-workspaces/F108-09-study-mode-learn-practise-review.md) | Study mode (learn, practise, review) | built | built | built | n/a | n/a | no |
| [F108-10](108-specialist-workspaces/F108-10-sales-support-hr-and-marketing-workflows.md) | Sales, support, HR and marketing workflows | built | built | partly | n/a | n/a | partly |
| [F108-11](108-specialist-workspaces/F108-11-shopping-comparisons-and-travel-planning.md) | Shopping comparisons and travel planning | built | built | partly | n/a | n/a | built |
| [F108-12](108-specialist-workspaces/F108-12-items-with-no-code-found-business-operations-cad-v.md) | Items with no code found (business operations, CAD, virtual try-on, voice agents) | no | no | no | n/a | n/a | no |

## 109. Optional native and ambient extensions

[Area page](109-optional-native-and-ambient-extensions/README.md)

| ID | Feature | Web | Desktop | Mobile | CLI | VS Code | Chrome |
|---|---|---|---|---|---|---|---|
| [F109-01](109-optional-native-and-ambient-extensions/F109-01-menu-bar-quick-menu-desktop.md) | Menu-bar quick menu (desktop) | n/a | built | no | n/a | n/a | n/a |
| [F109-02](109-optional-native-and-ambient-extensions/F109-02-screen-and-window-capture-to-chat-desktop-shortcut.md) | Screen and window capture to chat (desktop shortcuts) | n/a | built | n/a | n/a | n/a | built |
| [F109-03](109-optional-native-and-ambient-extensions/F109-03-compact-floating-quick-ask-panel.md) | Compact floating Quick Ask panel | n/a | built | no | n/a | n/a | built |
| [F109-04](109-optional-native-and-ambient-extensions/F109-04-global-dictation-from-anywhere-desktop-and-phone.md) | Global dictation from anywhere (desktop and phone) | n/a | built | built | n/a | n/a | no |
| [F109-05](109-optional-native-and-ambient-extensions/F109-05-phone-home-screen-widgets-and-hardware-button.md) | Phone home-screen widgets and hardware button | n/a | no | partly | n/a | n/a | no |
| [F109-06](109-optional-native-and-ambient-extensions/F109-06-siri-and-headset-invocation-phone.md) | Siri and headset invocation (phone) | n/a | no | built | n/a | n/a | n/a |
| [F109-07](109-optional-native-and-ambient-extensions/F109-07-desktop-companion-pairing-phone-controls-desktop-w.md) | Desktop companion pairing (phone controls desktop work) | n/a | built | built | n/a | built | n/a |
| [F109-08](109-optional-native-and-ambient-extensions/F109-08-on-device-model-library-download-storage-delete.md) | On-device model library (download, storage, delete) | n/a | n/a | built | no | no | n/a |
| [F109-09](109-optional-native-and-ambient-extensions/F109-09-on-device-runtime-controls-and-health.md) | On-device runtime controls and health | n/a | n/a | built | no | no | n/a |
| [F109-10](109-optional-native-and-ambient-extensions/F109-10-on-device-performance-dashboard.md) | On-device performance dashboard | n/a | n/a | partly | no | no | n/a |
| [F109-11](109-optional-native-and-ambient-extensions/F109-11-hybrid-local-and-cloud-task-and-approval-before-cl.md) | Hybrid local and cloud task, and approval before cloud escalation | n/a | n/a | no | no | no | n/a |
| [F109-12](109-optional-native-and-ambient-extensions/F109-12-channels-not-built-yet-lock-screen-selected-text-r.md) | Channels not built yet (lock screen, selected-text rewrite, phone calls, messaging, wearables, spatial) | partly | built | no | n/a | n/a | n/a |
| [F109-99](109-optional-native-and-ambient-extensions/F109-99-other-items.md) | Other items in Optional native and ambient extensions | n/a | n/a | n/a | n/a | n/a | n/a |

## 110. Cross-product experiences to include in the product map

[Area page](110-cross-product-experiences-to-include-in-the-product-map/README.md)

| ID | Feature | Web | Desktop | Mobile | CLI | VS Code | Chrome |
|---|---|---|---|---|---|---|---|
| [F110-01](110-cross-product-experiences-to-include-in-the-product-map/F110-01-editable-chat-documents-and-slide-decks.md) | Editable chat documents and slide decks | partly | partly | partly | no | no | partly |
| [F110-02](110-cross-product-experiences-to-include-in-the-product-map/F110-02-spreadsheet-analysis-charts-and-reports.md) | Spreadsheet analysis, charts and reports | partly | partly | partly | no | no | no |
| [F110-03](110-cross-product-experiences-to-include-in-the-product-map/F110-03-research-outputs-audio-overview-and-interactive-pa.md) | Research outputs: audio overview and interactive page | partly | partly | partly | no | no | no |
| [F110-04](110-cross-product-experiences-to-include-in-the-product-map/F110-04-image-to-video.md) | Image to video | partly | partly | partly | no | n/a | no |
| [F110-05](110-cross-product-experiences-to-include-in-the-product-map/F110-05-voice-requests-that-start-work-or-make-documents.md) | Voice requests that start work or make documents | built | built | partly | built | no | no |
| [F110-06](110-cross-product-experiences-to-include-in-the-product-map/F110-06-projects-saved-sources-and-answers.md) | Projects: saved sources and answers | partly | partly | partly | partly | partly | partly |
| [F110-07](110-cross-product-experiences-to-include-in-the-product-map/F110-07-skills-and-routines-from-a-finished-task.md) | Skills and routines from a finished task | partly | partly | no | partly | no | no |
| [F110-08](110-cross-product-experiences-to-include-in-the-product-map/F110-08-email-and-github-mentions-start-tracked-work.md) | Email and GitHub mentions start tracked work | partly | partly | no | partly | no | no |
| [F110-09](110-cross-product-experiences-to-include-in-the-product-map/F110-09-cloud-coding-sessions.md) | Cloud coding sessions | partly | partly | partly | partly | partly | no |
| [F110-10](110-cross-product-experiences-to-include-in-the-product-map/F110-10-moving-work-between-devices.md) | Moving work between devices | built | built | built | partly | built | n/a |
| [F110-11](110-cross-product-experiences-to-include-in-the-product-map/F110-11-usage-limit-recovery-and-reconnecting-a-connected.md) | Usage limit recovery and reconnecting a connected account | partly | partly | partly | partly | built | built |
| [F110-12](110-cross-product-experiences-to-include-in-the-product-map/F110-12-sharing-forking-and-publishing.md) | Sharing, forking and publishing | partly | partly | partly | no | no | no |
