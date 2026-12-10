import { isUserBlockedSite, readUserSiteBlocklist } from '../site-policy/userBlocklist';

/**
 * A blocked site inside an allowed page. The page itself may be one the person let AGI work on while
 * a frame in it is a site they blocked: its pixels are part of any screenshot of the tab, and a click
 * at a point inside it acts there. The frames that can be seen are listed, and any one on a blocked
 * host stops the capture or the click.
 */
export const VISIBLE_FRAME_SOURCES_EXPRESSION = `JSON.stringify(Array.from(document.querySelectorAll('iframe, frame')).filter((frame) => { const box = frame.getBoundingClientRect(); return box.width > 1 && box.height > 1 && box.bottom > 0 && box.right > 0 && box.top < window.innerHeight && box.left < window.innerWidth; }).map((frame) => frame.src || frame.getAttribute('src') || ''))`;

export function frameSourcesAtPointExpression(x: number, y: number): string {
  return `(() => { const element = document.elementFromPoint(${Number(x)}, ${Number(y)}); const frame = element && element.closest ? element.closest('iframe, frame') : null; return frame ? (frame.src || frame.getAttribute('src') || '') : ''; })()`;
}

export const BLOCKED_FRAME_MESSAGE =
  'A site you blocked is shown inside this page, so AGI does not capture it or act there.';

/** The first source on a blocked host, or null. */
export async function blockedFrameAmong(sources: readonly unknown[]): Promise<string | null> {
  for (const source of sources) {
    if (typeof source !== 'string' || !/^(?:https?:|blob:|filesystem:)/iu.test(source)) continue;
    if (await isUserBlockedSite(source)) return source;
  }
  return null;
}

export function parseFrameSources(value: unknown): string[] {
  if (typeof value !== 'string') return [];
  try {
    const parsed = JSON.parse(value) as unknown;
    return Array.isArray(parsed)
      ? parsed.filter((entry): entry is string => typeof entry === 'string')
      : [];
  } catch {
    return [];
  }
}

interface FrameTreeNode {
  frame?: { id?: unknown; url?: unknown };
  childFrames?: unknown;
}

/**
 * Every frame the browser itself reports for the page, from the live frame tree (`Page.getFrameTree`),
 * as `{ id, url }`. Unlike the `src` attribute this follows a frame that was redirected, one a script
 * navigated and one inside a shadow root, because it is what each frame is on now.
 */
export function frameUrlsFromTree(tree: unknown): Array<{ id: string; url: string }> {
  const found: Array<{ id: string; url: string }> = [];
  const walk = (node: FrameTreeNode | undefined, depth: number): void => {
    if (!node || depth > 12 || found.length > 200) return;
    const { id, url } = node.frame ?? {};
    if (typeof id === 'string' && typeof url === 'string') found.push({ id, url });
    if (Array.isArray(node.childFrames))
      for (const child of node.childFrames) walk(child as FrameTreeNode, depth + 1);
  };
  walk((tree as { frameTree?: FrameTreeNode } | undefined)?.frameTree, 0);
  return found;
}

/**
 * Whether the person has blocked any site at all (a list that cannot be read counts as yes). When no
 * site is blocked there is nothing a frame could be on, so an incomplete frame list costs nothing.
 */
export async function anySiteBlocked(): Promise<boolean> {
  try {
    return (await readUserSiteBlocklist(undefined, { failClosed: true })).length > 0;
  } catch {
    return true;
  }
}

/**
 * The address every frame of a tab is on now, each as its own document reports it
 * (`location.href`), cross-site frames, `<object>` and `<embed>` documents, frames reached by a
 * redirect or a script and frames inside shadow roots (closed ones too) included. `Page.getFrameTree`
 * lists only the frames that live in the page's own process, so a cross-site frame is not there; this
 * is the list that holds it. `complete` is false when a frame could not be asked.
 */
export interface FrameAddresses {
  addresses: string[];
  /** False when a frame could not be asked, or the question timed out. */
  complete: boolean;
  /** The tab is showing a Chrome error page (DNS failure, offline): there is nothing to ask. */
  errorPage?: boolean;
}

export const FRAMES_UNCHECKED_MESSAGE =
  'The frames on this page could not be checked, and you have blocked sites, so AGI does not capture it or act there.';

/** How long a tab's frames are given to answer: a frame that never loads must not hold the step. */
const FRAME_PROBE_TIMEOUT_MS = 1500;

export async function everyFrameAddress(
  tabId: number,
  options: { signal?: AbortSignal; timeoutMs?: number; knownFrames?: number } = {},
): Promise<FrameAddresses> {
  const chromeApi = (
    globalThis as {
      chrome?: { scripting?: typeof chrome.scripting; tabs?: typeof chrome.tabs };
    }
  ).chrome;
  const scripting = chromeApi?.scripting;
  if (!scripting?.executeScript) return { addresses: [], complete: true };
  // A tab that shows Chrome's own error page has no document to run in: that is not a hidden frame.
  const onErrorPage = async (): Promise<boolean> => {
    try {
      const tab = await chromeApi?.tabs?.get?.(tabId);
      return typeof tab?.url === 'string' && /^chrome-error:/iu.test(tab.url);
    } catch {
      return false;
    }
  };
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const results = await Promise.race([
      scripting.executeScript({
        target: { tabId, allFrames: true },
        // Only the address is read, so nothing waits for a frame to finish loading.
        injectImmediately: true,
        func: () => location.href,
      }),
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(new Error('The frames did not answer in time.')),
          options.timeoutMs ?? FRAME_PROBE_TIMEOUT_MS,
        );
        options.signal?.addEventListener('abort', () => reject(new Error('Stopped.')), {
          once: true,
        });
      }),
    ]);
    const answered = (results ?? []).filter((entry) => typeof entry?.result === 'string');
    const addresses = answered.map((entry) => entry.result as string);
    // A frame that is in the tab's own frame tree and did not answer is not known to be clear.
    const complete = options.knownFrames === undefined || answered.length >= options.knownFrames;
    return { addresses, complete };
  } catch (error) {
    const text = error instanceof Error ? error.message : '';
    // Only the top frame's error page leaves nothing to ask: Chrome names the main frame (id 0) for it, and
    // the tab's own address is the other sign. A frame id of a sub-frame is not one.
    if (/frame with id 0 is showing error page/iu.test(text) || (await onErrorPage()))
      return { addresses: [], complete: true, errorPage: true };
    return { addresses: [], complete: false };
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}
