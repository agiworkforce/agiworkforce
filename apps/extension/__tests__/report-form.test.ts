/** @vitest-environment jsdom */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { FeedbackReportBody } from '@agiworkforce/cloud-contracts';
import type { KeptReports, ReportDelivery } from '../src/features/feedback/outbox';

const outbox = vi.hoisted(() => ({
  submitReport: vi.fn<(body: FeedbackReportBody) => Promise<ReportDelivery>>(),
  keptReports: vi.fn<() => Promise<KeptReports>>(),
  flushFeedbackOutbox: vi.fn(async () => undefined),
  sendSignedOutReportsFromAccount: vi.fn(async () => undefined),
  sendRefusedReportAgain: vi.fn(async (_reportId: string) => undefined),
  deleteReport: vi.fn(async (_reportId: string) => undefined),
  forgetExpiredReports: vi.fn(async () => undefined),
}));
vi.mock('../src/features/feedback/outbox', () => outbox);

import { FEEDBACK_OUTBOX_KEY } from '../src/features/feedback/outbox-store';
import { createReportSection } from '../src/features/feedback/report-form';

const NOTHING_WAITING: KeptReports = {
  sending: 0,
  signedOut: 0,
  signedOutUnconfirmed: false,
  refused: [],
  expired: [],
};

const storageListeners = new Set<(changes: object, area: string) => void>();

function control<T extends Element>(selector: string): T {
  const found = document.querySelector<T>(selector);
  if (!found) throw new Error(`${selector} is not on the page`);
  return found;
}

async function show(): Promise<void> {
  const section = createReportSection();
  document.body.replaceChildren(section.element);
  await section.loaded;
}

const status = (): string => control('.opt-save-status').textContent ?? '';
const openForm = (): void => control<HTMLButtonElement>('[aria-controls=opt-report-form]').click();

function write(text: string): void {
  control<HTMLTextAreaElement>('#opt-report-message').value = text;
  control<HTMLFormElement>('#opt-report-form').requestSubmit();
}

beforeEach(async () => {
  vi.stubGlobal('chrome', {
    runtime: {
      getManifest: () => ({ version: '1.2.0' }),
      getPlatformInfo: async () => ({ os: 'mac', arch: 'arm64' }),
    },
    storage: {
      onChanged: {
        addListener: (listener: (changes: object, area: string) => void) =>
          void storageListeners.add(listener),
      },
    },
  });
  outbox.keptReports.mockResolvedValue(NOTHING_WAITING);
  outbox.submitReport.mockResolvedValue({ kind: 'sent' });
  await show();
});

