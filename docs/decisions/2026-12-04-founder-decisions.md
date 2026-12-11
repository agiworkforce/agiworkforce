# Founder decisions of 2026-12-04

Status: Current
Owner: Founder
Last updated: 2026-12-04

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
