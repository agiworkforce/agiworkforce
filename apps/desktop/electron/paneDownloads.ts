import type { DownloadItem, Event } from 'electron';
import { shownValue } from './runtime/dialogText';
import { DECLINED_QUIET_MS } from './runtime/nativeQuestions';
import { createNativeNotification } from './runtime/nativeSurface';

const NAME_SHOWN = { head: 60, tail: 24 };
const HOST_SHOWN = { head: 24, tail: 60 };

/** What the shell knows about the page a download started from. */
export interface DownloadingPage {
  /** The address the pane shows, which the person can read above it. */
  url: string;
  /** Whether the pane is on screen, showing a page the person let in. */
  onScreen: boolean;
  /** Whether the person chose Save Image As, which is never the page asking by itself. */
  requested: boolean;
  mayLoad: (url: string) => boolean;
}

interface PageDownloads {
  asking: DownloadItem | null;
  declinedAt: number | null;
  refusalShown: boolean;
}

const downloads = new WeakMap<object, PageDownloads>();

function hostOf(url: string): string | null {
  try {
    const host = new URL(url).host;
    return host === '' ? null : host;
  } catch {
    return null;
  }
}

function shownHost(host: string): string {
  return shownValue(host, HOST_SHOWN);
}

const DOUBLE_QUOTES = /["“”„‟«»″‶〝〞〟＂]/gu;
/** What Electron calls the origin of a sandboxed frame, which hides whose it is. */
const OPAQUE_ORIGIN = 'null';

/** The name goes between quotation marks, so one of its own would end it early. */
function shownName(item: DownloadItem): string {
  return shownValue(item.getFilename().replace(DOUBLE_QUOTES, "'"), NAME_SHOWN);
}

/** Who asks for a download, never in the name of the page around a frame that hides whose it is. */
function asker(item: DownloadItem, pageUrl: string): { site: string | null; words: string } {
  const pageHost = hostOf(pageUrl);
  if (item.getInitiatorOrigin() === OPAQUE_ORIGIN) {
    const page = pageHost === null ? 'the page' : `the page at ${shownHost(pageHost)}`;
    return { site: null, words: `Something in ${page} that does not say whose it is` };
  }
  const site = hostOf(item.getInitiatorOrigin()) ?? pageHost ?? hostOf(item.getURL());
  return { site, words: site === null ? 'A page' : shownHost(site) };
}

/** Who asks for a download, and where the file is from when that is elsewhere. */
export function downloadQuestion(item: DownloadItem, page: Pick<DownloadingPage, 'url'>): string {
  const { site, words } = asker(item, page.url);
  const asks = `${words} wants to save “${shownName(item)}” on this computer.`;
  if (/^(?:data|blob):/i.test(item.getURL())) {
    return `${asks} The file was made in the page, not loaded from a site.`;
  }
  const source = hostOf(item.getURL());
  return source !== null && source !== site
    ? `${asks} The file comes from ${shownHost(source)}.`
    : asks;
}

function notify(title: string, body: string): void {
  createNativeNotification({ title, body }).show();
}

/**
 * Nothing is written where a person would find it before they chose the place
 * in the system's save panel, which names the site and the file. The decision
 * is made while the event runs: once the handler returns, Electron starts its
 * own default.
 */
export function askToSaveDownload(
  owner: object,
  event: Event,
  item: DownloadItem,
  page: DownloadingPage,
): void {
  const known = downloads.get(owner);
  const state: PageDownloads = known ?? { asking: null, declinedAt: null, refusalShown: false };
  if (!known) downloads.set(owner, state);

  const fileUrl = item.getURL();
  const fromBlockedSite = /^https?:/i.test(fileUrl) && !page.mayLoad(fileUrl);
  const quiet =
    !page.requested &&
    !item.hasUserGesture() &&
    state.declinedAt !== null &&
    Date.now() - state.declinedAt < DECLINED_QUIET_MS;
  if (!page.onScreen || fromBlockedSite || state.asking !== null || quiet) {
    event.preventDefault();
    if (page.onScreen && !quiet && !state.refusalShown) {
      state.refusalShown = true;
      notify(
        'Download refused',
        fromBlockedSite
          ? `“${shownName(item)}” comes from a site that is blocked in the browser pane. Nothing was saved.`
          : 'The page asked to save another file while a question about one was open. Nothing more was saved.',
      );
    }
    return;
  }

  state.asking = item;
  state.refusalShown = false;
  const name = shownName(item);
  const message = downloadQuestion(item, page);
  item.setSaveDialogOptions({
    title: message,
    message,
    properties: ['createDirectory', 'showOverwriteConfirmation'],
  });

  const answered = (): void => {
    if (state.asking === item) state.asking = null;
  };
  let failed = false;
  item.on('updated', (_event, progress) => {
    if (item.getSavePath() !== '') answered();
    if (progress !== 'interrupted' || failed) return;
    failed = true;
    item.cancel();
  });
  item.once('done', (_event, outcome) => {
    answered();
    if (failed || outcome === 'interrupted') {
      notify('Download failed', `“${name}” was not saved: the download was cut off.`);
      return;
    }
    if (outcome === 'cancelled') {
      state.declinedAt = Date.now();
      return;
    }
    state.declinedAt = null;
    notify('Download saved', `“${name}” was saved where you chose.`);
  });
}