afterEach(() => {
  storageListeners.clear();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

describe('the report form', () => {
  it('opens on request, puts the cursor in the text and says so to a screen reader', () => {
    const open = control<HTMLButtonElement>('[aria-controls=opt-report-form]');
    expect(control<HTMLFormElement>('#opt-report-form').hidden).toBe(true);

    open.click();

    expect(control<HTMLFormElement>('#opt-report-form').hidden).toBe(false);
    expect(open.getAttribute('aria-expanded')).toBe('true');
    expect(document.activeElement).toBe(control('#opt-report-message'));
  });

  it('sends the kind, the text, the build and exactly the diagnostics it showed', async () => {
    openForm();
    control<HTMLSelectElement>('#opt-report-kind').value = 'feature';
    write('  A dark side panel  ');

    await vi.waitFor(() => expect(status()).toBe('Thank you. Your report reached the team.'));
    const body = outbox.submitReport.mock.calls[0]![0];
    expect(body).toMatchObject({
      subject: 'Feature request: A dark side panel',
      message: 'A dark side panel',
      metadata: {
        source: 'chrome',
        type: 'feature',
        version: '1.2.0',
        client: { appVersion: '1.2.0', os: 'macos', arch: 'arm64' },
      },
    });
    const diagnostics = body.diagnostics as Record<string, unknown>;
    expect(diagnostics).toMatchObject({ surface: 'extension-chrome', pagePath: null });
    expect(control<HTMLTextAreaElement>('#opt-report-message').value).toBe('');
  });

  it('names every diagnostic value before it is sent and leaves them out when turned off', async () => {
    openForm();
    const shown = control('#opt-report-form details').textContent ?? '';
    expect(shown).toContain('Extension version: 1.2.0');
    expect(shown).toContain(`Browser and system: ${navigator.userAgent}`);
    expect(shown).toContain('Time zone: ');
    expect(shown).not.toContain('Page: ');

    control<HTMLInputElement>('#opt-report-diagnostics').checked = false;
    write('Without diagnostics');

    await vi.waitFor(() => expect(outbox.submitReport).toHaveBeenCalledTimes(1));
    expect(outbox.submitReport.mock.calls[0]![0]).not.toHaveProperty('diagnostics');
  });

  it('asks for a description instead of sending an empty report', () => {
    openForm();
    control<HTMLTextAreaElement>('#opt-report-message').value = '   ';
    control('#opt-report-form').dispatchEvent(new Event('submit', { cancelable: true }));

    expect(outbox.submitReport).not.toHaveBeenCalled();
    expect(status()).toBe('Describe what happened first.');
  });

  it.each<[string, ReportDelivery, string, boolean]>([
    [
      'kept offline',
      { kind: 'queued' },
      "Couldn't send your report. It's saved here and goes out by itself.",
      true,
    ],
    ['over the limit', { kind: 'rate-limited', kept: true }, 'last hour', true],
    [
      'refused',
      { kind: 'refused' },
      'Report not accepted. Shorten it or leave out the diagnostics, then try again.',
      false,
    ],
    ['without room', { kind: 'not-sent', reason: 'queue-full' }, 'holds 20 unsent reports', false],
  ])('says what became of a report %s', async (_name, delivery, words, taken) => {
    outbox.submitReport.mockResolvedValue(delivery);
    openForm();
    write('It broke');

    await vi.waitFor(() => expect(status()).toContain(words));
    expect(control<HTMLTextAreaElement>('#opt-report-message').value).toBe(taken ? '' : 'It broke');
    expect(control<HTMLButtonElement>('.opt-btn-primary').disabled).toBe(false);
  });

  it('offers to send what is waiting, and asks before a name goes on a signed-out report', async () => {
    outbox.keptReports.mockResolvedValue({ ...NOTHING_WAITING, sending: 2, signedOut: 0 });
    const waiting = createReportSection();
    document.body.replaceChildren(waiting.element);
    await waiting.loaded;
    expect(document.body.textContent).toContain('2 reports are saved in this browser');
    outbox.keptReports.mockResolvedValue({ ...NOTHING_WAITING, sending: 0, signedOut: 1 });
    control<HTMLButtonElement>('.opt-btn-secondary').click();
    await vi.waitFor(() =>
      expect(control('.opt-btn-secondary').textContent).toBe('Send with my account'),
    );
    expect(outbox.flushFeedbackOutbox).toHaveBeenCalledWith({ now: true });
    expect(outbox.sendSignedOutReportsFromAccount).not.toHaveBeenCalled();

    outbox.keptReports.mockResolvedValue(NOTHING_WAITING);
    control<HTMLButtonElement>('.opt-btn-secondary').click();
    await vi.waitFor(() => expect(document.querySelector('.opt-btn-secondary')).toBeNull());
    expect(outbox.sendSignedOutReportsFromAccount).toHaveBeenCalledTimes(1);
  });

  it('warns before a report the team may already have gets a name', async () => {
    outbox.keptReports.mockResolvedValue({
      ...NOTHING_WAITING,
      signedOut: 1,
      signedOutUnconfirmed: true,
    });
    await show();
    expect(document.body.textContent).toContain(
      'The team may already have it, so sending from your account can leave a second copy.',
    );
  });

  it('shows a report that was not accepted, and deletes it only after a second press', async () => {
    outbox.keptReports.mockResolvedValue({
      ...NOTHING_WAITING,
      refused: [{ reportId: 'report-1', message: 'It broke twice' }],
    });
    await show();
    expect(document.body.textContent).toContain(
      "This report wasn't accepted. Copy what you need into a new one, then resend or delete it.",
    );
    expect(document.body.textContent).toContain('It broke twice');

    control<HTMLButtonElement>('.opt-btn-secondary').click();
    await vi.waitFor(() => expect(outbox.sendRefusedReportAgain).toHaveBeenCalledWith('report-1'));

    await vi.waitFor(() => expect(control('.opt-btn-danger').textContent).toBe('Delete'));
    control<HTMLButtonElement>('.opt-btn-danger').click();
    expect(outbox.deleteReport).not.toHaveBeenCalled();
    expect(document.body.textContent).toContain(
      "It hasn't been sent. Deleting it can't be undone.",
    );
    control<HTMLButtonElement>('.opt-btn-danger').click();
    expect(outbox.deleteReport).toHaveBeenCalledWith('report-1');
  });

  it('says that a report was too old to send, until it is read', async () => {
    outbox.keptReports.mockResolvedValue({
      ...NOTHING_WAITING,
      expired: ['2026-12-01T10:00:00.000Z'],
    });
    await show();
    expect(document.body.textContent).toContain('could not be sent. It was kept for 14 days');
    outbox.keptReports.mockResolvedValue(NOTHING_WAITING);
    control<HTMLButtonElement>('.opt-btn-secondary').click();
    await vi.waitFor(() => expect(document.body.textContent).not.toContain('kept for 14 days'));
    expect(outbox.forgetExpiredReports).toHaveBeenCalledTimes(1);
  });

  it('follows what the worker sends and what a log-out erases', async () => {
    outbox.keptReports.mockResolvedValue({ ...NOTHING_WAITING, sending: 1 });
    await show();
    outbox.keptReports.mockResolvedValue(NOTHING_WAITING);
    for (const listener of storageListeners) listener({ [FEEDBACK_OUTBOX_KEY]: {} }, 'local');
    await vi.waitFor(() => expect(document.querySelector('.opt-btn-secondary')).toBeNull());
  });

  it('keeps the id of a report that was not kept, so that the next press stores it once', async () => {
    outbox.submitReport.mockResolvedValue({ kind: 'not-sent', reason: 'storage' });
    openForm();
    for (const text of ['Same words', 'Same words', 'Other words']) {
      const calls = outbox.submitReport.mock.calls.length;
      write(text);
      await vi.waitFor(() => expect(outbox.submitReport).toHaveBeenCalledTimes(calls + 1));
      await vi.waitFor(() =>
        expect(control<HTMLButtonElement>('.opt-btn-primary').disabled).toBe(false),
      );
    }
    const ids = outbox.submitReport.mock.calls.map(([body]) => body.report_id);
    expect(ids[1]).toBe(ids[0]);
    expect(ids[2]).not.toBe(ids[0]);
  });
});
