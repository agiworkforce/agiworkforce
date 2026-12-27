/**
 * Whether the page's router is on its way to another address.
 *
 * It shows a new page only once its data has arrived, and until then
 * `history.replaceState` ends the move: the router takes the address it is
 * given for the place to stay at, and the click that asked for the other page
 * is lost. Code that only adds something to the address waits for the move.
 */

/** A move that has not ended by then was given up, so nothing waits for it any longer. */
const MOVE_LIMIT_MS = 30_000;
const LOOK_AGAIN_MS = 100;

let move: { from: string; startedAt: number } | null = null;

const addressNow = () => window.location.pathname + window.location.search;

const moveListeners = new Set<(to: URL) => void>();

/** Called with each address the router is sent to, also the one the page is already at. */
export function onRouterMove(listener: (to: URL) => void): () => void {
  moveListeners.add(listener);
  return () => void moveListeners.delete(listener);
}

/** The router tells when it sets out, through `onRouterTransitionStart`. */
export function noteRouterMove(href: string): void {
  const from = addressNow();
  const to = new URL(href, window.location.href);
  move = to.pathname + to.search === from ? null : { from, startedAt: Date.now() };
  for (const listener of moveListeners) listener(to);
}

/** A new history entry of the page's own ends the move, whether it was still under way or done. */
export function endRouterMove(): void {
  move = null;
}

export function routerIsMoving(): boolean {
  if (move && (addressNow() !== move.from || Date.now() - move.startedAt >= MOVE_LIMIT_MS)) {
    move = null;
  }
  return move !== null;
}

/** Runs `then` once no move is under way, at once when there is none. Returns how to call it off. */
export function afterRouterMove(then: () => void): () => void {
  if (!routerIsMoving()) {
    then();
    return () => undefined;
  }
  const look = setInterval(() => {
    if (routerIsMoving()) return;
    clearInterval(look);
    then();
  }, LOOK_AGAIN_MS);
  return () => clearInterval(look);
}
