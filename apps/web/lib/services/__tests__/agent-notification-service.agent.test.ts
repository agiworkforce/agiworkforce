import { beforeEach, describe, expect, it, vi } from 'vitest';

type LoggerModule = typeof import('@/lib/logger');
type NotificationServiceModule = typeof import('../notification-service');
type PushNotificationServiceModule = typeof import('../push-notification-service');
type CustomAgentServiceModule = typeof import('../custom-agent-service');

const mocks = vi.hoisted(() => ({
  query: vi.fn(),
  sendPush: vi.fn(),
  record: vi.fn(),
  post: vi.fn(),
  thread: vi.fn(),
}));

type ProductAnalyticsModule = typeof import('@/lib/server/product-analytics');

vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerModule>()),
  logger: { debug: vi.fn(), error: vi.fn(), info: vi.fn(), warn: vi.fn() },
}));
vi.mock('../notification-service', async (importOriginal) => ({
  ...(await importOriginal<NotificationServiceModule>()),
  recordNotification: (...args: unknown[]) => mocks.record(...args),
}));
vi.mock('../push-notification-service', async (importOriginal) => ({
  ...(await importOriginal<PushNotificationServiceModule>()),
  sendPushToUser: (...args: unknown[]) => mocks.sendPush(...args),
}));
vi.mock('@/lib/agents/agent-thread-cards', () => ({
  postAgentThreadCard: (...args: unknown[]) => mocks.post(...args),
}));
vi.mock('../custom-agent-service', async (importOriginal) => ({
  ...(await importOriginal<CustomAgentServiceModule>()),
  readAgentThread: (...args: unknown[]) => mocks.thread(...args),
}));
vi.mock('@/lib/server/product-analytics', async (importOriginal) => ({
  ...(await importOriginal<ProductAnalyticsModule>()),
  trackProductAnalyticsEvent: vi.fn(),
}));

const { notifyAgentRunEvent, agentPushWanted } = await import('../agent-notification-service');

const AGENT_ID = '0190a000-0000-7000-8000-0000000000a1';
const THREAD_ID = '0190a000-0000-7000-8000-0000000000c1';
const RUN_ID = '0190a000-0000-7000-8000-000000000001';
const db = { query: mocks.query } as never;

const notice = {
  userId: 'user-1',
  runId: RUN_ID,
  event: 'approval_required' as const,
  toolName: 'execute_code',
};

function runRow(patch: Record<string, unknown> = {}) {
  return {
    agent_id: AGENT_ID,
    state: 'awaiting_approval',
    work_mode: 'agiwork',
    title: 'Weekly report',
    ...patch,
  };
}

function database(run: Record<string, unknown> | null) {
  mocks.query.mockImplementation(async (sql: string) =>
    sql.includes('cloud_agent_runs') ? (run ? [run] : []) : [{ notifications: {} }],
  );
}

