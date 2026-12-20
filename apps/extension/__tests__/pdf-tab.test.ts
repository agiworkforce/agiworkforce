import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  pdfTabFailureNote,
  pdfTabFileName,
  pdfTabTurnNote,
  readPdfInTab,
  readPdfTab,
  type PdfTabReadDependencies,
} from '../src/features/browser-tools/pdfTab';

const PDF_BYTES = new TextEncoder().encode('%PDF-1.4\nfake body\n%%EOF\n');

function base64(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes));
}

function dependencies(overrides: Partial<PdfTabReadDependencies> = {}): PdfTabReadDependencies {
  return {
    runInTab: vi.fn(async () => ({
      ok: true as const,
      base64: base64(PDF_BYTES),
      contentType: 'application/pdf',
    })),
    fileHostPermission: vi.fn(async () => false),
    fileAccessAllowed: vi.fn(async () => false),
    ...overrides,
  };
}

describe('pdfTabFileName', () => {
  it('names a PDF by the last part of its address', () => {
    expect(pdfTabFileName('https://docs.example/reports/Q3%20report.PDF?x=1')).toBe(
      'Q3 report.PDF',
    );
    expect(pdfTabFileName('file:///Users/me/report.pdf')).toBe('report.pdf');
  });

  it('is null for other addresses', () => {
    expect(pdfTabFileName('https://docs.example/report')).toBeNull();
    expect(pdfTabFileName('chrome://settings/a.pdf')).toBeNull();
    expect(pdfTabFileName(undefined)).toBeNull();
  });
});

describe('readPdfTab', () => {
  it('returns the tab PDF as a file for the attachment upload', async () => {
    const deps = dependencies();
    const read = await readPdfTab({ id: 7, url: 'https://docs.example/report.pdf' }, 1024, deps);
    expect(read.ok).toBe(true);
    if (!read.ok) return;
    expect(read.file.name).toBe('report.pdf');
    expect(read.file.type).toBe('application/pdf');
    expect([...new Uint8Array(await read.file.arrayBuffer())]).toEqual([...PDF_BYTES]);
    expect(deps.runInTab).toHaveBeenCalledWith(7, 1024);
  });

  it('says a PDF over the attachment limit cannot be read, with both sizes', async () => {
    const read = await readPdfTab(
      { id: 7, url: 'https://docs.example/big.pdf' },
      5 * 1024 * 1024,
      dependencies({
        runInTab: async () => ({ ok: false, reason: 'too-large', size: 12 * 1024 * 1024 }),
      }),
    );
    expect(read).toEqual({
      ok: false,
      reason: 'too-large',
      message:
        'The PDF "big.pdf" is 12.0 MB, over the 5.0 MB attachment limit, so AGI cannot read it.',
    });
  });

  it('sends a local PDF to the upload control, never to a file switch that cannot work', async () => {
    // With no permission for local files, Chrome's "Allow access to file URLs" cannot help.
    const deps = dependencies({ fileAccessAllowed: vi.fn(async () => true) });
    const read = await readPdfTab({ id: 7, url: 'file:///Users/me/notes.pdf' }, 1024, deps);
    expect(read).toEqual({
      ok: false,
      reason: 'file-access',
      message:
        '"notes.pdf" is a file on this computer, which AGI does not read from a tab. Attach it with + and Upload from device instead.',
    });
    expect(read.ok === false && read.message).not.toContain('Allow access to file URLs');
    expect(deps.runInTab).not.toHaveBeenCalled();
  });

  it('names the file switch only when it is the one thing missing', async () => {
    const deps = dependencies({ fileHostPermission: vi.fn(async () => true) });
    const read = await readPdfTab({ id: 7, url: 'file:///Users/me/notes.pdf' }, 1024, deps);
    expect(read.ok === false && read.message).toContain('Allow access to file URLs');
    expect(deps.runInTab).not.toHaveBeenCalled();
  });

  it('points a local PDF it still cannot read to the upload control', async () => {
    const read = await readPdfTab(
      { id: 7, url: 'file:///Users/me/notes.pdf' },
      1024,
      dependencies({
        fileHostPermission: async () => true,
        fileAccessAllowed: async () => true,
        runInTab: async () => ({ ok: false, reason: 'unreadable' }),
      }),
    );
    expect(read.ok === false && read.message).toContain('Upload from device');
  });

  it('refuses a tab that does not hold a PDF and a scripting failure, without guessing', async () => {
    expect(
      await readPdfTab(
        { id: 7, url: 'https://docs.example/a.pdf' },
        1024,
        dependencies({ runInTab: async () => ({ ok: false, reason: 'not-pdf' }) }),
      ),
    ).toMatchObject({ ok: false, reason: 'not-pdf' });
    expect(
      await readPdfTab(
        { id: 7, url: 'https://docs.example/a.pdf' },
        1024,
        dependencies({
          runInTab: async () => {
            throw new Error('Cannot access contents of the page');
          },
        }),
      ),
    ).toMatchObject({ ok: false, reason: 'unreadable' });
    expect(
      await readPdfTab({ url: 'https://docs.example/a.pdf' }, 1024, dependencies()),
    ).toMatchObject({ ok: false, reason: 'unreadable' });
    expect(
      await readPdfTab({ id: 7, url: 'https://u:p@docs.example/a.pdf' }, 1024, dependencies()),
    ).toMatchObject({ ok: false, reason: 'unreadable' });
  });
});

