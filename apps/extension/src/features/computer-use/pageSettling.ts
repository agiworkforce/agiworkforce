/**
 * What tells that a page has taken an action: its own changes, seen by an observer in the page, and
 * the requests it started since the last input, seen by the debugger.
 */

// Requests that change what the page shows. A picture, a beacon or a live stream does not hold it up.
const SETTLING_TYPES: ReadonlySet<string> = new Set([
  'Document',
  'XHR',
  'Fetch',
  'Script',
  'Stylesheet',
]);
/** A request still open after this long is one the page keeps open. */
const LONGEST_SETTLING_REQUEST_MS = 1_500;
/** The same for a read of an address the page asked for before the input: often a page that keeps asking. */
const REPEATED_REQUEST_MS = 500;
const MAX_KNOWN_ADDRESSES = 200;
const MAX_SENDING = 50;
const READS: ReadonlySet<unknown> = new Set(['GET', 'HEAD']);

interface TabActivity {
  input: number;
  inputAt: number;
  open: Map<string, number>;
  /** Requests that send something and have had no answer yet, by when they were sent. */
  sending: Map<string, number>;
  lastSentAt: number;
  finished: number;
  known: Map<string, number>;
}

const activityByTab = new Map<number, TabActivity>();

function activityOf(tabId: number): TabActivity {
  let activity = activityByTab.get(tabId);
  if (!activity) {
    activity = {
      input: 0,
      inputAt: 0,
      open: new Map(),
      sending: new Map(),
      lastSentAt: 0,
      finished: 0,
      known: new Map(),
    };
    activityByTab.set(tabId, activity);
  }
  return activity;
}

/** An input was sent to the page: what it starts from here on is what the page is waited for. */
export function notePageInput(tabId: number, now = Date.now()): void {
  const activity = activityOf(tabId);
  activity.input += 1;
  activity.inputAt = now;
}

export function noteRequestEvent(
  tabId: number,
  method: string,
  params: Record<string, unknown>,
  now = Date.now(),
): void {
  const id = params['requestId'];
  if (typeof id !== 'string') return;
  if (method === 'Network.requestWillBeSent') {
    if (!SETTLING_TYPES.has(String(params['type']))) return;
    const activity = activityOf(tabId);
    const request = params['request'] as { url?: unknown; method?: unknown } | undefined;
    const url = request?.url;
    const address = typeof url === 'string' ? url.split(/[?#]/u, 1)[0]! : '';
    const reads = READS.has(request?.method);
    // A form's own request goes on under the same number as a read once the server sends it elsewhere.
    activity.sending.delete(id);
    if (!reads) {
      activity.sending.set(id, now);
      activity.lastSentAt = now;
      if (activity.sending.size > MAX_SENDING)
        activity.sending.delete(activity.sending.keys().next().value!);
    }
    const askedBefore = (activity.known.get(address) ?? Infinity) < activity.inputAt;
    if (!activity.known.has(address)) activity.known.set(address, now);
    if (activity.known.size > MAX_KNOWN_ADDRESSES)
      activity.known.delete(activity.known.keys().next().value!);
    if (now >= activity.inputAt)
      activity.open.set(
        id,
        now + (askedBefore && reads ? REPEATED_REQUEST_MS : LONGEST_SETTLING_REQUEST_MS),
      );
  } else if (method === 'Network.responseReceived') {
    activityByTab.get(tabId)?.sending.delete(id);
  } else if (method === 'Network.loadingFinished' || method === 'Network.loadingFailed') {
    const activity = activityByTab.get(tabId);
    activity?.sending.delete(id);
    if (activity?.open.delete(id)) activity.finished += 1;
  }
}

export function forgetPageActivity(tabId: number): void {
  activityByTab.delete(tabId);
}

/** The requests' part of the page's state, or null while one that may still change it is open. */
export function requestState(tabId: number, now = Date.now()): string | null {
  const activity = activityByTab.get(tabId);
  if (!activity) return '0';
  for (const [id, until] of activity.open) if (until <= now) activity.open.delete(id);
  return activity.open.size > 0 ? null : String(activity.finished);
}

/** Whether the page sent something from `since` on, and whether the server has yet to answer it. */
export function sentSince(tabId: number, since: number): { sent: boolean; unanswered: boolean } {
  const activity = activityByTab.get(tabId);
  return {
    sent: activity !== undefined && activity.lastSentAt >= since,
    unanswered: [...(activity?.sending.values() ?? [])].some((at) => at >= since),
  };
}

const LONGEST_ANSWER_WAIT_MS = 10_000;
const ANSWER_POLL_MS = 100;

/**
 * Waits for the server to answer what the page sent from `since` on, so that leaving the page does not
 * cancel it. Bounded: a page can hold a request open for as long as it likes.
 */
export async function waitForAnswer(
  tabId: number,
  since: number,
  signal?: AbortSignal,
): Promise<void> {
  const deadline = Date.now() + LONGEST_ANSWER_WAIT_MS;
  while (!signal?.aborted && Date.now() < deadline && sentSince(tabId, since).unanswered)
    await new Promise((resolve) => setTimeout(resolve, ANSWER_POLL_MS));
}

export function pageInputNumber(tabId: number): number {
  return activityByTab.get(tabId)?.input ?? 0;
}

/**
 * The page's own part: its load state, which document it is, and how often it has changed. A node that
 * keeps changing by itself (a clock, a spinner) counts only for its first changes after an input, so
 * such a page still settles. Elements coming and going count for longer: that is a list being filled. Runs in the page, in the driver's own world.
 */
export function readPageChanges(input: number): string {
  const IDLE_MS = 5_000;
  const COUNTED_CHANGES = 2;
  const COUNTED_ELEMENT_CHANGES = 20;
  interface Watch {
    changes: number;
    askedAt: number;
    input: number;
    seen: WeakMap<Node, number>;
  }
  const scope = globalThis as unknown as { agiPageChanges?: Watch };
  let watch = scope.agiPageChanges;
  if (!watch) {
    const started: Watch = { changes: 0, askedAt: 0, input, seen: new WeakMap() };
    const observer = new MutationObserver((records) => {
      if (performance.now() - started.askedAt > IDLE_MS) {
        observer.disconnect();
        delete scope.agiPageChanges;
        return;
      }
      const limits = new Map<Node, number>();
      for (const { target, addedNodes, removedNodes } of records) {
        const elements = [...addedNodes, ...removedNodes].some(
          (node) => node.nodeType === Node.ELEMENT_NODE,
        );
        const limit = elements ? COUNTED_ELEMENT_CHANGES : COUNTED_CHANGES;
        limits.set(target, Math.max(limit, limits.get(target) ?? 0));
      }
      for (const [target, limit] of limits) {
        const times = (started.seen.get(target) ?? 0) + 1;
        started.seen.set(target, times);
        if (times <= limit) started.changes += 1;
      }
    });
    observer.observe(document, {
      subtree: true,
      childList: true,
      characterData: true,
      attributes: true,
    });
    scope.agiPageChanges = watch = started;
  }
  if (watch.input !== input) {
    watch.input = input;
    watch.seen = new WeakMap();
  }
  watch.askedAt = performance.now();
  return `${document.readyState}|${performance.timeOrigin}|${watch.changes}`;
}
