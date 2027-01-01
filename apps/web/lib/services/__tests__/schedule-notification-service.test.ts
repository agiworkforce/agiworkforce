import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  query: vi.fn(),
  sendPush: vi.fn(),
  sendEmail: vi.fn(),
  record: vi.fn(),
}));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', () => ({
  logger: { debug: vi.fn(), error: vi.fn(), info: vi.fn(), warn: vi.fn() },
}));
vi.mock('../push-notification-service', async (importOriginal) => ({
  ...(await importOriginal<ImportedModule0>()),
  sendPushToUser: (...args: unknown[]) => mocks.sendPush(...args),
}));
vi.mock('../notification-service', () => ({
  recordNotification: (...args: unknown[]) => mocks.record(...args),
}));
vi.mock('../notification-email-service', () => ({
  sendScheduleCompletionEmail: (...args: unknown[]) => mocks.sendEmail(...args),
}));

const {
  loadSchedulePreferences,
  notifyScheduleCompleted,
  scheduleQuietHoursType,
  SCHEDULE_PUSH_PREFERENCE_KEY,
  SCHEDULE_EMAIL_PREFERENCE_KEY,
} = await import('../schedule-notification-service');

const callerDb = { query: mocks.query } as never;

const notice = {
  userId: 'user-1',
  taskId: 'task-1',
  taskName: 'Daily report',
  status: 'success' as const,
};

function preferences(value: unknown, email: string | null = 'user@example.test') {
  mocks.query.mockResolvedValue([{ notifications: value, email }]);
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.sendPush.mockResolvedValue({ sent: 1, invalidated: 0 });
  mocks.sendEmail.mockResolvedValue({ delivered: true, providerMessageId: 'msg-1' });
  mocks.record.mockResolvedValue({ recorded: true });
  preferences({ [SCHEDULE_PUSH_PREFERENCE_KEY]: true });
});

describe('notifyScheduleCompleted, consent', () => {
  it('sends when the user enabled it', async () => {
    const result = await notifyScheduleCompleted(callerDb, notice);

    expect(result.pushed).toBe(true);
    expect(mocks.sendPush).toHaveBeenCalledWith(
      'user-1',
      expect.objectContaining({ title: expect.any(String) }),
      expect.anything(),
    );
  });

  it('keeps the mobile-push opt-in mobile: a browser is not notified off it', async () => {
    await notifyScheduleCompleted(callerDb, notice);

    expect(mocks.sendPush.mock.calls[0]?.[2]).toEqual({ expo: true, web: false });
  });

  it('sends push and email when the preference is absent, as they are on by default', async () => {
    preferences({});

    await expect(notifyScheduleCompleted(callerDb, notice)).resolves.toEqual({
      pushed: true,
      emailed: true,
    });
  });

  it('records the in-app feed row whatever the push and email opt-ins say', async () => {
    preferences({});

    await notifyScheduleCompleted(callerDb, { ...notice, status: 'failed', runId: 'run-9' });

    expect(mocks.record).toHaveBeenCalledWith(callerDb, {
      userId: 'user-1',
      category: 'schedule',
      severity: 'error',
      title: 'Scheduled task failed',
      message: '“Daily report” failed.',
      target: { kind: 'schedule', id: 'task-1' },
      dedupeKey: 'schedule-run:run-9',
    });
  });

  it('pushes by default when the account has no settings row, with no address to email', async () => {
    mocks.query.mockResolvedValue([{ notifications: {}, email: null }]);

    await expect(notifyScheduleCompleted(callerDb, notice)).resolves.toEqual({
      pushed: true,
      emailed: false,
    });
    expect(mocks.sendEmail).not.toHaveBeenCalled();
  });

  it('sends nothing when the account profile disappears before delivery', async () => {
    mocks.query.mockResolvedValue([]);
    await expect(notifyScheduleCompleted(callerDb, notice)).resolves.toEqual({
      pushed: false,
      emailed: false,
    });
    expect(mocks.record).not.toHaveBeenCalled();
    expect(mocks.sendPush).not.toHaveBeenCalled();
    expect(mocks.sendEmail).not.toHaveBeenCalled();
  });

  it('sends nothing once the user turned both channels off', async () => {
    preferences({ [SCHEDULE_PUSH_PREFERENCE_KEY]: false, [SCHEDULE_EMAIL_PREFERENCE_KEY]: false });

    await expect(notifyScheduleCompleted(callerDb, notice)).resolves.toEqual({
      pushed: false,
      emailed: false,
    });
  });

  it('fails CLOSED when settings cannot be read', async () => {
    mocks.query.mockRejectedValue(new Error('db down'));

    await expect(notifyScheduleCompleted(callerDb, notice)).resolves.toEqual({
      pushed: false,
      emailed: false,
    });
    expect(mocks.sendPush).not.toHaveBeenCalled();
  });
});

