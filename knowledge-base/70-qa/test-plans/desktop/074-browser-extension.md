---
id: "PLAN-desktop-074"
type: "test-plan"
title: "Desktop · 74. Browser extension"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "desktop"
area: "74"
---
# Desktop · 74. Browser extension

2 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/desktop/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S74.18 Desktop-app pairing.

- **Expected:** The extension pairs with the desktop app.
- **Code:** done. Evidence present: apps/web/features/desktop-host/components/BrowserPairingSection.tsx:151; apps/desktop/electron/runtime/dispatcher.ts:3127
- **Where to find it:** Settings > Capabilities > Chrome. The Chrome section is shown only inside the Desktop app (it is hidden in a normal browser). Pairing starts in Chrome: open the menu of the extension side panel, choose Extension settings, then Account, and press Pair with Desktop under Desktop app; Desktop then opens a dialog on this Mac that shows the code. (labels found in the code)
- **Needs:** a Mac with the Desktop app, Chrome with the AGI extension installed, and a signed-in account

## S74.19 Native-host connection status.

- **Expected:** The extension shows whether its desktop native host is connected and lets the user reconnect.
- **Code:** done. Evidence moved: apps/web/features/desktop-host/components/BrowserPairingSection.tsx:151; apps/desktop/electron/browser/bridgeServer.ts:421 (quoted code not found in the file now)
- **Where to find it:** Settings > Capabilities > Chrome. The status line shows Paired and answering or Paired, not answering right now. The reconnect action is the button Register the browser host again. (labels found in the code)
- **Needs:** a Mac with the Desktop app and a paired Chrome extension (to see a connected state); a way to stop the connection, such as quitting Chrome, to see the not-answering state
