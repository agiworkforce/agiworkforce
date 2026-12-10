/**
 * The block list and the approvals are written by read, change, write. Two writers that read the same
 * list lose one change (a block that is overwritten by an approval saved a moment later), and the
 * options page, the side panel and the worker can all write. One lock, shared by every extension
 * page and the worker, serialises them; where Web Locks is not available (a test, an old browser) the
 * writers of this context queue behind one another instead.
 */
const LOCK_NAME = 'agi-site-blocklist-writes';

let tail: Promise<unknown> = Promise.resolve();

export async function withBlocklistLock<T>(work: () => Promise<T>): Promise<T> {
  const locks = typeof navigator === 'undefined' ? undefined : navigator.locks;
  if (locks?.request) return (await locks.request(LOCK_NAME, work)) as T;
  const run = tail.then(work, work);
  tail = run.catch(() => undefined);
  return run;
}
