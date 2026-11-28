export function conversationIdFromPath(
  pathname: string | null | undefined,
  surfaceRoot: string,
): string | undefined {
  if (!pathname?.startsWith(`${surfaceRoot}/`)) return undefined;
  const id = pathname.slice(surfaceRoot.length + 1);
  return id.length > 0 && !id.includes('/') ? id : undefined;
}

export function adoptConversationUrl(href: string): void {
  window.history.replaceState(null, '', href);
}

export function openNewChatUrl(href: string): void {
  if (`${window.location.pathname}${window.location.search}` === href) return;
  window.history.pushState(null, '', href);
}
