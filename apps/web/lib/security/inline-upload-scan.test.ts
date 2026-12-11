// @vitest-environment node
import { Document, Packer, Paragraph, TextRun } from 'docx';
import { jsPDF } from 'jspdf';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import { extendUploadScan } from './inline-upload-scan';
import { UPLOAD_INSPECTION_BYTES, scanUploadBytes, type UploadScanResult } from './upload-scan';

const SECRET = `STRIPE_SECRET_KEY=sk_live_${'EXAMPLE'.repeat(4)}`;
const DOCX_TYPE = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const FILLER = 'the quick brown fox jumps over the lazy dog\n';

function pdfWith(text: string): Uint8Array {
  const document = new jsPDF({ compress: true });
  document.setFontSize(7);
  document.text(text, 10, 20);
  return new Uint8Array(document.output('arraybuffer'));
}

async function docxWith(text: string): Promise<Uint8Array> {
  const document = new Document({
    sections: [{ children: [new Paragraph({ children: [new TextRun(text)] })] }],
  });
  return new Uint8Array(await Packer.toBuffer(document));
}

function textWith(secret: string, secretAt: number): Uint8Array {
  const filler = FILLER.repeat(Math.ceil(secretAt / FILLER.length) + 1).slice(0, secretAt);
  return new TextEncoder().encode(`${filler}\n${secret}\n${FILLER}`);
}

async function inspect(
  data: Uint8Array,
  fileName: string,
  mimeType: string,
): Promise<{ head: UploadScanResult; extended: UploadScanResult }> {
  const head = await scanUploadBytes(data, mimeType, {
    leadsObject: true,
    filename: fileName,
    externalScan: false,
  });
  return { head, extended: await extendUploadScan(head, data, { fileName, mimeType }) };
}

const credentialFindings = (result: UploadScanResult) =>
  result.findings.filter((finding) => finding.code === 'credential_material');

describe('a credential in a PDF', () => {
  it('passes the head scan, which reads no text of a PDF, and is refused once the pages are read', async () => {
    const { head, extended } = await inspect(
      pdfWith(`Quarterly notes ${SECRET}`),
      'notes.pdf',
      'application/pdf',
    );

    expect(head.ok).toBe(true);
    expect(extended.ok).toBe(false);
    expect(credentialFindings(extended)).not.toHaveLength(0);
  });

  it('keeps a PDF with no credential', async () => {
    const { extended } = await inspect(pdfWith('Quarterly notes'), 'notes.pdf', 'application/pdf');

    expect(extended).toEqual({ ok: true, findings: [] });
  });

  it('refuses a PDF that cannot be read to its end rather than leaving its text unscanned', async () => {
    const damaged = new TextEncoder().encode(
      `%PDF-1.7\n1 0 obj\n<< /Length 9 >>\n${'x'.repeat(64)}\n`,
    );

    const { head, extended } = await inspect(damaged, 'broken.pdf', 'application/pdf');

    expect(head.ok).toBe(true);
    expect(extended.ok).toBe(false);
    expect(extended.findings.map((finding) => finding.code)).toContain('type_confusion');
  });
});

describe('a credential in an Office package', () => {
  it('passes the head scan, which reads no text of a package, and is refused once its parts are read', async () => {
    const { head, extended } = await inspect(
      await docxWith(`Quarterly notes ${SECRET}`),
      'notes.docx',
      DOCX_TYPE,
    );

    expect(head.ok).toBe(true);
    expect(extended.ok).toBe(false);
    expect(credentialFindings(extended)).not.toHaveLength(0);
  });

  it('keeps a document with no credential', async () => {
    const { extended } = await inspect(await docxWith('Quarterly notes'), 'notes.docx', DOCX_TYPE);

    expect(extended).toEqual({ ok: true, findings: [] });
  });

  it('refuses a package that cannot be opened', async () => {
    const { extended } = await inspect(
      new TextEncoder().encode('PK\u0003\u0004 not a zip'),
      'a.docx',
      DOCX_TYPE,
    );

    expect(extended.ok).toBe(false);
  });
});

