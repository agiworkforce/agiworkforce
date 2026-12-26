import { beforeEach, describe, expect, it, vi } from 'vitest';

type ApiAuthModule = typeof import('@/lib/api-auth');
type ApprovalsModule = typeof import('@/lib/improvement/console/approvals');
type AgentsModule = typeof import('@/lib/improvement/agents');
type AreasModule = typeof import('@/lib/improvement/console/areas');
type CsrfModule = typeof import('@/lib/csrf');
type DeliveryModule = typeof import('@/lib/improvement/delivery');
type LoggerModule = typeof import('@/lib/logger');
type NeonDbModule = typeof import('@/lib/server/neon-db');
type RateLimitModule = typeof import('@/lib/rate-limit');
type ReportChangesModule = typeof import('@/lib/improvement/console/report-changes');
type SecurityAuditModule = typeof import('@/lib/security-audit');
type StaffAccessModule = typeof import('@/lib/server/staff-access');
type TasksModule = typeof import('@/lib/improvement/tasks');

const mocks = vi.hoisted(() => ({
  withRateLimit: vi.fn(),
  requireCsrfToken: vi.fn(),
  logSecurityEvent: vi.fn(),
  recordAuditEvent: vi.fn(),
  tx: { tag: 'transaction' },
  transaction: vi.fn(),
  changeReport: vi.fn(),
  cancelTask: vi.fn(),
  retryTask: vi.fn(),
  listApprovals: vi.fn(),
  readApprovalForDecision: vi.fn(),
  decideApproval: vi.fn(),
  updateAgent: vi.fn(),
  listAgents: vi.fn(),
  readPausedAreas: vi.fn(),
  pauseArea: vi.fn(),
  resumeArea: vi.fn(),
}));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerModule>()),
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));
vi.mock('@/lib/api-auth', async (importOriginal) => ({
  ...(await importOriginal<ApiAuthModule>()),
  getClerkAuthUser: vi.fn(),
  assertAccountActive: vi.fn(async () => undefined),
}));
vi.mock('@/lib/server/staff-access', async (importOriginal) => ({
  ...(await importOriginal<StaffAccessModule>()),
  resolveStaffContext: vi.fn(),
}));
vi.mock('@/lib/rate-limit', async (importOriginal) => ({
  ...(await importOriginal<RateLimitModule>()),
  withRateLimit: mocks.withRateLimit,
}));
vi.mock('@/lib/csrf', async (importOriginal) => ({
  ...(await importOriginal<CsrfModule>()),
  requireCsrfToken: mocks.requireCsrfToken,
}));
vi.mock('@/lib/security-audit', async (importOriginal) => ({
  ...(await importOriginal<SecurityAuditModule>()),
  logSecurityEvent: mocks.logSecurityEvent,
  recordAuditEvent: mocks.recordAuditEvent,
}));
vi.mock('@/lib/server/neon-db', async (importOriginal) => ({
  ...(await importOriginal<NeonDbModule>()),
  getNeonDb: () => ({ transaction: mocks.transaction }),
}));
vi.mock('@/lib/improvement/console/report-changes', async (importOriginal) => ({
  ...(await importOriginal<ReportChangesModule>()),
  changeReport: mocks.changeReport,
}));
vi.mock('@/lib/improvement/tasks', async (importOriginal) => ({
  ...(await importOriginal<TasksModule>()),
  cancelTask: mocks.cancelTask,
  retryTask: mocks.retryTask,
}));
vi.mock('@/lib/improvement/console/approvals', async (importOriginal) => ({
  ...(await importOriginal<ApprovalsModule>()),
  listApprovals: mocks.listApprovals,
  readApprovalForDecision: mocks.readApprovalForDecision,
}));
vi.mock('@/lib/improvement/delivery', async (importOriginal) => ({
  ...(await importOriginal<DeliveryModule>()),
  decideApproval: mocks.decideApproval,
  pauseArea: mocks.pauseArea,
  resumeArea: mocks.resumeArea,
}));
vi.mock('@/lib/improvement/agents', async (importOriginal) => ({
  ...(await importOriginal<AgentsModule>()),
  listAgents: mocks.listAgents,
  updateAgent: mocks.updateAgent,
}));
vi.mock('@/lib/improvement/console/areas', async (importOriginal) => ({
  ...(await importOriginal<AreasModule>()),
  readPausedAreas: mocks.readPausedAreas,
}));

import { actAs, userIdOf } from '@/app/api/admin/__tests__/staff-actors';
import {
  improvementAgentResource,
  improvementApprovalResource,
  improvementAreaResource,
} from '@/features/admin/lib/step-up-resources';
import { StaleAgentVersionError } from '@/lib/improvement/agents';
import { ApprovalCommitChangedError } from '@/lib/improvement/delivery';