describe('notifyScheduleCompleted, content', () => {
  it('names failure as failure', async () => {
    await notifyScheduleCompleted(callerDb, { ...notice, status: 'failed' });

    const message = mocks.sendPush.mock.calls[0]![1] as { title: string; body: string };
    expect(message.title).toMatch(/failed/i);
    expect(message.body).toContain('Daily report');
  });

  it('distinguishes a timeout', async () => {
    await notifyScheduleCompleted(callerDb, { ...notice, status: 'timeout' });

    expect((mocks.sendPush.mock.calls[0]![1] as { body: string }).body).toMatch(/timed out/i);
  });

  it('carries deep-link material but never task output', async () => {
    await notifyScheduleCompleted(callerDb, notice);

    const message = mocks.sendPush.mock.calls[0]![1] as { data: Record<string, string> };
    expect(message.data).toEqual({ type: 'schedule_run', taskId: 'task-1' });
  });

  it.each([
    ['awaiting_approval', 'agent_approval_needed'],
    ['failed', 'agent_failed'],
    ['timeout', 'agent_failed'],
    ['success', undefined],
  ] as const)('judges a %s notice for quiet hours as %s', async (status, expected) => {
    expect(scheduleQuietHoursType(status)).toBe(expected);

    await notifyScheduleCompleted(callerDb, { ...notice, status });

    const message = mocks.sendPush.mock.calls[0]![1] as {
      data: Record<string, string>;
      quietHoursType?: string;
    };
    expect(message.quietHoursType).toBe(expected);
    expect(message.data['type']).toBe('schedule_run');
  });

  it('truncates a very long task name', async () => {
    await notifyScheduleCompleted(callerDb, { ...notice, taskName: 'x'.repeat(200) });

    const body = (mocks.sendPush.mock.calls[0]![1] as { body: string }).body;
    expect(body.length).toBeLessThan(120);
    expect(body).toContain('…');
  });

  it('says nothing for a run the user cancelled themselves', async () => {
    await expect(
      notifyScheduleCompleted(callerDb, { ...notice, status: 'cancelled' }),
    ).resolves.toEqual({
      pushed: false,
      emailed: false,
    });
    expect(mocks.sendPush).not.toHaveBeenCalled();
    expect(mocks.record).not.toHaveBeenCalled();
  });
});

describe('notifyScheduleCompleted, never throws', () => {
  it('swallows a push failure', async () => {
    mocks.sendPush.mockRejectedValue(new Error('expo down'));
    preferences({ [SCHEDULE_PUSH_PREFERENCE_KEY]: true, [SCHEDULE_EMAIL_PREFERENCE_KEY]: false });

    await expect(notifyScheduleCompleted(callerDb, notice)).resolves.toEqual({
      pushed: false,
      emailed: false,
    });
  });

  it('reports not-pushed when no device accepted it', async () => {
    mocks.sendPush.mockResolvedValue({ sent: 0, invalidated: 1 });
    preferences({ [SCHEDULE_PUSH_PREFERENCE_KEY]: true });

    await expect(notifyScheduleCompleted(callerDb, notice)).resolves.toMatchObject({
      pushed: false,
    });
  });

  it('still emails when push fails', async () => {
    mocks.sendPush.mockRejectedValue(new Error('expo down'));
    preferences({
      [SCHEDULE_PUSH_PREFERENCE_KEY]: true,
      [SCHEDULE_EMAIL_PREFERENCE_KEY]: true,
    });

    await expect(notifyScheduleCompleted(callerDb, notice)).resolves.toEqual({
      pushed: false,
      emailed: true,
    });
  });

  it('still pushes when email fails', async () => {
    mocks.sendEmail.mockRejectedValue(new Error('resend down'));
    preferences({
      [SCHEDULE_PUSH_PREFERENCE_KEY]: true,
      [SCHEDULE_EMAIL_PREFERENCE_KEY]: true,
    });

    await expect(notifyScheduleCompleted(callerDb, notice)).resolves.toEqual({
      pushed: true,
      emailed: false,
    });
  });

  it('sends no email when the account has no address', async () => {
    preferences(
      { [SCHEDULE_PUSH_PREFERENCE_KEY]: false, [SCHEDULE_EMAIL_PREFERENCE_KEY]: true },
      null,
    );

    await expect(notifyScheduleCompleted(callerDb, notice)).resolves.toEqual({
      pushed: false,
      emailed: false,
    });
    expect(mocks.sendEmail).not.toHaveBeenCalled();
  });
});