describe('a credential in a text file past the head', () => {
  it('is refused though the head scan stops at the first 256,000 bytes', async () => {
    const data = textWith(SECRET, UPLOAD_INSPECTION_BYTES + 40_000);

    const { head, extended } = await inspect(data, 'log.txt', 'text/plain');

    expect(head.ok).toBe(true);
    expect(extended.ok).toBe(false);
  });

  it('is refused when it straddles the end of the head', async () => {
    const data = textWith(SECRET, UPLOAD_INSPECTION_BYTES - 20);

    const { extended } = await inspect(data, 'log.txt', 'text/plain');

    expect(extended.ok).toBe(false);
  });

  it('is refused in the last byte range of a file of several windows', async () => {
    const data = textWith(SECRET, 3 * UPLOAD_INSPECTION_BYTES);

    expect((await inspect(data, 'log.txt', 'text/plain')).extended.ok).toBe(false);
  });

  it('leaves a clean text file alone and does not repeat what the head found', async () => {
    const clean = textWith('nothing here', 2 * UPLOAD_INSPECTION_BYTES);
    expect((await inspect(clean, 'log.txt', 'text/plain')).extended).toEqual({
      ok: true,
      findings: [],
    });

    const head = textWith(SECRET, 100);
    const both = new Uint8Array([...head, ...textWith(SECRET, UPLOAD_INSPECTION_BYTES)]);
    const { head: first, extended } = await inspect(both, 'log.txt', 'text/plain');
    expect(first.ok).toBe(false);
    expect(extended).toBe(first);
  });
});

describe('a text file whose declared type is off the textual list', () => {
  it.each([
    ['notes.txt', 'application/octet-stream'],
    ['table.csv', 'application/vnd.ms-excel'],
  ])('is read as text for %s declared %s', async (fileName, mimeType) => {
    const small = textWith(SECRET, 100);
    const large = textWith(SECRET, UPLOAD_INSPECTION_BYTES + 40_000);

    for (const data of [small, large]) {
      const { head, extended } = await inspect(data, fileName, mimeType);
      expect(head.ok).toBe(true);
      expect(extended.ok).toBe(false);
    }
  });

  it.each([
    ['notes.txt', 'application/octet-stream'],
    ['table.csv', 'application/vnd.ms-excel'],
    ['table.csv', 'text/csv'],
  ])(
    'keeps a clean %s declared %s, which no package or PDF reader claims',
    async (fileName, mimeType) => {
      const { extended } = await inspect(
        new TextEncoder().encode('a,b\n1,2\n'),
        fileName,
        mimeType,
      );

      expect(extended).toEqual({ ok: true, findings: [] });
    },
  );

  it.each([
    ['old.xls', 'application/vnd.ms-excel'],
    ['old.doc', 'application/msword'],
    ['old.ppt', 'application/vnd.ms-powerpoint'],
  ])(
    'leaves a legacy %s, which is no zip package, to the checks it already had',
    async (fileName, mimeType) => {
      const compoundFile = new Uint8Array([
        0xd0,
        0xcf,
        0x11,
        0xe0,
        0xa1,
        0xb1,
        0x1a,
        0xe1,
        ...Array(600).fill(0),
      ]);

      const { extended } = await inspect(compoundFile, fileName, mimeType);

      expect(extended).toEqual({ ok: true, findings: [] });
    },
  );

  it('leaves a binary file with a binary name unread', async () => {
    const { extended } = await inspect(
      textWith(SECRET, 100),
      'photo.bin',
      'application/octet-stream',
    );

    expect(extended).toEqual({ ok: true, findings: [] });
  });
});

describe('a head scan that already refuses', () => {
  it('is returned as it is, without reading the file again', async () => {
    const refused: UploadScanResult = {
      ok: false,
      findings: [{ code: 'executable', detail: 'Content is a DOS/PE executable' }],
    };

    expect(
      await extendUploadScan(refused, new Uint8Array(4), {
        fileName: 'a.pdf',
        mimeType: 'application/pdf',
      }),
    ).toBe(refused);
  });
});

describe('a document the scan cannot finish in its budget', () => {
  afterEach(() => vi.restoreAllMocks());

  /** Every read of the clock is two minutes after the last, so the budget has gone by the first step. */
  function runOutOfTime() {
    let now = Date.now();
    vi.spyOn(Date, 'now').mockImplementation(() => (now += 120_000));
  }

  it('refuses a PDF as over the limits', async () => {
    const data = pdfWith('Quarterly notes');
    const head = await scanUploadBytes(data, 'application/pdf', {
      leadsObject: true,
      filename: 'a.pdf',
      externalScan: false,
    });
    runOutOfTime();

    const extended = await extendUploadScan(head, data, {
      fileName: 'a.pdf',
      mimeType: 'application/pdf',
    });

    expect(extended.ok).toBe(false);
    expect(extended.findings.map((finding) => finding.code)).toContain('limits_exceeded');
  });

  it('refuses an Office package as over the limits', async () => {
    const data = await docxWith('Quarterly notes');
    const head = await scanUploadBytes(data, DOCX_TYPE, {
      leadsObject: true,
      filename: 'a.docx',
      externalScan: false,
    });
    runOutOfTime();

    const extended = await extendUploadScan(head, data, {
      fileName: 'a.docx',
      mimeType: DOCX_TYPE,
    });

    expect(extended.ok).toBe(false);
    expect(extended.findings.map((finding) => finding.code)).toContain('limits_exceeded');
  });
});
