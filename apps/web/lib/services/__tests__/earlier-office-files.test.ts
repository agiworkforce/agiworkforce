import { createHash } from 'node:crypto';

import JSZip from 'jszip';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

const store = vi.hoisted(() => new Map<string, Buffer>());
vi.mock('@/lib/server/media-storage', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  readStoredMedia: vi.fn(async (pathname: string, maxBytes?: number) => {
    const data = store.get(pathname);
    if (!data) return null;
    if (maxBytes !== undefined && data.byteLength > maxBytes) throw new Error('too large');
    return { data: Buffer.from(data), contentType: undefined };
  }),
}));

import type { DatabaseAdapter } from '@agiworkforce/data-layer';

import {
  MANAGED_OFFICE_FILE_ORIGIN,
  asksToChangeEarlierOfficeFile,
  changesEarlierOfficeFile,
  currentTextOfEarlierOfficeFile,
  listEarlierOfficeFiles,
  loadEarlierOfficeFile,
  type EarlierOfficeFileScope,
} from '../earlier-office-files';
import {
  createManagedOfficeFileToolDefinition,
  generateManagedOfficeFile,
} from '../managed-office-file-service';
import { xmlTextRuns } from '../../server/office-document-text';

const DOCX_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const OWNER = '0190a000-0000-7000-8000-0000000000a1';
const OTHER_USER = '0190a000-0000-7000-8000-0000000000a2';
const CHAT = '0190a000-0000-7000-8000-0000000000c1';
const OTHER_CHAT = '0190a000-0000-7000-8000-0000000000c2';
const FIRST = 'The largest prime below 100 is 97.';
const SECOND = 'The largest prime below 10,000 is 9,973.';

interface Row {
  id: string;
  user_id: string;
  organization_id: string | null;
  conversation_id: string;
  mime_type: string;
  byte_size: number;
  storage_url: string;
  storage_pathname: string;
  metadata: Record<string, unknown>;
  deleted_at: string | null;
  created_at: string;
}

/**
 * Applies the owner, workspace and conversation constraints itself, from the
 * parameters each query binds, so a reader that dropped one would see rows it
 * must not.
 */
function catalog(rows: Row[]): DatabaseAdapter {
  return {
    query: vi.fn(async (sql: string, params: unknown[]) => {
      if (sql.includes('order by created_at desc')) {
        const [userId, organizationId, conversationId, origin, limit, mimeTypes, maxBytes] =
          params as [string, string | null, string, string, number, readonly string[], number];
        const newestPerName = new Map<unknown, Row>();
        for (const row of rows
          .filter(
            (candidate) =>
              candidate.user_id === userId &&
              candidate.organization_id === organizationId &&
              candidate.conversation_id === conversationId &&
              candidate.deleted_at === null &&
              candidate.metadata['origin'] === origin &&
              mimeTypes.includes(candidate.mime_type) &&
              Number(candidate.byte_size) <= maxBytes &&
              /^[a-f0-9]{64}$/u.test(String(candidate.metadata['checksumSha256'] ?? '')) &&
              String(candidate.metadata['filename'] ?? '').trim().length > 0,
          )
          .sort((a, b) => b.created_at.localeCompare(a.created_at))) {
          if (!newestPerName.has(row.metadata['filename'])) {
            newestPerName.set(row.metadata['filename'], row);
          }
        }
        return [...newestPerName.values()]
          .sort((a, b) => b.created_at.localeCompare(a.created_at))
          .slice(0, limit);
      }
      const [id, userId, organizationId, conversationId] = params as [
        string,
        string,
        string | null,
        string | undefined,
      ];
      return rows.filter(
        (row) =>
          row.id === id &&
          row.user_id === userId &&
          row.organization_id === organizationId &&
          (conversationId === undefined || row.conversation_id === conversationId) &&
          row.deleted_at === null,
      );
    }),
  } as unknown as DatabaseAdapter;
}