describe('per-routine notification policy', () => {
  it.each(['success', 'failed', 'awaiting_approval', 'paused', 'skipped'] as const)(
    'suppresses a disabled %s event, including its feed row',
    async (status) => {
      mocks.query.mockResolvedValue([
        {
          notifications: {},
          email: 'user@example.test',
          schedule_notifications: { onSuccess: false, onFailure: false, onApproval: false },
        },
      ]);
      expect(await notifyScheduleCompleted(callerDb, { ...notice, status })).toEqual({
        pushed: false,
        emailed: false,
      });
      expect(mocks.record).not.toHaveBeenCalled();
      expect(mocks.sendPush).not.toHaveBeenCalled();
      expect(mocks.sendEmail).not.toHaveBeenCalled();
    },
  );

  it('intersects routine channels with account consent', async () => {
    mocks.query.mockResolvedValue([
      {
        notifications: { [SCHEDULE_PUSH_PREFERENCE_KEY]: false },
        email: 'user@example.test',
        schedule_notifications: { email: false, push: true },
      },
    ]);
    expect(await notifyScheduleCompleted(callerDb, notice)).toEqual({
      pushed: false,
      emailed: false,
    });
    expect(mocks.record).toHaveBeenCalledTimes(1);
    expect(mocks.query.mock.calls[0]?.[1]).toEqual(['user-1', 'task-1']);
  });

  it('does not redeliver a duplicate notification event', async () => {
    mocks.record.mockResolvedValue({ recorded: false });
    expect(await notifyScheduleCompleted(callerDb, { ...notice, runId: 'same-run' })).toEqual({
      pushed: false,
      emailed: false,
    });
    expect(mocks.sendPush).not.toHaveBeenCalled();
    expect(mocks.sendEmail).not.toHaveBeenCalled();
  });

  it('fails closed on invalid persisted routine preferences', async () => {
    mocks.query.mockResolvedValue([
      { notifications: {}, email: 'user@example.test', schedule_notifications: { push: 'yes' } },
    ]);
    expect(await notifyScheduleCompleted(callerDb, notice)).toEqual({
      pushed: false,
      emailed: false,
    });
    expect(mocks.record).not.toHaveBeenCalled();
  });
  it('reports an unreadable preference store instead of answering as an opt-out', async () => {
    mocks.query.mockRejectedValue(new Error('db down'));
    await expect(loadSchedulePreferences(callerDb, 'user-1', notice)).rejects.toThrow('db down');
  });

  it('answers as disabled, without throwing, for invalid stored routine settings', async () => {
    mocks.query.mockResolvedValue([
      { notifications: {}, email: 'user@example.test', schedule_notifications: { push: 'yes' } },
    ]);
    await expect(loadSchedulePreferences(callerDb, 'user-1', notice)).resolves.toEqual({
      push: false,
      email: false,
      email_address: null,
      enabled: false,
    });
  });

  it('delivers from preferences the caller already read, without a second read', async () => {
    mocks.query.mockRejectedValue(new Error('db down'));
    await expect(
      notifyScheduleCompleted(callerDb, notice, {
        email: false,
        preferences: { push: true, email: false, email_address: null, enabled: true },
      }),
    ).resolves.toEqual({ pushed: true, emailed: false });
    expect(mocks.query).not.toHaveBeenCalled();
    expect(mocks.record).toHaveBeenCalledTimes(1);
  });

  it('does not revive notifications for a deleted or inaccessible routine', async () => {
    mocks.query.mockResolvedValue([
      { notifications: {}, email: 'user@example.test', schedule_exists: false },
    ]);
    expect(await notifyScheduleCompleted(callerDb, notice)).toEqual({
      pushed: false,
      emailed: false,
    });
    expect(mocks.record).not.toHaveBeenCalled();
    expect(mocks.sendPush).not.toHaveBeenCalled();
    expect(mocks.sendEmail).not.toHaveBeenCalled();
  });
});

