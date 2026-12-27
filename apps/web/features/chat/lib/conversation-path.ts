import { afterRouterMove, routerIsMoving } from '@shared/lib/router-move';

export function conversationIdFromPath(
  pathname: string | null | undefined,
  surfaceRoot: string,
): string | undefined {
  if (!pathname?.startsWith(`${surfaceRoot}/`)) return undefined;
  const id = pathname.slice(surfaceRoot.length + 1);
  return id.length > 0 && !id.includes('/') ? id : undefined;
}

let callOffAdoption: () => void = () => undefined;

/** The page takes parameters off its own address; another project makes it another new chat. */
function isStillAt(from: URL): boolean {
  const now = new URL(window.location.href);
  return (
    now.pathname === from.pathname &&
    now.searchParams.get('projectId') === from.searchParams.get('projectId')
  );
}

/** Names a place in the history also after it was left; undefined where the browser cannot. */
function historyEntryKey(): string | undefined {
  const { navigation } = window as { navigation?: { currentEntry: { key: string } | null } };
  return navigation?.currentEntry?.key;
}

function adoptOnReturn(entryKey: string, from: URL, href: string): void {
  const look = () => {
    if (historyEntryKey() !== entryKey) return;
    window.removeEventListener('popstate', look);
    if (isStillAt(from)) window.history.replaceState(null, '', href);
  };
  window.addEventListener('popstate', look);
}

/**
 * Ends no move of the router: a person who already clicked on to another page gets there, and
 * finds the chat again on the way back. The last call counts, and `isShown` says after a wait
 * whether the page still shows what the address is for.
 */
export function adoptConversationUrl(href: string, isShown: () => boolean): void {
  callOffAdoption();
  if (!routerIsMoving()) {
    window.history.replaceState(null, '', href);
    return;
  }
  const from = new URL(window.location.href);
  const entryKey = historyEntryKey();
  callOffAdoption = afterRouterMove(() => {
    if (!isStillAt(from)) {
      if (entryKey) adoptOnReturn(entryKey, from, href);
    } else if (isShown()) {
      window.history.replaceState(null, '', href);
    }
  });
}

export function openNewChatUrl(href: string): void {
  callOffAdoption();
  if (`${window.location.pathname}${window.location.search}` === href) return;
  window.history.pushState(null, '', href);
}
