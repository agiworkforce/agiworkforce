import { t } from '../../i18n';

/**
 * What kind of file a download is, read from every name the file can have: the address it was asked
 * for, the address the redirects ended on (a query parameter or a response-content-disposition can name
 * the file), the name Chrome saved it under (taken from Content-Disposition) and its media type. A file
 * that can run code once opened is the only kind that asks even when the person asked for the download.
 */
const DANGEROUS_DOWNLOAD_EXTENSIONS: ReadonlySet<string> = new Set([
  'exe',
  'msi',
  'dmg',
  'pkg',
  'app',
  'bat',
  'cmd',
  'com',
  'scr',
  'sh',
  'ps1',
  'vbs',
  'vbe',
  'js',
  'jse',
  'wsf',
  'jar',
  'apk',
  'lnk',
  'iso',
  'dll',
  'reg',
  'hta',
  'command',
  'deb',
  'rpm',
  'docm',
  'xlsm',
  'pptm',
  'crx',
  'xpi',
  // Scripts, installers, shortcuts, help and macro files that run code once opened (named by the review of
  // 2026-12-10; not checked against Chrome's own file-type list).
  'py',
  'pyw',
  'pyz',
  'msix',
  'msixbundle',
  'appx',
  'appxbundle',
  'msp',
  'mst',
  'cpl',
  'pif',
  'scf',
  'url',
  'inf',
  'chm',
  'jnlp',
  'xll',
  'dotm',
  'xltm',
  'xlam',
  'ppam',
  'potm',
  'ppsm',
  'sldm',
  'gadget',
  'ws',
  'wsc',
  'wsh',
  'vb',
  'ade',
  'adp',
  'mde',
  'img',
  'vhd',
  'vhdx',
  'appimage',
  'desktop',
  'mpkg',
  'scpt',
  'scptd',
  'applescript',
  'csh',
  'ksh',
  'bash',
  'zsh',
  'psc1',
  'psd1',
  'psm1',
  'ps1xml',
  'msc',
]);

const DANGEROUS_MEDIA_TYPES =
  /^(?:text\/x-(?:shellscript|python|perl|ruby|php)|application\/(?:x-executable|x-mach-binary|x-elf|javascript|x-javascript|x-httpd-php|x-python-code|x-ms-shortcut|x-msdownload|x-msdos-program|x-dosexec|vnd\.microsoft\.portable-executable|x-sh|x-csh|x-bat|java-archive|x-java-archive|x-java-jnlp-file|vnd\.android\.package-archive|x-apple-diskimage|x-ms-installer|x-msi|x-chrome-extension|x-xpinstall|x-powershell|vnd\.ms-htmlhelp|vnd\.ms-word\.document\.macroenabled\.12|vnd\.ms-excel\.sheet\.macroenabled\.12|vnd\.ms-powerpoint\.presentation\.macroenabled\.12))$/i;

/** Whether one file name (or the last segment of a path) ends in a type that can run code. */
export function isDangerousFileName(name: string): boolean {
  // A trailing dot or space is dropped by the file system ("setup.exe." is "setup.exe").
  const base =
    name
      .split(/[/\\]/u)
      .pop()
      ?.replace(/[.\s]+$/u, '') ?? '';
  const dot = base.lastIndexOf('.');
  return dot >= 0 && DANGEROUS_DOWNLOAD_EXTENSIONS.has(base.slice(dot + 1).toLowerCase());
}

function decoded(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

// `filename=setup.exe`, `filename*=UTF-8''setup.exe`, wherever it sits (a response-content-disposition
// parameter, a fragment).
function dispositionNames(text: string): string[] {
  return [...text.matchAll(/filename\*?=(?:[\w-]+'[\w-]*')?"?([^";&]+)/giu)].map((match) =>
    decoded(match[1] ?? ''),
  );
}

/** The file names an address gives: the end of its path first, then its query values and dispositions. */
export function fileNamesInAddress(address: string): string[] {
  try {
    const { pathname, searchParams } = new URL(address);
    return [
      decoded(pathname.split('/').pop() ?? ''),
      ...[...searchParams.values()].flatMap((value) => [value, ...dispositionNames(value)]),
    ];
  } catch {
    return [];
  }
}

/**
 * Whether a download address names a file that can run code, by its path, by any query or fragment
 * value that is a file name (`?file=tool.exe`) and by a content-disposition it carries. An address that
 * cannot be read is treated as dangerous.
 */
