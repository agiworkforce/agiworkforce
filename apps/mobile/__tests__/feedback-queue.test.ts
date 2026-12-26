const mockStorage = new Map<string, string>();
let mockStorageRefuses = false;

jest.mock('@/lib/mmkv', () => ({
  storage: {
    getString: (key: string) => mockStorage.get(key),
    set: (key: string, value: string) => {
      if (mockStorageRefuses) throw new Error('the store is full');
      mockStorage.set(key, value);
    },
    delete: (key: string) => {
      mockStorage.delete(key);
    },
  },
  whenMmkvReady: (callback: () => void) => callback(),
}));

const mockApiPost = jest.fn();
jest.mock('@/services/api', () => ({
  api: { post: (...args: unknown[]) => mockApiPost(...args) },
}));

const mockAppMode = { appMode: 'cloud' };
const mockModeListeners = new Set<(state: unknown, previous: unknown) => void>();
jest.mock('@/src/features/chat/store/appModeStore', () => ({
  useChatAppModeStore: {
    getState: () => mockAppMode,
    subscribe: (listener: (state: unknown, previous: unknown) => void) => {
      mockModeListeners.add(listener);
      return () => mockModeListeners.delete(listener);
    },
  },
}));

const mockReadPicture = jest.fn();
jest.mock('expo-file-system/legacy', () => ({
  EncodingType: { Base64: 'base64' },
  readAsStringAsync: (...args: unknown[]) => mockReadPicture(...args),
}));

const mockDiscardPickerCopy = jest.fn(async (_uri: string | undefined) => undefined);
jest.mock('@/src/features/media/pickerCache', () => ({
  discardPickerCopy: (uri: string | undefined) => mockDiscardPickerCopy(uri),
}));

import NetInfo from '@react-native-community/netinfo';
import {
  FEEDBACK_REPORT_MAX_AGE_DAYS,
  FEEDBACK_REPORT_QUEUE_MAX,
  feedbackReportBody,
} from '@agiworkforce/cloud-contracts';
import { ApiHttpError } from '../services/apiErrors';
import {
  clearFeedbackQueue,
  deleteKeptFeedback,
  flushFeedbackQueue,
  forgetFeedbackNotes,
  listFeedbackPictureUris,
  resetFeedbackQueueForTests,
  resumeFeedbackQueue,
  sendRefusedFeedbackAgain,
  shownFeedback,
  submitFeedbackReport,
  type QueuedFeedback,
} from '../services/feedbackQueue';
import {
  __resetCloudAccountSessionForTests,
  activateCloudAccount,
  captureCloudAccountEpoch,
  invalidateCloudAccount,
} from '../src/features/auth/services/cloudAccountSession';

const QUEUE_KEY = 'feedback-queue:v1';
const DAY_MS = 24 * 60 * 60 * 1000;

function report(name: string, overrides: Partial<QueuedFeedback> = {}): QueuedFeedback {
  return {
    ownerId: 'user_a',
    body: feedbackReportBody({
      reportId: `report-${name}`.padEnd(20, '0'),
      source: 'mobile',
      type: 'bug',
      subject: 'Bug Report',
      message: name,
      occurredAt: new Date().toISOString(),
      platform: 'ios',
      version: '1.2.3',
      userAgent: 'ios 19.1',
    }),
    ...overrides,
  };
}

function stored(): QueuedFeedback[] {
  const entries = JSON.parse(mockStorage.get(QUEUE_KEY) ?? '[]') as QueuedFeedback[];
  return entries.filter((entry) => entry.body);
}

const PICTURE = { uri: 'file:///cache/ImagePicker/a.png', mimeType: 'image/png' };

function timeout(): Error {
  return Object.assign(new Error('Aborted'), { name: 'AbortError' });
}

function sentMessages(): string[] {
  return mockApiPost.mock.calls.map((call) => (call[1] as { message: string }).message);
}

beforeEach(() => {
  mockStorage.clear();
  mockModeListeners.clear();
  mockStorageRefuses = false;
  mockAppMode.appMode = 'cloud';
  jest.clearAllMocks();
  mockApiPost.mockReset().mockResolvedValue({ success: true });
  mockReadPicture.mockReset().mockResolvedValue('aGVsbG8=');
  resetFeedbackQueueForTests();
  __resetCloudAccountSessionForTests();
  activateCloudAccount('user_a');
});

