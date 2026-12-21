# Founder decisions of 2026-12-04

Status: Current
Owner: Founder
Last updated: 2026-12-21

Decisions the founder made on 2026-12-04. Where the code or another repository document enforces
or states one, that owner is named and wins on detail.

## Web

- **D-2026-12-04-01 The cookie banner floats over the page.** The banner is a card with rounded
  corners that spans the page from left to right with a gap on every side, not a corner card and
  not a bar attached to the window edges. It sits on top of the page: the app shells (`/chat` and
  everything in `WebAppShell`) no longer end above it, so nothing on those screens moves while it
  is up, and the card covers what is under it until it is answered. Scrolling pages (sign-in and
  the public pages) keep extra scroll room under their last controls while it is up, so every
  control there can still be scrolled clear of it. Owner: `apps/web/shared/components/CookieConsent.tsx`;
  guarded by `apps/web/shared/components/__tests__/CookieConsent.test.tsx`,
  `apps/web/shared/components/layout/__tests__/one-app-shell.test.ts`,
  `apps/web/e2e/qa-16-consent-overlay.spec.ts` and `apps/web/e2e/auth-accessibility.spec.ts`. The
  trade-off: on an app screen, a first-time visitor answers the banner before using a control it
  covers, such as Stop on a running answer.

## Mobile

- **D-2026-12-04-02 The phone's Settings is a short list on ChatGPT's current plan.** The Settings
  home on AGI Mobile shows a short list of top-level rows, and the rest moves one level down. In
  Cloud mode, signed in, the list is Account, Switch account, Customize, General, Notifications,
  Voice, Safety, Security and login, Code, Storage, Data controls and Log out. Help, privacy and
  legal links, reporting a problem, exporting diagnostics and About move to a menu on the header's
  info button. No page is removed and no destination is reached twice from the home list; Settings
  search still finds every page, by its old name too.
  - Account (Cloud) holds Account details (the row shows the email address), Subscription or Plan,
    Usage, Age and Workspace. Amended 2026-12-06: the row was Email; the mobile visual QA of
    2026-12-05 (mobile/VQ-9) found that a page titled Email, holding sessions, sync, export, log
    out and deletion, reads as an address field, and Account is its parent, so it is named Account
    details. A search for email still finds it.
  - Customize holds Personalization, Memory, Capabilities, Integrations and Media, and in Cloud
    also skills, Connectors and Reflect. It stays the phone's own hub with separate Plugins, Skills
    and Connectors screens (D-2026-12-09-14, "Not changed").
  - General takes Appearance, Accent color, App language, Quick Access, Time and focus and
    Permissions. Its own Storage row goes, since Storage is a top-level row.
  - Safety takes the content safeguards and App Lock, which needs no account.
  - Security and login keeps the sign-in methods.
  - Data controls takes Privacy, and in Cloud Archived chats and Shared links.
  - In Local mode the list is Profile, Customize, General, Notifications, Voice, Safety, Code,
    Storage and Data controls, and Log out when an account is signed in.
  - Why: the founder's words, "i feel our settings is very much long, and chatgpt settings is
    good", and the founder's yes to the regroup. ChatGPT's iPhone Settings went from about 28 rows
    to 13 between 2026-11-12 and 2026-12-04, and ours had 33 or 34 in Cloud mode. The comparison
    is `docs/research/mobile-layout-2026-11-12/update-2026-12-04.md`.
  - Keeps: the Local and Cloud switch at the top of Settings (`D-2026-11-12-02`) and Settings
    search. Cloud-only destinations stay as `apps/mobile/src/features/shell/destinationScope.ts`
    classifies them.
  - Amends: `D-2026-11-12-01`, which made Customize the first row of a Cloud section and opened
    the profile from the top of Settings, and `D-2026-11-13-05`, which placed Help and About, Usage
    and Workspace on the Settings list. They are now reached through the info menu, Account and
    Customize.
  - Web: not part of this decision. The web Settings rail is decided by D-2026-12-09-14
    (`2026-12-09-one-plugins-entry-and-wider-settings.md`), which superseded the web half of the
    2026-12-04 regroup before it shipped.
  - Chat prompt: chat.system@40 tells phone users which row holds each page (Customize, Data
    controls, Account, the info menu) and that an older app version lists them on Settings itself.
    It is on internal; the pinned chat.system@26 names the old rows until the pin moves
    (WEB-CHAT-PROMPT-MOBILE-SETTINGS-GROUPS-01 in `audit/registers/known-flaws.md`).
  - Owner: `apps/mobile/src/features/settings/index.tsx` with
    `apps/mobile/src/features/settings/settingsInfoMenu.ts`,
    `apps/mobile/src/features/settings/account/index.tsx` and
    `apps/mobile/src/features/customize/CustomizeSettingsRows.tsx`; guarded by
    `apps/mobile/__tests__/SettingsHomeRegroup.test.tsx`.
