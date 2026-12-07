import { evaluateSiteAccess } from '../site-policy/store';

export const CLICK_DOWNLOAD_WATCH_MS = 10_000;

type Listener<Args extends unknown[]> = (...args: Args) => void;

interface DownloadEvent<Args extends unknown[]> {
  addListener(listener: Listener<Args>): void;
  removeListener(listener: Listener<Args>): void;
}

export interface ClickDownloadApi {
  onCreated: DownloadEvent<[chrome.downloads.DownloadItem]>;
  onChanged: DownloadEvent<[chrome.downloads.DownloadDelta]>;
  search(query: { id: number }): Promise<chrome.downloads.DownloadItem[]>;
  cancel(id: number): Promise<void>;
  removeFile(id: number): Promise<void>;
  erase(query: { id: number }): Promise<number[]>;
}

export interface ClickDownloadWatchOptions {
  /** Pages the task's tab is or was on; only a download one of them referred is judged. */
  ownerPageUrls: () => Promise<ReadonlyArray<string | null | undefined>>;
  /** Whether the site policy lets the assistant download from this address. */
  allowed?: (url: string) => Promise<boolean>;
  downloads?: ClickDownloadApi;
  windowMs?: number;
}

async function policyAllowsDownload(url: string): Promise<boolean> {
  return (await evaluateSiteAccess(url, 'download')).allowed;
}

function originOf(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    const { origin } = new URL(url);
    return origin === 'null' ? null : origin;
  } catch {
    return null;
  }
}

// A blob address is judged by the site that made it; any other scheme a policy
// cannot read is judged through the page that referred it.
function judgedAddress(url: string | undefined): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') return parsed.href;
    return parsed.protocol === 'blob:' && parsed.origin !== 'null' ? parsed.origin : null;
  } catch {
    return null;
  }
}

/**
 * A click can start a download no one named: a link whose response carries a
 * file, a button that posts a form. For a short while after such an action, a
 * download the task's page referred is held to the same download rule that
 * download_file obeys, by every address it touches, and one the rule refuses
 * is cancelled and its file removed. Chrome does not say which tab began a
 * download, so ownership is the page that referred it; a download from another
 * origin, such as one the user started in another tab, is never touched.
 */
export function watchClickDownloads(options: ClickDownloadWatchOptions): () => void {
  const api =
    options.downloads ??
    (typeof chrome === 'undefined' ? undefined : (chrome.downloads as unknown as ClickDownloadApi));
  if (!api?.onCreated) return () => undefined;
  const allowed = options.allowed ?? policyAllowsDownload;
  const open = new Map<number, Listener<[chrome.downloads.DownloadDelta]>>();
  let watching = true;

  const settle = (id: number): void => {
    const listener = open.get(id);
    if (listener) api.onChanged.removeListener(listener);
    open.delete(id);
  };

  const refuse = async (id: number): Promise<void> => {
    settle(id);
    await api.cancel(id).catch(() => undefined);
    await api.removeFile(id).catch(() => undefined);
    await api.erase({ id }).catch(() => undefined);
  };

  const judge = async (id: number, addresses: ReadonlyArray<string | undefined>): Promise<void> => {
    for (const address of addresses) {
      const judged = judgedAddress(address);
      if (!judged) continue;
      const permitted = await allowed(judged).catch(() => false);
      if (!permitted) {
        await refuse(id);
        return;
      }
    }
  };

  const onCreated = (item: chrome.downloads.DownloadItem): void => {
    const referrer = originOf(item.referrer);
    if (referrer === null) return;
    void options
      .ownerPageUrls()
      .then(async (urls) => {
        if (!urls.some((url) => originOf(url) === referrer)) return;
        const onChanged: Listener<[chrome.downloads.DownloadDelta]> = (delta) => {
          if (delta.id !== item.id) return;
          if (delta.finalUrl?.current) void judge(item.id, [delta.finalUrl.current]);
          if (delta.state?.current !== undefined && delta.state.current !== 'in_progress')
            settle(item.id);
        };
        open.set(item.id, onChanged);
        api.onChanged.addListener(onChanged);
        await judge(item.id, [item.referrer, item.url, item.finalUrl]);
        const [current] = await api.search({ id: item.id });
        if (current?.state !== undefined && current.state !== 'in_progress') settle(item.id);
        else if (current?.finalUrl) await judge(item.id, [current.finalUrl]);
      })
      .catch(() => undefined);
  };

  const stop = (): void => {
    if (!watching) return;
    watching = false;
    clearTimeout(timer);
    api.onCreated.removeListener(onCreated);
  };
  api.onCreated.addListener(onCreated);
  const timer = setTimeout(stop, options.windowMs ?? CLICK_DOWNLOAD_WATCH_MS);
  return stop;
}