describe('sending a report', () => {
  it('writes the report down before the request leaves and removes it once it is taken', async () => {
    let atRequest: QueuedFeedback[] = [];
    mockApiPost.mockImplementation(async () => {
      atRequest = stored();
      return { success: true };
    });

    await expect(submitFeedbackReport(report('first'))).resolves.toEqual({ kind: 'sent' });

    expect(atRequest.map((entry) => entry.body.message)).toEqual(['first']);
    expect(stored()).toEqual([]);
    expect(mockApiPost).toHaveBeenCalledWith(
      '/api/feedback',
      expect.objectContaining({
        report_id: 'report-first00000000',
        message: 'first',
      }),
      { accountEpoch: captureCloudAccountEpoch() },
    );
  });

  it('keeps a report whose answer was lost and sends it again under the same id', async () => {
    mockApiPost.mockRejectedValueOnce(new TypeError('Network request failed'));

    await expect(submitFeedbackReport(report('lost'))).resolves.toEqual({ kind: 'queued' });
    expect(shownFeedback().waiting).toBe(true);

    await flushFeedbackQueue();

    const ids = mockApiPost.mock.calls.map((call) => (call[1] as { report_id: string }).report_id);
    expect(ids).toEqual(['report-lost000000000', 'report-lost000000000']);
    expect(stored()).toEqual([]);
  });

  it('tells the hourly limit apart from a failure and waits out the time the server names', async () => {
    mockApiPost.mockRejectedValueOnce(
      new ApiHttpError('Too many requests', 429, 'RATE_LIMIT_EXCEEDED', { retryAfterSeconds: 900 }),
    );
    await expect(submitFeedbackReport(report('limited'))).resolves.toEqual({
      kind: 'rate-limited',
      kept: true,
    });

    await flushFeedbackQueue();
    await expect(submitFeedbackReport(report('second'))).resolves.toEqual({
      kind: 'rate-limited',
      kept: true,
    });
    expect(mockApiPost).toHaveBeenCalledTimes(1);

    const later = jest.spyOn(Date, 'now').mockReturnValue(Date.now() + 901_000);
    await flushFeedbackQueue();
    later.mockRestore();
    expect(sentMessages()).toEqual(['limited', 'limited', 'second']);
    expect(stored()).toEqual([]);
  });

  it('does not keep a report the server will never take', async () => {
    mockApiPost.mockRejectedValue(new ApiHttpError('Invalid feedback payload', 400));

    await expect(submitFeedbackReport(report('invalid'))).resolves.toEqual({ kind: 'refused' });

    expect(stored()).toEqual([]);
  });

  it('says there is no room instead of dropping an older report, and still sends when it can', async () => {
    mockApiPost.mockRejectedValue(new TypeError('Network request failed'));
    for (let index = 0; index < FEEDBACK_REPORT_QUEUE_MAX; index += 1) {
      await submitFeedbackReport(report(`kept-${index}`));
    }

    await expect(submitFeedbackReport(report('over'))).resolves.toEqual({
      kind: 'not-sent',
      reason: 'queue-full',
    });
    expect(stored()).toHaveLength(FEEDBACK_REPORT_QUEUE_MAX);
    expect(stored()[0]?.body.message).toBe('kept-0');

    mockApiPost.mockResolvedValue({ success: true });
    await expect(submitFeedbackReport(report('over'))).resolves.toEqual({ kind: 'sent' });
  });

  it('does not claim a report is saved when the device could not write it', async () => {
    mockStorageRefuses = true;
    mockApiPost.mockRejectedValue(new TypeError('Network request failed'));

    await expect(submitFeedbackReport(report('unsaved'))).resolves.toEqual({
      kind: 'not-sent',
      reason: 'storage',
    });
  });

  it('sends a report once when a flush runs while it is being sent', async () => {
    let answer: (value: unknown) => void = () => undefined;
    mockApiPost.mockImplementationOnce(() => new Promise((resolve) => (answer = resolve)));

    const first = submitFeedbackReport(report('once'));
    await new Promise((resolve) => setImmediate(resolve));
    const flushed = flushFeedbackQueue();
    answer({ success: true });
    await first;
    await flushed;

    expect(sentMessages()).toEqual(['once']);
  });
});

