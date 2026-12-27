export const BROWSER_ACTIVITY_IDLE_MS = 60_000;
/** How long an untouched page keeps following work that waits on an answer given elsewhere. */
export const BROWSER_WATCH_GRACE_MS = 10 * 60_000;

const ACTIVITY_EVENTS = ['pointerdown', 'keydown', 'input', 'wheel', 'touchstart'] as const;

export interface BrowserActivityTracker {
  isActive(): boolean;
  isWatched(): boolean;
  subscribe(listener: () => void): () => void;
}

export function createBrowserActivityTracker(options: {
  document: Document;
  window: Window;
  idleMs?: number;
}): BrowserActivityTracker {
  const { document: page, window: view, idleMs = BROWSER_ACTIVITY_IDLE_MS } = options;
  const listeners = new Set<() => void>();
  let active = page.visibilityState === 'visible';
  let idleAt = Date.now() + idleMs;
  let timer: ReturnType<typeof setTimeout> | null = null;

  function isActive(): boolean {
    return active && page.visibilityState === 'visible' && Date.now() < idleAt;
  }

  function isWatched(): boolean {
    return (
      page.visibilityState === 'visible' && Date.now() < idleAt - idleMs + BROWSER_WATCH_GRACE_MS
    );
  }

  function publish(next: boolean): void {
    if (active === next) return;
    active = next;
    for (const listener of listeners) listener();
  }

  function pause(): void {
    if (timer !== null) clearTimeout(timer);
    timer = null;
    publish(false);
  }

  function engage(): void {
    if (page.visibilityState !== 'visible') return pause();
    if (!isActive()) active = false;
    idleAt = Date.now() + idleMs;
    if (timer !== null) clearTimeout(timer);
    timer = setTimeout(pause, idleMs);
    publish(true);
  }

  function start(): void {
    for (const event of ACTIVITY_EVENTS) page.addEventListener(event, engage, { passive: true });
    page.addEventListener('visibilitychange', engage);
    view.addEventListener('focus', engage);
    view.addEventListener('blur', pause);
    engage();
  }

  function stop(): void {
    if (timer !== null) clearTimeout(timer);
    timer = null;
    for (const event of ACTIVITY_EVENTS) page.removeEventListener(event, engage);
    page.removeEventListener('visibilitychange', engage);
    view.removeEventListener('focus', engage);
    view.removeEventListener('blur', pause);
  }

  return {
    isActive,
    isWatched,
    subscribe(listener) {
      listeners.add(listener);
      if (listeners.size === 1) start();
      return () => {
        listeners.delete(listener);
        if (listeners.size === 0) stop();
      };
    },
  };
}

let shared: { page: Document; tracker: BrowserActivityTracker } | null = null;

function browserActivity(): BrowserActivityTracker | null {
  if (typeof document === 'undefined' || typeof window === 'undefined') return null;
  if (shared?.page !== document) {
    shared = { page: document, tracker: createBrowserActivityTracker({ document, window }) };
  }
  return shared.tracker;
}

export function isBrowserUserActive(): boolean {
  return browserActivity()?.isActive() ?? false;
}

export function subscribeBrowserActivity(listener: () => void): () => void {
  return browserActivity()?.subscribe(listener) ?? (() => undefined);
}

export function isBrowserUserWatching(): boolean {
  return browserActivity()?.isWatched() ?? false;
}

export interface WatchedPollOptions {
  intervalMs: number;
  /** The work moves on by itself, so a visible page follows it with nobody at the keyboard. */
  selfAdvancing?: boolean;
}

/**
 * Reads on an interval while the page is visible, and at once when someone
 * comes back to a page that had stopped. Work that waits on a person can wait
 * for days, and a page left open on it must not read all that time.
 */
export function pollWhileWatched(
  read: () => unknown,
  { intervalMs, selfAdvancing = false }: WatchedPollOptions,
): () => void {
  let reading = false;
  let stopped = false;
  let readAt = Date.now();
  const poll = (): void => {
    if (stopped || reading || document.visibilityState !== 'visible') return;
    if (!selfAdvancing && !isBrowserUserWatching()) return;
    reading = true;
    readAt = Date.now();
    void Promise.resolve()
      .then(read)
      .catch(() => undefined)
      .finally(() => {
        reading = false;
      });
  };
  const stopActivity = subscribeBrowserActivity(() => {
    if (isBrowserUserActive() && Date.now() - readAt >= intervalMs) poll();
  });
  const timer = setInterval(poll, intervalMs);
  return () => {
    stopped = true;
    clearInterval(timer);
    stopActivity();
  };
}
