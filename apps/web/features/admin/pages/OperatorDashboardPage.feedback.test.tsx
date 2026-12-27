import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';

vi.mock('@/lib/client/csrf', async (importOriginal) => ({
  ...(await importOriginal<ImportedModule0>()),
  addCsrfHeaders: () => ({}),
}));

import { OperatorDashboardPage } from './OperatorDashboardPage';

const FEEDBACK = [
  {
    id: 'feedback-1',
    userId: 'user-1',
    email: 'reporter@example.com',
    subject: 'AGI Work task · Web chat',
    message: 'This used the wrong source.',
    createdAt: '2026-11-08T10:00:00.000Z',
    pagePath: '/chat/conversation-2',
    screenshotKey: 'feedback/user-1/shot.png',
    triageStatus: 'new',
    diagnostics: null,
    supportCase: null,
    context: {
      source: 'web',
      feedback_context: 'task_feedback',
      run_id: 'run-9',
      message_id: 'message-4',
      conversation_id: 'conversation-2',
    },
  },
  {
    id: 'feedback-2',
    userId: null,
    email: null,
    subject: 'General feedback',
    message: 'Nice.',
    createdAt: '2026-11-08T11:00:00.000Z',
    pagePath: null,
    screenshotKey: null,
    triageStatus: 'new',
    diagnostics: null,
    supportCase: null,
    context: {},
  },
];

beforeEach(() => {
  window.history.replaceState(null, '', '/admin#feedback');
  vi.stubGlobal(
    'fetch',
    vi.fn(
      async () =>
        ({
          ok: true,
          status: 200,
          json: async () => ({
            feedback: FEEDBACK,
            nextCursor: null,
            counts: { new: 2, read: 0, resolved: 0, all: 2 },
            totals: { reports: 2, ratings: 0 },
          }),
        }) as unknown as Response,
    ),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
  window.history.replaceState(null, '', '/admin');
});

describe('founder console feedback inbox', () => {
  it('shows the run and message a report names beside its note', async () => {
    render(<OperatorDashboardPage />);

    const card = (await screen.findByText('This used the wrong source.')).closest(
      'li',
    ) as HTMLElement;
    const context = within(card).getByLabelText('Reporter-supplied context');
    expect(context.textContent).toContain('Run');
    expect(context.textContent).toContain('run-9');
    expect(context.textContent).toContain('message-4');
    expect(context.textContent).toContain('conversation-2');
  });

  it('shows no context block for a report that carried none', async () => {
    render(<OperatorDashboardPage />);

    const card = (await screen.findByText('Nice.')).closest('li') as HTMLElement;
    expect(within(card).queryByLabelText('Reporter-supplied context')).toBeNull();
  });
});

type ImportedModule0 = typeof import('@/lib/client/csrf');

describe('feedback triage from the inbox', () => {
  function posts(): Array<Record<string, unknown>> {
    const calls = (fetch as unknown as { mock: { calls: Array<[string, RequestInit?]> } }).mock
      .calls;
    return calls
      .filter(([, init]) => init?.method === 'POST')
      .map(([, init]) => JSON.parse(String(init?.body)) as Record<string, unknown>);
  }

  it('shows the screenshot through the admin-gated read, never a public url', async () => {
    render(<OperatorDashboardPage />);
    const image = await screen.findByAltText('Screenshot attached to this feedback');
    expect(image.getAttribute('src')).toBe(
      '/api/operator?view=feedback-screenshot&key=feedback%2Fuser-1%2Fshot.png',
    );
  });

  it('says the screenshot is unavailable in one line when it cannot be loaded, not a broken image', async () => {
    render(<OperatorDashboardPage />);
    const image = await screen.findByAltText('Screenshot attached to this feedback');
    fireEvent.error(image);

    expect((await screen.findByTestId('screenshot-unavailable')).textContent).toBe(
      'Screenshot unavailable',
    );
    expect(screen.queryByAltText('Screenshot attached to this feedback')).toBeNull();
  });

  it('marks an item resolved through the audited operator action', async () => {
    render(<OperatorDashboardPage />);
    const card = (await screen.findByText('This used the wrong source.')).closest(
      'li',
    ) as HTMLElement;
    fireEvent.click(within(card).getByRole('button', { name: 'Mark resolved' }));

    await waitFor(() =>
      expect(posts()).toContainEqual({
        action: 'feedback-status',
        feedbackId: 'feedback-1',
        status: 'resolved',
      }),
    );
  });

  it('asks before opening a ticket in the user name, then opens it', async () => {
    render(<OperatorDashboardPage />);
    const card = (await screen.findByText('This used the wrong source.')).closest(
      'li',
    ) as HTMLElement;
    fireEvent.click(within(card).getByRole('button', { name: 'Reply with a ticket' }));

    expect(posts()).toHaveLength(0);
    fireEvent.click(await screen.findByRole('button', { name: 'Open ticket' }));

    await waitFor(() =>
      expect(posts()).toContainEqual({ action: 'feedback-ticket', feedbackId: 'feedback-1' }),
    );
  });

  it('offers no ticket for feedback sent signed out', async () => {
    render(<OperatorDashboardPage />);
    const card = (await screen.findByText('Nice.')).closest('li') as HTMLElement;
    expect(within(card).queryByRole('button', { name: 'Reply with a ticket' })).toBeNull();
  });
});