function threadLevel(notifyLevel: 'all' | 'needs_me' | 'off') {
  mocks.thread.mockResolvedValue({
    agentId: AGENT_ID,
    conversationId: THREAD_ID,
    settings: { notifyLevel, memoryEnabled: true, usesAccountMemory: true },
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.sendPush.mockResolvedValue({ sent: 1, invalidated: 0 });
  mocks.record.mockResolvedValue({ recorded: true, failed: false });
  mocks.post.mockResolvedValue({
    status: 'posted',
    conversationId: THREAD_ID,
    messageId: '0190a000-0000-7000-8000-0000000000d1',
  });
  database(runRow());
  threadLevel('needs_me');
});

describe('agentPushWanted', () => {
  it.each([
    ['off', 'needs_you', false],
    ['off', 'failed', false],
    ['off', 'done', false],
    ['needs_me', 'needs_you', true],
    ['needs_me', 'ready_for_review', true],
    ['needs_me', 'failed', true],
    ['needs_me', 'done', false],
    ['all', 'needs_you', true],
    ['all', 'done', true],
  ] as const)('at %s level, %s sends: %s', (level, outcome, expected) => {
    expect(agentPushWanted(level, outcome)).toBe(expected);
  });
});

describe('an agent run that needs the person', () => {
  it('posts a question card to the thread and sends one push that opens that thread', async () => {
    await expect(notifyAgentRunEvent(db, notice)).resolves.toEqual({ pushed: true });

    expect(mocks.post).toHaveBeenCalledWith(db, {
      agentId: AGENT_ID,
      userId: 'user-1',
      card: {
        kind: 'question',
        source: { type: 'run', runId: RUN_ID },
        title: 'Weekly report',
        summary: 'Your agent is waiting for you to approve: Run code.',
        status: 'needs_input',
        link: `/open/work/${RUN_ID}`,
      },
    });
    expect(mocks.sendPush).toHaveBeenCalledTimes(1);
    const data = mocks.sendPush.mock.calls[0]?.[1].data;
    expect(data).toEqual({
      type: 'agent_approval_needed',
      priority: 'high',
      agentId: AGENT_ID,
      conversationId: THREAD_ID,
      target: 'chat',
      targetId: THREAD_ID,
    });
  });

  it('records the notice against the agent, with the agent as its target', async () => {
    await notifyAgentRunEvent(db, notice);

    expect(mocks.record).toHaveBeenCalledWith(
      db,
      expect.objectContaining({
        category: 'agent_run',
        target: { kind: 'agent', id: AGENT_ID },
        agentId: AGENT_ID,
      }),
    );
  });

  it('sends no push when the person set the agent to Off, but the thread still gets the card', async () => {
    threadLevel('off');

    await expect(notifyAgentRunEvent(db, notice)).resolves.toEqual({ pushed: false });

    expect(mocks.post).toHaveBeenCalledTimes(1);
    expect(mocks.record).toHaveBeenCalledTimes(1);
    expect(mocks.sendPush).not.toHaveBeenCalled();
  });

  it('asks for the level of the person the run belongs to', async () => {
    await notifyAgentRunEvent(db, notice);

    expect(mocks.thread).toHaveBeenCalledWith(db, AGENT_ID, 'user-1');
  });
});

describe('a chat turn of an agent that needs the person', () => {
  it('posts no card, and still sends a push that opens the thread at the person’s level', async () => {
    database(runRow({ work_mode: 'chat' }));

    await expect(notifyAgentRunEvent(db, notice)).resolves.toEqual({ pushed: true });

    expect(mocks.post).not.toHaveBeenCalled();
    expect(mocks.sendPush.mock.calls[0]?.[1].data).toMatchObject({
      agentId: AGENT_ID,
      conversationId: THREAD_ID,
    });
    expect(mocks.record).toHaveBeenCalledWith(
      db,
      expect.objectContaining({ target: { kind: 'agent', id: AGENT_ID }, agentId: AGENT_ID }),
    );
  });

  it('sends no push at Off', async () => {
    database(runRow({ work_mode: 'chat' }));
    threadLevel('off');

    await expect(notifyAgentRunEvent(db, notice)).resolves.toEqual({ pushed: false });
  });

  it('keeps the notice it always had when the person has no thread', async () => {
    database(runRow({ work_mode: 'chat' }));
    mocks.thread.mockResolvedValue(null);

    await notifyAgentRunEvent(db, notice);

    expect(mocks.record).toHaveBeenCalledWith(
      db,
      expect.objectContaining({ target: { kind: 'work', id: RUN_ID } }),
    );
  });
});

describe('a finished agent run', () => {
  const finished = { ...notice, event: 'completed' as const, toolName: null };

  it('posts a result card and stays quiet at the default level when nothing is left to review', async () => {
    database(runRow({ state: 'completed' }));

    await expect(notifyAgentRunEvent(db, finished)).resolves.toEqual({ pushed: false });

    expect(mocks.post.mock.calls[0]?.[1].card).toMatchObject({ kind: 'result', status: 'done' });
    expect(mocks.record).toHaveBeenCalledTimes(1);
  });

  it('sends a push when it is ready for review', async () => {
    database(runRow({ state: 'ready_for_review' }));

    await expect(notifyAgentRunEvent(db, finished)).resolves.toEqual({ pushed: true });

    expect(mocks.post.mock.calls[0]?.[1].card).toMatchObject({ status: 'ready_for_review' });
  });

  it('sends a push when the person asked to hear everything', async () => {
    database(runRow({ state: 'completed' }));
    threadLevel('all');

    await expect(notifyAgentRunEvent(db, finished)).resolves.toEqual({ pushed: true });
  });

  it('sends a push for a failure at the default level', async () => {
    database(runRow({ state: 'failed' }));

    await expect(notifyAgentRunEvent(db, { ...finished, event: 'failed' })).resolves.toEqual({
      pushed: true,
    });

    expect(mocks.post.mock.calls[0]?.[1].card).toMatchObject({ kind: 'result', status: 'failed' });
  });

  it('sends nothing more when the result card was already posted', async () => {
    database(runRow({ state: 'ready_for_review' }));
    mocks.post.mockResolvedValue({
      status: 'duplicate',
      conversationId: THREAD_ID,
      messageId: '0190a000-0000-7000-8000-0000000000d1',
    });

    await expect(notifyAgentRunEvent(db, finished)).resolves.toEqual({ pushed: false });

    expect(mocks.sendPush).not.toHaveBeenCalled();
  });
});

describe('a run with no agent thread to report to', () => {
  it('keeps the notice it always had for a run no agent owns', async () => {
    database(runRow({ agent_id: null }));

    await notifyAgentRunEvent(db, notice);

    expect(mocks.post).not.toHaveBeenCalled();
    expect(mocks.record).toHaveBeenCalledWith(
      db,
      expect.objectContaining({ target: { kind: 'work', id: RUN_ID } }),
    );
    expect(mocks.sendPush.mock.calls[0]?.[1].data).toMatchObject({ runId: RUN_ID });
  });

  it('keeps the notice it always had when the agent has no thread to post to', async () => {
    mocks.post.mockResolvedValue({ status: 'no_thread' });

    await expect(notifyAgentRunEvent(db, notice)).resolves.toEqual({ pushed: true });

    expect(mocks.record).toHaveBeenCalledWith(
      db,
      expect.objectContaining({ target: { kind: 'work', id: RUN_ID } }),
    );
  });

  it('still tells the person when the card could not be written', async () => {
    mocks.post.mockRejectedValue(new Error('connection reset'));

    await expect(notifyAgentRunEvent(db, notice)).resolves.toEqual({ pushed: true });

    expect(mocks.record).toHaveBeenCalledTimes(1);
  });

  it('still tells the person when the run could not be looked up', async () => {
    mocks.query.mockImplementation(async (sql: string) => {
      if (sql.includes('cloud_agent_runs')) throw new Error('statement timeout');
      return [{ notifications: {} }];
    });

    await expect(notifyAgentRunEvent(db, notice)).resolves.toEqual({ pushed: true });

    expect(mocks.post).not.toHaveBeenCalled();
  });
});
