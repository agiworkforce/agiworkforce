import { describe, expect, it } from 'vitest';
import type { SharedArtifact } from '@agiworkforce/types';
import {
  cloudCopiesWithinBudget,
  combineWithAccountCopy,
  editStart,
  emptyArtifactRecord,
  mergeArtifactRecords,
  pendingEditKnows,
  artifactFingerprint,
  type ArtifactRecordState,
  type PendingArtifactEdit,
} from '../artifact-record';
import type { CloudArtifact } from '../artifact-sync';

function artifact(content: string, over: Partial<SharedArtifact> = {}): SharedArtifact {
  return {
    id: 'a1',
    type: 'document',
    title: 'Plan',
    content,
    language: 'markdown',
    version: 1,
    createdAt: '2026-12-01T00:00:00.000Z',
    conversationId: 'c1',
    ...over,
  };
}

function cloud(id: string, content: string, serverVersion: string): CloudArtifact {
  return { ...artifact(content, { id }), metadata: { serverVersion } };
}

const pending = (over: Partial<PendingArtifactEdit> = {}): PendingArtifactEdit => ({
  baseVersion: '5',
  basis: 'start',
  sent: [],
  ...over,
});

function record(
  entries: ReadonlyArray<{ versions: SharedArtifact[]; pending?: PendingArtifactEdit }>,
  over: Partial<ArtifactRecordState> = {},
): ArtifactRecordState {
  const state = { ...emptyArtifactRecord('user-1'), ...over };
  for (const entry of entries) {
    const live = entry.versions.slice(-1)[0]!;
    state.artifacts = [...state.artifacts, live];
    state.versionsById = { ...state.versionsById, [live.id]: entry.versions };
    if (entry.pending) state.pendingById = { ...state.pendingById, [live.id]: entry.pending };
  }
  return state;
}

describe('the account copies and the cursor that stands for them', () => {
  const copies = [cloud('c', 'x'.repeat(900), '30'), cloud('a', 'x', '10'), cloud('b', 'x', '20')];

  it('keeps the cursor while every copy fits', () => {
    expect(cloudCopiesWithinBudget(copies, '40', 100_000).cursor).toBe('40');
  });

  it('takes the cursor back to just before the first copy that is left out', () => {
    const kept = cloudCopiesWithinBudget(copies, '40', 1_000);
    expect(kept.cloudArtifacts.map(({ id }) => id)).toEqual(['a', 'b']);
    expect(kept.cursor).toBe('29');
  });

  it('starts from the beginning when no copy fits', () => {
    expect(cloudCopiesWithinBudget([cloud('a', 'x', '1')], '40', 0)).toEqual({
      cloudArtifacts: [],
      cursor: '0',
    });
  });
});

describe('two tabs writing one record', () => {
  const first = artifact('first');
  const base = record([{ versions: [first] }]);

  it('takes the change of whichever tab made one', () => {
    const edited = record([
      { versions: [first, artifact('edited', { version: 2 })], pending: pending() },
    ]);
    for (const merged of [
      mergeArtifactRecords(base, base, edited),
      mergeArtifactRecords(base, edited, base),
    ]) {
      expect(merged.artifacts[0]?.content).toBe('edited');
      expect(merged.pendingById['a1']).toBeDefined();
    }
  });

  it('reaches the same result in both tabs when both changed it, with the later text shown', () => {
    const left = record([
      {
        versions: [first, artifact('left', { version: 2, updatedAt: '2026-12-02T00:00:00.000Z' })],
        pending: pending(),
      },
    ]);
    const right = record([
      {
        versions: [first, artifact('right', { version: 2, updatedAt: '2026-12-03T00:00:00.000Z' })],
        pending: pending(),
      },
    ]);
    const inLeft = mergeArtifactRecords(base, left, right);
    const inRight = mergeArtifactRecords(base, right, left);

    expect(inLeft).toEqual(inRight);
    expect(inLeft.versionsById['a1']?.map(({ content }) => content)).toEqual([
      'first',
      'left',
      'right',
    ]);
    expect(pendingEditKnows(inLeft.pendingById['a1']!, cloud('a1', 'left', '6'))).toBe(true);
  });

  it('keeps the name from one tab and the text from the other', () => {
    const renamed = record([
      { versions: [artifact('first', { title: 'Renamed' })], pending: pending() },
    ]);
    const edited = record([
      { versions: [first, artifact('edited', { version: 2 })], pending: pending() },
    ]);
    for (const merged of [
      mergeArtifactRecords(base, renamed, edited),
      mergeArtifactRecords(base, edited, renamed),
    ]) {
      expect(merged.artifacts[0]).toMatchObject({ title: 'Renamed', content: 'edited' });
      expect(merged.versionsById['a1']?.slice(-1)[0]).toEqual(merged.artifacts[0]);
    }
  });

  it('counts an edit as saved once one tab heard so', () => {
    const versions = [first, artifact('edited', { version: 2 })];
    const waiting = record([{ versions, pending: pending() }]);
    const saved = record([{ versions }]);
    expect(mergeArtifactRecords(waiting, waiting, saved).pendingById).toEqual({});
    expect(mergeArtifactRecords(base, waiting, saved).pendingById).toEqual({});
  });

  it('lets a removal stand unless the other tab has an unsent edit of it', () => {
    const removed = record([]);
    expect(mergeArtifactRecords(base, removed, base).artifacts).toEqual([]);
    expect(mergeArtifactRecords(base, base, removed).artifacts).toEqual([]);
    const edited = record([
      { versions: [first, artifact('edited', { version: 2 })], pending: pending() },
    ]);
    expect(mergeArtifactRecords(base, edited, removed).artifacts).toHaveLength(1);
  });

  it('keeps the furthest cursor with the copies of both', () => {
    const merged = mergeArtifactRecords(
      base,
      record([], { cursor: '9', cloudArtifacts: [cloud('x', 'old', '7')] }),
      record([], {
        cursor: '12',
        cloudArtifacts: [cloud('x', 'new', '11'), cloud('y', 'other', '12')],
      }),
    );
    expect(merged.cursor).toBe('12');
    expect(merged.cloudArtifacts.map(({ content }) => content)).toEqual(['new', 'other']);
  });
});

describe('an edit here and a change on another device', () => {
  const edit = pending(editStart(artifact('start')));

  it('go together when one is of the name and the other of the text', () => {
    const cloudText = artifact('their text');
    expect(combineWithAccountCopy(edit, artifact('start', { title: 'Mine' }), cloudText)).toEqual({
      title: 'Mine',
      content: 'their text',
      language: 'markdown',
    });
    expect(
      combineWithAccountCopy(edit, artifact('my text'), artifact('start', { title: 'Theirs' })),
    ).toMatchObject({ title: 'Theirs', content: 'my text' });
  });

  it('are left to the person when both changed the same thing, or the start is not known', () => {
    expect(combineWithAccountCopy(edit, artifact('my text'), artifact('their text'))).toBeNull();
    expect(
      combineWithAccountCopy(
        pending(),
        artifact('start', { title: 'Mine' }),
        artifact('their text'),
      ),
    ).toBeNull();
  });
});

it('knows the account copy an edit started from, and one it sent itself', () => {
  const start = cloud('a1', 'start', '5');
  const sent = cloud('a1', 'sent', '6');
  const edit = pending({ basis: artifactFingerprint(start), sent: [artifactFingerprint(sent)] });
  expect(pendingEditKnows(edit, start)).toBe(true);
  expect(pendingEditKnows(edit, sent)).toBe(true);
  expect(pendingEditKnows(edit, cloud('a1', 'someone else', '7'))).toBe(false);
});