describe('whose report it is', () => {
  it('never sends a report under another account', async () => {
    mockApiPost.mockRejectedValueOnce(new TypeError('Network request failed'));
    await submitFeedbackReport(report('from-a'));
    mockApiPost.mockClear();

    activateCloudAccount('user_b');
    await flushFeedbackQueue();
    expect(mockApiPost).not.toHaveBeenCalled();
    expect(shownFeedback().waiting).toBe(false);
    expect(stored()).toHaveLength(1);

    activateCloudAccount('user_a');
    await flushFeedbackQueue();
    expect(sentMessages()).toEqual(['from-a']);
  });

  it('keeps a report when its account goes away while it waits its turn', async () => {
    const pending = submitFeedbackReport(report('signed-out'));
    invalidateCloudAccount();

    await expect(pending).resolves.toEqual({ kind: 'queued' });
    expect(mockApiPost).not.toHaveBeenCalled();
    expect(stored()).toHaveLength(1);
  });

  it('sends nothing to the cloud in Local mode', async () => {
    mockAppMode.appMode = 'local';

    await expect(submitFeedbackReport(report('local'))).resolves.toEqual({ kind: 'queued' });
    await flushFeedbackQueue();

    expect(mockApiPost).not.toHaveBeenCalled();
  });

  it('erases one account and leaves the others', async () => {
    mockApiPost.mockRejectedValue(new TypeError('Network request failed'));
    await submitFeedbackReport(
      report('from-a', {
        picture: { uri: 'file:///cache/ImagePicker/a.png', mimeType: 'image/png' },
      }),
    );
    activateCloudAccount('user_b');
    await submitFeedbackReport(report('from-b', { ownerId: 'user_b' }));

    clearFeedbackQueue('user_a');

    expect(stored().map((entry) => entry.ownerId)).toEqual(['user_b']);
    expect(mockDiscardPickerCopy).toHaveBeenCalledWith('file:///cache/ImagePicker/a.png');
    clearFeedbackQueue();
    expect(stored()).toEqual([]);
  });
});

