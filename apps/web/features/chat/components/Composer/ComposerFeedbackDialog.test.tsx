import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { createInstance } from 'i18next';
import { initReactI18next } from 'react-i18next';
import { FEEDBACK_REPORT_QUEUE_MAX } from '@agiworkforce/cloud-contracts';
import { baseInitOptions } from '@agiworkforce/i18n';
import { UNSENT_REPORT_PREFIX } from '@/lib/feedback/unsent-reports';
import { openFeedbackReport } from '@/lib/feedback/open-report';
import { hostBridgeStub } from '@/test/host-bridge-stub';
import { onAppCommand } from '@shared/lib/app-commands';
import { CACHE_SCOPE_STORAGE_KEY } from '@shared/stores/kept-unsent-work';
import { __resetPageAccountForTests, notePageAccount } from '@shared/stores/page-account';
import { ComposerFeedbackDialog } from './ComposerFeedbackDialog';

const feedbackMocks = vi.hoisted(() => ({
  addCsrfHeaders: vi.fn(async (headers: Record<string, string>) => ({
    ...headers,
    'x-csrf-token': 'csrf-feedback',
  })),
  clearCsrfToken: vi.fn(),
}));

vi.mock('@/lib/client/csrf', () => feedbackMocks);

await createInstance()
  .use(initReactI18next)
  .init({ ...baseInitOptions, lng: 'en' });

/** Signs the page in, as the account store does: the page, then what the storage is recorded for. */
function signIn(accountId: string): void {
  localStorage.setItem(CACHE_SCOPE_STORAGE_KEY, `${accountId}/personal`);
  notePageAccount(accountId);
}

function setOnline(online: boolean): void {
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(online);
}

function keptKeys(): string[] {
  return Object.keys(localStorage).filter((key) => key.startsWith(UNSENT_REPORT_PREFIX));
}

function sentBodies(): Array<Record<string, unknown> & { metadata: Record<string, unknown> }> {
  return vi.mocked(fetch).mock.calls.map(([, init]) => JSON.parse(String(init?.body)));
}

function writeAndSend(text: string): void {
  fireEvent.change(screen.getByLabelText('Details'), { target: { value: text } });
  fireEvent.click(screen.getByRole('button', { name: 'Send feedback' }));
}