type ImportedModule0 = typeof import('../push-notification-service');

describe('notifyScheduleCompleted, where a notice opens', () => {
  const CHAT = '5f2d9c1e-8a4b-4c3d-9e2f-1a2b3c4d5e6f';

  function taskChat(chat: string | null) {
    mocks.query.mockResolvedValue([
      { notifications: {}, email: 'user@example.test', schedule_chat_id: chat },
    ]);
  }

  it('opens the task chat from the feed, the push and the email while the chat is live', async () => {
    taskChat(CHAT);

    await notifyScheduleCompleted(callerDb, { ...notice, runId: 'run-1' });

    expect(mocks.record).toHaveBeenCalledWith(
      callerDb,
      expect.objectContaining({ target: { kind: 'chat', id: CHAT } }),
    );
    expect(mocks.sendPush.mock.calls[0]?.[1]).toMatchObject({
      data: { type: 'schedule_run', taskId: 'task-1', conversationId: CHAT },
    });
    expect(mocks.sendEmail.mock.calls[0]?.[0]).toMatchObject({
      scheduleUrl: expect.stringMatching(new RegExp(`/open/chat/${CHAT}$`)),
    });
    expect(mocks.query).toHaveBeenCalledTimes(1);
    const [sql] = mocks.query.mock.calls[0] as [string];
    expect(sql).toContain(
      'join public.web_conversations chat on chat.id = st.answer_conversation_id',
    );
    expect(sql).toContain('chat.deleted_at is null and chat.archived = false');
  });

  it.each(['failed', 'timeout'] as const)(
    'opens a %s run on the task, where its reason is, because the chat holds only answers',
    async (status) => {
      taskChat(CHAT);

      await notifyScheduleCompleted(callerDb, { ...notice, status, runId: 'run-2' });

      expect(mocks.record).toHaveBeenCalledWith(
        callerDb,
        expect.objectContaining({ target: { kind: 'schedule', id: 'task-1' } }),
      );
      expect(mocks.sendEmail.mock.calls[0]?.[0]).toMatchObject({
        scheduleUrl: expect.stringMatching(/\/open\/schedule\/task-1$/),
      });
    },
  );

  it('falls back to the schedule when the task has no live chat', async () => {
    taskChat(null);

    await notifyScheduleCompleted(callerDb, { ...notice, runId: 'run-3' });

    expect(mocks.record).toHaveBeenCalledWith(
      callerDb,
      expect.objectContaining({ target: { kind: 'schedule', id: 'task-1' } }),
    );
    expect(mocks.sendPush.mock.calls[0]?.[1]).toMatchObject({
      data: { type: 'schedule_run', taskId: 'task-1' },
    });
    expect(mocks.sendPush.mock.calls[0]?.[1].data).not.toHaveProperty('conversationId');
    expect(mocks.sendEmail.mock.calls[0]?.[0]).toMatchObject({
      scheduleUrl: expect.stringMatching(/\/open\/schedule\/task-1$/),
    });
  });

  it('sends an approval notice to the schedule, where Approve and Deny are', async () => {
    taskChat(CHAT);

    await notifyScheduleCompleted(callerDb, {
      ...notice,
      status: 'awaiting_approval',
      runId: 'run-5',
      approvalStep: 1,
    });

    expect(mocks.record).toHaveBeenCalledWith(
      callerDb,
      expect.objectContaining({ target: { kind: 'schedule', id: 'task-1' } }),
    );
    expect(mocks.sendPush.mock.calls[0]?.[1].data).not.toHaveProperty('conversationId');
  });

  it.each([true, false])(
    'says whether new events still start runs while an approval waits (triggers on: %s)',
    async (startsOnEvents) => {
      mocks.query.mockResolvedValue([
        { notifications: {}, email: 'user@example.test', starts_on_events: startsOnEvents },
      ]);

      await notifyScheduleCompleted(callerDb, {
        ...notice,
        status: 'awaiting_approval',
        runId: 'run-6',
        approvalSummary: 'send a message',
      });

      const { message } = mocks.record.mock.calls[0]?.[1] as { message: string };
      expect(message).toContain('approve or deny: send a message.');
      expect(message.includes('New events still start runs')).toBe(startsOnEvents);
      expect(message.includes('is paused')).toBe(!startsOnEvents);
      expect(mocks.sendEmail.mock.calls[0]?.[0]).toMatchObject({ startsOnEvents });
    },
  );

  it('uses the chat in preferences the caller already read', async () => {
    mocks.query.mockRejectedValue(new Error('db down'));

    await notifyScheduleCompleted(callerDb, notice, {
      email: false,
      preferences: { push: true, email: false, email_address: null, enabled: true, chatId: CHAT },
    });

    expect(mocks.query).not.toHaveBeenCalled();
    expect(mocks.sendPush.mock.calls[0]?.[1]).toMatchObject({
      data: { conversationId: CHAT },
    });
  });
});

