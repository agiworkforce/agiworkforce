export interface ChromeSurfaceAvailabilityInput {
  nativeConnected: boolean;
  restrictedPage: boolean;
}

export interface ChromeSurfaceAvailability {
  chat: true;
  pageContext: boolean;
  nativeTools: boolean;
}

export function getChromeSurfaceAvailability(
  input: ChromeSurfaceAvailabilityInput,
): ChromeSurfaceAvailability {
  return {
    chat: true,
    pageContext: !input.restrictedPage,
    nativeTools: input.nativeConnected,
  };
}

const RESTRICTED_URL_PREFIXES = [
  'chrome://',
  'chrome-extension://',
  'chrome-untrusted://',
  'devtools://',
  'edge://',
  'about:',
  'data:',
  'file:///',
  'view-source:',
  'https://chromewebstore.google.com/',
  'https://chrome.google.com/webstore',
];

export function isRestrictedPageUrl(url: string): boolean {
  if (!url) return false;
  return RESTRICTED_URL_PREFIXES.some((prefix) => url.startsWith(prefix));
}

/**
 * Chrome's own refusal to run extension script on a page it protects: its internal pages, the Web
 * Store ("The extensions gallery cannot be scripted."), view-source and untrusted frames. Such a
 * page is never readable by any route, so the person gets the same plain explanation for all of them.
 */
const CHROME_REFUSES_SCRIPTING =
  /chrome:\/\/|extensions? gallery|cannot be scripted|chrome-untrusted|view-source/i;

export function isChromeScriptingRefusal(message: string): boolean {
  return CHROME_REFUSES_SCRIPTING.test(message);
}
