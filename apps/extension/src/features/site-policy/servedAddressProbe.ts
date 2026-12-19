import { isLocalIpAddress } from '../computer-use/hostClass';
import { originOfHttpUrl, type ServedAddressLedger } from './servedAddresses';

/**
 * Where a task's page is served from, decided before the task acts there. `local`: a private,
 * loopback or link-local address, so the page needs its own approval. `public`: any other address,
 * covered by the one approval to work on websites. `unverifiable`: the address could not be learned,
 * so the person is asked (a reload of the page lets the browser report it).
 */
export type TaskSiteAddress = 'local' | 'public' | 'unverifiable';

const PROBE_TIMEOUT_MS = 3_000;
/** How long the address report may trail the response itself; Chrome dispatches it separately. */
const PROBE_REPORT_GRACE_MS = 500;

/**
 * The address Chrome reported for the check, `null` when the check failed or reported none, and
 * `undefined` when no check was sent because the tab no longer shows that origin.
 */
export type OriginProbe = (origin: string, tabId: number) => Promise<string | null | undefined>;

/**
 * Runs in the tab's isolated world: one cookieless HEAD to the page's own origin root. A tab that
 * moved to another origin since the check was asked for sends nothing: from there the request would
 * be cross-origin, and its Origin header would tell the target which page the person is now on.
 */
async function headOwnOrigin(
  target: string,
  timeoutMs: number,
): Promise<'sent' | 'failed' | 'moved'> {
  if (location.origin !== new URL(target).origin) return 'moved';
  try {
    await fetch(target, {
      method: 'HEAD',
      credentials: 'omit',
      cache: 'no-store',
      redirect: 'manual',
      referrerPolicy: 'no-referrer',
      signal: AbortSignal.timeout(timeoutMs),
    });
    return 'sent';
  } catch {
    return 'failed';
  }
}

/**
 * Learns the address an origin is served from with one cookieless HEAD request to the origin's root,
 * the only request this makes. It is sent from the tab that already has the origin open (the
 * extension's own pages may only reach AGI's servers), and it is used only when Chrome reported no
 * address for that tab's page: a tab opened before the extension started listening, or a document
 * from the cache or the site's own service worker. Nothing from the response is read but the
 * address Chrome reports for it. It is sent only from a top document on that same origin.
 */
export function probeOriginAddress(
  origin: string,
  tabId: number,
  timeoutMs = PROBE_TIMEOUT_MS,
): Promise<string | null | undefined> {
  const target = `${origin}/`;
  return new Promise((resolve) => {
    let settled = false;
    let grace: ReturnType<typeof setTimeout> | undefined;
    const filter: chrome.webRequest.RequestFilter = {
      urls: ['http://*/*', 'https://*/*'],
      tabId,
      types: ['xmlhttprequest', 'other'],
    };
    const finish = (ip: string | null | undefined): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (grace) clearTimeout(grace);
      chrome.webRequest.onResponseStarted.removeListener(note);
      chrome.webRequest.onBeforeRedirect.removeListener(note);
      resolve(ip);
    };
    const note = (details: { url: string; ip?: string }): void => {
      if (details.url !== target) return;
      if (typeof details.ip === 'string' && details.ip.length > 0) finish(details.ip);
    };
    const timer = setTimeout(() => finish(null), timeoutMs);
    chrome.webRequest.onResponseStarted.addListener(note, filter);
    chrome.webRequest.onBeforeRedirect.addListener(note, filter);
    const afterRequest = (results: Array<{ result?: unknown }>): void => {
      if (results[0]?.result === 'moved') {
        finish(undefined);
        return;
      }
      if (!settled) grace = setTimeout(() => finish(null), PROBE_REPORT_GRACE_MS);
    };
    chrome.scripting
      .executeScript({
        target: { tabId, frameIds: [0] },
        world: 'ISOLATED',
        func: headOwnOrigin,
        args: [target, timeoutMs],
      })
      .then(afterRequest, () => finish(null));
  });
}

/**
 * The address decision for a task's page: what Chrome reported for the tab's document, else the
 * worker's check of the origin, made at most once per origin per browser session.
 */
export async function resolveTaskSiteAddress(
  ledger: ServedAddressLedger,
  tabId: number,
  url: string,
  probe: OriginProbe = probeOriginAddress,
): Promise<TaskSiteAddress> {
  const seen = await ledger.pageAddress(tabId, url);
  if (seen === 'local' || seen === 'public') return seen;
  const origin = originOfHttpUrl(url);
  if (!origin) return 'unverifiable';
  const earlier = await ledger.probeOf(origin);
  if (earlier)
    return earlier.ip ? (isLocalIpAddress(earlier.ip) ? 'local' : 'public') : 'unverifiable';
  const ip = await probe(origin, tabId).catch(() => null);
  // A check that was never sent says nothing about the origin, so nothing is kept for the session.
  if (ip === undefined) return 'unverifiable';
  await ledger.recordProbe(origin, ip);
  if (!ip) return 'unverifiable';
  return isLocalIpAddress(ip) ? 'local' : 'public';
}
