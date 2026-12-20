import { followThemePreference } from './features/appearance/themePreference';
import { buildFirstRunPopup, firstRunPopupStyles } from './features/onboarding/firstRunPopup';
import { boundShortcuts } from './features/side-panel/onboarding';
import { openAssistantPanel } from './features/surface/assistantPanel';

const sheet = new CSSStyleSheet();
sheet.replaceSync(firstRunPopupStyles());
document.adoptedStyleSheets = [sheet];
followThemePreference();

// Resolved before any click, so the click opens the panel with no await in front of it.
let windowId: number | undefined;
void chrome.windows.getCurrent().then((current) => {
  windowId = current.id;
});

const popup = buildFirstRunPopup({
  openSidePanel: async () => {
    const target = windowId ?? (await chrome.windows.getCurrent()).id;
    await openAssistantPanel({ windowId: target });
  },
  openShortcut: async () => (await boundShortcuts()).open,
  close: () => window.close(),
});

document.body.appendChild(popup.element);
