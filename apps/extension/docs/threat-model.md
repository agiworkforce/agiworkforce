# Chrome Extension Threat Model

Status: Current
Owner role: Extension lead, with security/privacy review for boundary changes
Last reviewed: 2026-12-13
Applies to: `apps/extension` source and the configured Manifest V3 build

This document describes the behavior implemented in this repository. It is not
a claim that the extension, a visited page, AGI Managed Cloud, Chrome, or the
Desktop host is compromise-proof. When this document and code disagree, code is
the evidence and this document must be corrected.

## Security objectives

- Keep Chrome conversations browser-local as the authoritative copy. A signed-in
  conversation whose every turn was inferred in Managed Cloud is automatically
  mirrored to the shared AGI account conversation store so it appears in Web,
  Mobile Cloud, Tauri Cloud, and Electron Cloud. A conversation containing any
  non-Managed-Cloud or unknown-provenance turn is never mirrored. The separate
  automatic WebMCP metadata bridge is limited to the bounded tool declarations
  documented below.
- Keep Chrome chat Managed-Cloud-only. A failed cloud turn must not silently
  fall back to Desktop, Local, or BYOK inference.
- Treat page text, page schemas, tool output, and model output as untrusted data.
- Restrict browser automation to user-approved origins and keep a human in the
  loop where it matters: Auto, the default mode, completes the task on its own
  and stops before a payment, deleting or cancelling something of the person's,
  the final send, a program download, granting access or changing a permission,
  signing in and any step on a sensitive-class site, unless the person's own
  message answered that step first (D-2026-12-12-02 and 04); Ask first confirms
  every step that acts; no mode completes a purchase or types a protected value.
- Authenticate privileged extension messages and native-messaging envelopes at
  their respective boundaries.
- Bound and runtime-validate data before persistence, network transmission, DOM
  mutation, or native handoff.

## Trust boundaries

| Boundary                                | Trust treatment                                                                                                                                              | Current enforcement                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Visited HTTP(S) page and content script | The page DOM and page-supplied metadata are untrusted. A content script is installed broadly, but that does not grant the page privileged background access. | [`background/policy.ts`](../src/background/policy.ts) gates tab-originated messages by the device-local origin allowlist. DOM mutations are restricted to the sender's own tab. Extension-page-only operations reject content-script senders.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| Side panel and options page             | Trusted extension UI, but all user, storage, page, model, and network data remains untrusted input.                                                          | The background authenticates the extension id and exact `chrome-extension://` document origin; id equality alone is insufficient.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| Background service worker               | Privileged Chrome owner for tabs, scripting, debugger, alarms, network, and native messaging.                                                                | [`background.ts`](../src/background.ts) validates message shape, sender class, tab ownership, origins, request bounds, and action plans before dispatch.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| AGI Managed Cloud                       | External service receiving an authenticated request only after the user sends a chat turn or starts computer use.                                            | Chat uses fixed AGI Web endpoints in [`freeTrialClient.ts`](../src/features/cloud-bridge/freeTrialClient.ts). Computer use uses an exact HTTPS gateway allowlist from [`background/policy.ts`](../src/background/policy.ts). Automatic account-backed mirroring for provenance-eligible Managed Cloud chats is confined to [`conversationSync.ts`](../src/features/cloud-bridge/conversationSync.ts) and its transport [`conversationSyncClient.ts`](../src/features/cloud-bridge/conversationSyncClient.ts); those persistence writes force `skipLlm: true` and therefore cannot trigger inference or billing. Server admission, plan, usage, and model routing remain authoritative.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| Local Desktop bridge                    | Separate native process; pairing or process locality alone is not treated as message integrity.                                                              | A native connect handshake must negotiate a 32-byte session secret. Subsequent request and response envelopes use HMAC-SHA256, and missing MACs after negotiation are rejected as a downgrade. Pairing itself is authorized out of band: `POST /pair/request` returns only an opaque request id while Desktop displays a short code in its own window, and `POST /pair/confirm` installs the native-messaging manifest only for the code the user typed back. The extension never receives anything over loopback that authorizes the install. The operator-provisioned `X-Bridge-Token` path remains the alternative for hosts where the Desktop window is not on the user's screen. While a paired Desktop is closed the worker asks the bridge's loopback port whether anything answers: once a minute, when a worker starts, and when the panel or the content script on an approved site asks for the connection state. That request carries no token and no account, and an answer only starts the handshake above, which decides. The host passes the pair token to whatever holds that port, so attempts that were answered there but not by Desktop are made less and less often, up to 15 minutes apart. The same holds for a new pairing that Desktop has not answered yet: the stored pair token is what is waited on, and it is not shown as a connection. An account change, an unpair, an owed unpair and a missing or refused host end the wait. |
| Chrome storage                          | Browser-profile storage, not an encrypted secrets vault. `local`, `session`, and `sync` have different disclosure lifetimes.                                 | Only the preference allowlist (four booleans and the dictation language) in [`synced-preferences.ts`](../src/features/background/synced-preferences.ts) is mirrored to Chrome Sync. Other current application data is local/session scoped as described below.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |

## Manifest capability inventory

The source manifest is [`manifest.json`](../manifest.json). Production builds add
only the configured exact Clerk Frontend API and Sync Host origins to host
permissions and `connect-src`; [`scripts/manifest-config.mjs`](../scripts/manifest-config.mjs)
validates those origins.

