import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as vscode from 'vscode';
import {
  FEEDBACK_REPORT_MAX_AGE_DAYS,
  FEEDBACK_REPORT_QUEUE_MAX,
  type FeedbackReportBody,
} from '@agiworkforce/cloud-contracts';

type ApiModule = typeof import('../utils/api');
type PlatformHeadersModule = typeof import('../platform/platformHeaders');

const session = vi.hoisted(() => ({ owner: 'editor:a' as string | undefined }));

vi.mock('../utils/api', async (importOriginal) => ({
  ...(await importOriginal<ApiModule>()),
  getAccountToken: async () => (session.owner === undefined ? undefined : `token-${session.owner}`),
  resolveAccountSessionOwner: async () => session.owner,
  isAccountSessionKey: (key: string) => key === 'session',
  getCloudWebOrigin: () => 'https://agiworkforce.test',
}));
vi.mock('../platform/platformHeaders', async (importOriginal) => ({
  ...(await importOriginal<PlatformHeadersModule>()),
  platformRequestHeaders: () => ({}),
  accountRequestSignal: () => new AbortController().signal,
}));

import { FeedbackDesk } from '../features/feedback/feedbackDesk';

const QUEUE_KEY = 'agiWorkforce.feedbackQueue';
const DRAFT_KEY = 'agiWorkforce.feedbackDraft';

const fetchMock = vi.fn<typeof fetch>();
const ok = () => Response.json({ success: true });

interface Host {
  desk: FeedbackDesk;
  values: Map<string, unknown>;
  changeSession(): void;
  focus(): void;
}

let values: Map<string, unknown>;
let storageRefuses = false;

/** A window: a new one sees what an earlier one wrote. */
function openWindow(): Host {
  const listeners: Array<(change: { key: string }) => void> = [];
  const context = {
    subscriptions: [],
    secrets: {
      onDidChange: (listener: (change: { key: string }) => void) => {
        listeners.push(listener);
        return new vscode.Disposable(() => undefined);
      },
    },
    globalState: {
      get: (key: string) => values.get(key),
      update: async (key: string, value: unknown) => {
        if (storageRefuses) throw new Error('disk full');
        if (value === undefined) values.delete(key);
        else values.set(key, structuredClone(value));
      },
    },
  } as unknown as vscode.ExtensionContext;
  return {
    desk: new FeedbackDesk(context),
    values,
    changeSession: () => listeners.forEach((listener) => listener({ key: 'session' })),
    focus: () =>
      vi
        .mocked(vscode.window.onDidChangeWindowState)
        .mock.calls.at(-1)?.[0]({ focused: true, active: true }),
  };
}

function answerPrompts(input: {
  type?: string;
  message?: string | undefined;
  diagnostics?: boolean;
}): void {
  vi.mocked(vscode.window.showQuickPick).mockImplementation(async (items) => {
    const choices = (await items) as unknown as Array<{ type?: string; include?: boolean }>;
    return (
      choices[0]?.type === undefined
        ? choices.find((choice) => choice.include === (input.diagnostics ?? false))
        : choices.find((choice) => choice.type === (input.type ?? 'bug'))
    ) as never;
  });
  vi.mocked(vscode.window.showInputBox).mockResolvedValue(input.message);
}

function sent(): Array<{ body: FeedbackReportBody; authorization: string }> {
  return fetchMock.mock.calls.map(([, init]) => ({
    body: JSON.parse(String(init?.body)) as FeedbackReportBody,
    authorization: (init?.headers as Record<string, string>)['Authorization']!,
  }));
}

function waiting(): Array<{ ownerId: string | null; body: FeedbackReportBody }> {
  return (values.get(QUEUE_KEY) ?? []) as Array<{
    ownerId: string | null;
    body: FeedbackReportBody;
  }>;
}

const said = (show: 'showWarningMessage' | 'showInformationMessage' | 'showErrorMessage') =>
  vi.mocked(vscode.window[show]).mock.calls.map(([message]) => String(message));

