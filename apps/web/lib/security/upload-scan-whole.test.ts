// @vitest-environment node
import { createHash } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import { UPLOAD_INSPECTION_BYTES, scanUploadBytes } from './upload-scan';
import {
  refuseUnsafeArchiveEntries,
  refuseUnsafeWholeUpload,
  scanWholeUpload,
} from './upload-scan-whole';

type WholeUploadFile = { fileName: string; mimeType: string };

async function whole(data: Uint8Array, file: WholeUploadFile) {
  return scanWholeUpload(
    await scanUploadBytes(data, file.mimeType, { leadsObject: true, filename: file.fileName }),
    data,
    file,
  );
}

async function refuseWhole(data: Uint8Array, file: WholeUploadFile) {
  return refuseUnsafeWholeUpload(
    await scanUploadBytes(data, file.mimeType, { leadsObject: true, filename: file.fileName }),
    data,
    file,
  );
}

// WEB-LARGE-FILE-DLP-HEAD-ONLY-01: the custom-agent, notebook, skill and plugin-archive routes
// scanned only the head of a file, by its declared type.

const SECRET = `STRIPE_SECRET_KEY=sk_live_${'EXAMPLE'.repeat(4)}`;
const FILLER = 'the quick brown fox jumps over the lazy dog\n';
const encoder = new TextEncoder();

function textWith(secret: string, secretAt: number): Uint8Array {
  const filler = FILLER.repeat(Math.ceil(secretAt / FILLER.length) + 1).slice(0, secretAt);
  return encoder.encode(`${filler}\n${secret}\n${FILLER}`);
}

function notebookWith(source: string): Uint8Array {
  return encoder.encode(
    JSON.stringify({
      cells: [{ cell_type: 'code', metadata: {}, outputs: [], source: [source] }],
      metadata: {},
      nbformat: 4,
      nbformat_minor: 5,
    }),
  );
}

const UNNAMED_TOKEN = 'Xk7pQ2vLm9RtZa4YbW3CnH8sJfE6dU1gOiPy5N0qBx';
/** Twelve bytes, so the base64 after it stays on its own boundary. */
const PNG_START = Buffer.from('89504e470d0a1a0a0000000d', 'hex').toString('base64');

function randomBase64(lines: number, between = ''): string {
  return Array.from({ length: lines }, (_, line) =>
    createHash('sha512').update(`${line}`).digest('base64').replaceAll('=', 'A'),
  ).join(between);
}

