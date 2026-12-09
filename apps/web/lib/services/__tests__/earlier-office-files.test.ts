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
  listEarlierOfficeFiles,
  loadEarlierOfficeFile,
  type EarlierOfficeFileScope,
} from '../earlier-office-files';
import { generateManagedOfficeFile } from '../managed-office-file-service';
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
        const [userId, organizationId, conversationId, origin, limit] = params as [
          string,
          string | null,
          string,
          string,
          number,
        ];
        return rows
          .filter(
            (row) =>
              row.user_id === userId &&
              row.organization_id === organizationId &&
              row.conversation_id === conversationId &&
              row.deleted_at === null &&
              row.metadata['origin'] === origin,
          )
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
  ])('is recognised: %s', (text) => {
    expect(asksToChangeEarlierOfficeFile(text)).toBe(true);
  });

  it.each(['What is a Word document?', 'Write me a poem about primes.'])(
    'is not raised by: %s',
    (text) => {
      expect(asksToChangeEarlierOfficeFile(text)).toBe(false);
    },
  );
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
    expect(edited.message).toContain('full new version');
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