beforeEach(() => {
  vi.clearAllMocks();
  values = new Map();
  storageRefuses = false;
  session.owner = 'editor:a';
  fetchMock.mockReset().mockImplementation(async () => ok());
  vi.stubGlobal('fetch', fetchMock);
  vi.mocked(vscode.window.withProgress).mockImplementation((_options, task) =>
    task({ report: () => undefined }, {} as vscode.CancellationToken),
  );
  for (const show of ['showWarningMessage', 'showInformationMessage', 'showErrorMessage'] as const)
    vi.mocked(vscode.window[show]).mockResolvedValue(undefined);
  vi.mocked(vscode.commands.executeCommand).mockResolvedValue(undefined);
});

afterEach(() => {
  vi.useRealTimers();
});

describe('Send Feedback', () => {
  it('sends the kind, the build and the operating system, and says so before it asks', async () => {
    answerPrompts({ type: 'feature', message: '  Fold long answers  ' });
    await openWindow().desk.write();

    expect(vi.mocked(vscode.window.showInputBox).mock.calls[0]?.[0]?.prompt).toMatch(
      /account.*versions.*operating system\. No code, files or chats/,
    );
    expect(sent()[0]?.body).toMatchObject({
      report_id: expect.stringMatching(/^[A-Za-z0-9_-]{16,64}$/),
      subject: 'Feature request: Fold long answers',
      message: 'Fold long answers',
      metadata: {
        source: 'vscode',
        type: 'feature',
        client: { osVersion: expect.any(String), arch: expect.any(String) },
      },
    });
    expect(sent()[0]?.body).not.toHaveProperty('diagnostics');
    expect(waiting()).toEqual([]);
    expect(values.has(DRAFT_KEY)).toBe(false);
    expect(said('showInformationMessage')).toEqual([expect.stringContaining('reached the team')]);
  });

  it('sends diagnostics only after a yes', async () => {
    answerPrompts({ message: 'It froze', diagnostics: true });
    await openWindow().desk.write();
    expect(sent()[0]?.body.diagnostics).toMatchObject({ surface: 'extension-vscode' });
  });

  it('keeps the words when the last question is left unanswered and offers them again', async () => {
    const { desk } = openWindow();
    answerPrompts({ message: 'Half way' });
    vi.mocked(vscode.window.showQuickPick)
      .mockResolvedValueOnce({ type: 'bug', name: 'Report a Bug' } as never)
      .mockResolvedValueOnce(undefined);
    await desk.write();
    expect(fetchMock).not.toHaveBeenCalled();

    await openWindow().desk.write();
    expect(vi.mocked(vscode.window.showInputBox).mock.calls[1]?.[0]?.value).toBe('Half way');
    expect(sent()).toHaveLength(1);
  });

  it('writes the report down before the request and keeps it, with its id, after a failure', async () => {
    let atRequest = 0;
    fetchMock.mockImplementationOnce(async () => {
      atRequest = waiting().length;
      throw new TypeError('fetch failed');
    });
    answerPrompts({ message: 'Offline' });
    await openWindow().desk.write();
    expect(atRequest).toBe(1);
    expect(said('showWarningMessage')).toEqual([expect.stringContaining('is sent later')]);

    await openWindow().desk.start();
    expect(sent()[1]?.body.report_id).toBe(sent()[0]?.body.report_id);
    expect(waiting()).toEqual([]);
  });

  it('names the hourly limit and does not press on before it is over', async () => {
    fetchMock.mockResolvedValueOnce(
      new Response('{}', { status: 429, headers: { 'Retry-After': '900' } }),
    );
    answerPrompts({ message: 'One too many' });
    const window = openWindow();
    await window.desk.write();
    expect(said('showWarningMessage')).toEqual([expect.stringContaining('in the last hour')]);

    await window.desk.start();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(waiting()).toHaveLength(1);
  });

  it('gives back the words of a report the server will not take', async () => {
    fetchMock.mockResolvedValueOnce(new Response('{}', { status: 400 }));
    answerPrompts({ message: 'Not accepted' });
    await openWindow().desk.write();

    expect(waiting()).toEqual([]);
    expect(values.get(DRAFT_KEY)).toMatchObject({ message: 'Not accepted' });
    expect(said('showErrorMessage')).toEqual([expect.stringContaining('was not accepted')]);
  });

  it('sends a report the editor could not store, and says so when it cannot go either', async () => {
    storageRefuses = true;
    answerPrompts({ message: 'No disk' });
    const { desk } = openWindow();
    await desk.write();
    expect(sent()).toHaveLength(1);
    expect(said('showInformationMessage')).toEqual([expect.stringContaining('reached the team')]);

    fetchMock.mockRejectedValue(new TypeError('fetch failed'));
    await desk.write();
    expect(said('showWarningMessage')).toEqual([]);
    expect(said('showErrorMessage')).toEqual([
      expect.stringContaining(
        ': feedback not sent. Your words are kept, so try again in a moment.',
      ),
    ]);
    await desk.write();
    expect(vi.mocked(vscode.window.showInputBox).mock.calls[2]?.[0]?.value).toBe('No disk');
  });

  it('takes no page of a proxy for a yes', async () => {
    fetchMock.mockImplementation(async () => new Response('<html>Sign in to this network</html>'));
    answerPrompts({ message: 'Behind a proxy' });
    await openWindow().desk.write();
    expect(said('showInformationMessage')).toEqual([]);
    expect(waiting()).toHaveLength(1);
  });

  it('keeps the id of a report that was not kept, so that the next press stores it once', async () => {
    fetchMock.mockImplementation(async () => new Response('{}', { status: 415 }));
    const { desk } = openWindow();
    for (const message of ['Same words', 'Same words', 'Other words']) {
      answerPrompts({ message });
      await desk.write();
    }
    const ids = sent().map(({ body }) => body.report_id);
    expect(ids[1]).toBe(ids[0]);
    expect(ids[2]).not.toBe(ids[0]);
  });

  it('says what goes even without the diagnostics', async () => {
    answerPrompts({ message: 'Plain' });
    await openWindow().desk.write();
    const [items] = vi.mocked(vscode.window.showQuickPick).mock.calls[1] ?? [];
    const leaveOut = ((await items) as unknown as Array<{ label: string; detail: string }>)[1];
    expect(leaveOut?.label).toBe('No, leave the diagnostics out');
    expect(leaveOut?.detail).toMatch(/account, versions, processor type and operating system/);
    expect(sent()[0]?.body.metadata.client).toMatchObject({
      os: expect.any(String),
      arch: expect.any(String),
    });
  });

  it('does not claim a report is kept when it is not', async () => {
    fetchMock.mockRejectedValue(new TypeError('fetch failed'));
    answerPrompts({ message: 'Another' });
    for (let index = 0; index < FEEDBACK_REPORT_QUEUE_MAX; index += 1)
      await openWindow().desk.write();
    vi.mocked(vscode.window.showWarningMessage).mockClear();

    await openWindow().desk.write();

    expect(waiting()).toHaveLength(FEEDBACK_REPORT_QUEUE_MAX);
    expect(said('showWarningMessage')).toEqual([]);
    expect(said('showErrorMessage')).toEqual([
      expect.stringContaining(
        'unsent reports are waiting. Go online so they can be sent, then try again. Your words are kept.',
      ),
    ]);
    expect(values.get(DRAFT_KEY)).toMatchObject({ message: 'Another' });
  });
});

