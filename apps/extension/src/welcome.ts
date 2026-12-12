import { openAssistantPanel } from './features/surface/assistantPanel';
import { buildWelcomePage } from './features/onboarding/welcome-page';
import { welcomeStyles } from './features/onboarding/welcome-styles';
import {
  boundShortcuts,
  isOnboardingCurrent,
  isPinnedToToolbar,
  markOnboardingComplete,
} from './features/side-panel/onboarding';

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
  isAcknowledged: () => isOnboardingCurrent(),
  openSidePanel: async () => {
    const tab = await chrome.tabs.getCurrent();
    if (tab?.id === undefined) throw new Error('No current tab');
    await openAssistantPanel({ tabId: tab.id, windowId: tab.windowId });
  },
  openShortcut: async () => (await boundShortcuts()).open,
  copyText: (text) => navigator.clipboard.writeText(text),
  acknowledge: () => markOnboardingComplete(),
});

document.body.appendChild(page.element);