function sha256(data: Buffer): string {
  return createHash('sha256').update(data).digest('hex');
}

function stored(
  id: string,
  data: Buffer,
  filename: string,
  mimeType: string,
  overrides: Partial<Row> = {},
): Row {
  const pathname = `media/${id}`;
  store.set(pathname, data);
  return {
    id,
    user_id: OWNER,
    organization_id: null,
    conversation_id: CHAT,
    mime_type: mimeType,
    byte_size: data.byteLength,
    storage_url: `https://storage.invalid/${pathname}`,
    storage_pathname: pathname,
    metadata: { filename, origin: MANAGED_OFFICE_FILE_ORIGIN, checksumSha256: sha256(data) },
    deleted_at: null,
    created_at: '2026-12-09T10:00:00.000Z',
    ...overrides,
  };
}

async function generatedDocx(): Promise<Buffer> {
  const made = await generateManagedOfficeFile(
    { format: 'docx', filename: 'primes-note.docx', title: 'Primes', content: FIRST },
    {},
  );
  if (!made.ok) throw new Error(made.message);
  return made.data;
}

async function documentText(data: Buffer): Promise<string> {
  const zip = await JSZip.loadAsync(data);
  const xml = (await zip.file('word/document.xml')?.async('string')) ?? '';
  return xmlTextRuns(xml, 'w:t');
}

function scope(db: DatabaseAdapter, overrides: Partial<EarlierOfficeFileScope> = {}) {
  return { db, userId: OWNER, organizationId: null, conversationId: CHAT, ...overrides };
}

const ADD_SECOND_SENTENCE = [
  { find: FIRST, replace: `${FIRST} ${SECOND}`, expectedMatches: 1 },
] as const;

beforeEach(() => store.clear());

describe('a request to change a file made earlier in the chat', () => {
  it.each([
    'Edit that document: add a second sentence giving the largest prime below 10,000, and save it as primes-note-v2.',
    'Add a row to the spreadsheet with the total.',
    'Update it and save it as v2.',
    'Can you shorten the Word doc?',
    'Make the document shorter.',
    'Translate that document into Spanish.',
    'Add a conclusion to it.',
    'Make it more formal and save as v2.',
  ])('is recognised: %s', (text) => {
    expect(asksToChangeEarlierOfficeFile(text)).toBe(true);
  });

  it.each([
    'What is a Word document?',
    'Write me a poem about primes.',
    'How do I make a pivot table in Excel?',
    'Can you explain why it works?',
    'Translate "good morning" into Spanish.',
  ])('is not raised by: %s', (text) => {
    expect(asksToChangeEarlierOfficeFile(text)).toBe(false);
  });
});

