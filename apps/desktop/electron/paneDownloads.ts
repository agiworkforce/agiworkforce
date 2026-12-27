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
  /** The page that had the pane load an address, or null when none did since the last page. */
  askedBy: string | null;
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

/** What Electron calls the origin of a sandboxed frame, which hides whose it is. */
const OPAQUE_ORIGIN = 'null';

/**
 * The page chose the name, so it goes last and on a line of its own, where nothing
 * it says can pass for what this app says before it.
 */
function withFileName(words: string, item: DownloadItem): string {
  return `${words}\nFile name: ${shownValue(item.getFilename(), NAME_SHOWN)}`;
}

function pageWords(url: string): string {
  const host = hostOf(url);
  return host === null ? 'the page' : `the page at ${shownHost(host)}`;
}

/**
 * Who asks for a download, never in the name of the page around a frame that hides
 * whose it is. Electron names nobody when the pane loaded the address itself, which
 * it does for a frame of the page as well as for the person.
 */
function asker(
  item: DownloadItem,
  page: Pick<DownloadingPage, 'url' | 'requested' | 'askedBy'>,
): { site: string | null; words: string } {
  const initiator = item.getInitiatorOrigin();
  if (initiator === OPAQUE_ORIGIN) {
    const words = `Something in ${pageWords(page.url)} that does not say whose it is`;
    return { site: null, words };
  }
  const named = hostOf(initiator) ?? (page.requested ? hostOf(page.url) : null);
  if (named === null && page.askedBy !== null) {
    return { site: null, words: `Something in ${pageWords(page.askedBy)}` };
  }
  const site = named ?? hostOf(item.getURL());
  return { site, words: site === null ? 'A page' : shownHost(site) };
}

/** Who asks for a download, and where the file is from when that is elsewhere. */
function downloadQuestion(
  item: DownloadItem,
  page: Pick<DownloadingPage, 'url' | 'requested' | 'askedBy'>,
): string {
  const { site, words } = asker(item, page);
  const asks = `${words} wants to save a file on this computer.`;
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
          ? withFileName(
              'Nothing was saved: the file comes from a site that is blocked in the browser pane.',
              item,
            )
          : 'The page asked to save another file while a question about one was open. Nothing more was saved.',
      );
    }
    return;
  }

  state.asking = item;
  state.refusalShown = false;
  const question = downloadQuestion(item, page);
  item.setSaveDialogOptions({
    title: question,
    message: withFileName(question, item),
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
      notify('Download failed', withFileName('It was cut off, so nothing was saved.', item));
      return;
    }
    if (outcome === 'cancelled') {
      state.declinedAt = Date.now();
      return;
    }
    state.declinedAt = null;
    notify('Download saved', withFileName('It was saved where you chose.', item));
  });
}
