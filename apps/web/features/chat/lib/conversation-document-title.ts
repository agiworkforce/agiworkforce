import type { Metadata } from 'next';

const PRODUCT_TITLE = 'AGI';
const UNTITLED_CONVERSATION = 'New chat';
const MAX_TITLE_CHARS = 60;

export function conversationDocumentTitle(
  conversationTitle: string | null | undefined,
  inConversation: boolean,
): string {
  const raw = conversationTitle?.trim();
  const label = raw ? raw : inConversation ? UNTITLED_CONVERSATION : '';
  const trimmed =
    label.length > MAX_TITLE_CHARS ? `${label.slice(0, MAX_TITLE_CHARS - 1).trimEnd()}…` : label;
  return trimmed ? `${trimmed} · ${PRODUCT_TITLE}` : PRODUCT_TITLE;
}

export const NEW_CHAT_METADATA: Metadata = {
  title: { absolute: conversationDocumentTitle(null, false) },
};

/**
 * Pages inside the signed-in app (Library, Study, Agents and the rest under
 * /chat) title their tab the way a chat does, "<page> · <product>", instead of
 * inheriting the public site's "<page> | <site name>".
 */
export const APP_PAGE_TITLE_METADATA: Metadata = {
  title: { template: `%s · ${PRODUCT_TITLE}`, default: PRODUCT_TITLE },
};

/** The same format for a signed-in page that sits outside those layouts. */
export function appPageMetadata(pageTitle: string): Metadata {
  return { title: { absolute: `${pageTitle} · ${PRODUCT_TITLE}` } };
}