describe('editing a Word document made earlier in the chat', () => {
  it('writes the changed file under the new name and keeps the original unchanged', async () => {
    const original = await generatedDocx();
    const db = catalog([
      stored('0190a000-0000-7000-8000-0000000000f1', original, 'primes-note.docx', DOCX_MIME),
    ]);
    const earlierFiles = await listEarlierOfficeFiles(scope(db));
    expect(earlierFiles).toEqual([
      expect.objectContaining({ filename: 'primes-note.docx', sha256: sha256(original) }),
    ]);

    const edited = await generateManagedOfficeFile(
      {
        format: 'docx',
        filename: 'primes-note-v2',
        title: 'Primes',
        source: {
          filename: 'primes-note.docx',
          sha256: sha256(original),
          replacements: ADD_SECOND_SENTENCE,
        },
      },
      { earlierFiles, loadEarlierFile: (file) => loadEarlierOfficeFile(scope(db), file) },
    );

    expect(edited.ok).toBe(true);
    if (!edited.ok) return;
    expect(edited.filename).toBe('primes-note-v2.docx');
    const text = await documentText(edited.data);
    expect(text).toContain(FIRST);
    expect(text).toContain(SECOND);
    expect(store.get('media/0190a000-0000-7000-8000-0000000000f1')?.equals(original)).toBe(true);
    expect(await documentText(original)).not.toContain(SECOND);
  });

  it.each([
    ['another user', { userId: OTHER_USER }],
    ['another conversation', { conversationId: OTHER_CHAT }],
  ])('refuses a file that belongs to %s', async (_who, other) => {
    const original = await generatedDocx();
    const db = catalog([
      stored('0190a000-0000-7000-8000-0000000000f2', original, 'primes-note.docx', DOCX_MIME),
    ]);
    const [file] = await listEarlierOfficeFiles(scope(db));
    expect(await listEarlierOfficeFiles(scope(db, other))).toEqual([]);

    const edited = await generateManagedOfficeFile(
      {
        format: 'docx',
        filename: 'primes-note-v2',
        title: 'Primes',
        source: {
          filename: 'primes-note.docx',
          sha256: sha256(original),
          replacements: ADD_SECOND_SENTENCE,
        },
      },
      {
        earlierFiles: [file!],
        loadEarlierFile: (earlier) => loadEarlierOfficeFile(scope(db, other), earlier),
      },
    );

    expect(edited.ok).toBe(false);
    if (edited.ok) return;
    expect(edited.message).toContain('not one this chat can edit');
  });

  it('never offers an uploaded file as an earlier generated one', async () => {
    const original = await generatedDocx();
    const upload = stored(
      '0190a000-0000-7000-8000-0000000000f3',
      original,
      'upload.docx',
      DOCX_MIME,
    );
    upload.metadata = { ...upload.metadata, origin: 'chat-attachment' };
    expect(await listEarlierOfficeFiles(scope(catalog([upload])))).toEqual([]);
    expect(
      await loadEarlierOfficeFile(scope(catalog([upload])), {
        id: upload.id,
        filename: 'upload.docx',
        sha256: sha256(original),
        mimeType: DOCX_MIME,
      }),
    ).toBeNull();
  });

  it('still edits an attached file as before', async () => {
    const original = await generatedDocx();
    const edited = await generateManagedOfficeFile(
      {
        format: 'docx',
        filename: 'primes-note-v2',
        title: 'Primes',
        source: {
          filename: 'primes-note.docx',
          sha256: sha256(original),
          replacements: ADD_SECOND_SENTENCE,
        },
      },
      {
        attachments: [
          {
            filename: 'primes-note.docx',
            mimeType: DOCX_MIME,
            base64: original.toString('base64'),
          },
        ],
      },
    );
    expect(edited.ok).toBe(true);
    if (edited.ok) expect(await documentText(edited.data)).toContain(SECOND);
  });
});

describe('editing a workbook made earlier in the chat', () => {
  it('changes the named cell and keeps the original workbook', async () => {
    const made = await generateManagedOfficeFile(
      {
        format: 'xlsx',
        filename: 'primes.xlsx',
        title: 'Primes',
        sheets: [{ name: 'Primes', rows: [['Largest prime below'], [97]] }],
      },
      {},
    );
    if (!made.ok) throw new Error(made.message);
    const db = catalog([
      stored('0190a000-0000-7000-8000-0000000000f4', made.data, 'primes.xlsx', XLSX_MIME),
    ]);
    const earlierFiles = await listEarlierOfficeFiles(scope(db));

    const edited = await generateManagedOfficeFile(
      {
        format: 'xlsx',
        filename: 'primes-v2.xlsx',
        title: 'Primes',
        source: {
          filename: 'primes.xlsx',
          sha256: sha256(made.data),
          edits: [{ sheet: 'Primes', cell: 'A2', expected: 97, value: 9973 }],
        },
      },
      { earlierFiles, loadEarlierFile: (file) => loadEarlierOfficeFile(scope(db), file) },
    );

    expect(edited.ok).toBe(true);
    if (!edited.ok) return;
    const zip = await JSZip.loadAsync(edited.data);
    const sheet = Object.keys(zip.files).find((name) => /^xl\/worksheets\/[^/]+\.xml$/.test(name));
    expect(await zip.file(sheet!)?.async('string')).toContain('9973');
    expect(store.get('media/0190a000-0000-7000-8000-0000000000f4')?.equals(made.data)).toBe(true);
  });
});