describe('what an earlier session left', () => {
  it('is sent when the app starts, when it reconnects and when the account comes back', async () => {
    mockStorage.set(QUEUE_KEY, JSON.stringify([report('at-start')]));
    resumeFeedbackQueue();
    await flushFeedbackQueue();
    expect(sentMessages()).toEqual(['at-start']);

    mockStorage.set(QUEUE_KEY, JSON.stringify([report('reconnected')]));
    const onConnection = (NetInfo.addEventListener as jest.Mock).mock.calls[0]?.[0] as (state: {
      isConnected: boolean;
    }) => void;
    onConnection({ isConnected: false });
    expect(mockApiPost).toHaveBeenCalledTimes(1);
    onConnection({ isConnected: true });
    await flushFeedbackQueue();
    expect(sentMessages()).toEqual(['at-start', 'reconnected']);

    invalidateCloudAccount();
    mockStorage.set(QUEUE_KEY, JSON.stringify([report('back')]));
    activateCloudAccount('user_a');
    await flushFeedbackQueue();
    expect(sentMessages()).toEqual(['at-start', 'reconnected', 'back']);
  });

  it('stops at the first report that cannot go and keeps the rest in order', async () => {
    mockStorage.set(QUEUE_KEY, JSON.stringify([report('one'), report('two'), report('three')]));
    mockApiPost
      .mockResolvedValueOnce({ success: true })
      .mockRejectedValueOnce(new ApiHttpError('Unavailable', 503));

    await flushFeedbackQueue();

    expect(sentMessages()).toEqual(['one', 'two']);
    expect(stored().map((entry) => entry.body.message)).toEqual(['two', 'three']);
  });

  it('drops a report too old to describe the app, with its picture', async () => {
    const old = report('old', {
      picture: { uri: 'file:///cache/ImagePicker/old.png', mimeType: 'image/png' },
    });
    old.body.occurred_at = new Date(
      Date.now() - FEEDBACK_REPORT_MAX_AGE_DAYS * DAY_MS - 1000,
    ).toISOString();
    mockStorage.set(QUEUE_KEY, JSON.stringify([old, report('recent')]));

    await flushFeedbackQueue();

    expect(sentMessages()).toEqual(['recent']);
    expect(mockDiscardPickerCopy).toHaveBeenCalledWith('file:///cache/ImagePicker/old.png');
    expect(mockStorage.get(QUEUE_KEY)).not.toContain('"message"');
    expect(shownFeedback().notes).toMatchObject([
      { note: 'expired', writtenAt: old.body.occurred_at },
    ]);
    activateCloudAccount('user_b');
    expect(shownFeedback().notes).toEqual([]);
    clearFeedbackQueue('user_a');
    expect(mockStorage.get(QUEUE_KEY)).toBe('[]');
  });

  it('is not kept longer, nor held back, by a clock that was ahead', async () => {
    const start = Date.now();
    mockAppMode.appMode = 'local';
    const ahead = report('ahead');
    ahead.body.occurred_at = new Date(start + 30 * DAY_MS).toISOString();
    mockStorage.set(QUEUE_KEY, JSON.stringify([ahead]));
    await flushFeedbackQueue();
    const clock = jest.spyOn(Date, 'now').mockReturnValue(start + 15 * DAY_MS);
    await flushFeedbackQueue();
    expect(stored()).toEqual([]);

    mockAppMode.appMode = 'cloud';
    mockApiPost.mockRejectedValueOnce(new ApiHttpError('Too many requests', 429));
    await submitFeedbackReport(
      report('limited', {
        body: { ...report('limited').body, occurred_at: new Date(Date.now()).toISOString() },
      }),
    );
    clock.mockReturnValue(start);
    await flushFeedbackQueue();
    clock.mockRestore();
    expect(sentMessages()).toEqual(['limited', 'limited']);
  });

  it('reads the picture again and sends the words alone once the system removed it', async () => {
    const picture = { uri: 'file:///cache/ImagePicker/a.png', mimeType: 'image/png' };
    mockStorage.set(QUEUE_KEY, JSON.stringify([report('with', { picture })]));
    await flushFeedbackQueue();
    expect(mockApiPost.mock.calls[0]?.[1]).toMatchObject({
      screenshot: { data_url: 'data:image/png;base64,aGVsbG8=' },
    });

    mockReadPicture.mockRejectedValue(new Error('no such file'));
    mockStorage.set(QUEUE_KEY, JSON.stringify([report('without', { picture })]));
    await flushFeedbackQueue();
    expect(mockApiPost.mock.calls[1]?.[1]).not.toHaveProperty('screenshot');
  });

  it('keeps a report the server refuses, marked, until its author decides', async () => {
    mockStorage.set(
      QUEUE_KEY,
      JSON.stringify([report('bad', { picture: PICTURE }), report('good')]),
    );
    mockApiPost
      .mockRejectedValueOnce(new ApiHttpError('Invalid feedback payload', 400))
      .mockResolvedValue({ success: true });

    await flushFeedbackQueue();
    await flushFeedbackQueue();

    expect(sentMessages()).toEqual(['bad', 'good']);
    expect(shownFeedback()).toMatchObject({
      waiting: false,
      refused: [{ body: { message: 'bad' } }],
    });
    expect(mockDiscardPickerCopy).not.toHaveBeenCalledWith(PICTURE.uri);

    await sendRefusedFeedbackAgain('report-bad0000000000');
    expect(sentMessages()).toEqual(['bad', 'good', 'bad']);
    expect(shownFeedback().refused).toEqual([]);
  });

  it('keeps a refused report for two weeks from the refusal, whatever is tried meanwhile', async () => {
    const start = Date.now();
    const clock = jest.spyOn(Date, 'now').mockReturnValue(start);
    const written = report('bad');
    written.body.occurred_at = new Date(start - 13 * DAY_MS).toISOString();
    written.refusedAt = new Date(start).toISOString();
    mockStorage.set(QUEUE_KEY, JSON.stringify([written]));

    clock.mockReturnValue(start + 13 * DAY_MS);
    mockApiPost.mockRejectedValueOnce(new TypeError('Network request failed'));
    await sendRefusedFeedbackAgain('report-bad0000000000');
    await flushFeedbackQueue();
    expect(shownFeedback()).toMatchObject({ refused: [{ body: { message: 'bad' } }], notes: [] });

    clock.mockReturnValue(start + 14 * DAY_MS);
    await flushFeedbackQueue();
    clock.mockRestore();
    expect(shownFeedback()).toMatchObject({ refused: [], notes: [{ note: 'expired' }] });
  });

  it('deletes a refused report, with its picture, when its author says so', async () => {
    mockStorage.set(
      QUEUE_KEY,
      JSON.stringify([report('bad', { picture: PICTURE, refusedAt: new Date().toISOString() })]),
    );
    deleteKeptFeedback('report-bad0000000000');
    expect(stored()).toEqual([]);
    expect(mockDiscardPickerCopy).toHaveBeenCalledWith(PICTURE.uri);
  });

  it('sends a report that is too large with its picture once more without it, and says so', async () => {
    mockStorage.set(QUEUE_KEY, JSON.stringify([report('heavy', { picture: PICTURE })]));
    mockApiPost
      .mockRejectedValueOnce(new ApiHttpError('Request Entity Too Large', 413))
      .mockResolvedValue({ success: true });

    await flushFeedbackQueue();

    expect(mockApiPost.mock.calls.map((call) => 'screenshot' in (call[1] as object))).toEqual([
      true,
      false,
    ]);
    expect(stored()).toEqual([]);
    expect(shownFeedback().notes).toMatchObject([
      { reportId: 'report-heavy00000000', note: 'sent-without-picture' },
    ]);
    forgetFeedbackNotes('user_a');
    expect(shownFeedback().notes).toEqual([]);
  });

  it('says that the picture was lost when the server could not store it', async () => {
    mockApiPost.mockResolvedValue({ success: true, screenshot_stored: false });
    await expect(
      submitFeedbackReport(report('now', { picture: PICTURE }), 'data:image/png;base64,aGk='),
    ).resolves.toEqual({ kind: 'sent', pictureLost: true });

    mockStorage.set(QUEUE_KEY, JSON.stringify([report('later', { picture: PICTURE })]));
    await flushFeedbackQueue();
    expect(shownFeedback().notes).toMatchObject([{ note: 'sent-without-picture' }]);
  });

  it('gives a picture time, and does not hold the others for one that is too slow', async () => {
    mockStorage.set(
      QUEUE_KEY,
      JSON.stringify([report('slow', { picture: PICTURE }), report('quick')]),
    );
    mockApiPost.mockRejectedValueOnce(timeout()).mockResolvedValue({ success: true });

    await flushFeedbackQueue();

    expect(mockApiPost.mock.calls[0]?.[2]).toMatchObject({ timeout: 90_000 });
    expect(mockApiPost.mock.calls[1]?.[2]).not.toHaveProperty('timeout');
    expect(sentMessages()).toEqual(['slow', 'quick']);
    expect(stored().map((entry) => entry.body.message)).toEqual(['slow']);
  });

  it('takes no other answer for a yes', async () => {
    mockApiPost.mockResolvedValue({ status: 'ok' });
    await expect(submitFeedbackReport(report('proxy'))).resolves.toEqual({ kind: 'queued' });
    expect(stored()).toHaveLength(1);
  });

  it('names the pictures that are still needed', () => {
    mockStorage.set(QUEUE_KEY, JSON.stringify([report('a', { picture: PICTURE }), report('b')]));
    expect(listFeedbackPictureUris()).toEqual([PICTURE.uri]);
  });

  it('ignores a damaged record instead of failing', async () => {
    mockStorage.set(QUEUE_KEY, '{"not": "a list"');
    await expect(flushFeedbackQueue()).resolves.toBeUndefined();
    mockStorage.set(QUEUE_KEY, JSON.stringify([null, { ownerId: 'user_a' }, report('whole')]));
    await flushFeedbackQueue();
    expect(sentMessages()).toEqual(['whole']);
  });
});
