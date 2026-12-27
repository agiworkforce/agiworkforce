import { beforeEach, describe, expect, it, vi } from 'vitest';

type ApiAuthModule = typeof import('@/lib/api-auth');
type ApprovalsModule = typeof import('@/lib/improvement/console/approvals');
type AgentsModule = typeof import('@/lib/improvement/agents');
type AreasModule = typeof import('@/lib/improvement/console/areas');
type CsrfModule = typeof import('@/lib/csrf');
type DeliveryModule = typeof import('@/lib/improvement/delivery');
type IssueChangesModule = typeof import('@/lib/improvement/console/issue-changes');
type IssueDetailModule = typeof import('@/lib/improvement/console/issue-detail');
type IssuesModule = typeof import('@/lib/improvement/console/issues');
type LoggerModule = typeof import('@/lib/logger');
type NeonDbModule = typeof import('@/lib/server/neon-db');
type OverviewModule = typeof import('@/lib/improvement/console/overview');
type RateLimitModule = typeof import('@/lib/rate-limit');
type ReportChangesModule = typeof import('@/lib/improvement/console/report-changes');
type ReportsModule = typeof import('@/lib/improvement/console/reports');
type SecurityAuditModule = typeof import('@/lib/security-audit');
type StaffAccessModule = typeof import('@/lib/server/staff-access');
type TaskListModule = typeof import('@/lib/improvement/console/tasks');
type TasksModule = typeof import('@/lib/improvement/tasks');