describe('the whole-file upload scan', () => {
  it('refuses a credential past the head of a text file, which the head scan never read', async () => {
    const data = textWith(SECRET, UPLOAD_INSPECTION_BYTES + 50_000);
    const file = { fileName: 'notes.txt', mimeType: 'text/plain' };

    await expect(
      scanUploadBytes(data, file.mimeType, { leadsObject: true, filename: file.fileName }),
    ).resolves.toMatchObject({ ok: true });
    await expect(refuseWhole(data, file)).rejects.toThrow();
  });

  it('reads a text file by its name when the client declared a binary type', async () => {
    const data = textWith(SECRET, 1_000);
    const file = { fileName: 'export.csv', mimeType: 'application/octet-stream' };

    await expect(
      scanUploadBytes(data, file.mimeType, { leadsObject: true, filename: file.fileName }),
    ).resolves.toMatchObject({ ok: true });
    await expect(refuseWhole(data, file)).rejects.toThrow();
  });

  it("refuses a notebook whose credential exists only once a cell's JSON escapes are decoded", async () => {
    const key = `sk_live_${'EXAMPLE'.repeat(4)}`;
    const escaped = `\\u0073${key.slice(1)}`;
    const data = encoder.encode(
      `{"cells":[{"cell_type":"code","source":["client = connect('${escaped}')\\n"],"outputs":[]}],"metadata":{},"nbformat":4,"nbformat_minor":5}`,
    );
    expect(new TextDecoder().decode(data)).not.toContain(key);
    const file = { fileName: 'analysis.ipynb', mimeType: 'application/x-ipynb+json' };

    await expect(
      scanUploadBytes(data, file.mimeType, { leadsObject: true, filename: file.fileName }),
    ).resolves.toMatchObject({ ok: true });
    await expect(whole(data, file)).resolves.toMatchObject({ ok: false });
  });

  // WEB-LARGE-FILE-NOTEBOOK-IMAGE-OUTPUT-REFUSAL-01: a rendered chart is not a credential.
  it.each(['application/x-ipynb+json', 'application/json', ''])(
    'finds nothing in the pictures of a notebook declared as "%s", and still reads its cells',
    async (mimeType) => {
      const picture = PNG_START + randomBase64(200, `AIza${'Sy9'.repeat(12)}`);
      const withPicture = (source: string) =>
        encoder.encode(
          JSON.stringify({
            cells: [
              {
                cell_type: 'code',
                source: [source],
                outputs: [{ output_type: 'display_data', data: { 'image/png': picture } }],
              },
            ],
            metadata: {},
            nbformat: 4,
            nbformat_minor: 5,
          }),
        );
      const file = { fileName: 'charts.ipynb', mimeType };

      await expect(whole(withPicture('plot(sales)'), file)).resolves.toEqual({
        ok: true,
        findings: [],
      });
      await expect(whole(withPicture(SECRET), file)).resolves.toMatchObject({ ok: false });
      const unnamed = await whole(
        withPicture('value = "Xk7pQ2vLm9RtZa4YbW3CnH8sJfE6dU1gOiPy5N0qBx"'),
        file,
      );
      expect(unnamed.findings.map((finding) => finding.code)).toContain('credential_material');
    },
  );

  const output = (data: Record<string, unknown>) => ({
    cells: [{ cell_type: 'code', source: ['run()'], outputs: [{ output_type: 'x', ...data }] }],
  });

  it.each([
    ['an HTML output', output({ data: { 'text/html': [`<b>${UNNAMED_TOKEN}</b>`] } })],
    ['a traceback', output({ traceback: ['Traceback', `\u001b[0;31m${UNNAMED_TOKEN}\u001b[0m`] })],
    ['a colour inside a token', output({ text: [UNNAMED_TOKEN.replace('Y', '\u001b[1mY')] })],
    ['the metadata', { cells: [], metadata: { kernel: { note: UNNAMED_TOKEN } } }],
    ['a top-level field nobody defined', { cells: [], scratch: [UNNAMED_TOKEN] }],
    ['a field name', { cells: [], metadata: { [UNNAMED_TOKEN]: 1 } }],
    ['text stored as a picture', output({ data: { 'image/png': UNNAMED_TOKEN } })],
    [
      'a picture address that holds text',
      output({
        data: { 'text/html': `<img src="data:image/png;base64,${UNNAMED_TOKEN}">` },
      }),
    ],
    ['a password in the metadata', { cells: [], metadata: { password: 'hunter2hunter2' } }],
    [
      'an attachment of a cell',
      {
        cells: [
          {
            cell_type: 'markdown',
            source: [],
            attachments: { a: { 'text/plain': UNNAMED_TOKEN } },
          },
        ],
      },
    ],
  ])('reads %s of a notebook with every detector', async (_where, content) => {
    const data = encoder.encode(JSON.stringify({ metadata: {}, nbformat: 4, ...content }));
    const { findings } = await whole(data, { fileName: 'a.ipynb', mimeType: '' });

    expect(findings.map((finding) => finding.code)).toEqual(['credential_material']);
  });

  it('reads both of two fields with one name, of which a reader keeps the last', async () => {
    const data = encoder.encode(`{"cells":[],"note":"${UNNAMED_TOKEN}","note":"clean"}`);
    const { findings } = await whole(data, { fileName: 'a.ipynb', mimeType: '' });

    expect(findings).toHaveLength(1);
  });

  it('leaves out a picture wherever a notebook keeps one, and columns of plain words', async () => {
    const picture = PNG_START + randomBase64(40);
    const lines = picture.match(/.{1,76}/gu)!.map((line) => `${line}\n`);
    const uri = `data:image/png;base64,${picture}`;
    const data = encoder.encode(
      JSON.stringify({
        cells: [
          {
            cell_type: 'markdown',
            source: [`![chart](${uri})\n`, 'Sales by region'],
            attachments: { 'chart.png': { 'image/png': picture } },
          },
          {
            cell_type: 'code',
            source: ['plot()'],
            outputs: [
              { data: { 'image/png': lines, 'text/html': [`<img src="${uri}">`] } },
              { data: { 'image/jpeg': `/9j/4AAQSkZJRgAB${randomBase64(20)}` } },
            ],
          },
        ],
        metadata: { columns: ['Region', 'Product', 'Quarter', 'UnitsSold', 'Margin', 'Buyer'] },
        nbformat: 4,
      }),
    );

    await expect(whole(data, { fileName: 'a.ipynb', mimeType: '' })).resolves.toEqual({
      ok: true,
      findings: [],
    });
  });

  it.each([
    ['is not JSON', `value = "${UNNAMED_TOKEN}"`],
    ['has no cells', JSON.stringify({ note: UNNAMED_TOKEN })],
  ])('holds a file that is only named as a notebook and %s to every detector', async (_, text) => {
    const { findings } = await whole(encoder.encode(text), { fileName: 'a.ipynb', mimeType: '' });

    expect(findings.map((finding) => finding.code)).toEqual(['credential_material']);
  });

  it('keeps an ordinary notebook and text file', async () => {
    await expect(
      whole(notebookWith('print("hello")'), {
        fileName: 'analysis.ipynb',
        mimeType: 'application/x-ipynb+json',
      }),
    ).resolves.toMatchObject({ ok: true });
    await expect(
      whole(textWith('nothing secret here', UPLOAD_INSPECTION_BYTES + 10), {
        fileName: 'notes.txt',
        mimeType: 'text/plain',
      }),
    ).resolves.toMatchObject({ ok: true });
  });

  it('reads the text an archive unpacks into, which a scan of its compressed bytes cannot', async () => {
    await expect(
      refuseUnsafeArchiveEntries([
        { path: 'skill/SKILL.md', content: '# Skill\nDo the thing.' },
        { path: 'skill/scripts/deploy.sh', content: `#!/bin/sh\nexport ${SECRET}\n` },
      ]),
    ).rejects.toThrow();
    await expect(
      refuseUnsafeArchiveEntries([{ path: 'skill/SKILL.md', content: '# Skill\nDo the thing.' }]),
    ).resolves.toBeUndefined();
  });
});
