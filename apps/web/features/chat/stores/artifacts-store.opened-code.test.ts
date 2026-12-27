import { beforeEach, describe, expect, it } from 'vitest';
import type { ArtifactWireDelta } from '@agiworkforce/cloud-contracts';
import { removeArtifactDraft, writeArtifactDraft } from '../lib/artifact-drafts';
import { useArtifactsStore } from './artifacts-store';

const RECORD_KEY = 'agi-artifacts-store';
const CHAT = '11111111-1111-4111-8111-111111111111';
const ANSWER = '22222222-2222-4222-8222-222222222222';
const CODE = {
  id: '33333333-3333-4333-8333-333333333333',
  type: 'code' as const,
  title: 'print("hello")',
  language: 'python',
  content: 'print("hello")',
};

const store = () => useArtifactsStore.getState();
const open = () => store().openCodeForEditing(ANSWER, CODE, CHAT);
const pushed = () =>
  store()
    .collectArtifactPushBatch()
    .map(({ id, content }) => [id, content]);
const inThisBrowser = () => (localStorage.getItem(RECORD_KEY) ?? '').includes(CODE.id);

beforeEach(() => {
  store().clearArtifacts();
  removeArtifactDraft(CODE.id);
});

describe('code opened from an answer', () => {
  it('is on show in the editor and nowhere else while nobody has changed it', () => {
    open();

    expect(store().selectedArtifactId).toBe(CODE.id);
    expect(store().editRequestedArtifactId).toBe(CODE.id);
    expect(store().getConversationArtifacts(CHAT)).toMatchObject([
      { id: CODE.id, onlyOpened: true },
    ]);
    expect(store().getMessageArtifacts(ANSWER)).toEqual([]);
    expect(pushed()).toEqual([]);
    expect(inThisBrowser()).toBe(false);
  });

  it.each([
    ['a word is typed', () => store().keepOpenedCode(CODE.id), 'print("hello")'],
    ['a change is saved', () => store().saveArtifactEdit(CODE.id, 'print("bye")'), 'print("bye")'],
    ['it is renamed', () => store().renameArtifact(CODE.id, 'Greeting'), 'print("hello")'],
  ])('becomes a file of the chat when %s', (_what, change, content) => {
    open();
    change();

    expect(
      store()
        .getMessageArtifacts(ANSWER)
        .map(({ id }) => id),
    ).toEqual([CODE.id]);
    expect(store().getMessageArtifacts(ANSWER)[0]?.onlyOpened).toBeUndefined();
    expect(pushed()).toEqual([[CODE.id, content]]);
    expect(inThisBrowser()).toBe(true);
  });

  it('is a file at once where words typed before are still waiting in this browser', () => {
    writeArtifactDraft(CODE.id, 'print("half', CODE.content);
    open();
    expect(
      store()
        .getMessageArtifacts(ANSWER)
        .map(({ id }) => id),
    ).toEqual([CODE.id]);
    expect(inThisBrowser()).toBe(true);
  });

  it('is the saved file again when it was changed before', () => {
    open();
    store().saveArtifactEdit(CODE.id, 'print("bye")');
    open();
    expect(store().getMessageArtifacts(ANSWER)).toMatchObject([{ content: 'print("bye")' }]);
  });

  it('gives way to the copy the account already has of it', () => {
    open();
    const saved: ArtifactWireDelta = {
      id: CODE.id,
      conversation_id: CHAT,
      message_id: ANSWER,
      title: CODE.title,
      artifact_type: 'code',
      language: 'python',
      content: 'print("from the other computer")',
      current_version: 2,
      pinned: false,
      tags: [],
      created_at: '2026-07-17T00:00:00.000Z',
      updated_at: '2026-07-17T00:01:00.000Z',
      deleted_at: null,
      server_version: '12',
    };
    store().applyCloudArtifactDeltas([saved]);
    expect(store().getMessageArtifacts(ANSWER)).toMatchObject([{ content: saved.content }]);
    expect(pushed()).toEqual([]);
  });

  it('keeps what another tab wrote about the same code', () => {
    open();
    store().saveArtifactEdit(CODE.id, 'print("bye")');
    const theirs = localStorage.getItem(RECORD_KEY)!;
    store().clearArtifacts();
    open();

    localStorage.setItem(RECORD_KEY, theirs);
    window.dispatchEvent(new StorageEvent('storage', { key: RECORD_KEY, newValue: theirs }));

    expect(store().getMessageArtifacts(ANSWER)).toMatchObject([{ content: 'print("bye")' }]);
    expect(inThisBrowser()).toBe(true);
    store().keepOpenedCode('something else');
    expect(localStorage.getItem(RECORD_KEY)).toContain('bye');
  });
});
