---
id: "PLAN-chrome-065"
type: "test-plan"
title: "Chrome · 65. Computer-use experience"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "chrome"
area: "65"
---
# Chrome · 65. Computer-use experience

11 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/chrome/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S65.01 Computer-access setup.

- **Expected:** The user turns computer use on in a guided setup that grants the needed permissions.
- **Code:** done. Evidence present: apps/extension/src/features/side-panel/computerUsePanel.ts:1580; apps/extension/src/features/side-panel/computerUsePanel.ts:1641; apps/extension/src/side_panel.ts:14011; apps/extension/src/side_panel.ts:13986
- **Where to find it:** Computer Use tab > setup card, after opening an ordinary website: the button "Allow browser control on <site>" (also under Extension settings > Permissions > Grant full browser control) (path not confirmed in the code; trust the screen)
- **Needs:** a signed-in account and an ordinary website open

## S65.07 Screen preview.

- **Expected:** The user sees what the agent sees on screen as it works.
- **Code:** done. Evidence present: apps/extension/src/features/computer-use/agentLoop.ts:179; apps/extension/src/features/side-panel/computerUsePanel.ts:1837
- **Where to find it:** Computer Use tab > Assistant steps (screenshot entries appear as the task runs) (path not confirmed in the code; trust the screen)
- **Needs:** a signed-in account and an ordinary website open

## S65.08 Cursor/action visualization.

- **Expected:** The agent's pointer position or action target is shown visually as it acts.
- **Code:** done. Evidence moved: apps/extension/src/features/computer-use/agentLoop.ts:564; apps/extension/src/background.ts:6735; apps/extension/src/content.ts:1846 (quoted code not found in the file now)
- **Where to find it:** no screen of its own. The pointer and glow are injected into the page by the run overlay; they appear only while a run is active.
- **Needs:** a signed-in account and an approved ordinary website

## S65.18 Background application operation where supported.

- **Expected:** The agent can operate an application in the background without taking over the user's screen.
- **Code:** partial. Evidence present: apps/extension/src/features/computer-use/agentLoop.ts:1099; apps/extension/src/background.ts:4281
- **Known to be unfinished:** partials/privacy c46c84d983: switching tabs no longer cancels a run and steps no longer require the run tab to be active; the run enables CDP focus emulation. Live check (final pass): start a run, switch to another tab, and confirm Page.captureScreenshot and input keep working in the background tab.
- **Where to find it:** no screen of its own. The code is marked partial: the run keeps going after a tab switch, but the final live check for background screenshots and input was not confirmed.
- **Needs:** a signed-in account, an approved ordinary website and a second tab

## S65.19 User-input arbitration.

- **Expected:** When the user moves the mouse or types, the agent yields rather than fighting for control.
- **Code:** done. Evidence moved: apps/extension/src/content.ts:1747; apps/extension/src/background.ts:4466 (quoted code not found in the file now)
- **Where to find it:** no screen of its own. The code hands the page to the person on a real click or key press only when AGI is not in the middle of an action, so the tester should try between steps.
- **Needs:** a signed-in account and an approved ordinary website

## S65.20 Emergency stop.

- **Expected:** One immediate control stops all computer control.
- **Code:** done. Evidence present: apps/extension/src/features/side-panel/computerUsePanel.ts:1222; apps/extension/src/features/side-panel/computerUsePanel.ts:1471
- **Where to find it:** Computer Use tab > Stop (also the "Stop" button in the dock on the web page) (path not confirmed in the code; trust the screen)
- **Needs:** a signed-in account and an approved ordinary website

## S65.23 Sensitive-action review.

- **Expected:** Sensitive actions (payments, passwords, sending) require the user's review before the agent does them.
- **Code:** done. Evidence present: apps/extension/src/features/computer-use/approvalPolicy.ts:358; apps/extension/src/features/side-panel/computerUsePanel.ts:2064
- **Where to find it:** Computer Use tab > "How should AGI act in your browser?" menu set to "Ask first", then a card titled "Approve action: <tool>" with "Allow", "Allow for this task" and "Skip" (path not confirmed in the code; trust the screen)
- **Needs:** a signed-in account, an approved ordinary website and a site with a form

## S65.24 Authentication handoff.

- **Expected:** When sign-in is required the agent hands off to the user and continues afterwards.
- **Code:** done. Evidence moved: apps/extension/src/features/computer-use/agentLoop.ts:1476; apps/extension/src/background.ts:4480 (quoted code not found in the file now)
- **Where to find it:** Computer Use tab > the "Sign in required" chip, then the "Take over" button; after signing in, click "Continue" (path not confirmed in the code; trust the screen)
- **Needs:** a site that requires sign-in and an outside account (Google) if the site uses one

## S65.25 Action outcome/receipt.

- **Expected:** Each action leaves a record of what was done and whether it worked.
- **Code:** done. Evidence moved: apps/extension/src/features/computer-use/agentLoop.ts:713 (quoted code not found in the file now); apps/extension/src/features/side-panel/computerUsePanel.ts:1883
- **Where to find it:** Computer Use tab > Assistant steps (each action line starts with "Completed", "Skipped", "Not verified" or "Result") (path not confirmed in the code; trust the screen)
- **Needs:** a signed-in account and an approved ordinary website

## S65.26 Unsupported-application explanation.

- **Expected:** When an application cannot be controlled the product says why.
- **Code:** done. Evidence present: apps/extension/src/side_panel.ts:6424; apps/extension/src/side_panel.ts:10565
- **Where to find it:** Computer Use tab > the line under the task box: "AGI cannot act on this page. Open an ordinary website." (path not confirmed in the code; trust the screen)
- **Needs:** a signed-in account

## S65.28 Permission-revoked state.

- **Expected:** When a permission is revoked the agent stops and the user is told how to restore it.
- **Code:** done. Evidence present: apps/extension/src/background.ts:4193; apps/extension/src/features/side-panel/computerUsePanel.ts:819
- **Where to find it:** More > Extension settings > Permissions > the × button next to the site (titled "Remove <site>"); then back in the Computer Use tab (path not confirmed in the code; trust the screen)
- **Needs:** a signed-in account and an approved ordinary website