const mocks = vi.hoisted(() => ({
  withRateLimit: vi.fn(),
  requireCsrfToken: vi.fn(),
  logSecurityEvent: vi.fn(),
  recordAuditEvent: vi.fn(),
  tx: { tag: 'transaction' },
  transaction: vi.fn(),
  readOverview: vi.fn(),
  listIssues: vi.fn(),
  readIssueDetail: vi.fn(),
  changeIssue: vi.fn(),
  assertMayBeAssigned: vi.fn(),
  listReports: vi.fn(),
  changeReport: vi.fn(),
  listTasks: vi.fn(),
  cancelTask: vi.fn(),
  retryTask: vi.fn(),
  listApprovals: vi.fn(),
  readApprovalForDecision: vi.fn(),
  decideApproval: vi.fn(),
  listAgents: vi.fn(),
  updateAgent: vi.fn(),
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
vi.mock('@/lib/improvement/console/overview', async (importOriginal) => ({
  ...(await importOriginal<OverviewModule>()),
  readOverview: mocks.readOverview,
}));
vi.mock('@/lib/improvement/console/issues', async (importOriginal) => ({
  ...(await importOriginal<IssuesModule>()),
  listIssues: mocks.listIssues,
}));
vi.mock('@/lib/improvement/console/issue-detail', async (importOriginal) => ({
  ...(await importOriginal<IssueDetailModule>()),
  readIssueDetail: mocks.readIssueDetail,
}));
vi.mock('@/lib/improvement/console/issue-changes', async (importOriginal) => ({
  ...(await importOriginal<IssueChangesModule>()),
  changeIssue: mocks.changeIssue,
  assertMayBeAssigned: mocks.assertMayBeAssigned,
}));
vi.mock('@/lib/improvement/console/reports', async (importOriginal) => ({
  ...(await importOriginal<ReportsModule>()),
  listReports: mocks.listReports,
}));
vi.mock('@/lib/improvement/console/report-changes', async (importOriginal) => ({
  ...(await importOriginal<ReportChangesModule>()),
  changeReport: mocks.changeReport,
}));
vi.mock('@/lib/improvement/console/tasks', async (importOriginal) => ({
  ...(await importOriginal<TaskListModule>()),
  listTasks: mocks.listTasks,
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

import {
  actAs,
  capabilityOf,
  expectCapabilityGate,
  userIdOf,
} from '@/app/api/admin/__tests__/staff-actors';
import { ImprovementCapabilityError } from '@/lib/improvement/capability';
import { IssueEvidenceMissingError, StaleIssueVersionError } from '@/lib/improvement/issue-service';

import { GET as listAgentsRoute } from '../agents/route';
import { PATCH as changeAgentRoute } from '../agents/[key]/route';
import { GET as listApprovalsRoute } from '../approvals/route';
import { POST as decideRoute } from '../approvals/[approvalId]/route';
import { GET as listAreasRoute } from '../areas/route';
import { POST as changeAreaRoute } from '../areas/[area]/route';
import { GET as listIssuesRoute } from '../issues/route';
import { GET as readIssueRoute, PATCH as changeIssueRoute } from '../issues/[issueId]/route';
import { GET as listReportsRoute } from '../reports/route';
import { PATCH as changeReportRoute } from '../reports/[reportId]/route';
import { GET as overviewRoute } from '../route';
import { GET as listTasksRoute } from '../tasks/route';
import { POST as changeTaskRoute } from '../tasks/[taskId]/route';
import { HEAD, ID, OTHER_ID, at, request } from './route-setup';

const NOTE = { action: 'note', expectedVersion: 3, note: 'Seen.' };
const APPROVE = { decision: 'approved', headSha: HEAD, note: 'Good.' };

const changeIssue = (body: unknown = NOTE, id = ID) =>
  changeIssueRoute(
    request(`/api/admin/improvement/issues/${id}`, { method: 'PATCH', body }),
    at({ issueId: id }),
  );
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

const READS: ReadonlyArray<[string, () => Promise<Response>, ReturnType<typeof vi.fn>]> = [
  ['admin/improvement', () => overviewRoute(request('/api/admin/improvement')), mocks.readOverview],
  [
    'admin/improvement/issues',
    () => listIssuesRoute(request('/api/admin/improvement/issues')),
    mocks.listIssues,
  ],
  [
    'admin/improvement/issues/[issueId]',
    () => readIssueRoute(request(`/api/admin/improvement/issues/${ID}`), at({ issueId: ID })),
    mocks.readIssueDetail,
  ],
  [
    'admin/improvement/reports',
    () => listReportsRoute(request('/api/admin/improvement/reports')),
    mocks.listReports,
  ],
  [
    'admin/improvement/tasks',
    () => listTasksRoute(request('/api/admin/improvement/tasks')),
    mocks.listTasks,
  ],
  [
    'admin/improvement/approvals',
    () => listApprovalsRoute(request('/api/admin/improvement/approvals')),
    mocks.listApprovals,
  ],
  [
    'admin/improvement/agents',
    () => listAgentsRoute(request('/api/admin/improvement/agents')),
    mocks.listAgents,
  ],
  [
    'admin/improvement/areas',
    () => listAreasRoute(request('/api/admin/improvement/areas')),
    mocks.readPausedAreas,
  ],
];

const WRITES: ReadonlyArray<
  ['PATCH' | 'POST', string, () => Promise<Response>, ReturnType<typeof vi.fn>]
> = [
  ['PATCH', 'admin/improvement/issues/[issueId]', changeIssue, mocks.changeIssue],
  ['PATCH', 'admin/improvement/reports/[reportId]', changeReport, mocks.changeReport],
  ['POST', 'admin/improvement/tasks/[taskId]', changeTask, mocks.cancelTask],
  ['POST', 'admin/improvement/approvals/[approvalId]', decide, mocks.decideApproval],
  ['PATCH', 'admin/improvement/agents/[key]', changeAgent, mocks.updateAgent],
  ['POST', 'admin/improvement/areas/[area]', changeArea, mocks.pauseArea],
];

const messageOf = async (response: Response) =>
  ((await response.json()) as { error?: { message?: string } }).error?.message;

beforeEach(() => {
  vi.clearAllMocks();
  actAs('ceo');
  mocks.withRateLimit.mockResolvedValue(null);
  mocks.requireCsrfToken.mockResolvedValue(null);
  mocks.logSecurityEvent.mockResolvedValue(undefined);
  mocks.recordAuditEvent.mockResolvedValue(undefined);
  mocks.transaction.mockImplementation((run: (tx: unknown) => Promise<unknown>) => run(mocks.tx));
  mocks.readOverview.mockResolvedValue({ attention: [] });
  mocks.listIssues.mockResolvedValue({ issues: [], nextCursor: null });
  mocks.readIssueDetail.mockResolvedValue({ id: ID });
  mocks.changeIssue.mockResolvedValue({
    before: { status: 'new' },
    after: { status: 'confirmed' },
  });
  mocks.assertMayBeAssigned.mockResolvedValue(undefined);
  mocks.listReports.mockResolvedValue({ reports: [], nextCursor: null });
  mocks.changeReport.mockResolvedValue({
    before: { state: 'analyzed', issueId: OTHER_ID },
    after: { state: 'analyzed', issueId: ID },
  });
  mocks.listTasks.mockResolvedValue({ tasks: [], nextCursor: null });
  mocks.listApprovals.mockResolvedValue({ pending: [], decided: [], deployments: [] });
  mocks.readApprovalForDecision.mockResolvedValue({
    action: 'merge',
    riskClass: 'low',
    state: 'pending',
    headSha: HEAD,
  });
  mocks.listAgents.mockResolvedValue([]);
  mocks.updateAgent.mockResolvedValue({ key: 'software_engineer', version: 1 });
  mocks.readPausedAreas.mockResolvedValue([]);
  mocks.pauseArea.mockResolvedValue({ paused: true });
});

describe('who may open and change product improvement', () => {
  it.each(READS)(
    'GET %s answers only the roles that hold its capability',
    async (route, call, read) => {
      const alone = () => {
        read.mockClear();
        return call();
      };
      await expectCapabilityGate(capabilityOf('GET', route), alone, () =>
        expect(read).not.toHaveBeenCalled(),
      );
    },
  );

  it.each(WRITES)(
    '%s %s answers only the roles that hold its capability, and refuses before it writes',
    async (method, route, call, write) => {
      const alone = () => {
        for (const mock of [write, mocks.requireCsrfToken, mocks.transaction]) mock.mockClear();
        return call();
      };
      await expectCapabilityGate(capabilityOf(method, route), alone, () => {
        expect(write).not.toHaveBeenCalled();
        expect(mocks.requireCsrfToken).not.toHaveBeenCalled();
        expect(mocks.transaction).not.toHaveBeenCalled();
      });
    },
  );

  it.each(WRITES)(
    '%s %s writes nothing without the CSRF token',
    async (_method, _route, call, write) => {
      mocks.requireCsrfToken.mockResolvedValue(new Response(null, { status: 403 }));
      expect((await call()).status).toBe(403);
      expect(write).not.toHaveBeenCalled();
      expect(mocks.transaction).not.toHaveBeenCalled();
    },
  );

  it.each([...READS.map(([, call]) => call), ...WRITES.map(([, , call]) => call)])(
    'stops at the limit for one person, in the console’s own bucket',
    async (call) => {
      mocks.withRateLimit.mockResolvedValue(new Response(null, { status: 429 }));
      expect((await call()).status).toBe(429);
      expect(mocks.withRateLimit).toHaveBeenCalledWith(
        expect.anything(),
        'admin-improvement',
        `user:${userIdOf('ceo')}`,
      );
      expect(mocks.transaction).not.toHaveBeenCalled();
    },
  );
});

describe('reading', () => {
  it.each([
    () => listIssuesRoute(request('/api/admin/improvement/issues?group=everything')),
    () => listIssuesRoute(request('/api/admin/improvement/issues?severity=urgent')),
    () => listReportsRoute(request('/api/admin/improvement/reports?issueId=1')),
    () => listTasksRoute(request('/api/admin/improvement/tasks?extra=1')),
  ])('refuses a filter it does not know', async (call) => {
    expect((await call()).status).toBe(400);
    expect(mocks.listIssues).not.toHaveBeenCalled();
    expect(mocks.listReports).not.toHaveBeenCalled();
  });

  it('records a page that quotes people as staff access, once for the same page', async () => {
    mocks.listReports.mockResolvedValue({
      reports: [
        { id: ID, source: { message: 'words' } },
        { id: OTHER_ID, source: null },
      ],
      nextCursor: 'next',
    });
    const read = (query: string) =>
      listReportsRoute(request(`/api/admin/improvement/reports${query}`));
    actAs('support');
    await read('?group=needs_person');
    await read('?group=needs_person');
    expect(mocks.recordAuditEvent).toHaveBeenCalledTimes(1);
    expect(mocks.recordAuditEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: userIdOf('support'),
        eventType: 'data_accessed',
        detail: expect.objectContaining({
          resourceType: 'feedback',
          count: 1,
          actorRole: 'support',
        }),
      }),
    );
    await read('?group=needs_person&cursor=next');
    expect(mocks.recordAuditEvent).toHaveBeenCalledTimes(2);
  });

  it('shows nobody’s words when the reading could not be recorded, and tries again', async () => {
    mocks.listReports.mockResolvedValue({
      reports: [{ id: ID, source: { message: 'private words' } }],
      nextCursor: null,
    });
    actAs('support');
    const read = () =>
      listReportsRoute(
        request('/api/admin/improvement/reports?group=needs_person&origin=feedback'),
      );
    mocks.recordAuditEvent.mockRejectedValueOnce(new Error('audit store down'));
    const refused = await read();
    expect(refused.status).toBeGreaterThanOrEqual(500);
    expect(await refused.text()).not.toContain('private words');

    expect((await read()).status).toBe(200);
    expect(mocks.recordAuditEvent).toHaveBeenCalledTimes(2);
    expect(mocks.recordAuditEvent).toHaveBeenLastCalledWith(
      expect.objectContaining({ required: true }),
    );
  });

  it('finds no problem under a word that is no id, without asking the database', async () => {
    const response = await readIssueRoute(
      request('/api/admin/improvement/issues/x'),
      at({ issueId: 'x' }),
    );
    expect(response.status).toBe(404);
    expect(mocks.readIssueDetail).not.toHaveBeenCalled();
  });
});

describe('changing a problem', () => {
  it('writes the change and its record in one transaction', async () => {
    expect((await changeIssue()).status).toBe(200);
    expect(mocks.changeIssue).toHaveBeenCalledWith(
      mocks.tx,
      expect.objectContaining({ issueId: ID, change: NOTE, actorUserId: userIdOf('ceo') }),
    );
    expect(mocks.logSecurityEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: userIdOf('ceo'),
        eventType: 'admin_action',
        details: expect.objectContaining({
          action: 'improvement_issue_note',
          target: ID,
          before: ['status="new"'],
          after: ['status="confirmed"'],
        }),
      }),
      { required: true, db: mocks.tx },
    );
  });

  it('answers 409 with the version it has now when the page was old', async () => {
    mocks.changeIssue.mockRejectedValue(new StaleIssueVersionError(9));
    const response = await changeIssue();
    expect(response.status).toBe(409);
    const body = (await response.json()) as { error: { details: unknown } };
    expect(body.error.details).toEqual({ reason: 'stale_version', currentVersion: 9 });
    expect(mocks.logSecurityEvent).not.toHaveBeenCalled();
  });

  it('says what evidence is missing', async () => {
    mocks.changeIssue.mockRejectedValue(new IssueEvidenceMissingError('merged', 'a merged fix'));
    const response = await changeIssue();
    expect(response.status).toBe(400);
    expect(await messageOf(response)).toBe('That needs a merged fix first.');
  });

  it('tells a person whose role stops short who can do it', async () => {
    mocks.changeIssue.mockRejectedValue(new ImprovementCapabilityError('improvement.approve_high'));
    const response = await changeIssue();
    expect(response.status).toBe(403);
    expect(await messageOf(response)).toMatch(/Only the CEO/);

    mocks.changeIssue.mockRejectedValue(
      new ImprovementCapabilityError('improvement.configure', ['composer']),
    );
    const paused = await changeIssue();
    expect(paused.status).toBe(403);
    expect(await messageOf(paused)).toMatch(/Agents are stopped in composer\. Only the CEO/);
  });

  it('checks the person a problem is given to before anything is locked', async () => {
    const assign = { action: 'assign', expectedVersion: 3, assigneeUserId: 'user_someone' };
    mocks.assertMayBeAssigned.mockRejectedValue(new Error('unreachable'));
    expect((await changeIssue(assign)).status).toBe(500);
    expect(mocks.transaction).not.toHaveBeenCalled();
  });

  it.each([
    { action: 'delete', expectedVersion: 1 },
    { action: 'note', expectedVersion: 1, note: '' },
    { action: 'note', note: 'No version' },
    null,
  ])('refuses the body %j', async (body) => {
    expect((await changeIssue(body)).status).toBe(400);
    expect(mocks.transaction).not.toHaveBeenCalled();
  });
});
