import { MAX_CHAT_ATTACHMENT_BYTES } from '@agiworkforce/cloud-contracts';

/**
 * A PDF open in a tab has no page text for the reader: Chrome shows it in its own viewer. Its bytes
 * are read inside the tab, where the document's own address is same-origin (the extension pages'
 * connect policy does not reach arbitrary sites), and handed to the chat attachment upload, which
 * the server already parses. Nothing here guesses at a PDF's contents or falls back to screenshots.
 */

export type PdfTabRead =
  | { ok: true; file: File }
  | {
      ok: false;
      reason: 'not-pdf' | 'too-large' | 'file-access' | 'unreadable';
      message: string;
    };

/** The name to give a PDF read from this address, or null when the address does not end in .pdf. */
export function pdfTabFileName(url: string | undefined): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    if (!['http:', 'https:', 'file:'].includes(parsed.protocol)) return null;
    const last = decodeURIComponent(parsed.pathname.split('/').pop() ?? '');
    return /\.pdf$/i.test(last) ? last : null;
  } catch {
    return null;
  }
}

function sizeLabel(bytes: number): string {
  return bytes >= 1024 * 1024
    ? `${(bytes / (1024 * 1024)).toFixed(1)} MB`
    : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

type InTabResult =
  | { ok: true; base64: string; contentType: string }
  | { ok: false; reason: 'not-pdf' | 'too-large' | 'unreadable'; size?: number };

/**
 * Runs inside the tab through chrome.scripting, so it may reference nothing outside its own body.
 * Reads the tab's own document, at most `maxBytes`, and checks the PDF signature.
 */
export async function readPdfInTab(maxBytes: number): Promise<InTabResult> {
  // Chrome's viewer reports the document's own type, so a page that is not a PDF is never fetched again.
  if (document.contentType !== 'application/pdf') return { ok: false, reason: 'not-pdf' };
  try {
    const response = await fetch(location.href, { credentials: 'include' });
    if (!response.ok || !response.body) return { ok: false, reason: 'unreadable' };
    const declared = Number(response.headers.get('content-length'));
    if (Number.isFinite(declared) && declared > maxBytes)
      return { ok: false, reason: 'too-large', size: declared };
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel();
        return { ok: false, reason: 'too-large', size: total };
      }
      chunks.push(value);
    }
    const bytes = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.byteLength;
    }
    const signature = String.fromCharCode(...bytes.subarray(0, 5));
    if (signature !== '%PDF-') return { ok: false, reason: 'not-pdf' };
    let binary = '';
    for (let index = 0; index < bytes.length; index += 0x8000) {
      binary += String.fromCharCode(...bytes.subarray(index, index + 0x8000));
    }
    return {
      ok: true,
      base64: btoa(binary),
      contentType: response.headers.get('content-type') ?? '',
    };
  } catch {
    return { ok: false, reason: 'unreadable' };
  }
}

export interface PdfTabReadDependencies {
  runInTab(tabId: number, maxBytes: number): Promise<InTabResult | undefined>;
  /** Whether the extension holds a host permission for local files at all. */
  fileHostPermission(): Promise<boolean>;
  /** Chrome's per-extension "Allow access to file URLs" switch; useful only with the permission. */
  fileAccessAllowed(): Promise<boolean>;
}

const CHROME_PDF_TAB: PdfTabReadDependencies = {
  runInTab: async (tabId, maxBytes) => {
    const [result] = await chrome.scripting.executeScript({
      target: { tabId },
      func: readPdfInTab,
      args: [maxBytes],
    });
    return result?.result as InTabResult | undefined;
  },
  fileHostPermission: () => chrome.permissions.contains({ origins: ['file:///*'] }),
  fileAccessAllowed: () => chrome.extension.isAllowedFileSchemeAccess(),
};

/**
 * Reads the PDF shown in a tab as a file ready for the chat attachment upload, or says plainly why
 * it cannot: not a PDF, over the attachment limit, a local file without Chrome's file access, or not
 * readable at all.
 */
export async function readPdfTab(
  tab: { id?: number; url?: string },
  maxBytes: number = MAX_CHAT_ATTACHMENT_BYTES,
  dependencies: PdfTabReadDependencies = CHROME_PDF_TAB,
): Promise<PdfTabRead> {
  const name = pdfTabFileName(tab.url) ?? 'document.pdf';
  const unreadable = {
    ok: false as const,
    reason: 'unreadable' as const,
    message: `The PDF "${name}" open in this tab could not be read. Reload it and ask again.`,
  };
  if (typeof tab.id !== 'number' || !tab.url) return unreadable;
  let url: URL;
  try {
    url = new URL(tab.url);
  } catch {
    return unreadable;
  }
  if (url.username || url.password) return unreadable;
  if (url.protocol === 'file:') {
    // Chrome's file switch alone cannot open a local file to an extension that holds no permission
    // for local files, so the switch is suggested only when it is the one thing missing.
    if (!(await dependencies.fileHostPermission().catch(() => false)))
      return {
        ok: false,
        reason: 'file-access',
        message: `"${name}" is a file on this computer, which AGI does not read from a tab. Attach it with + and Upload from device instead.`,
      };
    if (!(await dependencies.fileAccessAllowed().catch(() => false)))
      return {
        ok: false,
        reason: 'file-access',
        message: `"${name}" is a file on this computer. To let AGI read it, turn on "Allow access to file URLs" for AGI Extension on the chrome://extensions page, then ask again.`,
      };
  }
  if (!['http:', 'https:', 'file:'].includes(url.protocol)) return unreadable;
  const failed =
    url.protocol === 'file:'
      ? {
          ...unreadable,
          message: `AGI could not read the local file "${name}" from this tab. Attach it with + and Upload from device instead.`,
        }
      : unreadable;
  let result: InTabResult | undefined;
  try {
    result = await dependencies.runInTab(tab.id, maxBytes);
  } catch {
    return failed;
  }
  if (!result) return failed;
  if (!result.ok) {
    if (result.reason === 'too-large')
      return {
        ok: false,
        reason: 'too-large',
        message: `The PDF "${name}" is ${result.size ? `${sizeLabel(result.size)}, ` : ''}over the ${sizeLabel(maxBytes)} attachment limit, so AGI cannot read it.`,
      };
    if (result.reason === 'not-pdf')
      return {
        ok: false,
        reason: 'not-pdf',
        message: 'This tab does not hold a PDF file.',
      };
    return failed;
  }
  const binary = atob(result.base64);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return { ok: true, file: new File([bytes], name, { type: 'application/pdf' }) };
}

/**
 * What the model is told about a PDF tab whose file goes with the turn: which file and from where,
 * so the answer says it read the PDF.
 */
export function pdfTabTurnNote(name: string, url: string): string {
  let address = url;
  try {
    const parsed = new URL(url);
    address = parsed.protocol === 'file:' ? name : `${parsed.origin}${parsed.pathname}`;
  } catch {
    address = name;
  }
  return `The user's open tab shows the PDF "${name}" <${address}>. Its file is attached to this message; answer from the attached PDF and say that you read it.`;
}

/**
 * What the model is told when the PDF could not be read: the reason, and that it must not try to
 * read the PDF another way, such as screenshots.
 */
export function pdfTabFailureNote(message: string): string {
  return `${message} Tell the user this in one sentence. Do not try to read the PDF another way, such as by taking screenshots of the tab.`;
}
