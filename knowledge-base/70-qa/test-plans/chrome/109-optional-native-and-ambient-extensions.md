---
id: "PLAN-chrome-109"
type: "test-plan"
title: "Chrome · 109. Optional native and ambient extensions"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "chrome"
area: "109"
---
# Chrome · 109. Optional native and ambient extensions

2 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/chrome/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S109.05 Compact floating assistant.

- **Expected:** A compact assistant floats over other content (other apps or pages) and can take a prompt without opening the full app.
- **Code:** done. Evidence moved: apps/extension/src/inPagePanel/setup.ts:48; apps/extension/src/features/content/in-page-panel/panel.ts:160 (quoted code not found in the file now); apps/extension/src/background.ts:6060
- **Where to find it:** Side panel > More menu > Extension settings > Options > Page assistant overlay (the More menu's trigger label was not found in the code, so the tester may need to look for the menu icon in the side panel; the Options page nav item is "Options"). The floating launcher then appears on approved http and https web pages. (labels found in the code)
- **Needs:** a signed-in account and an approved web page; the panel's answers come from the cloud assistant, so the tester needs a network connection

## S109.09 Screenshot-to-chat shortcut.

- **Expected:** A shortcut captures the screen and attaches it to an AGI chat.
- **Code:** done. Evidence present: apps/extension/manifest.json:69; apps/desktop/electron/browser/bridgeServer.ts:720; apps/desktop/electron/main.ts:501
- **Where to find it:** Keyboard shortcut in Chrome (default on Mac: Command+Shift+Y), labelled "Send a screenshot of the page to Desktop" at chrome://extensions/shortcuts. Inside the app: Options > Shortcuts, where the row is labelled "Send page screenshot to Desktop". (labels found in the code)
- **Needs:** the AGI Desktop app running and paired with the extension, and a web page on an approved site
