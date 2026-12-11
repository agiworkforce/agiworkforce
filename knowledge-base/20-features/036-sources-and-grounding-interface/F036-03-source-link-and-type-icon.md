---
id: "F036-03"
type: "feature"
title: "Source link and type icon"
aliases: ["Source link", "Source URL", "Favicon", "Source icon", "Publisher badge", "Open source", "/links command"]
area: "36 Sources and grounding interface"
available_on: ["web", "desktop", "mobile", "cli", "vscode", "chrome"]
implementation: {web: "built", desktop: "built", mobile: "built", cli: "partial", vscode: "partial", chrome: "built"}
verification: {web: "not seen by a person", desktop: "not seen by a person", mobile: "not seen by a person", cli: "not seen by a person", vscode: "not seen by a person", chrome: "not seen by a person"}
requirement_items: ["S36.04", "S36.07"]
depends_on: ["surface:web", "surface:desktop", "surface:mobile", "surface:cli", "surface:vscode", "surface:chrome", "F036-01", "F036-02", "SYS-security-and-privacy", "SYS-execution-boundaries", "file:apps/mobile/src/features/chat/utils/sourceDisplay.ts", "file:apps/mobile/src/features/chat/components/SourceFavicon.tsx", "file:apps/web/app/api/favicon/route.ts"]
basis: "code inspection"
second_reader: "not sampled: statements are code readings that nobody has re-checked"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
---
# F036-03 Source link and type icon

Each source has a link to its URL. Web and Desktop chips open it in a new tab, with the publisher's site icon drawn from AGI's own /api/favicon route and a globe as fallback. Mobile shows the same kind of site icon (served by the same route, only in Cloud mode, globe otherwise) in its citation pill and Sources list, and opens an in-app browser. Chrome shows a globe and a plain link. CLI lists links as text. VS Code lists them in a collapsible list.