// WEB-SCHEDULE-CANCELLATION-NOTIFICATION-01
describe('notifyScheduleCompleted, a paused schedule or a skipped run', () => {
  it('says the credit cap paused the schedule, under its own key, and links the schedule', async () => {
    preferences({});

    await notifyScheduleCompleted(callerDb, {
      ...notice,
      status: 'paused',
      reason: 'credit_cap_reached',
      runId: 'run-7',
    });

    expect(mocks.record).toHaveBeenCalledWith(
      callerDb,
      expect.objectContaining({
        title: 'Scheduled task paused',
        message: expect.stringContaining('credit cap'),
        severity: 'warning',
        target: { kind: 'schedule', id: 'task-1' },
        dedupeKey: 'schedule-run:run-7:paused',
      }),
    );
    expect(mocks.sendPush.mock.calls[0]?.[1]).toMatchObject({ quietHoursType: 'agent_failed' });
    expect(mocks.sendEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        status: 'paused',
        reason: 'credit_cap_reached',
        idempotencyKey: 'schedule-email:run-7:paused',
      }),
    );
  });

  it('says why a run was skipped without repeating the refusal it carried', async () => {
    preferences({});

    await notifyScheduleCompleted(callerDb, {
      ...notice,
      status: 'skipped',
      reason: 'secret_handling_blocked',
      runId: 'run-8',
    });

    expect(mocks.record).toHaveBeenCalledWith(
      callerDb,
      expect.objectContaining({
        title: 'Scheduled task skipped',
        message: expect.stringContaining('secret'),
        dedupeKey: 'schedule-run:run-8',
      }),
    );
  });

  it('says a schedule past the plan allowance is paused and how to run it again', async () => {
    preferences({});

    await notifyScheduleCompleted(callerDb, {
      ...notice,
      status: 'skipped',
      reason: 'plan_schedule_limit',
      runId: 'run-9',
    });

    expect(mocks.record).toHaveBeenCalledWith(
      callerDb,
      expect.objectContaining({
        title: 'Scheduled task skipped',
        message: expect.stringMatching(
          /more active scheduled tasks than your plan allows.*paused.*Pause or delete another schedule/,
        ),
        dedupeKey: 'schedule-run:run-9',
      }),
    );
  });

  it('says a one-time task missed by over a day is paused, and that a new time alone does not run it', async () => {
    preferences({});

    await notifyScheduleCompleted(callerDb, {
      ...notice,
      status: 'skipped',
      reason: 'missed_by_over_a_day',
      runId: 'run-10',
    });

    expect(mocks.record).toHaveBeenCalledWith(
      callerDb,
      expect.objectContaining({
        message: expect.stringMatching(
          /more than a day late.*paused.*new time, then turn it back on/,
        ),
      }),
    );
  });

  it('judges a pause and a skip against quiet hours as failures', () => {
    expect(scheduleQuietHoursType('paused')).toBe('agent_failed');
    expect(scheduleQuietHoursType('skipped')).toBe('agent_failed');
  });
});