import { PATCH as changeAgentRoute } from '../agents/[key]/route';
import { POST as decideRoute } from '../approvals/[approvalId]/route';
import { POST as changeAreaRoute } from '../areas/[area]/route';
import { PATCH as changeReportRoute } from '../reports/[reportId]/route';
import { POST as changeTaskRoute } from '../tasks/[taskId]/route';
import { HEAD, ID, OTHER_ID, at, request } from './route-setup';

const APPROVE = { decision: 'approved', headSha: HEAD, note: 'Good.' };

const changeReport = (body: unknown = { action: 'split' }) =>
  changeReportRoute(
    request(`/api/admin/improvement/reports/${ID}`, { method: 'PATCH', body }),
    at({ reportId: ID }),
  );
const changeTask = (body: unknown = { action: 'cancel' }) =>
  changeTaskRoute(
    request(`/api/admin/improvement/tasks/${ID}`, { method: 'POST', body }),
    at({ taskId: ID }),
  );
const decide = (body: unknown = APPROVE, proof?: Parameters<typeof request>[1]) =>
  decideRoute(
    request(`/api/admin/improvement/approvals/${ID}`, { method: 'POST', body, ...proof }),
    at({ approvalId: ID }),
  );
const changeAgent = (
  body: unknown = { expectedVersion: 0, enabled: false },
  proof?: Parameters<typeof request>[1],
) =>
  changeAgentRoute(
    request('/api/admin/improvement/agents/software_engineer', { method: 'PATCH', body, ...proof }),
    at({ key: 'software_engineer' }),
  );
const changeArea = (
  body: unknown = { action: 'pause', reason: 'A fix failed there.' },
  proof?: Parameters<typeof request>[1],
) =>
  changeAreaRoute(
    request('/api/admin/improvement/areas/composer', { method: 'POST', body, ...proof }),
    at({ area: 'composer' }),
  );

const reasonOf = async (response: Response) =>
  ((await response.json()) as { error?: { details?: { reason?: string } } }).error?.details?.reason;
const messageOf = async (response: Response) =>
  ((await response.json()) as { error?: { message?: string } }).error?.message;
const codeOf = async (response: Response) =>
  ((await response.json()) as { error?: { code?: string } }).error?.code;

beforeEach(() => {
  vi.clearAllMocks();
  actAs('ceo');
  mocks.withRateLimit.mockResolvedValue(null);
  mocks.requireCsrfToken.mockResolvedValue(null);
  mocks.logSecurityEvent.mockResolvedValue(undefined);
  mocks.transaction.mockImplementation((run: (tx: unknown) => Promise<unknown>) => run(mocks.tx));
  mocks.changeReport.mockResolvedValue({
    before: { state: 'analyzed', issueId: OTHER_ID },
    after: { state: 'analyzed', issueId: ID },
  });
  mocks.listApprovals.mockResolvedValue({ pending: [], decided: [], deployments: [] });
  mocks.readApprovalForDecision.mockResolvedValue({
    action: 'merge',
    riskClass: 'low',
    state: 'pending',
    headSha: HEAD,
  });
  mocks.updateAgent.mockResolvedValue({ key: 'software_engineer', version: 1 });
  mocks.readPausedAreas.mockResolvedValue([]);
  mocks.pauseArea.mockResolvedValue({ paused: true });
});

