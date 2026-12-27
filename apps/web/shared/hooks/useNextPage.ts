import { useEffect } from 'react';

/** How long a page whose session is over waits to be moved before it loads the next one itself. */
const MOVE_LIMIT_MS = 20 * 1000;

/** For a page whose session is over: goes to `nextPage` when nothing else does. Null while it is not. */
export function useNextPage(nextPage: string | null): void {
  useEffect(() => {
    if (nextPage === null) return;
    const leave = () => window.location.replace(nextPage);
    // The browser can bring this page back as it was left.
    const leaveAgain = (event: PageTransitionEvent) => {
      if (event.persisted) leave();
    };
    const timer = setTimeout(leave, MOVE_LIMIT_MS);
    window.addEventListener('pageshow', leaveAgain);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('pageshow', leaveAgain);
    };
  }, [nextPage]);
}
