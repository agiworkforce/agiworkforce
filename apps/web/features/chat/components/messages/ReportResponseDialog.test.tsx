import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, type RenderResult } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  CONTENT_REPORT_CATEGORIES,
  CONTENT_REPORT_EXCERPT_MAX_CHARS,
  CONTENT_REPORT_PATH,
} from '@agiworkforce/cloud-contracts';
import { ReportResponseDialog } from './ReportResponseDialog';

type CsrfModule = typeof import('@/lib/client/csrf');

vi.mock('@/lib/client/csrf', async (importOriginal) => ({
  ...(await importOriginal<CsrfModule>()),
  addCsrfHeaders: async (headers: HeadersInit = {}) => ({ ...headers, 'x-csrf-token': 'test' }),
}));

const fetchMock = vi.fn();

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

let messageSeq = 0;
let view: RenderResult;

function renderDialog(overrides: Partial<Parameters<typeof ReportResponseDialog>[0]> = {}) {
  messageSeq += 1;
  const props = {
    open: true,
    onOpenChange: vi.fn(),
    messageId: `msg-${messageSeq}`,
    conversationId: 'conv-1',
    answerText: 'a'.repeat(CONTENT_REPORT_EXCERPT_MAX_CHARS + 50),
    onReported: vi.fn(),
    ...overrides,
  };
  view = render(<ReportResponseDialog {...props} />);
  return props;
}

function sentBodies(): Array<Record<string, unknown>> {
  return fetchMock.mock.calls.map(([, init]) => JSON.parse(String(init?.body)));
}

describe('ReportResponseDialog', () => {
  it('offers exactly the categories the intake route accepts and needs one before submitting', async () => {
    renderDialog();
    expect(screen.getAllByRole('radio')).toHaveLength(CONTENT_REPORT_CATEGORIES.length);
    expect(screen.getByRole('button', { name: 'Submit report' })).toBeDisabled();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('files the chosen category, the trimmed note and a capped excerpt, then closes', async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValue(Response.json({ success: true }));
    const props = renderDialog();
    await user.click(screen.getByRole('radio', { name: 'Privacy concern' }));
    await user.type(screen.getByLabelText('Details (optional)'), '  shows my address  ');
    await user.click(screen.getByRole('button', { name: 'Submit report' }));

    await waitFor(() => expect(props.onReported).toHaveBeenCalledTimes(1));
    expect(props.onOpenChange).toHaveBeenCalledWith(false);
    expect(fetchMock).toHaveBeenCalledWith(
      CONTENT_REPORT_PATH,
      expect.objectContaining({ method: 'POST', credentials: 'include' }),
    );
    const [body] = sentBodies();
    expect(body).toMatchObject({
      messageId: props.messageId,
      conversationId: 'conv-1',
      category: 'privacy',
      userNote: 'shows my address',
    });
    expect(String(body?.['contentExcerpt'])).toHaveLength(CONTENT_REPORT_EXCERPT_MAX_CHARS);
    expect(typeof body?.['reportId']).toBe('string');
  });

  it('keeps the draft on a rate limit and says so, and retries with the same report id', async () => {
    const user = userEvent.setup();
    fetchMock
      .mockResolvedValueOnce(new Response('{}', { status: 429 }))
      .mockResolvedValueOnce(new Response('{}', { status: 500 }))
      .mockResolvedValueOnce(Response.json({ success: true }));
    const props = renderDialog();
    await user.click(screen.getByRole('radio', { name: 'Harmful or dangerous' }));
    await user.type(screen.getByLabelText('Details (optional)'), 'unsafe steps');
    await user.click(screen.getByRole('button', { name: 'Submit report' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Too many reports for now. Try again later.',
    );
    expect(screen.getByLabelText('Details (optional)')).toHaveValue('unsafe steps');
    expect(screen.getByRole('radio', { name: 'Harmful or dangerous' })).toBeChecked();
    expect(props.onReported).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: 'Submit report' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Could not send the report. Please try again.',
    );

    await user.click(screen.getByRole('button', { name: 'Submit report' }));
    await waitFor(() => expect(props.onReported).toHaveBeenCalledTimes(1));
    const ids = new Set(sentBodies().map((body) => body['reportId']));
    expect(ids.size).toBe(1);
  });

  it('retries under the same report id after the dialog is closed and reopened, even after a remount', async () => {
    const user = userEvent.setup();
    fetchMock
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValueOnce(Response.json({ success: true }));
    const props = renderDialog();
    await user.click(screen.getByRole('radio', { name: 'Inaccurate or misleading' }));
    await user.click(screen.getByRole('button', { name: 'Submit report' }));
    await screen.findByRole('alert');

    view.rerender(<ReportResponseDialog {...props} open={false} />);
    view.rerender(<ReportResponseDialog {...props} open />);
    await user.click(screen.getByRole('radio', { name: 'Inaccurate or misleading' }));
    await user.click(screen.getByRole('button', { name: 'Submit report' }));
    await screen.findByRole('alert');

    view.unmount();
    render(<ReportResponseDialog {...props} open />);
    await user.click(screen.getByRole('radio', { name: 'Inaccurate or misleading' }));
    await user.click(screen.getByRole('button', { name: 'Submit report' }));
    await waitFor(() => expect(props.onReported).toHaveBeenCalledTimes(1));

    const ids = sentBodies().map((body) => body['reportId']);
    expect(ids).toHaveLength(3);
    expect(new Set(ids).size).toBe(1);
  });

  it('starts a new report id once a report for the message was accepted', async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValue(Response.json({ success: true }));
    const props = renderDialog();
    await user.click(screen.getByRole('radio', { name: 'Other' }));
    await user.click(screen.getByRole('button', { name: 'Submit report' }));
    await waitFor(() => expect(props.onReported).toHaveBeenCalledTimes(1));

    view.rerender(<ReportResponseDialog {...props} open={false} />);
    view.rerender(<ReportResponseDialog {...props} open />);
    await user.click(screen.getByRole('radio', { name: 'Other' }));
    await user.click(screen.getByRole('button', { name: 'Submit report' }));
    await waitFor(() => expect(props.onReported).toHaveBeenCalledTimes(2));

    const [first, second] = sentBodies().map((body) => body['reportId']);
    expect(first).not.toBe(second);
  });

  it('tells the person that a signed-in report carries their account', () => {
    renderDialog();
    expect(
      screen.getByText(
        /characters of the answer, its IDs, and your account if you['’]re signed in\./,
      ),
    ).toBeInTheDocument();
  });

  it('shows a user-safe message when the network fails, never the raw error', async () => {
    const user = userEvent.setup();
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch: ECONNRESET'));
    renderDialog();
    await user.click(screen.getByRole('radio', { name: 'Other' }));
    await user.click(screen.getByRole('button', { name: 'Submit report' }));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Could not send the report. Please try again.');
    expect(alert.textContent).not.toContain('ECONNRESET');
  });

  it('cancels without filing anything', async () => {
    const user = userEvent.setup();
    const props = renderDialog();
    await user.click(screen.getByRole('radio', { name: 'Offensive or hateful' }));
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(props.onOpenChange).toHaveBeenCalledWith(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('names the close button apart from Cancel, and both close without filing', async () => {
    const user = userEvent.setup();
    const props = renderDialog();
    await user.click(screen.getByRole('button', { name: 'Close dialog' }));
    expect(props.onOpenChange).toHaveBeenCalledWith(false);
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
