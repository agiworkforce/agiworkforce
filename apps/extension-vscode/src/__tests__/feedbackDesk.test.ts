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
    expect(said('showErrorMessage')).toEqual([expect.stringContaining('was not sent')]);
    await desk.write();
    expect(vi.mocked(vscode.window.showInputBox).mock.calls[2]?.[0]?.value).toBe('No disk');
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
    expect(said('showErrorMessage')).toEqual([expect.stringContaining('already kept')]);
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
    await openWindow().desk.start();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
