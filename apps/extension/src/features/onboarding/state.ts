export const WELCOME_TRIED_KEY = 'agi_welcome_first_prompt_tried';
const WATCH_INTERVAL_MS = 2000;

export async function hasTriedFirstPrompt(): Promise<boolean> {
  try {
    const items = await chrome.storage.local.get({ [WELCOME_TRIED_KEY]: false });
    return items[WELCOME_TRIED_KEY] === true;
  } catch {
    return false;
  }
}

export function markFirstPromptTried(): void {
  try {
    chrome.storage.local.set({ [WELCOME_TRIED_KEY]: true }).catch(() => {});
  } catch {
    // chrome.storage unavailable (jsdom / test environment)
  }
}

export async function isSidePanelOpenInWindow(windowId: number | undefined): Promise<boolean> {
  if (windowId === undefined) return false;
  try {
    const contexts = await chrome.runtime.getContexts({
      contextTypes: [chrome.runtime.ContextType.SIDE_PANEL],
      windowIds: [windowId],
    });
    return contexts.length > 0;
  } catch {
    return false;
  }
}

export function watchToolbarState(onChange: () => void): () => void {
  const settingsChanged = (): void => onChange();
  try {
    chrome.action.onUserSettingsChanged.addListener(settingsChanged);
  } catch {
    // onUserSettingsChanged needs Chrome 130; the interval below still notices a pin.
  }
  const timer = setInterval(() => {
    if (document.visibilityState === 'visible') onChange();
  }, WATCH_INTERVAL_MS);
  return () => {
    clearInterval(timer);
    try {
      chrome.action.onUserSettingsChanged.removeListener(settingsChanged);
    } catch {
      // listener was never added
    }
  };
}
