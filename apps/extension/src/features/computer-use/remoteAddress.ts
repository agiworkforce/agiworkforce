import { isLocalIpAddress } from './hostClass';

/**
 * Where a page was actually fetched from. A public name can resolve to a private address
 * (`192.168.1.1.nip.io`, `localtest.me`, a NAT64 literal), and the name alone says nothing about
 * that. The debugger's network events carry the connection's remote address for each document, and
 * a document served from a private, loopback or link-local address is a local page whatever it is
 * called.
 *
 * Records are kept per frame, and a page is judged only by its main frame's record: an iframe's
 * document, which any page can embed, never speaks for the page that holds it.
 */
interface SeenDocument {
  readonly url: string;
  readonly address: string;
}

const MAX_FRAMES_PER_TAB = 24;
const documentsByTab = new Map<number, Map<string, SeenDocument>>();
const mainFrameByTab = new Map<number, string>();

function withoutFragment(url: string): string {
  const index = url.indexOf('#');
  return index < 0 ? url : url.slice(0, index);
}

/** The id of the tab's main frame, as the browser last reported it. It is stable for the tab. */
export function noteMainFrame(tabId: number, frameId: string): void {
  if (frameId) mainFrameByTab.set(tabId, frameId);
}

/** The id of the tab's main frame, if it has been seen. */
export function mainFrameOf(tabId: number): string | undefined {
  return mainFrameByTab.get(tabId);
}

/** Feed every debugger event of a tab here; only a document response with a frame is kept. */
export function recordNetworkEvent(
  tabId: number,
  method: string,
  params: Record<string, unknown>,
): void {
  if (method !== 'Network.responseReceived' || params['type'] !== 'Document') return;
  const frameId = params['frameId'];
  const response = params['response'] as { url?: unknown; remoteIPAddress?: unknown } | undefined;
  if (
    typeof frameId !== 'string' ||
    !frameId ||
    !response ||
    typeof response.url !== 'string' ||
    typeof response.remoteIPAddress !== 'string' ||
    !response.remoteIPAddress
  )
    return;
  let frames = documentsByTab.get(tabId);
  if (!frames) {
    frames = new Map();
    documentsByTab.set(tabId, frames);
  }
  frames.delete(frameId);
  frames.set(frameId, { url: withoutFragment(response.url), address: response.remoteIPAddress });
  while (frames.size > MAX_FRAMES_PER_TAB) frames.delete(frames.keys().next().value as string);
}

/**
 * What is known about where the main document at `url` came from.
 * `local`: a private, loopback or link-local address. `public`: any other address.
 * `unseen`: the main frame is known but no response for this address was recorded.
 * `unobservable`: no main frame was ever observed, so there was no way to see.
 */
export type ServedAddress = 'local' | 'public' | 'unseen' | 'unobservable';

export function servedAddressFor(tabId: number, url: string, mainFrameId?: string): ServedAddress {
  const frame = mainFrameId ?? mainFrameByTab.get(tabId);
  if (!frame) return 'unobservable';
  const seen = documentsByTab.get(tabId)?.get(frame);
  if (!seen || seen.url !== withoutFragment(url)) return 'unseen';
  return isLocalIpAddress(seen.address) ? 'local' : 'public';
}

export function forgetRemoteAddress(tabId: number): void {
  documentsByTab.delete(tabId);
  mainFrameByTab.delete(tabId);
}