export function isDangerousDownloadUrl(url: unknown): boolean {
  if (typeof url !== 'string') return true;
  try {
    const parsed = new URL(url);
    if (isDangerousFileName(decoded(parsed.pathname))) return true;
    const values = [...parsed.searchParams.values()];
    const fragment = parsed.hash.replace(/^#/u, '');
    if (fragment) values.push(fragment, ...new URLSearchParams(fragment).values());
    // A query value that is a host name or an email address ("example.com") is not a file name.
    return values.some(
      (value) =>
        (!/\.com\.?$/iu.test(value) && isDangerousFileName(value)) ||
        dispositionNames(value).some((name) => isDangerousFileName(name)),
    );
  } catch {
    return true;
  }
}

/** Whether a finished or running download item is a file that can run code, by any name it has. */
export function isDangerousDownloadItem(item: {
  readonly filename?: string;
  readonly url?: string;
  readonly finalUrl?: string;
  readonly mime?: string;
}): boolean {
  return (
    (item.filename ? isDangerousFileName(item.filename) : false) ||
    (item.mime ? DANGEROUS_MEDIA_TYPES.test(item.mime.trim()) : false) ||
    [item.url, item.finalUrl].some(
      (address) => typeof address === 'string' && address !== '' && isDangerousDownloadUrl(address),
    )
  );
}

function notify(words: () => { title: string; message: string }): void {
  if (typeof chrome === 'undefined' || !chrome.notifications?.create) return;
  const { title, message } = words();
  chrome.notifications.create(
    {
      type: 'basic',
      iconUrl: chrome.runtime.getURL('icons/icon128.png'),
      title,
      message,
    },
    () => void chrome.runtime.lastError,
  );
}

/**
 * Tells the person that a download the task started turned out to be a program or a script. When it
 * could be paused it was, and nothing is deleted; when it had already finished it is left where it
 * is, unopened, and the notice says so instead of claiming a pause that did not happen.
 */
export function notifyDownloadHeld(name: string, paused = true): void {
  notify(() =>
    paused
      ? { title: t('dlHeldTitle'), message: t('dlHeldBody', [name]) }
      : { title: t('dlFoundTitle'), message: t('dlFoundBody', [name]) },
  );
}

/** Tells the person that a download was stopped because the site it came from is blocked. */
export function notifyDownloadStopped(url: string): void {
  notify(() => {
    let host = url;
    try {
      host = new URL(url).hostname;
    } catch {
      // The address is shown as it is.
    }
    return { title: t('dlStoppedTitle'), message: t('dlStoppedBody', [host]) };
  });
}

export type DownloadOutcome =
  'declined' | 'unanswered' | 'dropped' | 'not-again' | 'late' | 'found' | 'kept';

/**
 * Tells the person what became of a download a page started that was paused to be asked about:
 * `declined` (they said no, so it was cancelled), `unanswered` (nobody answered, so a large file stays
 * paused), `dropped` (nobody answered, and it was cancelled because Chrome would have finished it),
 * `not-again` (they said yes after that, and it could not be fetched a second time),
 * `late` (it finished before it could be paused, so it could not be asked about; it was not opened) and
 * `found` (a finished download turned out to be a program or a script; it was not opened) and `kept` (a
 * download from a blocked site had already finished: it is left where it is, never deleted, and not opened).
 */
export function notifyDownloadOutcome(outcome: DownloadOutcome, name: string, host: string): void {
  notify(() => {
    return outcome === 'found'
      ? { title: t('dlFoundTitle'), message: t('dlFoundBody', [name]) }
      : outcome === 'kept'
        ? { title: t('dlKeptTitle'), message: t('dlKeptBody', [host]) }
        : outcome === 'declined'
          ? { title: t('dlDeclinedTitle'), message: t('dlDeclinedBody', [name, host]) }
          : outcome === 'unanswered'
            ? { title: t('dlUnansweredTitle'), message: t('dlUnansweredBody', [name, host]) }
            : outcome === 'dropped'
              ? { title: t('dlDeclinedTitle'), message: t('dlDroppedBody', [name, host]) }
              : outcome === 'not-again'
                ? { title: t('dlNotAgainTitle'), message: t('dlNotAgainBody', [name, host]) }
                : { title: t('dlLateTitle'), message: t('dlLateBody', [name, host]) };
  });
}

export type DownloadAnswer = 'allow' | 'decline' | 'unanswered';

/** What became of the file a card asked about: `asked-again` is another file, with a card of its own. */
export type DownloadCardOutcome = DownloadOutcome | 'saved' | 'failed' | 'blocked' | 'asked-again';

/** The person's answer; `tell` hears what became of the file, also long after the answer. */
export type DownloadReply =
  | DownloadAnswer
  | { readonly answer: DownloadAnswer; readonly tell: (outcome: DownloadCardOutcome) => void };

export interface DownloadQuestion {
  readonly name: string;
  readonly host: string;
  /** The file is a program or a script: it is asked about even when the person asked for a download. */
  readonly code: boolean;
}