describe('ComposerFeedbackDialog', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    Reflect.deleteProperty(window, 'agiHost');
  });

  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    __resetPageAccountForTests();
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify({ success: true }), { status: 200 })),
    );
  });

  it('submits real web feedback without attaching conversation content', async () => {
    render(<ComposerFeedbackDialog conversationId="conversation-7" />);

    fireEvent.click(screen.getByRole('button', { name: 'Feedback' }));
    fireEvent.click(screen.getByRole('button', { name: 'Something is broken' }));
    fireEvent.change(screen.getByLabelText('Details'), {
      target: { value: 'The artifact preview did not refresh.' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Send feedback' }));

    await waitFor(() => expect(screen.getByText(/your feedback was sent/i)).toBeDefined());
    expect(feedbackMocks.addCsrfHeaders).toHaveBeenCalledTimes(1);

    const [, request] = vi.mocked(fetch).mock.calls[0] ?? [];
    const body = JSON.parse(String(request?.body)) as {
      subject: string;
      message: string;
      metadata: Record<string, string>;
    };
    expect(body.subject).toContain('Something is broken');
    expect(body.message).toBe('The artifact preview did not refresh.');
    expect(body.metadata).toMatchObject({
      source: 'web',
      conversation_id: 'conversation-7',
    });
    expect(JSON.stringify(body)).not.toContain('prompt');
  });

  describe('sent from the Desktop window', () => {
    afterEach(() => {
      delete window.agiHost;
    });

    it('says it came from Desktop, with the version of the app and not of the page', async () => {
      window.agiHost = { ...hostBridgeStub(), appVersion: '4.2.0', platform: 'electron-darwin' };
      render(<ComposerFeedbackDialog />);

      fireEvent.click(screen.getByRole('button', { name: 'Feedback' }));
      fireEvent.click(screen.getByRole('button', { name: 'Something is broken' }));
      fireEvent.change(screen.getByLabelText('Details'), { target: { value: 'It froze.' } });
      fireEvent.click(screen.getByRole('button', { name: 'Send feedback' }));
      await waitFor(() => expect(screen.getByText(/your feedback was sent/i)).toBeDefined());

      const [, request] = vi.mocked(fetch).mock.calls[0] ?? [];
      const body = JSON.parse(String(request?.body)) as Record<string, unknown>;
      expect(body).toMatchObject({
        subject: 'Something is broken · Desktop app',
        metadata: {
          type: 'bug',
          source: 'desktop',
          platform: 'macos',
          version: '4.2.0',
        },
        diagnostics: { surface: 'desktop', appVersion: '4.2.0' },
      });
    });
  });

  describe('a screenshot attached to the report', () => {
    const attachAndSend = async (receipt: Record<string, unknown>) => {
      vi.stubGlobal(
        'fetch',
        vi.fn(async () => new Response(JSON.stringify(receipt), { status: 200 })),
      );
      const { container } = render(<ComposerFeedbackDialog />);
      fireEvent.click(screen.getByRole('button', { name: 'Feedback' }));
      const input = container.ownerDocument.querySelector('input[type="file"]') as HTMLInputElement;
      fireEvent.change(input, {
        target: { files: [new File(['png'], 'shot.png', { type: 'image/png' })] },
      });
      await screen.findByAltText('Screenshot attached to this feedback');
      fireEvent.change(screen.getByLabelText('Details'), { target: { value: 'Layout broke.' } });
      fireEvent.click(screen.getByRole('button', { name: 'Send feedback' }));
      await waitFor(() => expect(screen.getByText(/your feedback was sent/i)).toBeDefined());
    };

    it('says so when the server could not store the screenshot', async () => {
      await attachAndSend({ success: true, screenshot_stored: false });

      expect(screen.getByText(/Your note was sent without the screenshot\./i)).toBeDefined();
    });

    it('stays quiet when the screenshot was stored', async () => {
      await attachAndSend({ success: true, screenshot_stored: true });

      expect(screen.queryByText(/could not be stored/i)).toBeNull();
    });
  });

  it('shows a retryable error when the server rejects feedback', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(JSON.stringify({ error: { message: 'Feedback is unavailable.' } }), {
            status: 400,
          }),
      ),
    );
    render(<ComposerFeedbackDialog />);

    fireEvent.click(screen.getByRole('button', { name: 'Feedback' }));
    fireEvent.change(screen.getByLabelText('Details'), { target: { value: 'Hello' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send feedback' }));

    await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('unavailable'));
    expect(screen.getByRole('button', { name: 'Send feedback' })).not.toBeDisabled();
  });

  it('freezes the draft while the report is sending and releases it when sending fails', async () => {
    let settle!: (response: Response) => void;
    vi.stubGlobal(
      'fetch',
      vi.fn(
        () =>
          new Promise<Response>((resolve) => {
            settle = resolve;
          }),
      ),
    );
    render(<ComposerFeedbackDialog />);

    fireEvent.click(screen.getByRole('button', { name: 'Feedback' }));
    fireEvent.change(screen.getByLabelText('Details'), { target: { value: 'First part' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send feedback' }));

    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(1));
    expect(screen.getByLabelText('Details')).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Something is broken' })).toBeDisabled();

    settle(new Response(JSON.stringify({ error: 'Nope' }), { status: 400 }));
    await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('Nope'));
    expect(screen.getByLabelText('Details')).toBeEnabled();
    expect(screen.getByLabelText('Details')).toHaveValue('First part');
  });

  it('keeps text typed after the sent snapshot when that report is accepted', async () => {
    let settle!: (response: Response) => void;
    vi.stubGlobal(
      'fetch',
      vi.fn(
        () =>
          new Promise<Response>((resolve) => {
            settle = resolve;
          }),
      ),
    );
    render(<ComposerFeedbackDialog />);

    fireEvent.click(screen.getByRole('button', { name: 'Feedback' }));
    fireEvent.change(screen.getByLabelText('Details'), { target: { value: 'First part' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send feedback' }));
    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(1));

    fireEvent.change(screen.getByLabelText('Details'), {
      target: { value: 'First part and more' },
    });
    settle(new Response(JSON.stringify({ success: true }), { status: 200 }));

    await waitFor(() => expect(screen.getByText(/your feedback was sent/i)).toBeDefined());
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    fireEvent.click(screen.getByRole('button', { name: 'Feedback' }));
    expect(screen.getByLabelText('Details')).toHaveValue('First part and more');
  });

  it('does not send a second time when the form is closed and opened during a slow send', async () => {
    let settle!: (response: Response) => void;
    vi.stubGlobal(
      'fetch',
      vi.fn(() => new Promise<Response>((resolve) => (settle = resolve))),
    );
    render(<ComposerFeedbackDialog />);
    fireEvent.click(screen.getByRole('button', { name: 'Feedback' }));
    writeAndSend('It is slow.');
    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(1));

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    fireEvent.click(screen.getByRole('button', { name: 'Feedback' }));

    const send = screen.getByRole('button', { name: /Send feedback/ });
    expect(send).toBeDisabled();
    fireEvent.submit(send.closest('form') as HTMLFormElement);
    expect(fetch).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    await act(async () => settle(new Response('{"success":true}', { status: 200 })));
    fireEvent.click(screen.getByRole('button', { name: 'Feedback' }));
    expect(screen.getByText(/your feedback was sent/i)).toBeDefined();
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('keeps the id of a draft the server did not accept, and gives changed text its own', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify({ error: 'Nope' }), { status: 400 })),
    );
    render(<ComposerFeedbackDialog />);
    fireEvent.click(screen.getByRole('button', { name: 'Feedback' }));
    for (const text of ['Same words', 'Same words', 'Other words']) {
      const calls = vi.mocked(fetch).mock.calls.length;
      writeAndSend(text);
      await waitFor(() => expect(fetch).toHaveBeenCalledTimes(calls + 1));
      await screen.findByRole('alert');
      await waitFor(() =>
        expect(screen.getByRole('button', { name: 'Send feedback' })).toBeEnabled(),
      );
    }

    const [first, second, third] = sentBodies();
    expect(first?.['report_id']).toMatch(/^[A-Za-z0-9_-]{16,64}$/);
    expect(second?.['report_id']).toBe(first?.['report_id']);
    expect(second?.['occurred_at']).toBe(first?.['occurred_at']);
    expect(third?.['report_id']).not.toBe(first?.['report_id']);
  });

  it('sends the report again once when only the token of the page was out of date', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce(
          new Response(JSON.stringify({ code: 'CSRF_VALIDATION_FAILED' }), { status: 403 }),
        )
        .mockResolvedValueOnce(new Response('{"success":true}', { status: 200 })),
    );
    render(<ComposerFeedbackDialog />);
    fireEvent.click(screen.getByRole('button', { name: 'Feedback' }));
    writeAndSend('A page open since yesterday.');

    await screen.findByText(/your feedback was sent/i);
    expect(feedbackMocks.clearCsrfToken).toHaveBeenCalledTimes(1);
    const [first, second] = sentBodies();
    expect(second).toEqual(first);
  });

  describe('a report that cannot be sent now', () => {
    it('is kept while offline, and sent when the connection is back', async () => {
      setOnline(false);
      signIn('user-1');
      render(<ComposerFeedbackDialog />);
      fireEvent.click(screen.getByRole('button', { name: 'Feedback' }));
      writeAndSend('No network on the train.');

      await screen.findByText("Saved. It will be sent when you're back online.");
      expect(fetch).not.toHaveBeenCalled();
      expect(keptKeys()).toHaveLength(1);
      const waiting = screen.getByRole('region', { name: 'Feedback waiting to be sent' });
      expect(within(waiting).getAllByText('No network on the train.').length).toBeGreaterThan(0);

      setOnline(true);
      await act(async () => {
        window.dispatchEvent(new Event('online'));
      });

      await screen.findByText(/your feedback was sent/i);
      expect(sentBodies()).toMatchObject([
        { message: 'No network on the train.', written_by: 'user-1' },
      ]);
      expect(keptKeys()).toEqual([]);
    });

    it('is kept when the server is in trouble, and says so', async () => {
      vi.stubGlobal(
        'fetch',
        vi.fn(async () => new Response('{}', { status: 503 })),
      );
      render(<ComposerFeedbackDialog />);
      fireEvent.click(screen.getByRole('button', { name: 'Feedback' }));
      writeAndSend('Hello');

      await screen.findByText(/Saved\. It will be sent again soon\./);
      expect(keptKeys()).toHaveLength(1);
    });

    it('is kept when something else than AGI answered', async () => {
      vi.stubGlobal(
        'fetch',
        vi.fn(async () => new Response('<html>Sign in to this network</html>', { status: 200 })),
      );
      render(<ComposerFeedbackDialog />);
      fireEvent.click(screen.getByRole('button', { name: 'Feedback' }));
      writeAndSend('Never reached the team');

      await screen.findByText(/^Saved\./);
      expect(screen.queryByText(/your feedback was sent/i)).toBeNull();
      expect(keptKeys()).toHaveLength(1);
    });

    it('says without opening it that AGI did not accept one, and keeps the words', async () => {
      setOnline(false);
      signIn('user-1');
      render(<ComposerFeedbackDialog />);
      fireEvent.click(screen.getByRole('button', { name: 'Feedback' }));
      writeAndSend('Not to their liking');
      await screen.findByText(/^Saved\./);

      vi.stubGlobal(
        'fetch',
        vi.fn(async () => new Response('{}', { status: 400 })),
      );
      setOnline(true);
      fireEvent.click(screen.getByRole('button', { name: 'Send now' }));

      const refusal = await screen.findByText(
        /This report couldn['’]t be sent\. Copy what you need, then delete it or try again\./,
      );
      expect(refusal.closest('details')).toBeNull();
      expect(screen.queryByText(/^Saved\./)).toBeNull();
      expect(screen.getAllByText('Not to their liking').length).toBeGreaterThan(0);
    });

    it('tells its author once that an old one was removed', async () => {
      signIn('user-1');
      const writtenAt = new Date(Date.now() - 15 * 24 * 60 * 60 * 1000).toISOString();
      const reportId = 'report-000000000001';
      localStorage.setItem(
        `${UNSENT_REPORT_PREFIX}${reportId}`,
        JSON.stringify({
          format: 'agi-feedback-report/1',
          accountId: 'user-1',
          reason: 'offline',
          attempts: 1,
          notBefore: 0,
          report: {
            report_id: reportId,
            occurred_at: writtenAt,
            subject: 'Old',
            message: 'Two weeks and a day',
            metadata: {},
          },
        }),
      );
      render(<ComposerFeedbackDialog />);
      fireEvent.click(screen.getByRole('button', { name: 'Feedback' }));

      expect(
        screen.getByText(/couldn['’]t be sent within 14 days, so it was deleted/),
      ).toBeDefined();
      expect(fetch).not.toHaveBeenCalled();
      fireEvent.click(screen.getByRole('button', { name: 'OK' }));
      expect(screen.queryByText(/couldn['’]t be sent within 14 days/)).toBeNull();
      expect(keptKeys()).toEqual([]);
    });

    it('is not shown to another account, and can be deleted by its author after a question', async () => {
      setOnline(false);
      signIn('user-1');
      const first = render(<ComposerFeedbackDialog />);
      fireEvent.click(screen.getByRole('button', { name: 'Feedback' }));
      writeAndSend('Only mine to read.');
      await screen.findByText(/^Saved\./);
      first.unmount();

      signIn('user-2');
      const other = render(<ComposerFeedbackDialog />);
      fireEvent.click(screen.getByRole('button', { name: 'Feedback' }));
      expect(screen.queryByText('Only mine to read.')).toBeNull();
      other.unmount();

      signIn('user-1');
      render(<ComposerFeedbackDialog />);
      fireEvent.click(screen.getByRole('button', { name: 'Feedback' }));
      fireEvent.click(
        screen.getByRole('button', { name: 'Delete the unsent feedback: Only mine to read.' }),
      );
      expect(keptKeys()).toHaveLength(1);
      const question = await screen.findByRole('alertdialog');
      expect(question).toHaveTextContent("It hasn't been sent. Deleting it can't be undone.");
      fireEvent.click(within(question).getByRole('button', { name: 'Delete' }));

      await waitFor(() => expect(keptKeys()).toEqual([]));
      expect(screen.queryByRole('region', { name: 'Feedback waiting to be sent' })).toBeNull();
    });

    it('stays in the form when there is no room for another', async () => {
      setOnline(false);
      render(<ComposerFeedbackDialog />);
      fireEvent.click(screen.getByRole('button', { name: 'Feedback' }));
      for (let index = 0; index < FEEDBACK_REPORT_QUEUE_MAX; index += 1) {
        writeAndSend(`Report ${index}`);
        await screen.findByText(/^Saved\./);
        fireEvent.click(screen.getByRole('button', { name: 'Done' }));
        fireEvent.click(screen.getByRole('button', { name: 'Feedback' }));
      }
      writeAndSend('One too many');

      expect(await screen.findByRole('alert')).toHaveTextContent(
        `You already have ${FEEDBACK_REPORT_QUEUE_MAX} reports waiting to be sent.`,
      );
      expect(screen.getByLabelText('Details')).toHaveValue('One too many');
      expect(keptKeys()).toHaveLength(FEEDBACK_REPORT_QUEUE_MAX);
    });

    it('is not kept when the session is no longer its author', async () => {
      vi.stubGlobal(
        'fetch',
        vi.fn(async () => new Response('{}', { status: 409 })),
      );
      signIn('user-1');
      render(<ComposerFeedbackDialog />);
      fireEvent.click(screen.getByRole('button', { name: 'Feedback' }));
      writeAndSend('Written before the switch');

      expect(await screen.findByRole('alert')).toHaveTextContent(/no longer signed in/);
      expect(screen.getByLabelText('Details')).toHaveValue('Written before the switch');
      expect(keptKeys()).toEqual([]);
    });
  });

  it('opens on the kind the person asked for', async () => {
    let open = false;
    const { rerender } = render(<ComposerFeedbackDialog open={open} hideTrigger />);
    const stop = onAppCommand('open-feedback', () => {
      open = true;
    });
    const fallback = vi.fn();
    openFeedbackReport('bug', fallback);
    stop();
    rerender(<ComposerFeedbackDialog open={open} hideTrigger />);

    expect(screen.getByRole('button', { name: 'Something is broken' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(fallback).not.toHaveBeenCalled();
  });

  it('says in the desktop app that it is the desktop app, on which machine', async () => {
    Object.defineProperty(window, 'agiHost', {
      configurable: true,
      value: {
        shell: 'electron',
        platform: 'darwin',
        appVersion: '0.9.1',
        invokeRuntime: async (command: string) =>
          command === 'device_registry_profile'
            ? {
                ok: true,
                value: {
                  installId: 'install-1',
                  name: 'Studio',
                  platform: 'darwin',
                  osVersion: '27.1',
                  architecture: 'arm64',
                  appVersion: '0.9.2',
                  capabilities: {},
                },
              }
            : { ok: false, error: { code: 'unknown', message: command } },
      },
    });
    render(<ComposerFeedbackDialog />);
    fireEvent.click(screen.getByRole('button', { name: 'Feedback' }));
    expect(
      screen.getByText(
        /messages\. In the desktop app, also your operating system, its version and processor type\./,
      ),
    ).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Something is broken' }));
    writeAndSend('The window went blank.');

    await screen.findByText(/your feedback was sent/i);
    const [body] = sentBodies();
    expect(body).toMatchObject({
      subject: 'Something is broken · Desktop app',
      metadata: {
        source: 'desktop',
        platform: 'macos',
        version: '0.9.2',
        client: {
          appVersion: '0.9.2',
          os: 'macos',
          osVersion: '27.1',
          arch: 'arm64',
          shell: 'electron',
        },
      },
      diagnostics: { surface: 'desktop', appVersion: '0.9.2' },
    });
    expect(JSON.stringify(body)).not.toContain('Studio');
  });

  it('says what kind of report it is about a task', async () => {
    render(<ComposerFeedbackDialog variant="task" runId="run-1" messageId="answer-1" />);
    fireEvent.click(screen.getByRole('button', { name: 'Task feedback' }));
    fireEvent.click(screen.getByRole('button', { name: 'Something is broken' }));
    writeAndSend('It stopped halfway.');

    await screen.findByText(/your feedback was sent/i);
    expect(sentBodies()[0]?.metadata).toMatchObject({
      type: 'bug',
      feedback_context: 'task_feedback',
      run_id: 'run-1',
      message_id: 'answer-1',
    });
  });

  it('submits a refusal report with bounded identifiers and no conversation content', async () => {
    render(
      <ComposerFeedbackDialog
        variant="safety-appeal"
        conversationId="conversation-9"
        messageId="assistant-4"
        finishReason="content_filter"
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Report issue' }));
    expect(screen.getByRole('heading', { name: 'Report an incorrect refusal' })).toBeDefined();
    expect(screen.queryByText('Feedback type')).toBeNull();

    fireEvent.change(screen.getByLabelText('Details'), {
      target: { value: 'This was a benign request about defensive security.' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Submit report' }));

    await waitFor(() => expect(screen.getByText(/your report was recorded/i)).toBeDefined());

    const [, request] = vi.mocked(fetch).mock.calls[0] ?? [];
    const body = JSON.parse(String(request?.body)) as {
      subject: string;
      message: string;
      metadata: Record<string, string>;
    };
    expect(body.subject).toContain('Incorrect safety refusal');
    expect(body.metadata).toMatchObject({
      source: 'web',
      feedback_context: 'safety_refusal',
      conversation_id: 'conversation-9',
      message_id: 'assistant-4',
      finish_reason: 'content_filter',
    });
    expect(body.metadata).not.toHaveProperty('prompt');
    expect(body.metadata).not.toHaveProperty('response');
    expect(body.metadata).not.toHaveProperty('conversation_content');
    expect(body.metadata).not.toHaveProperty('type');
    expect(body).not.toHaveProperty('diagnostics');
  });

  describe('diagnostics on a bug report', () => {
    const sendReport = (kind: string, beforeSend: () => void = () => {}) => {
      render(<ComposerFeedbackDialog conversationId="conversation-7" />);
      fireEvent.click(screen.getByRole('button', { name: 'Feedback' }));
      fireEvent.click(screen.getByRole('button', { name: kind }));
      beforeSend();
      fireEvent.change(screen.getByLabelText('Details'), { target: { value: 'It broke.' } });
      fireEvent.click(screen.getByRole('button', { name: 'Send feedback' }));
    };

    const sentBody = () => {
      const [, request] = vi.mocked(fetch).mock.calls[0] ?? [];
      return JSON.parse(String(request?.body)) as {
        metadata: Record<string, string>;
        diagnostics?: Record<string, unknown>;
      };
    };

    it('attaches the web bundle by default, with the switch and its notice shown', async () => {
      sendReport('Something is broken', () => {
        expect(
          screen.getByRole('checkbox', {
            name: /Include diagnostics: build, platform, language, time zone, window size and recent errors\./i,
          }),
        ).toBeChecked();
        expect(
          screen.getByText(
            /Include diagnostics: build, platform, language, time zone, window size and recent errors\./i,
          ),
        ).toBeDefined();
        expect(
          screen.getByText(/Includes app version, browser, page and chat ID\. Not your messages\./),
        ).toBeDefined();
        expect(
          screen.queryByText(
            /Attach diagnostics: app version, platform, language, time zone and screen size\. Never your chats or files\./i,
          ),
        ).toBeNull();
      });

      await waitFor(() => expect(screen.getByText(/your feedback was sent/i)).toBeDefined());
      const body = sentBody();
      expect(body.metadata).toMatchObject({ type: 'bug' });
      expect(body.diagnostics).toMatchObject({
        surface: 'web',
        conversationId: 'conversation-7',
      });
      expect(body.diagnostics).toHaveProperty('recentEvents');
    });

    it('sends no bundle when the reporter turns the switch off', async () => {
      sendReport('Something is broken', () =>
        fireEvent.click(
          screen.getByRole('checkbox', {
            name: /Include diagnostics: build, platform, language, time zone, window size and recent errors\./i,
          }),
        ),
      );

      await waitFor(() => expect(screen.getByText(/your feedback was sent/i)).toBeDefined());
      const body = sentBody();
      expect(body.metadata).toMatchObject({ type: 'bug' });
      expect(body).not.toHaveProperty('diagnostics');
    });

    it('offers no switch and sends no bundle for a feature request', async () => {
      sendReport('Feature request', () =>
        expect(
          screen.queryByRole('checkbox', {
            name: /Include diagnostics: build, platform, language, time zone, window size and recent errors\./i,
          }),
        ).toBeNull(),
      );

      await waitFor(() => expect(screen.getByText(/your feedback was sent/i)).toBeDefined());
      const body = sentBody();
      expect(body.metadata).toMatchObject({ type: 'feature' });
      expect(body).not.toHaveProperty('diagnostics');
    });
  });
});
