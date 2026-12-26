/** @vitest-environment jsdom */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { FeedbackReportBody } from '@agiworkforce/cloud-contracts';
import type { ReportDelivery, WaitingReports } from '../src/features/feedback/outbox';

const outbox = vi.hoisted(() => ({
  submitReport: vi.fn<(body: FeedbackReportBody) => Promise<ReportDelivery>>(),
  waitingReports: vi.fn<() => Promise<WaitingReports>>(),
  flushFeedbackOutbox: vi.fn(async () => undefined),
  sendSignedOutReportsFromAccount: vi.fn(async () => undefined),
}));
vi.mock('../src/features/feedback/outbox', () => outbox);

import { createReportSection } from '../src/features/feedback/report-form';

const NOTHING_WAITING: WaitingReports = { sending: 0, signedOut: 0 };

function control<T extends Element>(selector: string): T {
  const found = document.querySelector<T>(selector);
  if (!found) throw new Error(`${selector} is not on the page`);
  return found;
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
  });
  outbox.waitingReports.mockResolvedValue(NOTHING_WAITING);
  outbox.submitReport.mockResolvedValue({ kind: 'sent' });
  const section = createReportSection();
  document.body.replaceChildren(section.element);
  await section.loaded;
});

afterEach(() => {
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
    ['kept offline', { kind: 'queued' }, 'saved in this browser', true],
    ['over the limit', { kind: 'rate-limited', kept: true }, 'last hour', true],
    ['refused', { kind: 'refused' }, 'was not accepted', false],
    ['without room', { kind: 'not-sent', reason: 'queue-full' }, 'already holds 20', false],
  ])('says what became of a report %s', async (_name, delivery, words, taken) => {
    outbox.submitReport.mockResolvedValue(delivery);
    openForm();
    write('It broke');

    await vi.waitFor(() => expect(status()).toContain(words));
    expect(control<HTMLTextAreaElement>('#opt-report-message').value).toBe(taken ? '' : 'It broke');
    expect(control<HTMLButtonElement>('.opt-btn-primary').disabled).toBe(false);
  });

  it('offers to send what is waiting, and asks before a name goes on a signed-out report', async () => {
    outbox.waitingReports.mockResolvedValue({ sending: 2, signedOut: 0 });
    const waiting = createReportSection();
    document.body.replaceChildren(waiting.element);
    await waiting.loaded;
    expect(document.body.textContent).toContain('2 reports are saved in this browser');
    outbox.waitingReports.mockResolvedValue({ sending: 0, signedOut: 1 });
    control<HTMLButtonElement>('.opt-btn-secondary').click();
    await vi.waitFor(() =>
      expect(control('.opt-btn-secondary').textContent).toBe('Send with my account'),
    );
    expect(outbox.flushFeedbackOutbox).toHaveBeenCalledWith({ now: true });
    expect(outbox.sendSignedOutReportsFromAccount).not.toHaveBeenCalled();

    outbox.waitingReports.mockResolvedValue(NOTHING_WAITING);
    control<HTMLButtonElement>('.opt-btn-secondary').click();
    await vi.waitFor(() =>
      expect(control('.opt-btn-secondary').closest<HTMLElement>('.opt-row')!.hidden).toBe(true),
    );
    expect(outbox.sendSignedOutReportsFromAccount).toHaveBeenCalledTimes(1);
  });
});
