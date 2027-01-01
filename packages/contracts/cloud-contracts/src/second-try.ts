/**
 * Set by an app on a chat request it sends again by itself after an empty
 * answer. The server gives such a second try only while it can stay free for
 * the person. A Retry the person presses never carries it.
 */
export const SECOND_TRY_REQUEST_HEADER = 'X-AGI-Automatic-Retry';
export const SECOND_TRY = '1';
