'use client';

import { FoldedListRow } from '@agiworkforce/ui';
import { useScriptNonce } from '@shared/components/AccountCoverScript';

/** On the open list while the page is the one the server sent. The rules are in `globals.css`. */
export const SERVED_OPEN_LIST_CLASS = 'served-open-list';

/** Reads what `useUIStore` keeps, before the first paint. A plain string, so nothing is ever written into it. */
export const LIST_STATE_SCRIPT = `(() => {
  try {
    const { sidebarCollapsed, sidebarWidth } = JSON.parse(localStorage.getItem('agi-ui-store')).state;
    const root = document.documentElement;
    if (sidebarCollapsed === true) root.setAttribute('data-list-folded', '');
    if (sidebarWidth > 0) root.style.setProperty('--agi-list-width', sidebarWidth + 'px');
  } catch {
    // Nothing is kept yet: the list is open and as wide as it always starts.
  }
})();`;

const notYet = () => undefined;

/**
 * The folded form of the list beside the open one in the page the server sends. The server knows
 * neither the window nor the person's list, so without it a phone shows the list of a wide window
 * until the app runs. For a page whose `useShellLayout()` says `served`.
 */
export function ServedListRow() {
  const nonce = useScriptNonce();
  return (
    <div className="served-folded-list">
      <script
        nonce={nonce}
        suppressHydrationWarning
        // llm-guardrail-allow: constant script body, nonce-gated by the CSP.
        dangerouslySetInnerHTML={{ __html: LIST_STATE_SCRIPT }}
      />
      <FoldedListRow onOpen={notYet} onNewChat={notYet} />
    </div>
  );
}
