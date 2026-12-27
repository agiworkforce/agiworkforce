/**
 * An API call, or a chat a person chose to keep only in their browser, has no
 * chat in the account to delete, so its run and everything it streamed go on
 * their own clock. The run is needed only to reconnect to an answer or to
 * approve a step, and a step waits at most a day.
 */
export const UNSAVED_CHAT_RUN_DAYS = 3;