describe('readPdfInTab', () => {
  beforeEach(() => {
    Object.defineProperty(document, 'contentType', {
      configurable: true,
      value: 'application/pdf',
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    Reflect.deleteProperty(document, 'contentType');
  });

  it('never fetches a document that is not a PDF', async () => {
    Object.defineProperty(document, 'contentType', { configurable: true, value: 'text/html' });
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);
    expect(await readPdfInTab(1024)).toEqual({ ok: false, reason: 'not-pdf' });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  function stubFetch(body: Uint8Array, headers: Record<string, string> = {}): void {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(body, { status: 200, headers })),
    );
  }

  it('reads the document and checks the PDF signature', async () => {
    stubFetch(PDF_BYTES, { 'content-type': 'application/pdf' });
    const result = await readPdfInTab(1024);
    expect(result).toEqual({
      ok: true,
      base64: base64(PDF_BYTES),
      contentType: 'application/pdf',
    });
  });

  it('stops at the byte limit, declared or streamed', async () => {
    stubFetch(PDF_BYTES, { 'content-length': '999999' });
    expect(await readPdfInTab(1024)).toEqual({ ok: false, reason: 'too-large', size: 999999 });
    stubFetch(PDF_BYTES);
    expect(await readPdfInTab(8)).toMatchObject({ ok: false, reason: 'too-large' });
  });

  it('refuses a document that is not a PDF', async () => {
    stubFetch(new TextEncoder().encode('<html>not a pdf</html>'));
    expect(await readPdfInTab(1024)).toEqual({ ok: false, reason: 'not-pdf' });
  });
});

describe('notes to the model', () => {
  it('names the PDF and its address, never a local path', () => {
    expect(pdfTabTurnNote('report.pdf', 'https://docs.example/r/report.pdf?t=1')).toBe(
      'The user\'s open tab shows the PDF "report.pdf" <https://docs.example/r/report.pdf>. Its file is attached to this message; answer from the attached PDF and say that you read it.',
    );
    expect(pdfTabTurnNote('notes.pdf', 'file:///Users/me/notes.pdf')).not.toContain('/Users/');
  });

  it('forbids reading the PDF another way after a failure', () => {
    expect(pdfTabFailureNote('This tab does not hold a PDF file.')).toContain(
      'Do not try to read the PDF another way',
    );
  });
});