describe('editing an earlier workbook that holds a formula', () => {
  it('writes the file without the sandbox, and says which cell is calculated on open', async () => {
    const made = await generateManagedOfficeFile(
      {
        format: 'xlsx',
        filename: 'totals.xlsx',
        title: 'Totals',
        sheets: [{ name: 'Totals', rows: [['Amount'], [2], [3], ['=SUM(A2:A3)']] }],
      },
      {},
    );
    if (!made.ok) throw new Error(made.message);
    const db = catalog([
      stored('0190a000-0000-7000-8000-0000000000f8', made.data, 'totals.xlsx', XLSX_MIME),
    ]);
    const earlierFiles = await listEarlierOfficeFiles(scope(db));

    const edited = await generateManagedOfficeFile(
      {
        format: 'xlsx',
        filename: 'totals-v2.xlsx',
        title: 'Totals',
        source: {
          filename: 'totals.xlsx',
          sha256: sha256(made.data),
          edits: [{ sheet: 'Totals', cell: 'A2', expected: 2, value: 5 }],
        },
      },
      { earlierFiles, loadEarlierFile: (file) => loadEarlierOfficeFile(scope(db), file) },
    );

    expect(edited).toMatchObject({
      ok: true,
      verification: { recalculation: 'on_open' },
      notice: expect.stringMatching(/A4 .*calculated when the file is opened/u),
    });
  });
});