describe('deciding an approval', () => {
  const proofFor = (
    decision: 'approved' | 'rejected',
    head: string,
    actor: 'ceo' | 'engineering' = 'ceo',
  ) => ({
    proof: {
      actor,
      action: 'admin.improvement_approval' as const,
      resource: improvementApprovalResource(ID, decision, head),
    },
  });

  it('asks for a fresh proof before it approves', async () => {
    const response = await decide();
    expect(response.status).toBe(403);
    expect(await codeOf(response)).toBe('STEP_UP_REQUIRED');
    expect(mocks.decideApproval).not.toHaveBeenCalled();
  });

  it('refuses a proof given for another commit', async () => {
    expect((await decide(APPROVE, proofFor('approved', 'b'.repeat(40)))).status).toBe(403);
    expect(mocks.decideApproval).not.toHaveBeenCalled();
  });

  it('approves exactly the commit that was shown and records who did', async () => {
    const response = await decide(APPROVE, proofFor('approved', HEAD));
    expect(response.status).toBe(200);
    expect(mocks.decideApproval).toHaveBeenCalledWith(mocks.tx, {
      approvalId: ID,
      decision: 'approved',
      headSha: HEAD,
      note: 'Good.',
      actor: { kind: 'staff', id: userIdOf('ceo') },
      mayApproveHigh: true,
    });
    expect(mocks.logSecurityEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        details: expect.objectContaining({ action: 'improvement_merge_approved', target: ID }),
      }),
      { required: true, db: mocks.tx },
    );
  });

  it('turns a change down without a proof, because nothing gets through', async () => {
    expect((await decide({ decision: 'rejected', headSha: HEAD })).status).toBe(200);
    expect(mocks.decideApproval).toHaveBeenCalledWith(
      mocks.tx,
      expect.objectContaining({ decision: 'rejected' }),
    );
  });

  it.each([
    { action: 'merge', riskClass: 'high' },
    { action: 'start_fix', riskClass: 'high' },
    { action: 'deploy', riskClass: 'low' },
  ])('keeps $action at $riskClass risk from engineering, even with a proof', async (subject) => {
    actAs('engineering');
    mocks.readApprovalForDecision.mockResolvedValue({
      ...subject,
      state: 'pending',
      headSha: HEAD,
    });
    for (const body of [APPROVE, { decision: 'rejected', headSha: HEAD }]) {
      const response = await decide(body, proofFor('approved', HEAD, 'engineering'));
      expect(response.status).toBe(403);
      expect(await messageOf(response)).toMatch(/Only the CEO/);
    }
    expect(mocks.decideApproval).not.toHaveBeenCalled();
  });

  it('lets engineering merge a low-risk change, and says to the service it is not the CEO', async () => {
    actAs('engineering');
    expect((await decide(APPROVE, proofFor('approved', HEAD, 'engineering'))).status).toBe(200);
    expect(mocks.decideApproval).toHaveBeenCalledWith(
      mocks.tx,
      expect.objectContaining({ mayApproveHigh: false }),
    );
  });

  it('answers 409 when a newer commit arrived while the person was reading', async () => {
    mocks.decideApproval.mockRejectedValue(new ApprovalCommitChangedError('b'.repeat(40)));
    const response = await decide(APPROVE, proofFor('approved', HEAD));
    expect(response.status).toBe(409);
    expect(await reasonOf(response)).toBe('stale_version');
    expect(mocks.logSecurityEvent).not.toHaveBeenCalled();
  });

  it('finds no approval under an id nobody has', async () => {
    mocks.readApprovalForDecision.mockResolvedValue(null);
    expect((await decide()).status).toBe(404);
  });
});

describe('AI employees, areas and tasks', () => {
  const change = { expectedVersion: 2, dailyBudgetMicrousd: 1_000_000 };

  it('changes an AI employee only with a proof for exactly these values', async () => {
    expect((await changeAgent(change)).status).toBe(403);
    const proof = async (values: typeof change) => ({
      proof: {
        action: 'admin.improvement_agent' as const,
        resource: await improvementAgentResource('software_engineer', values),
      },
    });
    const more = await proof({ ...change, dailyBudgetMicrousd: 2_000_000 });
    expect((await changeAgent(change, more)).status).toBe(403);
    expect(mocks.updateAgent).not.toHaveBeenCalled();
    expect((await changeAgent(change, await proof(change))).status).toBe(200);
    expect(mocks.updateAgent).toHaveBeenCalledWith(mocks.tx, {
      key: 'software_engineer',
      change,
      actorUserId: userIdOf('ceo'),
    });
    mocks.updateAgent.mockRejectedValue(new StaleAgentVersionError(3));
    expect((await changeAgent(change, await proof(change))).status).toBe(409);
  });

  it('stops agents in an area at once and lets them back only with a proof', async () => {
    expect((await changeArea()).status).toBe(200);
    expect(mocks.pauseArea).toHaveBeenCalledWith(
      mocks.tx,
      expect.objectContaining({ area: 'composer', reason: 'A fix failed there.' }),
    );
    expect((await changeArea({ action: 'resume' })).status).toBe(403);
    expect(mocks.resumeArea).not.toHaveBeenCalled();
    const proof = {
      proof: {
        action: 'admin.improvement_agent' as const,
        resource: improvementAreaResource('composer'),
      },
    };
    expect((await changeArea({ action: 'resume' }, proof)).status).toBe(200);
    expect(mocks.resumeArea).toHaveBeenCalledWith(mocks.tx, {
      area: 'composer',
      actor: { kind: 'staff', id: userIdOf('ceo') },
    });
  });

  it('stops and repeats a task in the name of the person who asked', async () => {
    actAs('engineering');
    const by = { taskId: ID, actor: { kind: 'staff', id: userIdOf('engineering') } };
    expect((await changeTask()).status).toBe(200);
    expect(mocks.cancelTask).toHaveBeenCalledWith(mocks.tx, by);
    expect((await changeTask({ action: 'retry' })).status).toBe(200);
    expect(mocks.retryTask).toHaveBeenCalledWith(mocks.tx, by);
    expect(mocks.logSecurityEvent).toHaveBeenCalledTimes(2);
  });

  it('records where a corrected report was and where it is', async () => {
    actAs('support');
    expect((await changeReport({ action: 'move', issueId: ID })).status).toBe(200);
    expect(mocks.logSecurityEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        details: expect.objectContaining({
          actorRole: 'support',
          before: ['state="analyzed"', `issueId="${OTHER_ID}"`],
          after: ['state="analyzed"', `issueId="${ID}"`],
        }),
      }),
      expect.anything(),
    );
  });
});
