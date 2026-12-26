# AGI Extension for Chrome

Status: Current
Owner: Chrome extension lead
Last updated: 2026-12-26

A Manifest V3 side panel that chats on Cloud, reads the page a person is on once
they have allowed it, and can click and type for them. It needs an AGI account;
it has no Local mode and no provider key.

| Question                                      | Owner                                                                |
| --------------------------------------------- | -------------------------------------------------------------------- |
| What it does, where the code is, what is open | `knowledge-base/30-surfaces/chrome.md`                               |
| Trust boundary, permissions and data flows    | [threat model](docs/threat-model.md)                                 |
| Store listing text                            | [listing source](docs/chrome-web-store-listing.md)                   |
| Release                                       | [publisher runbook](../../docs/runbooks/chrome-web-store-publish.md) |

## Permission modes

The panel offers two modes. **Auto**, the default, acts on ordinary websites and
stops to ask before the steps the owner named, such as a payment, a deletion, a
final send or signing in. **Ask first** confirms every step that acts. The rules
are D-2026-12-12-01 to 04 in `docs/decisions/2026-12-12-extension-autonomous-auto.md`,
and the code is `src/features/computer-use/askBeforeActing.ts` and
`src/features/computer-use/crucialActions.ts` beside it.

Chrome grants every http and https site at install, but the extension reads nothing
until the person presses Continue in the panel (D-2026-12-09-10 and 11).

## Commands

| Task              | Command                                          |
| ----------------- | ------------------------------------------------ |
| Build             | `pnpm --filter @agiworkforce/extension build`    |
| Rebuild on change | `pnpm --filter @agiworkforce/extension dev`      |
| Unit tests        | `pnpm --filter @agiworkforce/extension test`     |
| Chromium smoke    | `pnpm --filter @agiworkforce/extension test:e2e` |
| Store package     | `pnpm --filter @agiworkforce/extension package`  |

Load the build output folder `dist` as an unpacked extension in
`chrome://extensions`. Local settings are listed in `.env.example`.

## Unattended browser tasks

Grant browser control for the intended site in extension settings. In the side
panel, enter `-yolo <browser task>` or `--always-approve <browser task>`.
The permission menu shows **YOLO, unattended** until you choose another mode.
Routine actions run without confirmation once you have given the one approval to work on
websites (the card in the side panel, or Settings, Permissions, Work on all websites). YOLO
never asks, so it does not do consequential steps such as submitting a form, sending,
deleting or signing in: it leaves them and says what it left for you. Banking, health and
sign-in sites, and local pages, ask once for that site. A site your organization blocks stays
blocked.

## Reviewing a browser task

During browser control, a blue pointer follows mouse input on the active web
page, and a glow marks its corners. Use **Take over** at the bottom center to
pause, **Hand back** in the side panel to resume, or **Stop** to end the run.

During a visual task, the side panel shows page previews as the assistant works.
Use the arrows to review the most recent eight frames or open one at
full size. The gallery remains in the current chat view after the task stops or
finishes. Saved chats keep their previews in this Chrome profile when you reopen the panel.
Temporary chats keep them in memory. If local history reaches its storage
budget, previews are discarded before conversation text.

## Closing finished tabs

Open **More → Close tabs…**, select the tabs you have finished using, then choose
**Close selected tabs**. Active and pinned tabs are kept; a tab that changed
since selection is also kept. This action stays in Chrome, without reading page
contents, requesting site access or calling a model.

## Council

In a chat saved to the account, **+** then **Council** sets up several models to work on the next
message as a team. The panel picks Default Council, a ready-made or a saved council, shows who takes
part and the estimate the server gives, and then follows, pauses, resumes or stops it from the reply.
Changing a role or a model, following each agent, finishing early and continuing an ended council are
on the web. Council reads only the pages you attach; see [`docs/threat-model.md`](docs/threat-model.md).

## Error reporting

Unhandled errors and rejections from the background service worker and the
side panel can be reported for crash diagnosis. Reporting is off by default
and requires the "Share crash reports" toggle in the options
page. Every report is scrubbed before it leaves the browser: message text,
file names, and URLs are dropped, leaving only the error's type name and the
bare function names from its stack. See
[`src/features/observability`](src/features/observability) and the
`connect-src` note in the threat model for the allowlisted vendor host.

## Local artifact previews

Keep account/API authentication at `http://localhost:3000`. Set
`VITE_ARTIFACT_SANDBOX_ORIGIN=http://127.0.0.1:3002` in the extension's
`.env.local`, then rebuild and reload the unpacked extension. The different
hostname keeps generated scripts away from localhost account cookies; changing
only the port would share those cookies.

From the repository root, start the existing isolated renderer with the ID shown
in Chrome's extension manager:

```sh
node infrastructure/sandbox/dev.mjs --extension-id <extension-id> --port 3002
```

This serves only the renderer document on loopback. It uses the same exact
extension parent in its framing header and renderer message gate. It serves no
authentication. The extension continues to load its own scripts only from the
package and declares no sandbox page.

Production uses the existing sandbox origin. The sandbox deployment configures
both parent checks from the shared public `CWS_EXTENSION_ID` repository variable.
The Chrome Web Store item ID must match the stable extension public key used by
the release package. See the [publisher runbook](../../docs/runbooks/chrome-web-store-publish.md).
