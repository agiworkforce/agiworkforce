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

function shownName(item: DownloadItem): string {
  return shownValue(item.getFilename(), NAME_SHOWN);
}

/** The site a download is asked for in the name of, and where the file is when that is elsewhere. */
export function downloadQuestion(item: DownloadItem, page: Pick<DownloadingPage, 'url'>): string {
  const site = hostOf(item.getInitiatorOrigin()) ?? hostOf(page.url) ?? hostOf(item.getURL());
  const source = hostOf(item.getURL());
  const asks = `${site === null ? 'A page' : shownHost(site)} wants to save “${shownName(item)}” on this computer.`;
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