describe('whose report it is', () => {
  it('keeps a signed-out report until the person signs in to send it', async () => {
    session.owner = undefined;
    answerPrompts({ message: 'Signed out' });
    vi.mocked(vscode.window.showWarningMessage).mockResolvedValue('Sign in' as never);
    vi.mocked(vscode.commands.executeCommand).mockImplementation(async () => {
      expect(waiting()).toHaveLength(1);
      session.owner = 'editor:a';
    });

    await openWindow().desk.write();

    expect(sent().map(({ authorization }) => authorization)).toEqual(['Bearer token-editor:a']);
    expect(waiting()).toEqual([]);
  });

  it('never sends a report under another sign-in unless the person says so', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('fetch failed'));
    answerPrompts({ message: 'From A' });
    await openWindow().desk.write();
    fetchMock.mockClear();

    session.owner = 'editor:b';
    await openWindow().desk.start();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(said('showInformationMessage')).toEqual([
      expect.stringContaining('Send it from this account?'),
    ]);
    expect(waiting()).toHaveLength(1);

    vi.mocked(vscode.window.showInformationMessage).mockResolvedValueOnce('Send' as never);
    await openWindow().desk.start();
    expect(sent().map(({ authorization }) => authorization)).toEqual(['Bearer token-editor:b']);
    expect(waiting()).toEqual([]);
  });

  it('never offers the words one sign-in left to another', async () => {
    const { desk } = openWindow();
    answerPrompts({ message: 'Private to A' });
    vi.mocked(vscode.window.showQuickPick)
      .mockResolvedValueOnce({ type: 'bug', name: 'Report a Bug' } as never)
      .mockResolvedValueOnce(undefined);
    await desk.write();

    session.owner = 'editor:b';
    answerPrompts({ message: undefined });
    await openWindow().desk.write();
    expect(vi.mocked(vscode.window.showInputBox).mock.calls.at(-1)?.[0]).not.toHaveProperty(
      'value',
    );

    session.owner = 'editor:a';
    await openWindow().desk.write();
    expect(vi.mocked(vscode.window.showInputBox).mock.calls.at(-1)?.[0]?.value).toBe(
      'Private to A',
    );
  });

  it('erases reports and draft on a sign-out, after it named what is lost', async () => {
    const { desk } = openWindow();
    await expect(desk.confirmSignOut()).resolves.toBe(true);
    expect(said('showWarningMessage')).toEqual([]);

    fetchMock.mockRejectedValue(new TypeError('fetch failed'));
    answerPrompts({ message: 'Not sent' });
    await desk.write();
    values.set(QUEUE_KEY, [
      ...waiting(),
      {
        ownerId: null,
        body: { ...waiting()[0]!.body, report_id: 'n'.repeat(20), message: 'Signed out' },
      },
    ]);
    values.set(DRAFT_KEY, {
      type: 'bug',
      message: 'Half',
      ownerId: 'editor:a',
      writtenAt: new Date().toISOString(),
    });

    vi.mocked(vscode.window.showWarningMessage).mockClear();
    await expect(desk.confirmSignOut()).resolves.toBe(false);
    expect(said('showWarningMessage')).toEqual([expect.stringContaining('deletes it for good')]);
    expect(waiting()).toHaveLength(2);

    await desk.forgetSignedIn();
    expect(waiting().map(({ body }) => body.message)).toEqual(['Signed out']);
    expect(values.has(DRAFT_KEY)).toBe(false);
  });

  it('warns that the team may already have a report before another sign-in sends it', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('fetch failed'));
    answerPrompts({ message: 'Answer lost' });
    await openWindow().desk.write();
    session.owner = 'editor:b';
    await openWindow().desk.start();
    expect(said('showInformationMessage')).toEqual([
      expect.stringContaining('may already have it, so sending can leave a second copy'),
    ]);
  });

  it('does not say so of a report that was turned away', async () => {
    fetchMock.mockResolvedValueOnce(new Response('{}', { status: 403 }));
    answerPrompts({ message: 'Turned away' });
    await openWindow().desk.write();
    session.owner = 'editor:b';
    await openWindow().desk.start();
    expect(said('showInformationMessage')).toEqual([expect.not.stringContaining('second copy')]);
  });

  it('erases them when the person would rather not send them', async () => {
    values.set(QUEUE_KEY, [
      { ownerId: null, body: { report_id: 'r'.repeat(20), occurred_at: new Date().toISOString() } },
    ]);
    vi.mocked(vscode.window.showInformationMessage).mockResolvedValueOnce('Discard' as never);
    await openWindow().desk.start();
    expect(waiting()).toEqual([]);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('what an earlier window left', () => {
  const report = (occurredAt = new Date()) => ({
    ownerId: 'editor:a',
    body: { report_id: 'r'.repeat(20), occurred_at: occurredAt.toISOString(), message: 'Earlier' },
  });

  it('goes out once its own sign-in is back', async () => {
    vi.useFakeTimers();
    values.set(QUEUE_KEY, [report()]);
    session.owner = undefined;
    const window = openWindow();
    await window.desk.start();
    expect(fetchMock).not.toHaveBeenCalled();

    session.owner = 'editor:a';
    window.changeSession();
    await vi.advanceTimersByTimeAsync(2_000);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(waiting()).toEqual([]);
  });

  it('is tried again when a long-lived window gets the focus, not on every focus', async () => {
    vi.useFakeTimers();
    values.set(QUEUE_KEY, [report()]);
    fetchMock.mockRejectedValueOnce(new TypeError('fetch failed'));
    const window = openWindow();
    await window.desk.start();

    window.focus();
    await vi.advanceTimersByTimeAsync(0);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(16 * 60 * 1000);
    window.focus();
    await vi.advanceTimersByTimeAsync(0);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('is dropped once it is too old to describe the extension', async () => {
    values.set(QUEUE_KEY, [
      report(new Date(Date.now() - FEEDBACK_REPORT_MAX_AGE_DAYS * 86_400_000 - 1000)),
      'damaged',
    ]);
    values.set(DRAFT_KEY, {
      type: 'bug',
      message: 'Old words',
      ownerId: 'editor:a',
      writtenAt: new Date(Date.now() - FEEDBACK_REPORT_MAX_AGE_DAYS * 86_400_000).toISOString(),
    });
    await openWindow().desk.start();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(values.has(QUEUE_KEY)).toBe(false);
    expect(values.has(DRAFT_KEY)).toBe(false);
    expect(said('showInformationMessage')).toEqual([
      expect.stringContaining('could not be sent. It was kept for 14 days'),
    ]);
  });

  it('is not kept longer by a clock that was ahead', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    session.owner = undefined;
    const now = Date.now();
    values.set(QUEUE_KEY, [report(new Date(now + 30 * 86_400_000))]);
    await openWindow().desk.start();
    expect(waiting()).toHaveLength(1);
    vi.setSystemTime(now + FEEDBACK_REPORT_MAX_AGE_DAYS * 86_400_000);
    await openWindow().desk.start();
    expect(waiting()).toEqual([]);
  });

  describe('and the server does not accept', () => {
    const refuse = () =>
      fetchMock.mockImplementation(async () => new Response('{}', { status: 400 }));
    const full = () => ({
      ...report(),
      body: { ...report().body, metadata: { type: 'bug' } },
    });

    it('stays, is not sent again by itself, and can be deleted after a question', async () => {
      values.set(QUEUE_KEY, [full()]);
      refuse();
      await openWindow().desk.start();
      expect(said('showErrorMessage')).toEqual([expect.stringContaining('Earlier')]);
      expect(waiting().map(({ body }) => body.message)).toEqual(['Earlier']);

      vi.mocked(vscode.window.showErrorMessage).mockResolvedValue('Delete' as never);
      await openWindow().desk.start();
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(waiting()).toHaveLength(1);

      vi.mocked(vscode.window.showWarningMessage).mockResolvedValue('Delete' as never);
      await openWindow().desk.start();
      expect(waiting()).toEqual([]);
    });

    it('is replaced only once its new version is on its way', async () => {
      values.set(QUEUE_KEY, [full()]);
      refuse();
      vi.mocked(vscode.window.showErrorMessage)
        .mockResolvedValueOnce('Edit and send again' as never)
        .mockResolvedValue(undefined);
      answerPrompts({ message: 'Shorter' });
      await openWindow().desk.start();
      expect(vi.mocked(vscode.window.showInputBox).mock.calls[0]?.[0]?.value).toBe('Earlier');
      expect(waiting().map(({ body }) => body.message)).toEqual(['Shorter']);

      fetchMock.mockImplementation(async () => ok());
      vi.mocked(vscode.window.showErrorMessage).mockResolvedValueOnce(
        'Edit and send again' as never,
      );
      answerPrompts({ message: 'Fine now' });
      await openWindow().desk.start();
      expect(sent().at(-1)?.body.message).toBe('Fine now');
      expect(waiting()).toEqual([]);
    });

    it('ends two weeks after the refusal, not after it was written', async () => {
      vi.useFakeTimers({ toFake: ['Date'] });
      const now = Date.now();
      values.set(QUEUE_KEY, [
        {
          ...full(),
          body: { ...full().body, occurred_at: new Date(now - 13 * 86_400_000).toISOString() },
          refused: { reason: 'too long', at: new Date(now).toISOString() },
        },
      ]);
      vi.setSystemTime(now + 13 * 86_400_000);
      await openWindow().desk.start();
      expect(waiting()).toHaveLength(1);
      vi.setSystemTime(now + 14 * 86_400_000);
      await openWindow().desk.start();
      expect(waiting()).toEqual([]);
      expect(said('showInformationMessage')).toEqual([expect.stringContaining('kept for 14 days')]);
    });
  });
});
