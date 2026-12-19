// Set on a message's stand-in while its renderer chunk is still loading, so a
// search jump can wait for the real text before it outlines and centres the row.
export const MESSAGE_CONTENT_PENDING_ATTRIBUTE = 'data-message-content-pending';

export function isMessageContentPending(element: Element): boolean {
  return element.querySelector(`[${MESSAGE_CONTENT_PENDING_ATTRIBUTE}]`) !== null;
}