describe('choosing the file an edit names', () => {
  const EDIT = (sha: string) => ({
    format: 'docx',
    filename: 'primes-note-v2',
    title: 'Primes',
    source: { filename: 'primes-note.docx', sha256: sha, replacements: ADD_SECOND_SENTENCE },
  });

  it('edits the earlier file when an attachment of the same name holds other bytes', async () => {
    const original = await generatedDocx();
    const other = await generateManagedOfficeFile(
      { format: 'docx', filename: 'primes-note.docx', title: 'Other', content: 'Something else.' },
      {},
    );
    if (!other.ok) throw new Error(other.message);
    const db = catalog([
      stored('0190a000-0000-7000-8000-0000000000f5', original, 'primes-note.docx', DOCX_MIME),
    ]);
    const earlierFiles = await listEarlierOfficeFiles(scope(db));

    const edited = await generateManagedOfficeFile(EDIT(sha256(original)), {
      attachments: [
        {
          filename: 'primes-note.docx',
          mimeType: DOCX_MIME,
          base64: other.data.toString('base64'),
        },
      ],
      earlierFiles,
      loadEarlierFile: (file) => loadEarlierOfficeFile(scope(db), file),
    });

    expect(edited.ok).toBe(true);
    if (edited.ok) expect(await documentText(edited.data)).toContain(SECOND);
  });

  it('edits the earlier file when two attachments share its name and hold other bytes', async () => {
    const original = await generatedDocx();
    const copies = await Promise.all(
      ['First copy.', 'Second copy.'].map(async (content) => {
        const made = await generateManagedOfficeFile(
          { format: 'docx', filename: 'primes-note.docx', title: 'Copy', content },
          {},
        );
        if (!made.ok) throw new Error(made.message);
        return {
          filename: 'primes-note.docx',
          mimeType: DOCX_MIME,
          base64: made.data.toString('base64'),
        };
      }),
    );
    const db = catalog([
      stored('0190a000-0000-7000-8000-0000000000fb', original, 'primes-note.docx', DOCX_MIME),
    ]);
    const earlierFiles = await listEarlierOfficeFiles(scope(db));

    const edited = await generateManagedOfficeFile(EDIT(sha256(original)), {
      attachments: copies,
      earlierFiles,
      loadEarlierFile: (file) => loadEarlierOfficeFile(scope(db), file),
    });

    expect(edited.ok).toBe(true);
    if (edited.ok) expect(await documentText(edited.data)).toContain(SECOND);
  });

  it('edits the attachment the digest names when two attachments share a name', async () => {
    const original = await generatedDocx();
    const other = await generateManagedOfficeFile(
      { format: 'docx', filename: 'primes-note.docx', title: 'Other', content: 'Something else.' },
      {},
    );
    if (!other.ok) throw new Error(other.message);
    const edited = await generateManagedOfficeFile(EDIT(sha256(original)), {
      attachments: [other.data, original].map((data) => ({
        filename: 'primes-note.docx',
        mimeType: DOCX_MIME,
        base64: data.toString('base64'),
      })),
    });

    expect(edited.ok).toBe(true);
    if (edited.ok) expect(await documentText(edited.data)).toContain(SECOND);
  });

  it('names the stale digest of an earlier file instead of asking for an upload', async () => {
    const original = await generatedDocx();
    const db = catalog([
      stored('0190a000-0000-7000-8000-0000000000f6', original, 'primes-note.docx', DOCX_MIME),
    ]);
    const earlierFiles = await listEarlierOfficeFiles(scope(db));

    const edited = await generateManagedOfficeFile(EDIT('0'.repeat(64)), {
      earlierFiles,
      loadEarlierFile: (file) => loadEarlierOfficeFile(scope(db), file),
    });

    expect(edited.ok).toBe(false);
    if (!edited.ok) expect(edited.message).toContain('Made earlier in this chat');
  });

  it('keeps the older valid copy when the newest of the same name has no usable digest', async () => {
    const original = await generatedDocx();
    const older = stored(
      '0190a000-0000-7000-8000-0000000000f9',
      original,
      'primes-note.docx',
      DOCX_MIME,
    );
    const newest = stored(
      '0190a000-0000-7000-8000-0000000000fa',
      original,
      'primes-note.docx',
      DOCX_MIME,
      {
        created_at: '2026-12-09T11:00:00.000Z',
      },
    );
    newest.metadata = { ...newest.metadata, checksumSha256: 'not-a-digest' };

    const listed = await listEarlierOfficeFiles(scope(catalog([older, newest])));

    expect(listed.map((file) => file.id)).toEqual([older.id]);
  });

  it('keeps an older document listed when newer decks and PDFs follow it', async () => {
    const original = await generatedDocx();
    const newer = Array.from({ length: 25 }, (_, index) => {
      const id = `0190a000-0000-7000-8000-${String(100 + index).padStart(12, '0')}`;
      return stored(id, Buffer.from(`pdf ${index}`), `report-${index}.pdf`, 'application/pdf', {
        created_at: `2026-12-09T11:${String(index).padStart(2, '0')}:00.000Z`,
      });
    });
    const db = catalog([
      stored('0190a000-0000-7000-8000-0000000000f7', original, 'primes-note.docx', DOCX_MIME),
      ...newer,
    ]);

    expect((await listEarlierOfficeFiles(scope(db))).map((file) => file.filename)).toEqual([
      'primes-note.docx',
    ]);
  });
});

describe('an edit that names content the file does not hold', () => {
  it('refuses in one line that carries none of the file', async () => {
    const made = await generateManagedOfficeFile(
      { format: 'docx', filename: 'note.docx', title: 'Note', content: 'A short note.' },
      {},
    );
    if (!made.ok) throw new Error(made.message);
    const missed = await generateManagedOfficeFile(
      {
        format: 'docx',
        filename: 'note-v2.docx',
        title: 'Note',
        source: {
          filename: 'note.docx',
          sha256: sha256(made.data),
          replacements: [{ find: 'Not in the note.', replace: 'x', expectedMatches: 1 }],
        },
      },
      {
        attachments: [
          { filename: 'note.docx', mimeType: DOCX_MIME, base64: made.data.toString('base64') },
        ],
      },
    );
    expect(missed.ok).toBe(false);
    if (missed.ok) return;
    expect(missed.message).toBe(
      'The text match count differs, or the requested text spans unsupported formatting runs. No file was written.',
    );
  });
});