Area: [36. Sources and grounding interface](README.md). Requirement items: [S36.04](../../10-requirements/capabilities/036-sources-and-grounding-interface.md#s3604), [S36.07](../../10-requirements/capabilities/036-sources-and-grounding-interface.md#s3607).

## Status

Two separate questions: is the code there, and has a person seen it work. "Seen working" comes only from results of real runs recorded in the project's ledger.

| App | In the code: this page's reading, 2026-11-24 | In the code: ledger audit, 2026-09-26 and later updates | Seen working by a person |
|---|---|---|---|
| Web | built | built | not seen by a person |
| Desktop | built | built | not seen by a person |
| Mobile | partly built (this page lists unfinished parts) | built | not seen by a person |
| CLI | partly built | partly built | not seen by a person |
| VS Code | partly built | partly built | not seen by a person |
| Chrome | partly built (this page lists unfinished parts) | built | not seen by a person |

The first column was derived from this page's text by a second, cheaper pass and has not been validated item by item; the ledger column is the project's own record. Neither is a test result.

## 1. Purpose and user value

**What it does.** Lets the reader open the page behind a claim, and gives a small visual hint about what the source is (packages/ui/unified-chat/src/components/markdown/CitationChip.tsx:45-75, 229-240, 270-280).

**Why it exists.** The brief requires that every cited source exposes its URL and can be opened (S36.04) and shows an icon for its type (S36.07).

**Who uses it.** Readers who want to verify a claim; testers checking link safety.

**Problems it solves**

- No way to reach the source from the claim.
- Every source drew the same favicon when the URL host was a search router (citationPublisher.ts header comment).
- Links with tracking parameters leaked marketing ids.

**Use cases**

- Click a chip on Web to read the source.
- Tap Open page in the Mobile alert.
- Type /links 2 in the CLI to open the second link of the last reply.
- Expand 'sources' in VS Code and click a title.

## 2. User experience

**Where to find it**

- Web and Desktop: chip link and hover card (CitationChip.tsx:229-280); the research panel.
- Mobile: the inline citation pill in the answer text (apps/mobile/src/features/chat/components/MarkdownInline.tsx:288-345), the alert Open page button (apps/mobile/src/features/chat/components/CitationChip.tsx:48-50), the Sources pill and sheet rows in CollapsibleSources.tsx (134, 214), and web search result cards in WebSearchResultCard.tsx.
- Chrome: chip link and a sources footer 'details' list with a globe icon (apps/extension/src/features/side-panel/sources.ts:136-151).
- CLI: command /links lists the links of the last reply; /links <number> opens one in the browser (apps/cli/src/claude_parity.rs:1054-1100).
- VS Code: a collapsible 'sources' list under the answer (apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:4755-4784).

**Before you start**

- The source needs a URL. On Mobile it needs a valid external http or https URL (apps/mobile/src/features/chat/utils/sourceDisplay.ts:16-18).

**Screens and controls**

- Web: 14 px site icon (12 px in the chip) from AGI's own /api/favicon?domain= route for the publisher domain, or the source's own favicon when the result carries one; a globe when none loads (CitationChip.tsx:45-75; packages/ui/unified-chat/src/components/FaviconImage.tsx:11-46; apps/web/app/api/favicon/route.ts:19-50).
- Web: the search-step row of the activity timeline draws its icons from Google's favicon service, not the first-party route (packages/ui/unified-chat/src/components/SourceFaviconStack.tsx:26-33).
- Mobile citation pill: site icon, short publisher name (citationShortName) and +N for further sources (MarkdownInline.tsx:288-345).
- Mobile Sources pill (stacked marks) and sheet rows use the same SourceFavicon (CollapsibleSources.tsx:48-79, 134, 214).
- Mobile SourceFavicon: AGI's /api/favicon route on a light plate, only while the app mode is Cloud. Local mode, a missing domain or a failed load shows a globe, never a letter (apps/mobile/src/features/chat/components/SourceFavicon.tsx:21-72).
- Mobile web search result cards still show a coloured square with the first letter of the publisher, plus a globe by the host (WebSearchResultCard.tsx:15-30, 60-75, 94).
- Mobile project file chip shows a FileText icon; past-chat chip shows a MessagesSquare icon (see F036-04).
- Web project file and past chat chips use their own icons (ProjectFileCitationChip.tsx:21; CitationPastChats.tsx:37).

**Journey**

1. Find a chip or a source row.
2. Click or tap it.
3. Web, Desktop, Chrome: the page opens in a new tab.
4. Mobile: read the alert, tap Open page, and the page opens in the in-app browser.
5. CLI: run /links, then /links <n>.

**What the person sees and gets**

- New browser tab (Web, Desktop, Chrome).
- In-app browser (Mobile).
- Alert 'Could not open citation' or 'Could not open source' with 'Check your connection and try again.' when opening fails (sourceDisplay.ts:20-28).

**Settings**

- none found in the code.

## 3. Current implementation

From reading the code. Not a test result.

**Working in the code**

- Web chip is an anchor with target _blank and rel noopener noreferrer to the first source (CitationChip.tsx:270-280).
- Icon comes from the publisher domain, not the URL host, so a redirect source gets its real site's icon (CitationChip.tsx:45-52). The chip uses citation.favicon when the result carries one, else the first-party route.
- The first-party route validates the domain, probes the site for an icon on the server, and returns it with a one-day cache (apps/web/app/api/favicon/route.ts:19-50). The browser or app never contacts the publisher's site for its icon.
- Mobile SourceFavicon builds the same route URL from the publisher domain (SourceFavicon.tsx:21-28) and falls back to a globe on a failed load (SourceFavicon.tsx:51-53, 63).
- Mobile opens a URL after stripping tracking parameters through an in-app browser helper (sourceDisplay.ts:20-28).
- Mobile press is disabled and role is text when the URL cannot be opened (WebSearchResultCard.tsx:36-42; CitationChip.tsx:84-98).
- Web ordinary links also have tracking parameters stripped (MarkdownContent.tsx:367).
- Chrome chip and footer links open with target _blank, noopener noreferrer (sources.ts:12-19, 48-56).
- CLI extracts markdown links and bare http URLs from a reply and lists them (apps/cli/src/markdown.rs:627-660; claude_parity.rs:1054).
- VS Code shows each source as a link when its URL parses, else as text (webviewContent.ts:4765-4780).

**Incomplete**

- Mobile web search result cards still show a letter badge, not a site icon (WebSearchResultCard.tsx:60-75); the pill, Sources pill and sheet rows use SourceFavicon.
- The Web search-step icon stack still calls Google's favicon service (SourceFaviconStack.tsx:26-33).
- CLI shows link text only; it does not know which links are sources: it reads any link in the reply (claude_parity.rs:1058).
- Chrome icon is always a globe (sources.ts:26).

**Present but disconnected or switched off**

- none found.

**Not available**

- Per-type icon for connectors or other source kinds: not found in the code.
- CLI source chips: none.

## 4. Required behaviour

**Established requirements**

- Each cited source exposes its URL or resource identifier and can be opened. (source: S36.04)
- Each source shows an icon for its type (web page, file, chat, connector). (source: S36.07)
- A citation has an accessible destination. (source: doc: docs/product/competitive-guidance.md:283)

**Acceptance criteria**

1. Clicking a Web chip opens a new tab with rel noopener noreferrer.
2. A source with a redirect URL shows the icon of the site named in its title.
3. An icon that fails to load is replaced by a globe.
4. On Mobile in Cloud mode, a citation pill, the Sources pill and sheet rows show the site icon from the /api/favicon route; in Local mode they show a globe, never a letter.
5. On Mobile, a source with a non-http URL has a disabled row.
6. On Mobile, Open page opens the URL without utm_ parameters.
7. /links in the CLI lists links and /links 2 opens the second.
8. A VS Code source with an invalid URL shows as text, not a link.

**Inferred requirements** (not stated anywhere; reasoned from the code or from competitor parity)

- The first-party route keeps the publisher domain on AGI's own server, so the chip, pill and source rows disclose nothing to a favicon service. The route itself fetches the publisher's site from the server [inferred from route.ts:32-36]. A result's own favicon address, when present, is used as given on Web (CitationChip.tsx:46), so what that address names is decided by the provider result.
- The Web chip href is the raw source URL; stripping is applied to ordinary links but not to the chip href [inferred from CitationChip.tsx:274 vs MarkdownContent.tsx:367].

**Proposed improvements** (suggestions, not requirements)

- [proposed] Strip tracking parameters in the Web chip href too.
- [proposed] Add type icons for connector sources.
- [proposed] Move the Web search-step icon stack (SourceFaviconStack.tsx) to the first-party favicon route.

## 5. Implementation map

| Kind | Name | Path | Role |
|---|---|---|---|
| component | CitationFavicon | `packages/ui/unified-chat/src/components/markdown/CitationChip.tsx` | Site icon through FaviconImage, globe fallback (45-75). |
| service | citationPublisherDomain | `packages/ui/unified-chat/src/components/markdown/citationPublisher.ts` | Domain for favicon and label. |
| component | MarkdownLink | `packages/ui/unified-chat/src/components/markdown/MarkdownContent.tsx` | Chip or external link with tracking removal (366-390). |
| service | stripTrackingParams | `packages/ui/unified-chat/src/components/markdown/citationMarkers.ts` | Removes utm_, fbclid, gclid, mc_cid, mc_eid. |
| component | ResearchPanel | `apps/web/features/chat/components/research/ResearchPanel.tsx` | Web source rows with links (103). |
| component | FaviconImage | `packages/ui/unified-chat/src/components/FaviconImage.tsx` | Image on a light plate, globe when missing or failed (11-46). |
| route | /api/favicon | `apps/web/app/api/favicon/route.ts` | First-party icon route: validated domain, server-side probe, cached response (19-50). |
| service | sourceDisplay (mobile) | `apps/mobile/src/features/chat/utils/sourceDisplay.ts` | canOpenSource, openSource, sourcePublisher, sourceSnippet. |
| component | SourceFavicon (mobile) | `apps/mobile/src/features/chat/components/SourceFavicon.tsx` | Site icon from the /api/favicon route on a light plate, Cloud mode only, globe otherwise (36-72). |
| component | CitationMarker (mobile) | `apps/mobile/src/features/chat/components/MarkdownInline.tsx` | Citation pill: icon, short publisher name, +N (288-345). |
| component | WebSearchResultCard | `apps/mobile/src/features/chat/components/WebSearchResultCard.tsx` | Letter badge and globe row. |
| component | CollapsibleSources | `apps/mobile/src/features/chat/components/CollapsibleSources.tsx` | Stacked SourceFavicon marks, Sources pill and sheet rows (48-79, 134, 214). |
| component | Chrome sources.ts | `apps/extension/src/features/side-panel/sources.ts` | buildSourceLink with globe icon and footer. |
| command | /links | `apps/cli/src/claude_parity.rs` | links_command lists and opens links (1054). |
| service | web_links | `apps/cli/src/markdown.rs` | Extracts markdown and bare URLs (627). |
| component | VS Code appendSources | `apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts` | Collapsible list with links (4755). |
| component | ProjectFileCitationChip | `packages/ui/unified-chat/src/components/markdown/ProjectFileCitationChip.tsx` | File icon chip (type icon for files). |
| component | CitationPastChats | `apps/web/features/chat/components/messages/CitationPastChats.tsx` | Chat icon chip (type icon for chats). |
| component | SourceFaviconStack | `packages/ui/unified-chat/src/components/SourceFaviconStack.tsx` | Search-step icon stack; still uses Google's favicon service (26-33). |

## 6. Execution and data flow

| Step | Runs on | Source |
|---|---|---|
| The renderer builds the link from the source URL. | device | CitationChip.tsx:274 |
| The browser requests the publisher's icon from AGI's own /api/favicon route (same origin as the app). The route fetches the icon from the publisher's site on the server. | AGI server | CitationChip.tsx:45-52; apps/web/app/api/favicon/route.ts:32-36 |
| On click the browser opens the source page, which is an outside site. | outside service | CitationChip.tsx:274-276 |
| On Mobile in Cloud mode the image component requests the same route on the API host; in Local mode no request is made and a globe shows. | device, then AGI server | SourceFavicon.tsx:21-28, 47-53 |
| On Mobile the app checks the URL, removes tracking parameters and opens the in-app browser. | device | sourceDisplay.ts:16-28 |
| CLI parses the reply text and opens a chosen link in the system browser. | device | claude_parity.rs:1054-1100 |
| The search-step icon row in the activity timeline requests an icon per host from Google's favicon service. | outside service | SourceFaviconStack.tsx:26-33 |

**Data**

| What | Stored in | Synced | Kept or deleted |
|---|---|---|---|
| No new data; the URL is part of the source record. | Message metadata | with the chat | follows the chat |

**Models and providers.** Model neutral. A routing redirect URL from a provider is shown with the real site's icon, but the link still goes to the redirect (citationPublisher.ts header comment says redirects expire).

## 7. Access and usage rules

| Rule | What the code does |
|---|---|
| Account | none found in the code for opening a source. |
| Permissions | Mobile checks http or https validity (sourceDisplay.ts:16-18). Web uses noopener and noreferrer. |
| Subscription | none found in the code. |
| Limits and metering | none found in the code. |
| Feature flags | none found in the code. |
| Model compatibility | Model neutral. |
| Provider restrictions | Redirect URLs of two Google hosts expire, leaving dead links in saved chats (citationPublisher.ts header). |
| Local mode | Opening a link works on the device with no plan. Mobile loads site icons only in Cloud mode (SourceFavicon.tsx:47-49). The Web chip icon is a same-origin request to the hosted app and FaviconImage has no mode check (FaviconImage.tsx:11-46); whether a Local chat on Web or Desktop should skip it: unknown. |

## 8. States and edge cases

| State | Behaviour | Source |
|---|---|---|
| Icon load error | Globe shows (Web and Mobile). | FaviconImage.tsx:30-32; SourceFavicon.tsx:51-53 |
| Mobile Local mode | Globe shows; no icon request. | SourceFavicon.tsx:47-53 |
| No openable URL on Mobile | Disabled row or chip, role text. | WebSearchResultCard.tsx:36-42 |
| Open fails on Mobile | Alert with retry advice. | sourceDisplay.ts:20-28 |
| Expired redirect | not handled in the code; the link stays and may be dead. | citationPublisher.ts header |
| CLI no links | Message 'The last response has no web links.' | claude_parity.rs:1059-1061 |
| CLI no reply yet | Message 'No assistant response to take links from.' | claude_parity.rs:1055-1057 |
| Terminal injection | URLs and labels are sanitised before printing. | claude_parity.rs:1066-1074 |

## 9. Verification

What has actually been seen by a person is in the Status table above. This section lists what exists to check with.

**Existing tests**

- `apps/mobile/__tests__/AssistantLinkOpening.test.tsx`: Opening links from assistant text on Mobile (by file name).
- `apps/mobile/__tests__/InAppBrowserLinks.test.tsx`: In-app browser link opening (by file name).
- `packages/ui/unified-chat/src/components/__tests__/MarkdownContent.links.test.tsx`: Link rendering in the shared markdown (by file name).
- `apps/cli/src/markdown.rs`: Rust unit tests in this file include test_link at line 929 (by name).

**Test scenarios**

- **New tab**
  1. Click a Web chip.
  - Expected: New tab opens at the first source URL.
- **Favicon fallback**
  1. Block the /api/favicon route in the browser.
  2. Reload the answer.
  - Expected: Globe icons show on chips and rows.
- **Redirect source**
  1. Render a redirect-URL source titled 'example.com'.
  - Expected: The icon request and the site are example.com.
- **Mobile no URL**
  1. Render a source with url 'ftp://x'.
  - Expected: Disabled row.
- **CLI**
  1. Get a reply with two links.
  2. Run /links then /links 2.
  - Expected: List of two lines; second opens in the browser.
- **VS Code**
  1. Run a search turn in VS Code.
  2. Expand the sources list.
  - Expected: Titles link to URLs with the host beside them.
- **Mobile icon**
  1. Open an answer with citations in Cloud mode.
  2. Switch the app to Local mode and reopen it.
  - Expected: Cloud: site icon in the pill, Sources pill and sheet rows. Local: globe, no letter. Search result cards show a letter badge in both.

**Where to look when it fails**

- Mobile Alert titles 'Could not open citation' and 'Could not open source'.
- Network tab: requests to /api/favicon?domain= on the app's own origin for Web and Desktop chips; requests to the Google favicon service only from the search-step icon row.
- CLI messages quoted above.

**Hands-on test plans**

- Web: [70-qa/test-plans/web/036-sources-and-grounding-interface.md](../../70-qa/test-plans/web/036-sources-and-grounding-interface.md)
- Desktop: [70-qa/test-plans/desktop/036-sources-and-grounding-interface.md](../../70-qa/test-plans/desktop/036-sources-and-grounding-interface.md)
- Mobile: [70-qa/test-plans/mobile/036-sources-and-grounding-interface.md](../../70-qa/test-plans/mobile/036-sources-and-grounding-interface.md)
- CLI: [70-qa/test-plans/cli/036-sources-and-grounding-interface.md](../../70-qa/test-plans/cli/036-sources-and-grounding-interface.md)
- VS Code: [70-qa/test-plans/vscode/036-sources-and-grounding-interface.md](../../70-qa/test-plans/vscode/036-sources-and-grounding-interface.md)
- Chrome: [70-qa/test-plans/chrome/036-sources-and-grounding-interface.md](../../70-qa/test-plans/chrome/036-sources-and-grounding-interface.md)

## 10. Gaps and dependencies

- **Mobile search result cards and Chrome have no site or per-type icon** Affects: Mobile, Chrome users. Evidence: WebSearchResultCard.tsx:60-75; sources.ts:26. Work needed: Use SourceFavicon on the search result card; add icons by source kind.
- **CLI does not treat sources as sources** Affects: CLI users. Evidence: claude_parity.rs:1058. Work needed: List the delivered source list with numbers.
- **Dead redirect links in saved chats** Affects: Web, Desktop, Mobile. Evidence: citationPublisher.ts header. Work needed: Resolve redirects at ingest.
- **Brief code pointers for CLI are off** Affects: Maintainers. Evidence: apps/cli/src/tui/tui_app.rs:4444 is about rewind, not links. Work needed: Fix the brief references.
- **Web chip href is not stripped of tracking parameters** Affects: Web users. Evidence: CitationChip.tsx:274. Work needed: Apply stripTrackingParams.
- **Web search-step icon stack calls Google's favicon service** Affects: Web, Desktop users. Evidence: SourceFaviconStack.tsx:26-33. Work needed: Draw from sourceFaviconPathFor like the chip.

**Depends on**

- surface:web
- surface:desktop
- surface:mobile
- surface:cli
- surface:vscode
- surface:chrome
- F036-01
- F036-02
- SYS-security-and-privacy
- SYS-execution-boundaries
- file:apps/mobile/src/features/chat/utils/sourceDisplay.ts
- file:apps/mobile/src/features/chat/components/SourceFavicon.tsx
- file:apps/web/app/api/favicon/route.ts

## Unknown

- Whether a Local chat on Web or Desktop should skip the same-origin icon request; Mobile does (SourceFavicon.tsx:47-49), Web has no check.
- Where a result's own favicon address (citation.favicon) is set and which host it names.
- Where the CLI opens links (system browser call not read).
- Whether Tauri desktop shows type icons.
- Test contents not opened.
- The path of the mobile safeOpenURL helper was not opened.
