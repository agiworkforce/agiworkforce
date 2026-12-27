import { afterRouterMove } from '@shared/lib/router-move';

export function conversationIdFromPath(
  pathname: string | null | undefined,
  surfaceRoot: string,
): string | undefined {
  if (!pathname?.startsWith(`${surfaceRoot}/`)) return undefined;
  const id = pathname.slice(surfaceRoot.length + 1);
  return id.length > 0 && !id.includes('/') ? id : undefined;
}

/** Ends no move of the router: a person who already clicked on to another page gets there. */
export function adoptConversationUrl(href: string): void {
  const from = window.location.pathname + window.location.search;
  afterRouterMove(() => {
    if (window.location.pathname + window.location.search !== from) return;
    window.history.replaceState(null, '', href);
  });
}

export function openNewChatUrl(href: string): void {
  if (`${window.location.pathname}${window.location.search}` === href) return;
  window.history.pushState(null, '', href);
}