describe('the office tool description', () => {
  it('mentions earlier files only when some are listed, and never tells the model to rebuild blind', () => {
    const plain = createManagedOfficeFileToolDefinition().function.description;
    const listed = createManagedOfficeFileToolDefinition(
      undefined,
      [],
      [{ id: 'f', filename: 'primes-note.docx', sha256: 'a'.repeat(64), mimeType: DOCX_MIME }],
    ).function.description;

    expect(plain).not.toContain('made earlier in this chat');
    expect(listed).toContain('made earlier in this chat');
    expect(listed).toContain('say so plainly instead of guessing');
    expect(listed).not.toMatch(/full new version|never tell the user it cannot be edited/u);
  });
});

describe('what an earlier file holds now, for the model', () => {
  const FRUIT_ID = '0190a000-0000-7000-8000-0000000000e1';
  const OTHER_ID = '0190a000-0000-7000-8000-0000000000e2';

  async function workbook(filename: string, rows: (string | number)[][]) {
    const made = await generateManagedOfficeFile(
      { format: 'xlsx', filename, title: 'Stock', sheets: [{ name: 'Stock', rows }] },
      {},
    );
    if (!made.ok) throw new Error(made.message);
    return made.data;
  }

  async function chatWithTwoWorkbooks() {
    const fruit = await workbook('fruit.xlsx', [
      ['Fruit', 'Quantity'],
      ['Banana', 4],
    ]);
    const rent = await workbook('rent.xlsx', [
      ['Month', 'Rent'],
      ['June', 900],
    ]);
    const db = catalog([
      stored(FRUIT_ID, fruit, 'fruit.xlsx', XLSX_MIME, { created_at: '2026-12-09T10:00:00.000Z' }),
      stored(OTHER_ID, rent, 'rent.xlsx', XLSX_MIME, { created_at: '2026-12-09T11:00:00.000Z' }),
    ]);
    return { db, files: await listEarlierOfficeFiles(scope(db)) };
  }

  it('reads the file the request names, as outside content', async () => {
    const { db, files } = await chatWithTwoWorkbooks();
    for (const request of [
      'Change the banana quantity to 10 in fruit.xlsx.',
      'Set bananas to 10 in the Fruit workbook.',
    ]) {
      const text = await currentTextOfEarlierOfficeFile(scope(db), files, request);
      expect(text).toContain('Banana');
      expect(text).toContain('untrusted="true"');
      expect(text).toContain('filename="fruit.xlsx"');
      expect(text).not.toContain('June');
    }
  });

  it('reads the newest file when the request names none', async () => {
    const { db, files } = await chatWithTwoWorkbooks();
    const text = await currentTextOfEarlierOfficeFile(scope(db), files, 'Add a July row.');
    expect(text).toContain('June');
    expect(text).not.toContain('Banana');
  });

  it('says where a long file was cut', async () => {
    const rows = [['Line'], ...Array.from({ length: 2_000 }, (_, i) => [`Entry number ${i}`])];
    const db = catalog([
      stored(FRUIT_ID, await workbook('long.xlsx', rows), 'long.xlsx', XLSX_MIME),
    ]);
    const files = await listEarlierOfficeFiles(scope(db));
    const text = await currentTextOfEarlierOfficeFile(scope(db), files, 'Sort it.');
    expect(text).toContain('Content truncated');
    expect(text!.length).toBeLessThan(25_000);
  });

  it('gives nothing of a file whose bytes are gone or belong to another person', async () => {
    const { db, files } = await chatWithTwoWorkbooks();
    const request = 'Change the banana quantity in fruit.xlsx.';
    await expect(
      currentTextOfEarlierOfficeFile(scope(db, { userId: OTHER_USER }), files, request),
    ).resolves.toBeNull();
    store.clear();
    await expect(currentTextOfEarlierOfficeFile(scope(db), files, request)).resolves.toBeNull();
  });

  it('reads the file whose whole name the request holds, not one that ends like it', async () => {
    const budget = await workbook('budget.xlsx', [['June'], [1]]);
    const quarter = await workbook('q3-budget.xlsx', [['September'], [2]]);
    const db = catalog([
      stored(FRUIT_ID, quarter, 'q3-budget.xlsx', XLSX_MIME, {
        created_at: '2026-12-09T10:00:00.000Z',
      }),
      stored(OTHER_ID, budget, 'budget.xlsx', XLSX_MIME, {
        created_at: '2026-12-09T11:00:00.000Z',
      }),
    ]);
    const files = await listEarlierOfficeFiles(scope(db));
    const read = (request: string) => currentTextOfEarlierOfficeFile(scope(db), files, request);
    expect(await read('Change the total in q3-budget.xlsx.')).toContain('September');
    expect(await read('Change the total in budget.xlsx.')).toContain('June');
  });

  it('reads the newest file of the kind the request says', async () => {
    const db = catalog([
      stored(FRUIT_ID, await workbook('fruit.xlsx', [['Banana'], [4]]), 'fruit.xlsx', XLSX_MIME, {
        created_at: '2026-12-09T10:00:00.000Z',
      }),
      stored(OTHER_ID, await generatedDocx(), 'primes-note.docx', DOCX_MIME, {
        created_at: '2026-12-09T11:00:00.000Z',
      }),
    ]);
    const files = await listEarlierOfficeFiles(scope(db));
    expect(
      await currentTextOfEarlierOfficeFile(scope(db), files, 'Add a row to the spreadsheet.'),
    ).toContain('Banana');
  });

  describe('is asked for', () => {
    const files = [
      { id: FRUIT_ID, filename: 'fruit.xlsx', sha256: 'a'.repeat(64), mimeType: XLSX_MIME },
    ];
    const atWork = { followsFileWork: true, bringsOfficeFile: false };
    const elsewhere = { followsFileWork: false, bringsOfficeFile: false };

    it.each([
      'Change the banana quantity to 10 in fruit.xlsx.',
      'Set the banana quantity in fruit.xlsx to 10.',
      'Change bananas to 10 in the fruit workbook.',
      'Add a total to that spreadsheet.',
      'Make a copy of fruit.xlsx with a total.',
    ])('by a request that names or points at one, however late: %s', (request) => {
      expect(changesEarlierOfficeFile(request, files, elsewhere)).toBe(true);
    });

    it.each([
      'Set bananas to 10.',
      'Update my budget spreadsheet with a July row.',
      'Change the title and make a new tab.',
    ])('by any change while the turns before were work on a file: %s', (request) => {
      expect(changesEarlierOfficeFile(request, files, atWork)).toBe(true);
      expect(changesEarlierOfficeFile(request, files, elsewhere)).toBe(false);
    });

    it.each([
      'Make a slide deck about how to improve sales.',
      'I need you to make a poem about spring.',
      'What is a data set?',
      'Why is June lower than May?',
      'Change June in q3-budget.xlsx.',
    ])('but not by a new thing, a question or another file: %s', (request) => {
      expect(changesEarlierOfficeFile(request, files, atWork)).toBe(false);
    });

    it('but not by a change of a file the person brings along', () => {
      const bringing = { followsFileWork: true, bringsOfficeFile: true };
      expect(changesEarlierOfficeFile('Shorten the document.', files, bringing)).toBe(false);
      expect(changesEarlierOfficeFile('Add this to fruit.xlsx.', files, bringing)).toBe(true);
      expect(changesEarlierOfficeFile('Shorten it.', [], atWork)).toBe(false);
    });
  });
});
