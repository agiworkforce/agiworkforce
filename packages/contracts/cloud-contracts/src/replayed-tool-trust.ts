import { isBrowserCommand } from '@agiworkforce/types';

import { CONNECTOR_OFFER_METADATA_KEY } from './connector-offer';
import { COUNCIL_MESSAGE_METADATA_KEY } from './council';
import { ANSWERING_RUN_METADATA_KEY } from './message-thread';
import { RESEARCH_PLAN_CANCELLED_METADATA_KEY } from './research-plan-decision';

/**
 * Tools whose result is outside content on some calls only: the executor
 * decides per call (a directory or user skill with files, a memory that came
 * from outside content) and that decision is not kept with the saved call. A
 * replayed result of one of these is therefore treated as outside content
 * whatever the call returned, by the history builders (which fence it) and by
 * the completions route's trust checks (which read the name).
 */
export const PER_CALL_OUTSIDE_CONTENT_TOOL_NAMES: ReadonlySet<string> = new Set([
  'skill',
  'search_memory',
]);

const DEVICE_STEP_PREFIX = 'device_';

/**
 * Whether a replayed result of this tool counts as outside content even
 * though the tool is not declared to carry it: a per-call tool above, a
 * browser command the caller (the extension or the desktop app) ran, whose
 * result the live turn takes as a caller observation of the page, or a step on
 * the person's device, whose result can hold a file's text, a page's text or
 * the title of the window in front.
 */
export function replayedResultCountsAsOutsideContent(name: string): boolean {
  return (
    PER_CALL_OUTSIDE_CONTENT_TOOL_NAMES.has(name) ||
    isBrowserCommand(name) ||
    name.startsWith(DEVICE_STEP_PREFIX)
  );
}

/**
 * Message metadata keys only the server writes. A client save keeps the
 * stored value (`/api/chat/sync` and the messages route), so a client cannot
 * erase the record of what a turn read.
 */
export const OUTSIDE_CONTENT_METADATA_KEY = 'outsideContent';
export const TOOL_INVOCATIONS_METADATA_KEY = 'toolInvocations';
export const SERVER_OWNED_MESSAGE_METADATA_KEYS: readonly string[] = [
  OUTSIDE_CONTENT_METADATA_KEY,
  TOOL_INVOCATIONS_METADATA_KEY,
  COUNCIL_MESSAGE_METADATA_KEY,
  ANSWERING_RUN_METADATA_KEY,
  RESEARCH_PLAN_CANCELLED_METADATA_KEY,
];

/**
 * Message metadata the server writes and a client may write better: what a
 * turn read, and what its answer offers. A client save that names one of these replaces it; a save that
 * leaves it out, such as a page that only followed the run after a reload,
 * keeps what is stored.
 */
export const KEPT_WHEN_UNNAMED_MESSAGE_METADATA_KEYS: readonly string[] = [
  'research',
  'searchResults',
  'citations',
  'researchOffer',
  CONNECTOR_OFFER_METADATA_KEY,
];