| Capability                                | Why it exists                                                                                                                              | Principal exposure                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `activeTab`, `tabs`, `scripting`          | Read explicitly requested page context; inspect and operate tabs; inject bounded scripts.                                                  | Page text, URL/title metadata, or DOM changes on the active/target page.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `debugger`                                | Bounded Chrome DevTools Protocol computer-use actions.                                                                                     | High privilege over an attached tab. `chrome.debugger.attach` takes a bare tab id and needs no host permission, so the reach is bounded instead by a Chrome-granted host permission for the target origin (below) plus the stored consent record, except on loopback, where Chrome grants every port at install and the stored record is the only gate, and on the AGI account, API and sign-in origins, which are refused outright; the driver detaches after the bounded action/run path, and Chrome's own Cancel on the debugging bar terminates the run.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `nativeMessaging`                         | Pair and exchange approved messages with AGI Desktop.                                                                                      | Local-process boundary and native host installation/trust.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `cookies`                                 | The Clerk sync-host handshake reads the user's agiworkforce.com session so the extension acts as the account already signed in on the web. | Session-cookie confidentiality on the configured Clerk and web origins only; [`clerkAuth.ts`](../src/features/cloud-bridge/clerkAuth.ts) reads and watches the sync host's session cookie, and nothing sets a cookie.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `storage`                                 | Conversations, allowlist, tasks, shortcuts, preferences, profiles, and transient session state.                                            | Browser-profile persistence and Chrome Sync for the explicit boolean preference set.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `alarms`, `notifications`, `contextMenus` | Scheduled tasks, completion notices, and user-invoked page actions.                                                                        | Work can occur while the side panel is closed; task origin is checked again at fire time.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `sidePanel`, `tabGroups`                  | Primary UI and explicit tab organization features.                                                                                         | Tab metadata and grouping state.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `webRequest`                              | Tell a page served from a private, loopback or link-local address from a public website before a task acts on it.                          | A non-blocking `onResponseStarted` listener, filtered to `main_frame` and `sub_frame`, keeps only `{ tabId, frameId, origin, ip, time }` per tab in `chrome.storage.session` (`agi_served_addresses_v1`, [`servedAddresses.ts`](src/features/site-policy/servedAddresses.ts)); no path, query, header or body is read, nothing is blocked or changed, and a tab's records go when it closes or its top document moves to another origin; the top document's record is never dropped to make room for a page's frames. When the address of a page is unknown and an approval decision needs it (a task starts, the side panel decides whether it may share or act on the page, or the in-page assistant is about to show), one cookieless `HEAD` request to that origin's root is sent from the top document of the tab that already has it open, and only while that document is still on the same origin (a tab that moved sends nothing, so no cross-origin request carries the new page's origin) (extension pages may only reach AGI's servers, so the extension CSP is unchanged) ([`servedAddressProbe.ts`](src/features/site-policy/servedAddressProbe.ts)), at most once per origin per browser session. An origin with no recorded address is not taken for a public one. |

Source host permissions cover loopback (`localhost`, `127.0.0.1`), the
documented AGI Web/API origins and every website (`http://*/*`, `https://*/*`).
The all-websites grant is held from install, next to the content script that
already matches both patterns, so the install warning is the same one Chrome
showed before ("read and change all your data on all websites"). Holding the
host grant is not consent to read or to act: the in-extension record of the user's one
approval (`agi_cu_all_sites_approval`, written by the side panel's "Allow all
websites" or "Continue" button) is what lets AGI act on an ordinary website,
and a page is not read or shared before that record (or the site's own approval) exists,
so a fresh profile sends no page text until the user presses Continue or Allow all websites.
`hasBrowserControlHostPermission` still asks Chrome whether the grant is
present for the exact origin, so a user who limits Site access in Chrome (On
click or On specific sites) takes the grant back and the panel says so and
offers one button to restore it (`requestAllSitesPermission`, Chrome's own
prompt, raised only inside that click). The approval never covers the AGI
account origins, local or private-network pages, or sensitive-class sites, which
keep their own one-time approval, and never overrides the user's blocklist or
the organization's site policy. Nothing is written to the consent record unless
Chrome's grant is present, and both revoke paths remove the record alongside the
host permission.

The install-time hosts never raise that prompt, so for them the Chrome half of
the grant proves nothing. [`accountOrigins.ts`](src/features/computer-use/accountOrigins.ts)
reads them from the running manifest: every host permission except the any-port
loopback grants, plus the configured AGI web origin, is an account origin (the
AGI web app, the API and the Clerk sign-in hosts, where the user's session and
billing live). `hasBrowserControlConsent`, `grantBrowserControlConsent` and
`authorizeBrowserToolCapability` refuse those origins for every browser-control
capability, and the options page and side panel refuse to approve them, so the
agent never operates the user's own AGI account. The Clerk sync-host cookie read
that keeps the panel signed in is not a browser-control capability and is
unaffected. Loopback (`localhost`, `127.0.0.1` and `[::1]` on any port) stays
approvable, but only through the stored confirmation, whose wording says that
Chrome does not ask for local addresses.

The content script matches all ordinary `http://*/*` and `https://*/*`
top-level frames. Incognito use is disabled. The broad content-script match is a
material attack-surface choice: it enables page discovery/context features, but
every visited page can observe the content script's page-world effects and can
attempt to exercise its message handlers. On an origin that is not on the
approved-sites list the content script injects no UI and sends no further
message, so an unapproved page sees no extension chrome.

The content script runs in the page's renderer, so it is treated as possibly
compromised. At startup the service worker sets every storage area (`local`,
`session`, `sync`, `managed`) to `TRUSTED_CONTEXTS`
([`storageAccess.ts`](src/features/background/storageAccess.ts)), so the session
token, the approved-sites list, the browser-control record, the permission mode
and the org policy are unreadable and unwritable from any page. Chrome documents
`StorageArea.setAccessLevel` from Chrome 102, below this manifest's
`minimum_chrome_version` of 132. The content script asks the worker instead,
and the worker answers from Chrome's own description of the sender (this
extension, a tab, frame 0, an http(s) page) rather than from the message:
`GET_PAGE_ACCESS` says only whether that page's site is on the approved list
(`approved`, which form fill and page tools require) and whether the in-page
assistant may show there (`inPagePanel`), `GET_AUTOFILL_PROFILE` hands the form-fill profile only to
an approved job-application page, and `AUTHORIZE_SITE_TOOL_DESTINATION` checks
a site-tool form destination against the same gate as navigation. Each page load
therefore wakes the worker once for that answer. Chrome gives the outermost frame
of a prerendered page a non-zero frame id until the page is activated, and the
worker still answers frame 0 only, so a prerendered page asks after activation.
When the approved-sites list, the blocked-sites list, the one approval to work on
websites, the org policy or the in-page panel preference changes, the worker sends `PAGE_ACCESS_CHANGED` to the top document of the
affected open tabs and the page asks again, mounting or removing its launcher.
The message carries no data, and a tab cannot send it.
[`__tests__/content-storage-boundary.test.ts`](__tests__/content-storage-boundary.test.ts)
walks the content build's imports and fails on any storage access.

No extension resource is exposed to web pages: there is no
`web_accessible_resources` entry. Store-listing copy and the per-permission
justifications that must accompany `debugger` are versioned in
[`chrome-web-store-listing.md`](chrome-web-store-listing.md), and
[`__tests__/manifest-contract.test.ts`](../__tests__/manifest-contract.test.ts)
freezes the permission and host lists against it.

Extension pages use a restrictive CSP for scripts and objects and disallow
framing (`frame-ancestors 'none'`); the only frame source besides the extension
is the artifact renderer at `https://sandbox.agiworkforce.com`. The current
source CSP permits inline styles and images from `data:` and any `https:`
origin; code review must not assume those classes are blocked.

`connect-src` names each AGI origin exactly (`https://agiworkforce.com`,
`https://api.agiworkforce.com`) rather than
a `https://*.agiworkforce.com` wildcard, so a preview, marketing or staging
subdomain is not a reachable egress target even if something in the extension
were persuaded to name one. The set must stay equal to
`GATEWAY_URL_ALLOWLIST_EXACT` in [`background/policy.ts`](../src/background/policy.ts);
[`__tests__/manifest-contract.test.ts`](../__tests__/manifest-contract.test.ts)
fails the build when it is not.

`connect-src` also allows `https://*.ingest.sentry.io` and
`https://*.ingest.us.sentry.io` unconditionally. This is a static allowlist
entry rather than a build-time or runtime-conditioned one: CSP is fixed at
package time, so there is no way to add the host only when a user has opted
in. Whether anything is ever sent to it is instead gated at runtime by
[`errorReportingConsent.ts`](../src/features/observability/errorReportingConsent.ts),
default off, and by the presence of a configured DSN
([`errorReporting.ts`](../src/features/observability/errorReporting.ts)). Every
payload is scrubbed by [`@agiworkforce/observability`](../../../packages/platform/observability)
before it reaches this host: message text, file paths, and URLs never leave
the browser, only the error's type name and bare function names from its
stack.

`connect-src` also allows `https://*.r2.cloudflarestorage.com`, the object
store behind chat file attachments. The side panel asks
`/api/uploads/presign` for a short-lived signed PUT URL, sends the file body
there directly, then asks `/api/uploads/chat-attachment/complete` to verify
it; the chat request carries only the returned asset id. This is a CSP entry,
not a host permission, so the PUT is an ordinary cross-origin request that the
bucket's CORS policy must admit for the extension origin. No cookie or bearer
token is sent to the object store; the signature in the URL is the only
credential, and it is scoped to one key and one content type.

### Artifact renderer parent configuration

Generated artifact scripts run at the dedicated renderer origin rather than the
extension origin. The extension's packaged-script CSP and no-sandbox-page
contract remain unchanged. Sandbox deployment configures its framing header and
exact renderer parent allowlist together from the public `CWS_EXTENSION_ID`.
Missing or malformed IDs fail configuration; a different extension ID cannot
pass the renderer gate. Parent messages still require `event.source` to be the
embedding window.

For development, `VITE_ARTIFACT_SANDBOX_ORIGIN` may select an exact loopback
renderer only alongside a loopback account API. Its hostname must differ from
the account API hostname because cookies ignore ports. A same-origin or
same-hostname development renderer is refused. The local renderer serves only
its configured HTML document, with the same isolation headers. Production
packages refuse HTTP renderer configuration. No production policy is changed by
starting the local renderer.

## Data flows

### Managed Cloud chat

1. The user enters a prompt and may explicitly attach captured page text,
   an image, or a PDF, text or Markdown file. Composer images and documents use
   the authenticated upload flow above; the model request carries owned asset
   references. Unless the user turned it off (the menu item "Share the open page
   by default", `agi_share_current_page`) or removed the chip for that page, the
   page open beside the panel is also read and sent with each message, as the
   side panels of the leading assistants do. This default applies only on an
   ordinary http(s) page where Chrome has already granted the extension site
   access, never on the AGI account origins, a site the user blocked, a site
   the organization's policy denies, a local page that is not on the approved
   list, or a site the product classes as sensitive (banking, health, identity
   providers, password managers) unless the user approved it, and it is decided
   again from the live tab
   when the message is sent. Where Chrome access is missing the chip offers one
   tap to ask Chrome, and the message goes without the page. The text is bounded
   at 30,000 characters, redacted and fenced like any attached page. The turn
   also tells the model, in an extension-owned system line with no address or
   title, that it is answering beside a page and may read it with
   `browser_read_page`.
2. Page text is stripped of hidden Unicode control characters, passed through
   the shared secret redactor, bounded, and fenced as untrusted data. This is a
   mitigation, not proof that every sensitive value or prompt injection is
   removed.
3. The background accepts `CHAT_MESSAGE` only from a trusted extension page,
   validates the request, verifies a fresh Clerk session and authenticated model
   admission, and resolves Auto/Quick to a concrete catalog model. The Clerk
   account id plus session id form a non-secret owner boundary carried through
   chat, resume, approval, cancellation, and stream broadcasts. A request whose
   owner no longer matches the fresh session is rejected before network egress.
4. A requested reasoning effort is validated as a known value and reconciled
   against the concrete model's catalog-supported values. Unsupported or
   effort-less models never receive an invented effort.
   Quick is a per-request routing overlay: its resolved economy route is marked
   on that assistant turn and cannot replace the conversation's durable Auto or
   manually selected route/effort.
5. The request is sent to `https://agiworkforce.com/api/llm/v1/chat/completions`
   with the Chrome surface label. Model access and usage are read from the AGI
   Web model/usage endpoints. There is no Local, BYOK, or native-chat fallback.
6. Public answer text, the exact catalog model and canonical provider resolved
   for that assistant turn, validated durable run references, display-safe agent
   events, generated-file descriptors, and interactive-card envelopes are stored
   in browser-local conversation history under that exact account/session owner.
   Generated bytes are not embedded. Active-conversation and notification
   pointers carry the same owner, and legacy unowned records are discarded rather
   than adopted after sign-in. Private reasoning deltas are not persisted into
   the visible activity log.
7. Each admitted stream captures its bearer credential. Sign-out or an owner
   change aborts the old operation; any best-effort server cancellation uses the
   captured credential rather than the newly ambient account token. Delayed
   chunks and result notifications are ignored unless their owner still matches.

Composer images and documents use the shared managed attachment uploader, its
size limits, and the admitted account boundary. A failed upload blocks Send
until Retry succeeds or the attachment is removed. Removing an unsent composer
chip does not permanently delete its uploaded Library object. Temporary Chat
uploads carry the existing temporary-retention intent.

Browser and account message history store only durable asset references and
bounded display metadata, including the image/file kind. Raw image data URLs
and file bytes are not copied into conversation metadata. Cold history replay
uses the original owned asset without re-uploading it. Older inline-image turns
whose bytes were never stored cannot be repaired by guessing a filename or
reconstructing a reference. Explicit server removal of an attachment remains
authoritative when history is refreshed.

The optional in-page assistant shows on a site the user approved, and, under the
one approval to work on websites, on an ordinary site whose page in that tab was
served from a public address (learned from Chrome's response record, else one
check per origin per session). It never shows on a sensitive-class site (banking,
health, sign-in, password manager) without that site's own approval, on a page
served from a private, loopback or link-local address or a page whose address is
not known, on an AGI account page, or on a site the user blocked or the
organization denies. On such sites the worker accepts the assistant's own five
requests from the page (`IN_PAGE_PROMPT`, `CANCEL_IN_PAGE_PROMPT`,
`OPEN_SIDE_PANEL`, `GET_SIDE_PANEL_OPEN`, `OPEN_EXTENSION_SETTINGS`), and
`IN_PAGE_PROMPT` checks the page's address again itself, because a compromised
content script need not have asked first; every other page command still needs
the approved list. Recorded shortcuts replay with nobody watching and stay on the
approved list alone. Its non-modal panel keeps a persistent notice next to the composer that
names the page host, the bounded visible-text character count, and the Managed
Cloud destination. The content script strips invisible Unicode, applies the
shared pattern-based secret redactor, caps visible page text at 30,000
characters, and sends the user's question separately from the `pageContext`
field. The background binds platform context to the authenticated sender tab,
then fences page context as untrusted data through the same Managed Cloud chat
handler. Redaction is mitigation rather than a promise to identify every
sensitive value. Sign-in, plan, usage, account, rate-limit, cancellation, and
provider failures return typed UI outcomes; the panel must not render them as a
successful assistant answer. There is no Local, BYOK, or Desktop-chat fallback. An on-page request is cancelled when its page goes away (the port it opened for the request closes), when its tab closes, when the user closes or removes the panel, and the moment its site loses approval.

Pixel screenshots and pasted images are not text-redacted. They can contain
credentials, health information, private messages, or other sensitive pixels.
The onboarding copy warns users not to use screenshot-capable flows on
sensitive sites. A user clicking **Take a screenshot**, or starting a
screenshot-using computer-use run, remains a disclosure decision.

### One account at a time

What the extension keeps for an account goes before the next one can use it.
[`account-boundary.ts`](../src/background/account-boundary.ts) owns that rule.

1. Every read of the signed-in account in the worker passes it, before the caller
   gets the answer. The last account is on record, so a change is noticed whether
   it happened here, on the website, from another device, or while no panel was
   open or the worker was not running.
2. A read that failed, or that the sign-in service did not answer, is not a
   sign-out. Neither is one with no session selected while the service's last
   answer still lists one. It throws, the panel offers a retry, and nothing is
   cleared.
3. A log out ends exactly the session that was shown. The sign-in service or the
   AGI server must confirm it, within 8 seconds, before anything is stopped or
   cleared; without that nothing changes and the person can try again.
4. Work of a session that ended is never carried out for, and never clears
   anything of, an account that signed in after it. The record of an action that
   settles after its account left is uploaded for nobody else.
5. Kept on purpose, and said in the question before logging out: chats, shortcuts
   and schedules, which show again only to their own account (a saved prompt that
   is no recording belongs to the browser profile), and the choices for single
   sites, which belong to the browser profile. A schedule for a recording of
   another account does not run, is not listed and shows no notification.
6. The versions before this rule kept no record of the account. The first
   sign-in state read after such an update settles it once: what is stored stays
   only when every item that names an account (memory cache, active project,
   Desktop pairing) names the one that is signed in. With another name, no name
   at all or nobody signed in, it goes; a pairing that names no account stays.
   Limit: approvals and the autofill profile carry no name, so when the current
   account had already replaced the named items, what an earlier one left with
   the old version is not told apart and stays.

### Automatic account-backed conversation mirroring

1. The signed-in Chrome chat uses Managed Cloud for inference. Because the same
   content has already crossed that boundary for inference, the extension
   automatically mirrors the eligible transcript to the signed-in account's
   shared conversation store (founder decision, 2026-08-13).
2. Each turn is stamped `runtime: 'managed-cloud'`
   at the point of dispatch. A conversation is eligible only when _every_
   message carries that stamp; a message with no stamp (any record written
   before this feature) fails closed and is never mirrored. A Local or BYOK turn
   sets a sticky `blockedReason: 'non-cloud-runtime'` that can never be cleared.
3. The MV3 service worker debounces the write (2.5 s, plus a one-minute
   catch-up sweep alarm so an evicted worker cannot strand it) and re-resolves
   the Clerk session and owner at the transport boundary on every attempt,
   including the shared client's internal retries.
4. It sends `POST https://agiworkforce.com/api/chat/conversations` and then
   `POST /api/chat/conversations/{id}/messages` with `Authorization: Bearer`
   and `X-AGI-Surface: chrome`. Both carry client-minted UUIDs so a retry
   upserts instead of duplicating. The create response binds the replica to its
   server-confirmed organization id (or explicit Personal scope); every later
   message, title, and delete mutation carries that scope and the server
   re-proves current membership. A legacy binding whose workspace cannot be
   proven fails closed and is never re-created.
5. The local record is stamped as accepted (`cloudMessageId`, `cloudSyncedAt`,
   `cloudSyncedChars`, and a compact fingerprint of every mirrored field). A
   later metadata-only change is therefore re-sent under the same id rather than
   mistaken for an already-synced turn. `chrome.storage.local` stays
   the bounded device snapshot. An account-owned history refresh can import
   the shared account copy through the validated pull projection. That copy is
   also visible to Web, Mobile Cloud, Tauri Cloud, and
   Electron Cloud through their existing `/api/chat/conversations` readers.

The mirrored copy contains the prompt text and answer stored in the browser
conversation, plus the assistant turn's exact catalog model/provider and any
validated, metadata-bounded generated-file descriptors, interactive-card
envelopes, and durable user attachment references. Request-only page context (a council
keeps what was attached to it, see Council) and
attachment bytes are not serialized into that record. The references name owned
assets whose bytes remain in the authenticated file store. The
account copy is retained under server-side policy, not this document's 30-day
browser TTL, and deleting it requires deleting the conversation, local eviction
does not remove it.

Local eviction never issues a cloud delete. The 30-day TTL, the 1 MiB
per-entry cap, and the 4 MiB store cap are quota pressure, not user intent, so
they are deliberately not wired to any deletion path. A cloud delete originates
only from an explicit deletion in the history drawer, which queues a durable
tombstone (`agi_cloud_sync_tombstones_v1`). Tombstones have no age expiry and
remain until an exactly scoped server delete succeeds or reports the row
already absent. At the 100-entry safety bound, a new deletion is refused and
the visible local row is retained rather than silently dropping an older
pending delete.

### Council

Council is off until the person sets it up for the next message, in a chat the account holds. It is
refused in a temporary chat, with chat sync off, and in a chat with any turn that did not run on
Managed Cloud. The server owns the plan, the models, the limits and every step
(`docs/specs/council/README.md`); the panel asks `/api/council`, starts, reads and controls through the
shared client, with the signed-in account's bearer credential.

1. The request holds the person's words and the page text, selection or tabs on the composer's own
   chips. The page shared by default does not ride on it, and no chip shows it as shared while Council
   is on. A command that would read the open page is refused until the page is attached by hand.
2. Attached page text went through the redactor when it was read. It goes in a field of its own, never
   in the question, so it does not become the person's message. The account fences it as untrusted data
   for every agent. Unlike a chat turn's request-only page context, it is kept with the council. The
   composer says so before it is sent.
3. The account writes the question and the answer. The mirror never sends this device's copy of either,
   because an older copy would replace the answer. A start that was refused is an ordinary failed turn.
4. A start whose answer was lost is sent once more under the same request id, which returns the council
   it began. Closing the panel or leaving the chat stops the reading, never the council.
5. What agents, sources and checks say is set as text. The answer goes through the same sanitized
   Markdown as every reply, and a source is a link only when it is `http` or `https`.

### Browser automation and computer use

- A site must be present in `chrome.storage.local.agi_site_allowlist` before its
  content script can invoke privileged background behavior. Computer use also
  re-reads the target tab and revalidates its origin before starting.
- Allowlisting alone does not grant protocol-level control. Computer use
  additionally requires two independent grants for the origin, and
  `hasBrowserControlConsent` returns true only when both hold:
  1. `chrome.storage.local.agi_cu_browser_control_consent`, a record written
     only by the options-page confirmation that names the risk in plain words
     ("This grants full DevTools-Protocol control": attach the CDP debugger and
     click, type, navigate, read the DOM, and screenshot inside the signed-in
     session on that origin); and
  2. a Chrome-enforced host permission for that exact origin, checked with
     `chrome.permissions.contains`. The extension's own storage is invisible to
     Chrome and to `chrome://extensions`, so outside loopback it must never be
     the only thing authorizing DevTools-Protocol reach. Loopback is granted by
     Chrome at install on every port, so there the record alone decides, and
     the account origins described under Capabilities are refused before
     either half is read.

  `AGI_START_COMPUTER_USE` refuses before any lease, CDP attach, or paid cloud
  call when either half is absent, and refuses the same way when the record or
  the permission cannot be read, so a storage or API failure denies rather than
  grants. Removing an origin from the allowlist, from the current-site button
  or the per-entry remove, revokes its browser-control record and removes the
  host permission in the same step, so a re-added site is confirmed again.
  Non-http(s) and malformed entries are dropped on read, so a poisoned record
  cannot widen the grant.

- A run terminates when the user dismisses Chrome's debugging bar. The driver's
  `chrome.debugger.onDetach` listener treats `canceled_by_user` as a
  cancellation and aborts the run's `AbortController`; it does not re-attach.
  Any other detach reason (an eviction, a target close) still re-attaches,
  because that is not the user withdrawing consent.
- A target the agent cannot identify (a point or index whose element cannot be
  read, or a control with no readable label) maps to `unidentified_input`. Since
  D-2026-12-12-04 Auto runs it (`asksInAutoMode` in
  [`crucialActions.ts`](src/features/computer-use/crucialActions.ts) no longer
  lists it), Ask first asks, and a run with nobody to ask (YOLO) refuses it.
  Pointer tools refuse a point that lands in a frame from another origin
  (`validateViewportPoint` in
  [`cdpDriver.ts`](src/features/computer-use/cdpDriver.ts)), so a click never
  reaches a cross-origin frame under the parent page's approval.
- An index the model acts through addresses exactly one element. The page-side
  snapshot only assigns an index to an element whose structural path is proven,
  in that same pass, to resolve to that element and nothing else, and every
  resolution re-checks both uniqueness and a signature captured at snapshot
  time. A stale, ambiguous or changed index fails the tool call loudly instead
  of acting on the first match, so a misclick cannot land silently inside the
  user's signed-in session.
- Job-application autofill is an egress of the stored `agi_autofill_profile`
  (name, contact, location, profile URLs, employment, work authorization,
  salary, cover-letter and resume text, custom answers) into page-controlled
  DOM inputs. Both `AGI_RUN_AUTOFILL` and `AUTO_FILL_JOB_APPLICATION` refuse
  unless the worker reports the page approved; `AGI_RUN_AUTOFILL` receives the
  stored profile only through `GET_AUTOFILL_PROFILE`, which the worker answers
  only for an approved job-application page in a tab's top frame. ATS platform detection is a second, independent gate:
  it matches the parsed hostname with exact-or-suffix comparison against the
  real ATS hosts, so a page whose path or query merely contains
  `boards.greenhouse.io`, `jobs.lever.co`, `linkedin.com/jobs/`, or
  `jobs.ashbyhq.com` is not treated as an application form.
- A chat request that explicitly asks to use the saved application profile on
  the current form can include its validated contact fields in that request's
  context. The read requires act scope and the admitted account/session, chat
  generation and page must still match after storage resolves. General chat,
  read-only page scope, negated profile requests and instructions found only in
  page content do not read the profile. Unknown keys, authorization answers,
  salary, resume and cover-letter text are excluded from this contact path.
  The added context string is not saved as user-message content or cached in
  the reusable turn payload. Replies and tool receipts can quote filled values
  and follow the usual chat retention policy. Each retry reads the current saved copy;
  clearing it cannot resurrect an earlier context.
- Profile-mode native form filling accepts only a boolean `replaceExisting`.
  Omitted or false preserves a different existing answer. True bypasses only
  that existing-answer refusal; protected-input, autocomplete, origin, account
  and sender checks still apply, and the batch never submits the form.
- `AGI_START_COMPUTER_USE` is extension-page-only. Allowlisted page JavaScript
  cannot start the paid CDP loop through the message router.
- `REPLAY_SHORTCUT` is extension-page-only. Its prompt branch dispatches a
  `CHAT_MESSAGE`, so leaving it web-reachable would have let an allowlisted page
  spend a paid run through a verb that is itself gated, and its actions branch
  replays recorded DOM actions against the active tab rather than the sender's.
  `LIST_SHORTCUTS` stays allowlisted-tab and still discloses shortcut ids and
  names to an allowlisted page; the replay gate is what makes that inert.
- The permission mode is stored under `agi_cu_ask_before_acting` and read
  through `readBrowserPermissionMode`
  ([`askBeforeActing.ts`](src/features/computer-use/askBeforeActing.ts)): a stored
  `true` is Ask first (every step that acts asks), `'always-approve'` is YOLO,
  the unattended run mode that only the `-yolo` and `--always-approve` composer
  commands start and that is never offered as a choice, and anything else,
  including nothing stored and the retired Full access value `false`, is Auto,
  the default (D-2026-12-12-01). Auto completes the task: it navigates, clicks,
  types, fills and submits forms, sends and posts, uploads a file the person
  attached, ticks the terms a form needs, downloads a file that cannot run code
  and opens, switches and closes its tabs without a question. It asks
  (`AUTO_ASKS` and `asksInAutoMode` in
  [`crucialActions.ts`](src/features/computer-use/crucialActions.ts)) before a
  payment or subscription, deleting or cancelling something of the person's,
  the final send of a form or message, a download that can run code, granting
  an app access or changing a permission, signing in, and any step on a
  sensitive-class site. The person's own message can answer the final send, a
  program download, signing in, app access, or all of these and a sensitive
  site at once ("do it fully autonomously"); a delete only by a request to
  delete; a payment, a purchase and a protected field never (`ownWordsAllow`).
  Negations, questions, conditions and quoted text answer nothing, and text on
  a page never answers anything. A purchase is refused outright and handed back
  to the user with `ask_user_to_take_over`.
- Ordinary websites are used under one approval, given once during onboarding and kept
  ([`siteAccess.ts`](src/features/computer-use/siteAccess.ts), `planSiteAccess`). One button asks
  Chrome for every http(s) site in the same click that records
  `agi_cu_all_sites_approval`; both must hold for an origin, because
  `hasBrowserControlConsent` still checks Chrome's grant for that exact origin. Nothing is asked
  per site and in no mode. Hosts are normalized first (lower case, one trailing dot removed,
  punycode form) and classified by [`hostClass.ts`](src/features/computer-use/hostClass.ts).
  The approval never covers the AGI account origins (the bare host, `www.`, `app.` and the
  manifest's own hosts), a local page, or a sensitive-class site. A local page is every
  loopback form (127.0.0.0/8, `[::1]`, `[::ffff:127.0.0.1]`, 0.0.0.0, `*.localhost`), private
  and link-local IPv4 (10/8, 172.16/12, 192.168/16, 169.254/16, 0/8), unique-local and
  link-local IPv6, single-label names, and `.local`, `.internal`, `.lan` and `.home.arpa`;
  it is never shared by default and is approved once per host. A public-looking name is a local
  page all the same when its document was loaded from such an address: the worker reads the
  address Chrome reported for the tab's top document (the `webRequest` row above) before a task's
  first action there, and when Chrome reported none (a tab opened before the extension started
  listening, a page from the cache or the site's own service worker, a back-forward restore) it
  learns it with one cookieless `HEAD` request to the origin's root, sent from that tab's isolated world (`chrome.scripting`), made only for
  an origin the person already has open and at most once per origin per browser session. A private
  or loopback answer asks before the first action; a public answer runs under the one approval;
  no answer (the request failed, timed out or reported no address) asks with "AGI couldn't check
  where this page was loaded from", and reloading the page answers it. The task-start gate in the
  worker (`AGI_START_COMPUTER_USE`), the per-action origin check
  (`isOriginApprovedForBrowserTasks`), navigation within a task (`resolveLeaseNavigationOnce`) and
  `allSitesApprovalCovers` all apply it. The user's blocklist outranks
  every approval for every capability, including a site blocked while a task runs
  (`authorizeBrowserToolCapability`, `allSitesApprovalCovers`, the worker's cached list), and
  so does an organization's policy; neither can be answered by a prompt. The approval record
  is cleared when the account that gave it leaves, whichever way ("One account at a time" above), and
  when Chrome's access is removed. When the
  approval is missing, or Chrome's Site access setting has turned it off or limited it, the
  reply says which and the panel shows one card with the same button. A sensitive-class site
  is asked about once, with "Always allow on this site" or Decline, and the answer is kept.
  Reading and controlling a sensitive site are approved separately: the read list
  (`agi_sensitive_read_sites`) never grants control, control covers reading. Control approval
  answers the site-class rule and nothing after it: unidentified controls, sign-in paths,
  authorization and permission pages, dropdowns and console and network reads keep asking.
  "Allow for this task" is not offered there or in YOLO. Such a grant has one owner, the task it was
  given for, named by the id of the chat reply that asked, and one module holds the grants and the whole
  rule
  ([`taskSiteGrants.ts`](../src/features/computer-use/taskSiteGrants.ts), in the worker's memory
  only). Only the person's press on the card creates one. A check counts it only when the caller names
  the owner: another task on the same site, or on its way there, is asked for itself, and a caller with
  no task (a run the person started from the composer, the in-page assistant, the page's own autofill, a
  saved or scheduled shortcut, the paired desktop) never counts one. Every check that can count one takes
  the task as a required argument (`RunSiteApproval`), so a caller that forgets it does not compile. That a
  run has worked on a site is no permission: a frame of that site on a later page is let in while the
  grant or the site's own approval holds, asked again each time, and gets its card once it is gone. The
  console and network capture is held per run under that run's own task and is dropped when the task may
  no longer use the site; a read with no capture says that nothing was recorded. The tab a run drives answers for that run only (its site tools and the
  person's input there). The grant ends with the reply, by itself after 30 minutes, when its tab closes
  or leaves the site while none of the task's runs is going, when its panel or the last panel closes
  (the worker learns that from the panel's dropped port, which carries the panel's id: a message sent
  while the panel goes away does not arrive; a panel that only lost its port keeps what it was given),
  when the account changes and when the worker restarts; opening another chat, coming back, starting,
  queueing, pausing or resuming a task changes nothing. Past the 30 minutes the worker carries it on a
  minute at a time while the owner's own run is paused, waits in line for a free slot or has reported a
  step within `LONGEST_TASK_SILENCE_MS` (15 minutes), so it ends within about a minute of the task. When
  it ends, only the owner's runs stop. A task that hangs loses the grant and ends with it, and says that
  it did nothing for 15 minutes; a page that stops responding ends its task much sooner, because
  every debugger command has a time limit (30 seconds, two minutes for a navigation or the page's own
  asynchronous work, not counting time a page dialog is open). The user's
  blocklist and the organization's policy still stop it at once. A run with nobody at the panel (a
  recovered or scheduled task) cannot be prompted and refuses with the options-page
  instructions.
- The steps Auto asks about are never decided by a page, and a model's summary of the task never
  counts as the person's words (`userAuthoredGoalText`). YOLO never asks, so it does not take a
  step that would ask: the step is left, and the answer says what was left for the user. A
  purchase is never completed in any mode. A download that can run code always asks. The agent never types a
  password, card number, security code, government id or one-time code, in any mode: the
  field is identified by its type, autocomplete, name, id, placeholder and label, an unnamed
  field on a page that has a password or card field is treated the same way, and a value
  that is a card number (check digit) or a social security number is refused wherever it
  goes. A date of birth is redacted when a page is read or shared, and typed when the user's
  request supplies it. Routine steps (read, click, type, scroll, navigate, tabs, fields) run
  without asking in Auto and YOLO; Ask first confirms every step that acts. On an approved sensitive-class page the
  site's always-ask rule is satisfied by that approval, and the rules per action still apply. The same
  holds for where a step leads: going to a sensitive-class or local site the person already allowed, for
  the task or for good, is not asked about as a site again (`approvedDestinations`), while an
  authorization request there still is.
- A file goes to a page only after the person chooses it on the upload card, which names who gets it, in
  every mode. That card is reached on any site the task may act on: one allowed for the task, one on the
  approved-sites list, or an ordinary site under the one approval (`authorizeUpload`). The person's block
  list and the organization's upload rule refuse first, with no card. A frame from another site gets a
  file only when its own site is on the approved-sites list (D-2026-12-13-10).
- A call that only reads the page (`browser_read_page`) is held to the read bar,
  `authorizeBrowserReadTab`: an ordinary http(s) page, not an account origin,
  not blocked by the user, allowed by the organization's policy, and Chrome
  site access for the exact origin. It needs no browser-control record. Every
  other caller call keeps the full `authorizeBrowserToolTab` bar. Reading
  follows a same-tab, same-origin address change (a single-page site rewriting
  its path, query or hash); a different tab, window or origin is another page
  and is never read on an earlier request, and acting stays bound to the exact
  address the task started on.
- A browser task a chat reply starts (`browser_task`) is linked to the step that asked for it:
  the panel sends `callerHandoff` (step id, call id, panel instance, reply id), and the worker
  admits the link only for a pending step of the same account, panel instance and reply that is a
  `browser_task` call and has no task yet. A reply saved as a durable run also checks the task
  against its saved custody at every step; a plain reply has only the pending step. A linked step
  is never handed to a panel to run again, and only the panel that started the task may answer
  it. When that panel has closed, or another panel has adopted the reply, the worker answers the
  step itself from the task's own ending (its final report, or why it stopped with what it had
  done, fenced as untrusted page content exactly as the panel would) and writes the steps the
  closed panel missed into the stored turn. A linked task ends with its step: a stopped reply
  or a changed account stops it. The step's 15-minute limit does not run while its task is at
  work; the task has its own bounds (a pause every 100 steps that ends it after 15 unanswered
  minutes, approvals that expire after five, a bounded number of tries for a model request). Other calls in the same step,
  if any, are answered as not run.
  Approval requests use random ids, accept responses only from trusted
  extension pages, and skip the action after five minutes without a response
  (`APPROVAL_TIMEOUT_MS`). The panel rehydrates the authoritative stored
  preference and rolls its control back if a write fails, so the visible gate
  cannot claim a mode the background never received. Pending approval UI is
  announced and focused; decision or expiry returns focus to a live run control
  instead of leaving a visually active but inert approval affordance.
- The background owns at most one tracked computer-use lease. The lease binds a
  random run id, a monotonic run generation, the target tab/window/exact URL
  intent, and the Managed Cloud account plus auth-session incarnation. Those
  values are reasserted before every cloud and CDP cycle; a replacement account,
  sign-out, superseding run, panel close/clear/Stop, target-tab removal, a move
  of the target tab to another window, or non-agent URL change aborts the lease.
- A task runs in the background. It is bound to its own tab id, not to the tab in
  front, and drives that tab through the debugger (input, script and
  `Page.captureScreenshot`), which works while the tab is not visible; on attach
  it turns on focus emulation and an active page lifecycle so typing and
  screenshots work there. No task path brings a tab forward, focuses or flashes a
  window, or uses `captureVisibleTab`: admission no longer requires the target to
  be the active tab, hand back does not reactivate it, `switch_tab` changes which
  tab the task works in without changing the one in front, and `open_tab` opens
  its tab with `active: false` inside the task's tab group in the task's window.
  [`browser-task-background-focus.test.ts`](../__tests__/browser-task-background-focus.test.ts)
  fails on any such call. Progress, approvals and take-over stay in the side
  panel and the in-page dock of the task's tab. The paired Desktop's
  `nativeBrowserDriver` still works on the foreground tab of the focused window
  and opens its tabs in front; that path moves with the Desktop host.
- The trusted panel generates that run id before asking the worker for admission
  and shows Stop immediately. A matching Stop, Clear, or panel teardown therefore
  invalidates a deferred tab/auth/storage admission before it can become a lease;
  a stale panel id cannot cancel a newer pending or active run.
- The same AbortSignal reaches DOM-stability waits, approval waits, and streaming
  Managed Cloud fetches. Progress events carry the run id/generation and are
  published only while that lease is current; the side panel independently drops
  stale events. Cloud sends use a credential resolved only after confirming it
  still belongs to the captured account/session. There is no invented server-side
  computer-use cancellation API; client abort is the available cleanup boundary.
- DOM-mutating message types are same-tab-only. Navigation URLs are bounded,
  HTTP(S)-only, and reject executable/local schemes. Action plans and fields
  are allowlisted and size-bounded.
- The trusted UI's Close tabs action uses a bounded selection of inactive,
  unpinned tabs from its Chrome window. It reads tab metadata locally, without
  page contents, site-access requests or model calls. Before each close it
  rechecks the selected URL, window, active/pinned state and current UI owner.
  Changed or newly active tabs are kept. This utility does not expand the
  browser agent's task-created-tab closure authority.
- Recorded workflows capture selectors only by default. Optional value capture
  omits password values, replaces declared card/password/OTP fields, and runs
  remaining values through secret redaction before local persistence.
- A paired Desktop's `browser_list_tabs` gets the title and full address only
  of tabs on approved sites. Any other tab, and any AGI account origin, is
  listed by its origin alone, with no title, path, query or fragment
  ([`tabListing.ts`](src/features/native-bridge/tabListing.ts)).
- A tab the person attaches before sending (the row that asks which tabs they
  mean, Attach tabs, an @-mention, Attach page, Add selected text, a refreshed
  snapshot, right-click on a page or a selection) passes `pageReadRefusal` like
  any other read. Where the site needs its own approval, that read asks above the
  composer and nothing is read or sent until the person answers. The question
  always says that the page's text goes to AGI Cloud, and adds where the page was
  loaded from when that is why it asks. A site served from a private or unknown
  address, a sensitive one included, is allowed for that one read and nothing is
  stored; a sensitive site on a public address keeps its answer for reading only
  and never grants control. The tab's address, the account and the chat are
  checked again after the answer, and a change refuses. The blocklist and the
  organization's policy are checked again too, for this question and for the card
  inside a task, so a site blocked while its question is open is not read and no
  approval is stored; tabs already read for the same message are checked again
  before any is attached, and a page, tab or selection already attached is taken
  off a message not sent yet as soon as its site, or the frame a selection came
  from, is blocked or ruled out. A screenshot carries no address and stays
  (EXT-BLOCK-MISSES-SOME-ATTACHMENTS-01). A local name (`localhost`, a private address,
  `intranet`) is not asked about: only the approved-sites list admits it. A read
  the person did not ask for, such as the default page share, never raises this
  question, and a screenshot of a site that needs its own approval is refused
  without one.
- Page selection reaches a message only when the user picks Add selected text
  in the panel's plus menu, uses a right-click entry on the selection, or, on a
  message that already shares the open page, the user's own words point at
  their selection ("the text I selected", "the highlighted paragraph"). Add
  selected text is held to the page-read gate (`pageReadRefusal`): the one
  approval to work on websites, asked for in the panel when it is missing, the
  user's blocklist, the organization's policy, and the local-page and
  sensitive-site rules. A selection named by the user's words is read only after
  the page itself was read through that gate, from the same tab and address,
  never from a form field, and is fenced as `selected_text` beside the page text,
  so it adds no data the turn was not already sending. Focusing the panel reads
  nothing from the page.
- Scheduled tasks created from a page origin are rechecked against the allowlist
  at fire time and removed if that origin is no longer allowed. Extension-UI
  tasks use a distinct origin sentinel.

An allowlisted page is still untrusted content. The allowlist grants a bounded
automation capability; it does not make page instructions safe or accurate.

### A browser task survives navigation and reload: authority and freshness

Two questions that one exact-address check used to answer together are asked
separately, on every action.

**Authority** is whether AGI may act on this tab's page now. The tab must be one
of the task's tabs (the tab the task started on, a tab the user attached, a tab
the task opened, a tab its own click opened), and the site the tab is on is read from the browser at the
moment of the action, never from a model argument and never from the address the
task began on. That address goes through `authorizeBrowserToolCapability` and
the same site plan as the start of a task (`planSiteAccessForUrl`): account
origins, the user's blocklist, the organization's policy, local and sensitive
classes, the all-sites record. The decision for a move is
`classifyNavigation` ([`taskNavigation.ts`](../src/features/computer-use/taskNavigation.ts)):

| Who moved the tab, and where                              | What happens                                                                                                      |
| --------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| The agent, to an ordinary site under the all-sites record | The task continues, with no prompt.                                                                               |
| The agent, to a sensitive-class or local site             | The per-site card. Its button says "Always allow on this site", and the answer is kept. Declining stops the task. |
| The agent, to a site the user blocked or policy denies    | The task stops and names the rule (the `navigate` tool refuses before the tab moves).                             |
| Either, to the AGI account or sign-in pages               | The page is handed to the user; AGI never acts there.                                                             |
| The user, within the same site                            | The task re-observes and continues.                                                                               |
| The user, to another site                                 | The task pauses with one line and one button, "Continue on <site>?"; it never acts there silently.                |

A tab a page opens joins the task only on evidence from the browser: the page the
task was acting on asked for it (`Page.windowOpen`) while the task's action ran,
and Chrome then made a tab with no address of its own that was on its way to the
one asked for ([`openedTabs.ts`](../src/features/browser-tools/openedTabs.ts)). A
tab the person opens, a Command-click on the same page included, arrives with its
address and never joins. Chrome's opener is not used: it names the tab in front.
A joined tab is only listed: it is not attached to or read until the task goes
to it. A step whose address is known beforehand (`navigate`, Back, Forward, a link) asks that card before it
runs, names the site it leads to, and asks nothing else about the site; a no leaves the tab where it is, the
task goes on, and the site is not asked about again in it. YOLO asks nobody and leaves the step.
Every tab action that moves the task (opening a tab, switching, closing one
to return to another) is decided first, by the address the tab is at then, exactly as
`navigate` to that address is: an approved site goes on, a sensitive or local one
asks for the site (and, in Ask first, then for the step), anything else is refused. It is decided
again for the address the move was planned with, because a page can move the tab in
between. A window of its own does not join.
The addresses are the page's own words, so the model gets them fenced as untrusted,
shortened, and withheld when one reads like instructions: in the result of the
action that opened them (at most three for one action; one that did not open here is
given whole, up to 500 characters, so that it can be opened), in the list of the task's
tabs and in the receipt of a tab action. They are noted only while a browser task runs,
at most 16, in memory, and dropped when the page's debugger session or the last task ends.

To tell when a page has taken an action, the debugger's network events are read for
the task's own tab ([`pageSettling.ts`](../src/features/computer-use/pageSettling.ts)):
each request's number, type, method and time, whether it was answered, and its address
without query or fragment, at most 200 of them. An observer in the extension's own world
counts changes of the page. No header or body is read for this, nothing of it reaches the
model, storage or AGI Cloud, and it is dropped when the debugger session ends.

The agent's own move is told from the user's by the lease: an action in flight,
or one that ended within `AGENT_NAVIGATION_WINDOW_MS`. A site is the host with
"www." ignored (no public-suffix list ships with the extension), so a move
between two hosts of one company is another site and asks once; that errs toward
asking.

**Freshness** is whether the model's element references still belong to the page
that is open. Each observation is stamped with the document identity (frame id
and loader id from the debugger) and re-checked immediately before the input
event is sent; the chat-tool path compares the document the tab is on with the
one the model read. A replaced page is not refused and not a failure: the tool
returns "the page changed" with the new address, the loop reads the page again at
once, and only three such results in a row with no action succeeding between them
end the task, with a message that names the page. A page that only moved its
address within one document keeps its references; the element's own signature
still catches a control that changed under the same number.

A public name can resolve to a private address (`192.168.1.1.nip.io`, `localtest.me`, a NAT64 or 6to4 literal, an IPv4-compatible
`[::7f00:1]`, an IPv4-translated `[::ffff:0:7f00:1]`, the NAT64 local-use prefix `64:ff9b:1::/48`), so after a navigation the
debugger's network events give the remote address the document came from
([`remoteAddress.ts`](../src/features/computer-use/remoteAddress.ts)); a private, loopback or link-local
address makes it a local page, with its own per-host card, whatever its name. Records are kept per frame and only the
main frame's document speaks for the page, so an iframe cannot overwrite the address of the page that holds it. The
network events are enabled once per debugger session before the first navigation or click, and the address is read
before the address the tab moved to is remembered as approved: the agent's own moves (the `navigate` tool, a link it
clicked) are judged first, not saved first. If the main frame can be observed and no address was seen for a page on another
site that the agent moved to, acting there fails closed (the per-site card), while a move within the same site continues.
A page loaded before a task began, and any page the side panel reads for default sharing, go by the name rules.

Every protection that is not address equality stays: consequential steps ask,
protected fields (passwords, one-time codes, card and identity numbers) are never
typed, the sign-in identifier is typed after one confirmation that names the
visible label of each field and the site, sensitive and local sites ask once, and the blocklist and the
organization's policy win. A task is bound to its tab, not to the focused one:
the panel reads and acts on the tab it was started on by tab id, wherever the
user has since clicked.

Before the user has agreed to AGI working on websites (the first-run Continue card, or Allow all websites),
no page tool is offered, no page is read and none is shared by default; a question about "this page" puts that
card in front of the user and resumes when it is answered, and the turn's status says it is waiting for the person,
not reading. That wait, and the account, blocked, policy and sensitive-site checks, live inside `capturePageContext`
itself, so attach page, an @-mention, the tab picker, right-click summarize and a snapshot refresh pass the same gate
as a model-chosen read; a sensitive site's card is the one control card for the turn, so one request raises one
card. The agent types the sign-in identifier (a username or email) only after one confirmation that names the
site and the field by the label the page shows, in every mode; the confirmation unlocks only the fields it named
(`confirmedIdentifiers`), a password, a one-time code, a date of birth, and a card or identity number are never
typed, and the content script receives no blanket "confirmed" flag. A form the user asks to submit is
sent after one confirmation that names the control by its label and the site; no approval card shows an element
number or a tool name. A control that completes a payment is never pressed. It is a purchase when it is named as
one ("Place order", "Pay now", "Submit payment") anywhere, when "Submit order" is on a checkout address
(`/checkout`, `/checkouts/`, `/cart`, `/basket/confirm`, `/order/place`, `/place-order`, `#/checkout`), or when the page
itself shows a payment (a `cc-` autocomplete field, a known payment-processor frame, a visible order total), and
when unsure it is a purchase. A task the model started is never authorized by its own summary of the goal: the
user's request is passed as its own field (`userRequest`), a message with none authorizes nothing, and a goal that
copies the request heading is still the model's text (`startedByModel`). Keys that only move around a page (End,
Home, Page Up and Down, the arrows, Tab, Escape) never raise an approval; character input with no identifiable
focused field still fails closed where the page has a protected field, and the focus is read again immediately
before the text is sent. A click or hover at a point or a selector is compared with the document the model last read,
as an element number is. Several attached tabs are each fenced separately with their own marker, so one page cannot
forge another's "this page" label.

Pixels of a page are a read of it. The screenshot message is gated in the worker, where `captureVisibleTab` is
called, with the same read gate as page text (`authorizeBrowserReadTab`: account, blocked, policy, the sensitive-site
approval, the one agreement to work on websites), whoever asks (the panel, the in-page panel), and a frame is
discarded when the tab moved to another address while it was taken; the panel puts its Continue card in front of the
person first (`pageReadRefusal`). The debugger's screenshot goes through the driver's guarded command path.
`page-read-gate.test.ts` counts both kinds of capture, so a new one cannot skip the gate.

What commits money is told by name and by structure, from one table in every language the product ships
([`commitVocabulary.ts`](../src/features/computer-use/commitVocabulary.ts): ar, de, en, es, fr, hi, it, ja, ko, nl, pl, pt, ru, tr, vi, zh; the extension's own interface ships English only, so this floor is the languages of the pages it works on, not of its own strings).
By name, on any page: buy, purchase, order, pay, rent, reorder, bid, donate or give or tip, a final "place order" and
every wallet button are handed to the person, never pressed. Subscribe, join, upgrade and start a trial are the same
when a price, a billing period or a payment is in sight, and otherwise one confirmation card naming the control and the
site (`commitment`), never silent. A currency sign or ISO code with an amount is a price in any language. By structure:
a payment page is one that holds a card or bank field (in open shadow roots too), a payment processor's card frame, or a
checkout address in any shipped language (`/checkout`, `/kasse`, `/commande`, `/pedido`, `/cart`...), and a submit inside a
form that holds card fields or posts to a processor is a payment whatever it is called. A wallet button or a visible
total alone does not make a page a payment page: a product page and a cart drawer have both. A control is routine
only by an exact, closed list matched whole (add to cart or bag, remove an item or coupon, a quantity stepper, a named
shipping method, view the cart, apply a coupon, continue to a named step that does not charge), never by a prefix with free
text after it, and never when any of its names carries a price, a billing period or a commit verb: "Delivery Pass - join
for $12.99/mo" and "Shipping protection: add and confirm" are not routine. Routine steps stay automatic everywhere. On a
payment page any button, link or click target that is not on that list, and any form submit that is not, is a purchase:
when the commit control cannot be told from a routine one it is handed over. A control's names are judged together (the
words it shows, its accessible name and its title), so a "Pay now" button labelled "Add to cart" is not routine. A key
that activates the focused control (Enter, the keypad Enter, Space) is held to what a click is, and a check that cannot
finish is not read as "no payment" (`paymentSignal.ts`, run in the extension's isolated world). A control's names are judged together: the
words it shows, its accessible name and its title, the worse winning, and a card shows the words it shows, with control
and bidirectional characters removed, the length capped and the label in a first-strong isolate. Eighth read: the rule is one table, `__tests__/commit-rule-matrix.test.ts` (control kind by page kind by label by nearby text,
run against the real policy), and a review adds rows, not cases. Precedence: (1) a reversible cart or checkout edit is silent on
every page kind, the payment page included (add to cart with its own price in any currency form, quantity, variant, remove,
save for later, coupon, a shipping method chosen from options or named with its price, an address, a named step that does not
charge); a billing period never makes a name routine; (2) a final placement, any submit of a form that holds payment and any
pressable control whose name carries a price or a billing period and is not (1) is handed to the person; (3) a subscribing or
recurring start with no visible price (subscribe, join, sign up, renew, activate, upgrade, a trial, donate, tip, bid) is one
confirmation card, and with a price, a billing period or a payment in sight it is (2); (4) an anchor is a link only when its
readable destination is another document, so `#`, `javascript:` and an unreadable address press like a button. Nearby text
(the control's label, `aria-describedby`, the nearest container) is read separately and capped separately, for prices and
billing periods only, and only escalates a control whose own words subscribe or commit; a checked box is the control's real
state, never a mark in text. A pointer over a cross-site frame is judged from the frame the hit node owns in the live frame
tree; focus inside a blocked frame refuses a key; every download created during the click-watch window is judged by the
block list and the policy whether or not it names a referrer; block-list writers run under one lock; the reset question
expires after eight seconds.

What the label gate covers, and what it does not (ninth read, 2026-12-10). The commit rules decide from what a page shows
and says about a control: its words, its accessible name, a price or a billing period in it or beside it, the form it submits,
what its address is, and what the model declares the action commits. That covers honest pages and a model's mistakes. It does
not cover a page that lies in its labels (a "Add to cart" that charges, a "Monthly" that subscribes): against that, the page's
real structure still hands over a submit of a form that holds payment fields or posts to a processor, a payment page is judged
by what it holds (a visible card frame, a card or bank field), and the model's own `commits` declaration can only tighten. The
declaration is the model's argument, never read from the page; an injected page can at most make the model under-declare,
which removes only that extra backstop. One rule decides every tool that can press, submit or type into a control: `click`,
`press_key` (Enter and Space), `type` (a line break is an Enter), a drag or swipe that ends where it started or barely moves
(decided as a click on the source), and the paired-app click; `TOOL_CHANNELS` in `approvalPolicy.ts` classifies every tool, and
`commit-rule-matrix.test.ts` generates its channel rows from `browserToolDefinitions.ts`, so a new activating tool fails the
matrix until it is classified. Blocked sites are judged in frames by asking every frame of the tab where it is now
(`chrome.scripting` with `allFrames`, which reaches cross-site frames, `<object>` and `<embed>` documents, frames behind a
redirect or a script and frames in closed shadow roots) beside the frame tree and the owner node of a point or of the focus; a
frame that cannot be asked counts as blocked when the person has blocked anything.

The independent corpus (`__tests__/fixtures/real-control-corpus.json`: 792 controls read from 224 public pages by agents that
never saw the rules, each labelled and re-judged blind) is run through the real decision by `real-control-corpus.test.ts`. Result
on 2026-12-10: no commit expected as a card or a hand-over comes out silent (0 of 210), with links read as links to another
document and as script-pressed; the ask rate on the 582 routine (SILENT) entries is 6.5% (38) with links as links and 10.3% (60)
with script-pressed anchors; a HAND_OVER entry that only gets a card is 17 with links (a link is capped at one card: following it
commits nothing, and the page it opens is judged on its own) and none otherwise. The corpus is thin where the policy is strictest:
16 entries are cart pages and 1 is a payment page, so the cart and payment behaviour rests on the matrix and the unit tests, not on
real-world evidence, and a payment-page corpus is still to be collected.

Tenth read (step 14: step 13 where a record backs it, step 12 where none does). D-2026-12-09-12 keeps sending, deleting,
accepting terms, uploads and the submit of a form asking, never completes a purchase, and has the agent type a sign-in username
only after one confirmation. No decision record names any of the step-13 exemptions routine, so a loosening stayed only if a
record names the action and it cannot apply when a submitter, a payment field, a commit word or a press is present; of 35
loosened groups of inputs (1,061 entries of the 10,580 the two versions were run on) 33 were put back, and two stay: a site tool
accepts the model's `commits` declaration, and a Chrome error page counts as a complete frame probe. What stands from step 13 is
every tightening: one owner per locale for send, post, publish and submit (`isMessageName`, on a button and not on a link that
names a page), the legally required order and booking formulas, the enrolment and gift verbs, the cart edits and the billing
periods, all from the per-locale table in `commitVocabulary.ts` and matched as whole words (a verb never matches inside a word:
"LinkedIn" is not a call to action); a routine action followed by the product's title is routine; a real Stripe Elements card
frame counts as a payment signal while the metrics controller, the Express Checkout frame and the payment-method messaging frame
do not; a payment step after a cart word (`/cart/payment`) is a payment step while a segment after a cart word (`/cart/view`) is
still the cart; PayPal's billing agreement is a recurring commit; the model's `commits` declaration applies to every activating
tool and key (case folded, an off-enum value counts as `unknown`) and only ever tightens; Enter in a field is judged by the
form's default submit button as a click on it would be; a call to a site's own tool runs the commit rules by its name and its
card or bank fields; a drag or swipe is decided as a press whenever it starts and ends on one element or moves no more than 8
pixels (the driver presses at the start and releases at the end), and it is performed as a click only when it is a tap (8
pixels and 300 ms), every other one exactly as asked; a line break typed into a field is judged as an Enter in it, and the
driver refuses one in a single-line field (type the text, then press Enter). What returns to step 12's behaviour, so that it
asks again: price-only and price-range names, an add-on tick, the "start a plan" verbs beside a recurring price, a wallet name
and a long call to action, the receipt or tile row, "Book" and "Reserve" and the other English verbs without their object,
destructive and sending words on a short name, a real link on a checkout page, hovering and typing words, Enter in a form with no
method attribute, a card or bank field by its name (a gift-card or account-number field counts), a cart under /checkout
(`/checkout/#/cart` is a checkout step) and the "Confirm" verbs. (Full access, also listed here before, was folded into Auto by D-2026-12-12-01.)
Each is over-asking that these reverts bring back, to be returned to once a record names the action routine and a narrower
rule is written; `reverted-loosenings.test.ts` pins them with the step-12 decision as the expected value.
Downloads, exactly what holds (D-2026-12-09-12; the hold of a page's download was driven in Chromium 160 on 2026-12-29, the rest
was not seen in a running Chrome). `download_file`: a download the
person's own words did not ask for asks first; one they asked for proceeds, wherever its redirects end, unless the person blocked
the site where they end or the organisation explicitly denied it; a file that can run code asks anyway, and the card names the
file and the site the file comes from, not the page's. The person's words ask for a download only in a request ("download the
statement", "please save the report", "can you export this"): a negation ("do not download anything"), a question ("is this a safe
download?") and an explanation ("how to export the data") do not. Every download that arrives within ten seconds of a step that can
start one (a click, a key, a tap, a typed line break, a navigation, a reload, history, a dropdown choice, a new tab, a drag, a swipe, a tool the site registers) is the task's
unless a page the person has open outside the task referred it, on a site that no page or frame of the task is on: that one is
their own, and only a block applies to it. Where the task is on the site too, in a frame or a page of its own, the download counts
as the task's, whatever address is named, because the page chooses both. A download whose record Chrome does not give, or
whose origin is not known within 2.5 seconds, is asked about, and without a record it is cancelled when nobody answers. The frames are read before the step and when the download
arrives; when they cannot be read, or AGI does not hold access to every http and https site (Chrome then leaves
frames out without a word), no download is the person's own, and neither is one the task's tab was seen to ask for. No
referrer, a blob address and a page that is not open any more all count as the task's. A tab that came up during the step, one
opened from a task's tab and one the task's page opened are never outside it. Chrome names the active tab as the opener of a plain
new tab, so a tab the person opens while they look at the task's tab counts as the task's too, and its downloads are asked about.
For the task's downloads: unless the
click was approved as a download of that file, or the person's words asked for it (which covers one file, not every file a page pushes), it is
paused the moment it is seen and put to the person on one card naming the file and the site. Yes resumes it. Only the deny button is
a no and cancels it, in one notice that says so. A task that completes leaves the card in its turn, for five minutes from the
question, and the worker stays awake for the answer; the card then says what became of the file. A card that expired or was
dismissed (the task was stopped or failed, the panel closed, another account) is no answer, and neither is YOLO, which does not
ask: nothing is saved and a notice says so. A file with less than 1 MiB left to come (or of unknown
size with less than that received) is cancelled, because Chrome can finish such a file by itself; a larger one stays paused. A click
approved as a download is a yes to one file: the first that comes, when it is asked for at the approved address, its name and its site are those
of that address and it is no program under a name the address does not give. An address that names no file is held to the site and the program check only, and one
that names a script (`/download.php`) is asked about again. A program or a script is asked about
regardless, found by the address, a query or fragment value, a content disposition, the final address, the name Chrome saved it
under or its media type; for `download_file` the same card is shown when the file turns out to be one, and the receipt says it is
paused. The types are a fixed list (the common executables, installers, scripts, shortcuts, help and macro files); it has not been
checked against Chrome's own file-type list. A download from a blocked site is cancelled only while it is still coming in; one that
had finished is never deleted, it is left where it is and the person is told so. What is not met: a click on a link known to
download asks every time, even when the person asked for it; a small file is complete before a pause, so Chrome is kept from
finishing it by leaving its name open while the question is. Chrome allows that for 15 seconds, so after 12 the file is cancelled
while the card stays open, and a later yes requests the same address again with `chrome.downloads.download`: a GET only, judged by
the block rules first and again where its redirects end. The yes was for one file: what comes is held by its name until it is checked,
however long the site takes; another name, site or media type than the card said, and a program the card did not name, is a new
question on a new card, and a page in place of a file is dropped. A Stop meanwhile drops it too. A blob address, a posted form, a private window and a failed request cannot be
repeated: the person is told to press the button again. The method is known only for a request the task's tab was seen to make; any
other is taken for a GET. When the worker ends while a name is held (a crash, or an update), Chrome waits its 15 seconds and
then saves a small file without an answer; the next worker only clears the listener that was left, so that later downloads are not
held up. Chrome allows one name listener per extension, so the watches share one (`downloadHold.ts`) and each
download goes to one watch; if another part of the extension ever held it, a small file could only be reported. A small program that
`download_file` fetches under a harmless address has no such hold: it can be complete before its card, and is then reported, unopened; the outcome reaches the person as a browser notice and, for `download_file`,
in the receipt, and the results of the task's steps tell the model, also when the answer comes later; the ten-second watch ends when the next step arms its own; a
download the person starts themselves within the window is asked about when Chrome names no page for it, and one from a blocked site is cancelled.
Frames are asked where they are with `injectImmediately` and a 1.5 s limit; a Chrome error page has none to ask; a
frame that could not be asked stops a step only when the person has blocked a site, and says so in its own words. Withdrawing an
approval does not read the blocked-sites list.

Seventh read: every control that presses is judged, not only a real button, so a div, span, custom element or an
anchor with no address reading "Kaufen" or "Subscribe" is held to the same words (only an anchor that goes to an address
keeps the plain-link rule). A price or a billing period on any pressing control that is not a routine step with the price
taken out is a purchase, so no list of verbs has to be complete ("Sign up for $12.99/mo"). Commit stems count anywhere
in a short name and a conditional verb counts after a separator ("Delivery Pass - Join"). Names are read with every
default-ignorable code point removed and, as a second reading, with Cyrillic and Greek look-alikes folded to Latin; a
look-alike never makes a name routine. Submitting a form that holds payment is a purchase whatever its button says. A
price in `aria-describedby` text or in the nearest form, card or list-item text is read (for prices and billing periods only,
never for verbs) and makes a "Subscribe" a purchase; a checkbox, radio or option that is priced asks once, and unticking
one already on is routine. The block list has one strict reader (a damaged value blocks and can be repaired from the options page by
"Reset blocked sites", which names what is lost); the worker re-reads a list that failed to read; blocked frames are found
from the live frame tree; downloads and uploads honour the block list; approving a blocked host lifts only its own entry.

Arrow keys, Home and End
ask when the focused control is a value control that cannot be read (a select, a radio group, a slider) or the focus is
somewhere unreadable; with nothing focused, Space and Enter only scroll or do nothing and need no card. What a page
holds is reported live to the model, by every route it reads through (the content reader, the fallback script read, the
native read and the result of typing): an ordinary field's current value, and for a withheld field only that it is
"filled, value hidden" or "empty", so a filled field is not typed again. A field named as a secret, a token or a
recovery phrase is withheld too, in each of the 17 languages above (a PIN code is a postal code in India and is read and typed as
one only when the field's own words name a part of a postal address, or its autocomplete is a postal code, and none of them speaks of
a secret, a card, a payment or a confirmation, and the page is not Dutch; what stands beside the field is not asked, so "PIN code"
beside a city stays private and is left to the person); text is shortened before the unbroken run of characters at the cut, so no half of a key is left there (a long page is
read in parts that never end inside such a run, between a name and its value, or in a private key block; a run too long to show is
left out and the model is told so, and each part ends after the place it was asked for); and a key or token inside any other value or page text is removed before the native
read or a step's result goes to the model. The step list and the saved activity name no typed text. The fallback read withholds by the reader's own
rules (autocomplete tokens, labels, values that are a card or an identity number); a test holds the two to the same
decisions. A card does not outlive its turn: a new chat or the next message resolves each pending card as skipped,
except the question about a download a page started, which stays in its turn as said above.
The grant buttons on a card are disabled, visibly, for the short arming delay that keeps the person's own typing
from answering it. The debugger stays attached after an action that starts a navigation until the page's address
is on record, so an ordinary site is not mistaken for a private one for want of an event.

The `cookies` permission is called from one module, [`clerkAuth.ts`](../src/features/cloud-bridge/clerkAuth.ts), and only for the
sign-in sync host's origin: every `getAll` names that origin, nothing sets or removes a cookie, and the change
listener drops any cookie that is not the sync host's own `__client_uat` session cookie before it acts.
`second-review-fixes.test.ts` parses the sources and fails if any other file reaches the cookies API by any spelling
(`chrome.cookies`, `chrome['cookies']`, a destructured `cookies`) or a call names another origin.

A person's move is not the agent's. A navigation is attributed to the agent only when something the agent did explains it:
its own `navigate`, history or reload call, or a request the page made for the tab's main frame in the current tab (a link
followed, a form sent, a script's redirect: `Page.frameRequestedNavigation`; a subframe, a new tab and a download do not
count) while its click or key press was in flight or had just ended, and only when the address the tab committed to is that
destination or its redirect chain
([`navigationEvidence.ts`](../src/features/computer-use/navigationEvidence.ts)). A move the person makes in the address
bar is made by the browser, leaves no such trace, and pauses the task with the one line and button; timing alone never
decides it, and the agent never navigates the tab back by itself. The per-task memory of an approved private-network
site is keyed by origin (scheme, host and port): plain http is not https and `www.x` is not `x`; each asks once.

A block outranks every approval, and is the broadest match where an approval is the narrowest. Blocking a name blocks that
host on every scheme and every port and every host below it (`www.` and any other label, matched on a dot boundary, never a
bare suffix), through the one matcher in [`blockMatch.ts`](../src/features/site-policy/blockMatch.ts): the page share and
chip, `pageReadRefusal`, the tool authorization for the bound tab, the `navigate` pre-check, the other-tab row, history
suggestions, the in-page panel, screenshots and the worker's synchronous approval question, including the gate that admits
the in-page assistant, the allowlist-only page access answer, the autofill profile and shortcut replay. What is stored is the host (an
older entry kept as an origin is read as its host, and `blob:`, `filesystem:` and `view-source:` addresses belong to the
origin inside them), and blocking removes every approval recorded under it (allowlist, browser-control consent, sensitive-read
approvals and sites allowed for one task). A list that cannot be read is never taken for an empty one: the check that guards an
action treats it as blocking, and no write goes over it. An empty entry, a wildcard and a bare public suffix are refused.
Approving a site under a blocked name is refused until the block is removed; approving the blocked host itself removes
the block, and the hint says so first. A blocked site shown in a frame inside an allowed page is not captured, and a click at
a point inside it is refused. This gap
existed before the extension's changes of 2026-12-09: a block was stored and compared as an https origin from the feature's
first version, so the same host over http, or on another port, was not blocked. The tab row draws the host's initial and
loads no icon: a page-chosen icon address fetched from the extension page would tell that site the row was opened. The
hosted page fetch is not offered, and the server is told so, while browser tools are offered for the turn, so a second
route to a page the tab is already on cannot raise its own approval; web search stays, except on a turn whose own words ask
for something to be done in the tab (scroll, find, type, click, open, `requestsPageAction`), which carries no hosted search
either, so the request is done in the tab rather than answered from elsewhere. The `scroll` tool's `toEnd` option
scrolls a list that loads as it is reached to its end (capped, with a nudge for a trigger that only fires on the way in) and
reports how much loaded.

Not covered: a native browser run does not survive a service-worker restart (its
conversation history is in memory; the panel reports it as ended). A chat-tool
task's binding (tab set, window, last document identity, in-flight claims) is in
`chrome.storage.local` custody and resumes. A user-caused move to another site
during a chat-tool read or form fill is refused with the "active page changed"
line rather than paused with a button.

### WebMCP metadata to Desktop

An allowlisted page may publish WebMCP tool declarations. The content script
reports changes to the background, which treats the page-controlled names,
descriptions, input schemas, and URL as untrusted. The background accepts at
most 64 uniquely named tools, bounds names/descriptions and each serialized
schema, requires declared sources, and derives a credential/query/fragment-free
HTTP(S) origin+path from the authenticated sender tab. A conflicting
page-reported URL is rejected.

When an authenticated AGI Desktop native session is already connected, the
normalized metadata is sent automatically in the same HMAC-authenticated
request envelope used by other post-handshake native traffic. Chrome does not
present those declarations as Managed Cloud chat tools: that execution path
does not carry a WebMCP tool contract, and inserting a tool name into a prompt
would not wire the capability. Background per-tab navigation generations
invalidate delayed results even when only a query or fragment changes and the
redacted origin+path remains identical. Navigation clears the Desktop catalog
with an authenticated empty update before a replacement is eligible.
Background discovery and tool-call requests are extension-page-only,
so an allowlisted page cannot use the message router to invoke a tool in another
tab. This flow does not include prompt text, conversation history, selected
text, general page text, cookies, tool arguments, tool results, or an automatic
tool invocation. The metadata can still disclose which page path is open and
which capabilities the page advertises; there is no per-update prompt after the
user has allowlisted the origin and paired Desktop.

### Explicit Chrome to Desktop context handoff

The only current user-content handoff is selected text:

1. The user selects visible text and requests a handoff.
2. Chrome removes hidden Unicode, applies secret redaction, limits text to 2,000
   characters, strips URL credentials/query/fragment by retaining only
   origin+path, and stores a five-minute session-only preview.
3. The side panel names **AGI Desktop**, shows the exact payload, and requires
   **Send redacted context**. Implicit `SYNC_PAGE_CONTEXT` is rejected.
4. The background consumes the exact pending id and requires an authenticated
   native session before sending it.
5. Desktop rejects unknown fields, invalid/stale timestamps, hidden Unicode,
   oversized text, and unsafe URLs. It stages rather than inserts the context.
   The Desktop UI displays a second review and permits acceptance only while
   Desktop is in Local privacy mode.

The HMAC envelope provides per-session integrity and request/response binding;
it does not make a compromised Desktop process trustworthy. The five-minute TTL
limits stale reuse but does not prevent disclosure after both user approvals.

## Storage and retention

| Area                     | Current data                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | Boundary                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `chrome.storage.local`   | Browser conversations (`agi_browser_conversations_v2`, capped by age/count plus a 4 MiB aggregate serialized budget; each record may additionally carry per-conversation `cloudSync` bookkeeping and per-message provenance, per-turn model/provider, bounded generated-file/card metadata, and cloud acceptance fields), the bounded cloud-deletion tombstone queue (`agi_cloud_sync_tombstones_v1`, max 100 entries, retained until acknowledged), site allowlist, the per-origin browser-control consent record (`agi_cu_browser_control_consent`, origins only), autofill profile, memories, shortcuts, scheduled tasks, recorded actions, the account and session id that are signed in (`agi_last_account_v1`, no token; `null` when nothing of an earlier account is left), statistics, bridge/gateway configuration, onboarding state, local preference mirrors, and a manual `agi_dev_bearer_token` only in development builds. | Device/browser-profile scoped. Conversation entries and their active pointer are partitioned by exact Managed Cloud account/session owner; cloud replicas and deletions additionally retain their server-confirmed organization or Personal scope. Legacy unowned or unscoped records fail closed. The extension does not encrypt these records itself. Autofill profile writes are local; a one-time migration removes any legacy sync copy. The autofill profile (`agi_autofill_profile`) is erasable on demand from the options page and is removed by the worker together with everything else of an account that leaves, so no identity or employment profile stays behind when its account leaves. Queued browser action records (`agi_automation_audit_outbox`, site origins and action names) go with it too; each also carries the account that made it, which is never sent, and is uploaded only for that account. Production builds neither expose nor read the manual development token. The paired-desktop record (`agi_paired_desktop`: the pairing fingerprint and bound account id, no token) lets Extension settings show the pairing after a browser restart while `connectedToDesktop` is set; unpair, account change and a permanently unavailable host remove it. |
| `chrome.storage.session` | Where each open tab's documents and frames were loaded from (`agi_served_addresses_v1`: tab, frame, origin, address and time only, plus one record per origin the worker checked), the desktop-issued pair token and fingerprint (`agi_pair_token`, `agi_pairing_fingerprint`), the separate operator-supplied desktop bridge secret (`agi_bridge_secret`), the opaque id of an open pairing request (`agi_pair_request`; the confirmation code itself is displayed by Desktop and never stored here), how far the wait for a closed Desktop has come (`agi_native_reconnect`: two counts and a time), pending context handoff, owner-bound notification/result pointers, owner-bound panel conversation ownership, and pending context-menu chat.                                                                                                                                                                                       | Cleared with the browser session/service lifetime according to Chrome semantics; not a durable vault. Managed Cloud pointers require an exact account/session match before use.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `chrome.storage.sync`    | Only `agi_task_notifications`, `agi_thinking_enabled`, `agi_quick_mode`, `in_page_panel_enabled`, and `agi_dictation_language`. `agi_cu_ask_before_acting` stays on the device, so a mode chosen on another device never applies here. Cloud-mirror tombstones are local-only and are deliberately not mirrored to Chrome Sync.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | Boolean preferences can leave the device through the user's Chrome Sync account. Conversation text, allowlists, autofill profile, memories, task payloads, native tokens, and handoff previews are not current sync writes.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |

Managed Cloud request retention, provider handling, account deletion, and server
logs are controlled by server-side policy and are outside this extension-only
document. This file makes no retention promise for those systems.

## Threats, mitigations, and residual risk

| Threat                                                                                                        | Implemented mitigation                                                                                                                                                                                                                                                                                                                                                                                                                                            | Residual risk                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| ------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A hostile page invokes privileged extension operations.                                                       | Origin allowlist, explicit sender classes, extension-page authentication, and same-tab mutation checks.                                                                                                                                                                                                                                                                                                                                                           | Broad content-script injection remains observable; an allowlisted compromised origin has the bounded capabilities the user granted.                                                                                                                                                                                                                                                                                                                                                                        |
| Prompt injection in captured page content controls the model.                                                 | Sanitization, secret redaction, size bounds, unpredictable untrusted-content fencing, and explicit page attachment.                                                                                                                                                                                                                                                                                                                                               | Semantic prompt injection can survive text sanitization; generated actions still require policy and, by default, user approval.                                                                                                                                                                                                                                                                                                                                                                            |
| Cross-tab screenshot or DOM exfiltration.                                                                     | Content-script screenshots bind to the sender tab; DOM mutations reject a different target tab; extension-page captures resolve an explicit/active tab. The `capture_page` command reaches the worker without passing the message router, so it resolves the visible tab through `authorizeBrowserToolTab` ([`tabAuthority.ts`](src/features/browser-tools/tabAuthority.ts)) against the same approved-origin list and reports the refusal rather than capturing. | Screenshots contain raw pixels and extension pages hold broad tab privileges. UI/source confusion is still possible if the user changes tabs.                                                                                                                                                                                                                                                                                                                                                              |
| Model/effort UI claims unsupported capability.                                                                | Authenticated admission is intersected with bundled model metadata; Auto waits for a route; the background reconciles effort after concrete routing.                                                                                                                                                                                                                                                                                                              | Catalog or server admission can become stale between extension releases; unknown models remain hidden/fail closed in this build.                                                                                                                                                                                                                                                                                                                                                                           |
| Sign-out or account switching exposes or controls an earlier account's run.                                   | Conversation/session records, active pointers, stream broadcasts, durable resume/approval, and result pointers require an exact account plus auth-incarnation match. Owner changes abort old operations; cancellation uses the credential captured at admission.                                                                                                                                                                                                  | A compromised extension process or Chrome profile can still read local records and bearer credentials while they are live. Old account-scoped history remains on device until normal expiry/deletion even though another owner cannot hydrate it.                                                                                                                                                                                                                                                          |
| An account signed in later inherits what an earlier one allowed or left.                                      | The worker hands out no account until the approvals, one-task permissions, tasks, Desktop pairing, unfinished recordings, autofill profile, memory cache, project names, download list, unsent receipts and notifications of the earlier one are gone (`account-boundary.ts`). A failed step keeps the read failing and is tried again.                                                                                                                           | Chats, schedules and saved recordings stay on disk, unencrypted, for their own account. Choices for single sites and saved prompts pass to the next one by design. A sign-out made on another device is noticed at the next read of the account, not at once.                                                                                                                                                                                                                                              |
| Native response shuffling or unsigned downgrade.                                                              | Per-session HMAC over id, timestamp, and body; strict MAC requirement after negotiation; secret reset on disconnect.                                                                                                                                                                                                                                                                                                                                              | A compromised native host participates in the handshake and remains trusted as the local endpoint.                                                                                                                                                                                                                                                                                                                                                                                                         |
| A page forges, floods, or misattributes WebMCP metadata.                                                      | Allowlisted sender gate, sender-authoritative tab/safe URL, tool/count/string/schema bounds, active-tab UI matching/refresh, normalized clone, and authenticated tab-scoped native request.                                                                                                                                                                                                                                                                       | An allowlisted page can advertise misleading capabilities within those bounds, and paired Desktop receives metadata changes without a per-update prompt.                                                                                                                                                                                                                                                                                                                                                   |
| Persistent sensitive browser data leaks.                                                                      | Sensitive categories stay out of Chrome Sync, values are bounded/redacted where implemented, and conversations expire/cap.                                                                                                                                                                                                                                                                                                                                        | Local Chrome profile compromise, extension compromise, backups, screenshots, and redaction false negatives can expose data.                                                                                                                                                                                                                                                                                                                                                                                |
| Automatic cloud mirroring copies an eligible transcript beyond the browser profile.                           | Every turn must carry Managed Cloud provenance; any local/unknown turn stickily disqualifies the conversation; the account owner is re-checked at the transport boundary before egress; local eviction never issues a cloud delete; egress is confined to the cloud-bridge gate and enforced by `check:no-cloud-ipc`; persistence writes force `skipLlm: true`; rich metadata is contract-validated and length-bounded.                                           | Once mirrored, the stored prompt/answer, exact per-turn model/provider, and durable descriptor/card copy are subject to server-side retention and account-deletion policy, not this extension. Request-only page context and image bytes are not part of the mirrored record. Deleting the conversation is the supported way to remove its account copy.                                                                                                                                                   |
| A structured result card smuggles arbitrary outbound links into the panel.                                    | Chrome advertises only display-only `map-search.v1` support (`canRespond: false`); card envelopes and typed bodies are runtime-validated and bounded before persistence; unknown/newer/malformed kinds render only server-authored plain text; Chrome repeats the exact Google Maps/OpenStreetMap URL allowlist at render and click time; no card URL is fetched automatically.                                                                                   | A user who explicitly opens an allowed provider search leaves AGI for that provider, whose normal request and privacy policy then apply. Chrome has no card-response continuation path and therefore does not advertise clarification support.                                                                                                                                                                                                                                                             |
| Autonomous action proceeds without review.                                                                    | Auto is the default and asks before a payment, a delete or cancel, the final send, a program download, access and permission changes, signing in and sensitive-class sites unless the person's own words answered first; Ask first confirms every step that acts; an unanswered approval is skipped after five minutes; a purchase is never completed; YOLO is only started by an explicit composer command.                                                      | Auto submits, sends and posts on its own (D-2026-12-12-02), so a model mistake or page-driven deception can complete a routine send within the approved origins before the person sees it.                                                                                                                                                                                                                                                                                                                 |
| A delayed computer-use run continues after Stop or as another account/tab.                                    | One tracked run lease, captured account/session ownership, exact foreground-tab intent, AbortSignal propagation, exact-run cancellation, and stale run-generation filtering.                                                                                                                                                                                                                                                                                      | A CDP command already accepted by Chrome at the instant of cancellation cannot be recalled; cleanup prevents subsequent commands, captures, cloud cycles, and UI events.                                                                                                                                                                                                                                                                                                                                   |
| A public-looking name is served from a private address (an intranet host, a router reached by DNS rebinding). | Chrome's own response record per tab and frame, checked before a task's first action, before the side panel shares or acts on the page and before the in-page assistant shows; the debugger's record of each document during a task; an origin seen locally anywhere is local; an unknown address is never treated as public.                                                                                                                                     | The address is the one Chrome reported for that response. A response from the HTTP cache or the site's service worker carries none, and the ledger keeps the address last seen for that frame and origin, so after a DNS rebinding a cached document can inherit an earlier public address. The address check is a separate request whose DNS answer can differ from the page's. Both need the attacker to control the name's DNS, and a private host's cookies are never sent to the public-looking name. |

## Verification and change control

Relevant executable checks include message-policy/security tests, privacy and
context-handoff tests, conversation-history tests (including the cloud-mirror
eligibility, carry-forward, and "eviction never deletes cloud data" cases),
conversation-sync tests, computer-use approval tests,
computer-use cancellation/ownership and Stop-UI tests, native pairing tests,
manifest contract tests, `check:no-cloud-ipc`, the
extension unit suite, typecheck, lint, build, and the unpacked-extension UI
smoke in [`e2e/smoke.mjs`](../e2e/smoke.mjs).

The offline Chromium smoke proves that signed-out or owner-mismatched history
stays hidden and cannot emit Managed Cloud work. The authenticated release gate
must use production-configured Clerk test accounts: start history and a durable
run as account A, sign out, sign in as account B, verify that A's history and
chunks never render, and verify that cancellation uses A's credential captured
at admission. The offline harness cannot mint or rotate real Clerk sessions and
does not claim to prove this live-auth transition.

Any change to permissions, host matches, content-script reach, capture,
cookies, debugger/CDP, native messaging, storage/sync, Clerk origins, Managed
Cloud endpoints, automation approvals, or context handoff must update this file
and receive the path-required security/privacy review. A build passing alone is
not review evidence; inspect the configured `dist/manifest.json`, the relevant
source diff, and the real extension UI.
