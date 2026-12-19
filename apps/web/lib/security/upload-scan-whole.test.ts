// @vitest-environment node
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
