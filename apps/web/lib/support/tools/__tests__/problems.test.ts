import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  IMPROVEMENT_CUSTOMER_STATUSES,
  type ReportedProblem,
} from '@agiworkforce/cloud-contracts/improvement';

type ReporterModule = typeof import('@/lib/improvement/reporter');

const mocks = vi.hoisted(() => ({ list: vi.fn() }));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/improvement/reporter', async (importOriginal) => ({
  ...(await importOriginal<ReporterModule>()),
  listReportedProblems: mocks.list,
}));

import { problemsStatusTool } from '../read/problems';
import type { SupportToolContext, SupportToolRow } from '../types';

const context = {
  db: {},
  subject: { conversationId: 'c1', ticketId: null, accountUserId: 'user_1' },
  now: new Date('2026-12-26T10:00:00Z'),
} as unknown as SupportToolContext;

const problem = (overrides: Partial<ReportedProblem>): ReportedProblem => ({
  reportId: 'r1',
  subject: 'The export is empty',
  surface: 'desktop',
  reportedAt: '2026-12-20T10:00:00.000Z',
  status: 'received',
  releasedVersion: null,
  mayReportStillHappening: false,
  ...overrides,
});

async function meaningOf(overrides: Partial<ReportedProblem>): Promise<string> {
  mocks.list.mockResolvedValue([problem(overrides)]);
  const outcome = await problemsStatusTool.run(context, {});
  const rows = outcome.findings['problems'] as readonly SupportToolRow[];
  return String(rows[0]?.['meaning']);
}

beforeEach(() => vi.clearAllMocks());

describe('what a reported problem’s status is said to mean', () => {
  it.each(IMPROVEMENT_CUSTOMER_STATUSES)(
    'never says a change is released for their app when none was seen there: %s',
    async (status) => {
      const meaning = await meaningOf({ status });
      expect(meaning).not.toBe('undefined');
      expect(meaning).not.toMatch(/released for this app/);
    },
  );

  it('says so once a build with the change was seen on their app', async () => {
    for (const status of ['fix_released', 'fixed'] as const) {
      expect(await meaningOf({ status, releasedVersion: '1.4.0' })).toMatch(
        /^A change is released for this app/,
      );
    }
  });

  it('does not read a closed report as a fixed one', async () => {
    expect(await meaningOf({ status: 'closed' })).toMatch(/not known to be fixed/);
  });
});
