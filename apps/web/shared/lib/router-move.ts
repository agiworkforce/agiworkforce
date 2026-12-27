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

/** The router tells when it sets out, through `onRouterTransitionStart`. */
export function noteRouterMove(href: string): void {
  const from = addressNow();
  const { pathname, search } = new URL(href, window.location.href);
  move = pathname + search === from ? null : { from, startedAt: Date.now() };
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
