import { beforeEach, describe, expect, it, vi } from 'vitest';
import type * as LoggerModule from '@/lib/logger';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<typeof LoggerModule>()),
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));
const mocks = vi.hoisted(() => ({ service: vi.fn(), person: vi.fn() }));
vi.mock('@/lib/server/neon-db', () => ({
  getNeonDb: () => ({ query: mocks.service }),

  getStripeWebhookDb: vi.fn(),
}));

import { assertWorkspacePurchaseAllowed } from '../billing-plan-change-gate';

const db = { query: mocks.person } as unknown as DatabaseAdapter;

function owns(workspace: { deletion_scheduled: boolean }) {
  mocks.person.mockResolvedValue([workspace]);
}

describe('buying seats for a workspace', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.person.mockResolvedValue([]);
    mocks.service.mockResolvedValue([]);
  });

  it('is refused while the buyer owns a workspace scheduled for deletion', async () => {
    owns({ deletion_scheduled: true });

    await expect(assertWorkspacePurchaseAllowed(db, 'owner-1', 'team')).rejects.toMatchObject({
      statusCode: 409,
      message: expect.stringContaining('Cancel the workspace deletion'),
    });
    expect(mocks.person).toHaveBeenCalledWith(expect.any(String), ['owner-1']);
  });

  it('is refused while someone else’s live plan pays for the workspace the buyer owns', async () => {
    owns({ deletion_scheduled: false });
    mocks.service.mockResolvedValue([{ status: 'active' }]);

    await expect(assertWorkspacePurchaseAllowed(db, 'owner-1', 'team')).rejects.toMatchObject({
      statusCode: 409,
      message: expect.stringContaining('already pays for your workspace'),
    });
    expect(mocks.service).toHaveBeenCalledWith(
      expect.stringContaining('subscription.user_id <> $1'),
      ['owner-1'],
    );
  });

  it.each([[{ status: 'canceled' }], undefined])(
    'goes ahead once that other plan has ended or left no record (%j)',
    async (row) => {
      owns({ deletion_scheduled: false });
      mocks.service.mockResolvedValue(row ? [row] : []);

      await expect(assertWorkspacePurchaseAllowed(db, 'owner-1', 'team')).resolves.toBeUndefined();
    },
  );

  it('goes ahead for a buyer with no workspace yet', async () => {
    await expect(assertWorkspacePurchaseAllowed(db, 'owner-1', 'team')).resolves.toBeUndefined();
    expect(mocks.service).not.toHaveBeenCalled();
  });

  it('never holds back a personal plan', async () => {
    owns({ deletion_scheduled: true });

    await expect(assertWorkspacePurchaseAllowed(db, 'owner-1', 'premium')).resolves.toBeUndefined();
    expect(mocks.person).not.toHaveBeenCalled();
  });

  it('takes no payment when the workspace could not be read', async () => {
    mocks.person.mockRejectedValue(new Error('connection lost'));

    await expect(assertWorkspacePurchaseAllowed(db, 'owner-1', 'team')).rejects.toMatchObject({
      statusCode: 503,
    });
  });
});
