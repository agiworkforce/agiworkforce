import { beforeEach, describe, expect, it, vi } from 'vitest';

type ObjectBackupModule = typeof import('./object-backup');
type ObjectBackupQueueModule = typeof import('./object-backup-queue');
type ObjectStorageModule = typeof import('./object-storage');
type LoggerModule = typeof import('@/lib/logger');
type LifecycleModule = typeof import('./project-knowledge-lifecycle');
type KnowledgeStorageModule = typeof import('./project-knowledge-object-storage');

const TARGET = { store: {}, bucket: 'agi-backup', region: 'us-west-1', endpoint: 'https://backup' };

const state = vi.hoisted(() => ({
  configured: true,
  stored: new Set<string>(),
  copies: new Set<string>(),
  refuses: new Set<string>(),
  queueDown: false,
  due: [] as string[],
}));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerModule>()),
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));
vi.mock('./object-storage', async (importOriginal) => ({
  ...(await importOriginal<ObjectStorageModule>()),
  isObjectStorageConfigured: () => true,
  isPrivateObjectStorageConfigured: () => true,
  deleteObject: async (key: string) => void state.stored.delete(key),
  deletePrivateObject: async (key: string) => void state.stored.delete(key),
}));
vi.mock('./object-backup-queue', async (importOriginal) => ({
  ...(await importOriginal<ObjectBackupQueueModule>()),
  forgetQueuedBackups: async () => undefined,
}));
vi.mock('./object-backup', async (importOriginal) => ({
  ...(await importOriginal<ObjectBackupModule>()),
  resolveObjectBackupTarget: () => (state.configured ? TARGET : null),
  deleteBackupObject: async (key: string) => {
    if (state.refuses.has(key)) throw new Error('backup store refused');
    return state.copies.delete(key) ? 'deleted' : 'absent';
  },
  forgetBackupReplicas: async (keys: readonly string[]) => keys.length,
  queueBackupDeletions: async (keys: readonly string[]) => {
    if (state.queueDown) throw new Error('database down');
    state.due.push(...keys);
  },
}));
vi.mock('./project-knowledge-object-storage', async (importOriginal) => ({
  ...(await importOriginal<KnowledgeStorageModule>()),
  createProjectKnowledgeCleanupPlan: () => ({
    targets: { private: 'main' },
    remove: async ({ objectKey }: { objectKey: string }) => void state.stored.delete(objectKey),
  }),
}));
vi.mock('./project-knowledge-lifecycle', async (importOriginal) => ({
  ...(await importOriginal<LifecycleModule>()),
  reconcileProjectKnowledgeObject: async (
    _db: unknown,
    input: {
      remove: (target: { name: string; location: string; objectKey: string }) => Promise<void>;
    },
  ) => {
    await input.remove({ name: 'private', location: 'main', objectKey: SOURCE });
    return { status: 'deleted', confirmed: ['private'] };
  },
}));

import { deleteStoredMediaObjects, sealedChatAttachmentPathname } from './media-storage';
import { runProjectKnowledgeCleanup } from './project-knowledge-cleanup';

const IMAGE = `private-media/image/${'a'.repeat(32)}/0f6f9d3e-2f8c-4a63-9f0f-6a0a3a3e2b11.png`;
const UPLOAD = 'chat-attachments/user-abc/1700000000000_abcdefghijklm.png';
const SEALED = sealedChatAttachmentPathname(UPLOAD);
const OLD_PUBLIC = 'media/user_1/old.png';
const SOURCE = 'knowledge-files/projects/p1/brief.pdf';

function hold(...keys: string[]) {
  for (const key of keys) {
    state.stored.add(key);
    state.copies.add(key);
  }
}

beforeEach(() => {
  state.configured = true;
  state.queueDown = false;
  for (const set of [state.stored, state.copies, state.refuses]) set.clear();
  state.due.length = 0;
});

describe('the backup copy of a file that is deleted for good', () => {
  it('goes in the purge that removes the file, whatever kind of file it is', async () => {
    hold(SEALED, UPLOAD, OLD_PUBLIC, IMAGE);

    const result = await deleteStoredMediaObjects([SEALED, OLD_PUBLIC, IMAGE]);

    expect(result).toEqual({ deleted: 3, failedPathnames: [] });
    expect([...state.stored]).toEqual([]);
    expect([...state.copies]).toEqual([]);
  });

  it('is put at the head of the next sweep when the backup store refuses', async () => {
    hold(OLD_PUBLIC);
    state.refuses.add(OLD_PUBLIC);

    const result = await deleteStoredMediaObjects([OLD_PUBLIC]);

    expect(result).toEqual({ deleted: 1, failedPathnames: [] });
    expect(state.due).toEqual([OLD_PUBLIC]);
  });

  it('keeps the file on the purge list when the refusal cannot be written down', async () => {
    hold(OLD_PUBLIC);
    state.refuses.add(OLD_PUBLIC);
    state.queueDown = true;

    await expect(deleteStoredMediaObjects([OLD_PUBLIC])).resolves.toEqual({
      deleted: 0,
      failedPathnames: [OLD_PUBLIC],
    });
  });

  it('changes nothing about a deletion where no backup bucket is configured', async () => {
    hold(OLD_PUBLIC);
    state.refuses.add(OLD_PUBLIC);
    state.configured = false;

    await expect(deleteStoredMediaObjects([OLD_PUBLIC])).resolves.toEqual({
      deleted: 1,
      failedPathnames: [],
    });
    expect(state.due).toEqual([]);
  });

  it('goes with a project file when its cleanup job removes the object', async () => {
    hold(SOURCE);
    const signal = new AbortController().signal;

    await runProjectKnowledgeCleanup({
      signal,
      db: {
        query: async () => [
          {
            state: 'queued',
            origin_region: null,
            origin_known: true,
            cancel_requested_at: null,
            held: false,
          },
        ],
      },
      job: {
        id: 'job-1',
        workerId: 'worker-1',
        userId: null,
        organizationId: null,
        originRegion: null,
        payload: { fingerprint: 'a'.repeat(64) },
      },
    } as never);

    expect([...state.stored]).toEqual([]);
    expect([...state.copies]).toEqual([]);
  });
});
