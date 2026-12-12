import { openAssistantPanel } from './features/surface/assistantPanel';
import { guardStartup } from './features/surface/errorScreen';
import { buildWelcomePage, type RecentWebTab } from './features/onboarding/welcome-page';
import { isRestrictedPageUrl } from './features/side-panel/surface-policy';
import {
  hasTriedFirstPrompt,
  isSidePanelOpenInWindow,
  markFirstPromptTried,
  watchToolbarState,
} from './features/onboarding/state';
import { welcomeStyles } from './features/onboarding/welcome-styles';
import {
  boundShortcuts,
  isOnboardingCurrent,
  isPinnedToToolbar,
  markOnboardingComplete,
} from './features/side-panel/onboarding';

/** True once this script has run to its end; an error before that shows the branded error screen. */
let welcomeScriptLoaded = false;
guardStartup(() => welcomeScriptLoaded);

/** The panel's page hand-off, the same record the right-click "Summarize this page" writes. */
const PENDING_CHAT_KEY = 'agi_pending_chat';

/** The most recently used ordinary web tab in this window, the page a first prompt can run on. */
async function recentWebTab(): Promise<RecentWebTab | null> {
  const current = await chrome.tabs.getCurrent();
  const tabs = await chrome.tabs.query(
    current?.windowId === undefined ? { currentWindow: true } : { windowId: current.windowId },
  );
  const candidates = tabs
    .filter(
      (tab) =>
        typeof tab.id === 'number' &&
        tab.id !== current?.id &&
        typeof tab.url === 'string' &&
        /^https?:\/\//.test(tab.url) &&
        !isRestrictedPageUrl(tab.url),
    )
    .sort((a, b) => (b.lastAccessed ?? 0) - (a.lastAccessed ?? 0));
  const tab = candidates[0];
  if (!tab?.id || !tab.url) return null;
  return {
    id: tab.id,
    windowId: tab.windowId,
    title: tab.title ?? '',
    host: new URL(tab.url).host,
  };
}

/**
 * Opens the side panel on the chosen tab, brings that tab forward and asks the panel to summarize
 * it. `sidePanel.open` goes first and synchronously, while the click still counts as the user's
 * gesture; the panel picks the request up from session storage once the tab is in front.
 */
async function summarizeTab(target: RecentWebTab): Promise<void> {
  const opened = openAssistantPanel({ tabId: target.id, windowId: target.windowId });
  await chrome.tabs.update(target.id, { active: true });
  await opened;
  const tab = await chrome.tabs.get(target.id);
  if (!tab.url || isRestrictedPageUrl(tab.url)) throw new Error('That tab can no longer be read');
  await chrome.storage.session.set({
    [PENDING_CHAT_KEY]: {
      type: 'summarize',
      text: '',
      url: tab.url,
      tabId: target.id,
      windowId: target.windowId,
      timestamp: Date.now(),
    },
  });
}

const sheet = new CSSStyleSheet();
sheet.replaceSync(welcomeStyles());
document.adoptedStyleSheets = [sheet];

const page = buildWelcomePage({
  isSignedIn: async () => {
    const { getAuthToken } = await import('./features/cloud-bridge/freeTrialClient');
    return Boolean(await getAuthToken());
  },
  accountEmail: async () => {
    const [{ getAuthToken }, { fetchAccountSummary }] = await Promise.all([
      import('./features/cloud-bridge/freeTrialClient'),
      import('./features/cloud-bridge/capabilityDocument'),
    ]);
    const token = await getAuthToken();
    if (!token) return null;
    return (await fetchAccountSummary(token))?.email ?? null;
  },
  signIn: async () => {
    const { openClerkSignIn } = await import('./features/cloud-bridge/clerkAuth');
    await openClerkSignIn();
  },
  isPinned: isPinnedToToolbar,
  isSidePanelOpen: async () => isSidePanelOpenInWindow((await chrome.tabs.getCurrent())?.windowId),
  isAcknowledged: () => isOnboardingCurrent(),
  hasTried: hasTriedFirstPrompt,
  recentWebTab,
  summarizeTab,
  openSidePanel: async () => {
    const tab = await chrome.tabs.getCurrent();
    if (tab?.id === undefined) throw new Error('No current tab');
    await openAssistantPanel({ tabId: tab.id, windowId: tab.windowId });
  },
  openShortcut: async () => (await boundShortcuts()).open,
  copyText: (text) => navigator.clipboard.writeText(text),
  acknowledge: () => markOnboardingComplete(),
  markTried: markFirstPromptTried,
  watch: (onChange) => {
    watchToolbarState(onChange);
  },
});

document.body.appendChild(page.element);

welcomeScriptLoaded = true;
