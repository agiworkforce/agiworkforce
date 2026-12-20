const mockFiles = new Set<string>();

jest.mock('expo-file-system/legacy', () => ({
  cacheDirectory: 'file:///app/Library/Caches/',
  readDirectoryAsync: jest.fn(async (dir: string) => {
    const prefix = dir.endsWith('/') ? dir : `${dir}/`;
    const names = new Set<string>();
    for (const file of mockFiles) {
      if (file.startsWith(prefix)) names.add(file.slice(prefix.length).split('/')[0]!);
    }
    if (names.size === 0) throw new Error('missing');
    return [...names];
  }),
  makeDirectoryAsync: jest.fn(async () => undefined),
  deleteAsync: jest.fn(async (uri: string) => {
    const target = uri.replace(/\/$/, '');
    for (const file of [...mockFiles]) {
      if (file === target || file.startsWith(`${target}/`)) mockFiles.delete(file);
    }
  }),
}));

import { attachmentCopyUri, clearPickerCopies, discardPickerCopy } from '../pickerCache';

const CACHE = 'file:///app/Library/Caches/';
const photo = `${CACHE}ImagePicker/A1.jpg`;
const otherPhoto = `${CACHE}ImagePicker/B2.jpg`;
const doc = `${CACHE}DocumentPicker/0F1E/report.pdf`;
const unrelated = `${CACHE}http-cache/entry`;
const stripped = `${CACHE}AttachmentCopies/attachment-1797-0.jpg`;
const pasted = `${CACHE}AttachmentCopies/pasted-1797.png`;
const olderStripped = `${CACHE}attachment-1700-0.png`;
const olderPasted = `${CACHE}pasted-1700.png`;
const unrelatedRootFile = `${CACHE}settings.json`;

beforeEach(() => {
  mockFiles.clear();
  for (const file of [
    photo,
    otherPhoto,
    doc,
    unrelated,
    stripped,
    pasted,
    olderStripped,
    olderPasted,
    unrelatedRootFile,
  ]) {
    mockFiles.add(file);
  }
});

describe('picker copies', () => {
  it('removes every photo and document copy at sign-out and leaves other cache alone', async () => {
    await clearPickerCopies();

    expect([...mockFiles].sort()).toEqual([unrelated, unrelatedRootFile].sort());
  });

  it('keeps only the copies a kept draft still points at', async () => {
    await clearPickerCopies([photo, doc, 'file:///elsewhere/x.jpg']);

    expect(mockFiles.has(photo)).toBe(true);
    expect(mockFiles.has(doc)).toBe(true);
    expect(mockFiles.has(otherPhoto)).toBe(false);
  });

  it('removes a single copy once it is no longer needed, and nothing outside the picker folders', async () => {
    await discardPickerCopy(otherPhoto);
    await discardPickerCopy(unrelated);
    await discardPickerCopy(`${CACHE}ImagePicker/../http-cache/entry`);

    expect(mockFiles.has(otherPhoto)).toBe(false);
    expect(mockFiles.has(unrelated)).toBe(true);
    expect(mockFiles.has(photo)).toBe(true);
  });

  it('keeps the cleaned images a kept draft uses, including one an earlier build left in the cache root', async () => {
    await clearPickerCopies([stripped, olderStripped]);

    expect(mockFiles.has(stripped)).toBe(true);
    expect(mockFiles.has(olderStripped)).toBe(true);
    expect(mockFiles.has(pasted)).toBe(false);
    expect(mockFiles.has(olderPasted)).toBe(false);
    expect(mockFiles.has(unrelatedRootFile)).toBe(true);
  });

  it('removes a cleaned image once it is sent or removed, wherever a build wrote it', async () => {
    await discardPickerCopy(stripped);
    await discardPickerCopy(olderPasted);
    await discardPickerCopy(unrelatedRootFile);

    expect(mockFiles.has(stripped)).toBe(false);
    expect(mockFiles.has(olderPasted)).toBe(false);
    expect(mockFiles.has(unrelatedRootFile)).toBe(true);
  });

  it('writes cleaned and pasted images where sign-out looks', async () => {
    expect(await attachmentCopyUri('pasted-1.png')).toBe(`${CACHE}AttachmentCopies/pasted-1.png`);
  });
});
