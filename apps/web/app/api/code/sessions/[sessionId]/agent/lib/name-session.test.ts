import { beforeEach, describe, expect, it, vi } from 'vitest';

const { mockAfter, mockGenerate, mockGet, mockIsProvisional, mockReplace } = vi.hoisted(() => ({
  mockAfter: vi.fn(),
  mockGenerate: vi.fn(),
  mockGet: vi.fn(),
  mockIsProvisional: vi.fn(),
  mockReplace: vi.fn(),
}));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', () => ({
  logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));
vi.mock('next/server', () => ({ after: mockAfter }));
vi.mock('@/app/api/chat/conversations/[id]/messages/lib/generate-title', () => ({
  generateTitle: mockGenerate,
}));
vi.mock('@/lib/services/cloud-code-session-service', () => ({
  getCloudCodeSession: mockGet,
  isProvisionalCloudCodeTitle: mockIsProvisional,
  replaceProvisionalCloudCodeSessionTitle: mockReplace,
}));

import { nameCodeSessionFromTask } from './name-session';

const OWNER = { userId: 'user-1', organizationId: null };
const input = { db: {} as never, owner: OWNER, sessionId: 'session-1', goal: 'make hello.py' };

async function settle(): Promise<void> {
  await nameCodeSessionFromTask(input);
}

beforeEach(() => {
  vi.clearAllMocks();
  mockGet.mockResolvedValue({ title: 'make hello.py' });
  mockIsProvisional.mockReturnValue(true);
  mockGenerate.mockResolvedValue('Hello script');
  mockReplace.mockResolvedValue(true);
});

describe('nameCodeSessionFromTask', () => {
  it('names a session still on its placeholder title through the chat title service', async () => {
    await settle();

    expect(mockGenerate).toHaveBeenCalledWith(
      expect.objectContaining({
        conversationId: 'session-1',
        userId: 'user-1',
        organizationId: null,
        content: 'make hello.py',
      }),
    );
    expect(mockReplace).toHaveBeenCalledWith(
      input.db,
      OWNER,
      'session-1',
      'make hello.py',
      'Hello script',
    );
  });

  it('makes no model call for a session whose title is already settled', async () => {
    mockIsProvisional.mockReturnValue(false);
    await settle();

    expect(mockGenerate).not.toHaveBeenCalled();
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it('keeps the placeholder when no title came back or the work failed', async () => {
    mockGenerate.mockResolvedValue(null);
    await settle();
    expect(mockReplace).not.toHaveBeenCalled();

    mockGenerate.mockRejectedValue(new Error('provider down'));
    await expect(settle()).resolves.toBeUndefined();
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it('hands the work to the framework and stops waiting for it after the bound', async () => {
    mockGenerate.mockReturnValue(new Promise(() => undefined));
    await nameCodeSessionFromTask(input, 5);

    expect(mockAfter).toHaveBeenCalledTimes(1);
    expect(mockReplace).not.toHaveBeenCalled();
  });
});
