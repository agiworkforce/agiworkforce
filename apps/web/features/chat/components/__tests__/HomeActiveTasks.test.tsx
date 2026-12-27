import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CloudAgentRun } from '@agiworkforce/cloud-contracts';
import { useAuthStore } from '@shared/stores/authentication-store';
import { useBillingStore } from '@shared/stores/web-auth-store';
import { HomeActiveTasks, HOME_ACTIVE_VISIBLE_LIMIT } from '../HomeActiveTasks';

type ReactI18nextModule = typeof import('react-i18next');
type CloudTasksClientModule = typeof import('@/features/tasks/services/cloud-tasks-client');

const mocks = vi.hoisted(() => ({
  listRuns: vi.fn(),
  requestMe: vi.fn(),
}));

vi.mock('@shared/services/me-request', () => ({ requestMe: mocks.requestMe }));

vi.mock('react-i18next', async (importOriginal) => {
  const { createInstance } = await import('i18next');
  const { resources } = await import('@agiworkforce/i18n');
  const instance = createInstance();
  await instance.init({
    lng: 'en',
    fallbackLng: false,
    resources,
    ns: ['chat'],
    defaultNS: 'chat',
    interpolation: { escapeValue: false },
  });
  const t = instance.getFixedT('en', 'chat');
  return { ...(await importOriginal<ReactI18nextModule>()), useTranslation: () => ({ t }) };
});

vi.mock('@/features/tasks/services/cloud-tasks-client', async (importOriginal) => ({
  ...(await importOriginal<CloudTasksClientModule>()),
  createWebCloudTasksClient: () => ({ listRuns: mocks.listRuns }),
}));

let sequence = 0;

function run(overrides: Partial<CloudAgentRun>): CloudAgentRun {
  sequence += 1;
  const id = `00000000-0000-4000-8000-${String(sequence).padStart(12, '0')}`;
  return {
    id,
    userId: 'user-1',
    requestId: `request-${sequence}`,
    conversationId: `conversation-${sequence}`,
    conversationTitle: `Task ${sequence}`,
    originSurface: 'web',
    workMode: 'agiwork',
    state: 'running',
    provider: 'provider',
    model: 'model',
    lastEventSequence: 0,
    cancellationRequestedAt: null,
    completedAt: null,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    ...overrides,
  } as CloudAgentRun;
}

function serve(runs: CloudAgentRun[]) {
  mocks.listRuns.mockResolvedValue({ runs, nextCursor: null });
}

beforeEach(() => {
  sequence = 0;
  mocks.listRuns.mockReset();
  useAuthStore.setState({ user: { id: 'user-1' } as never });
});

afterEach(() => {
  cleanup();
  useAuthStore.setState({ user: null });
});

describe('HomeActiveTasks', () => {
  it('stays hidden when nothing is unfinished', async () => {
    serve([run({ workMode: 'chat', state: 'ready_for_review' }), run({ state: 'completed' })]);
    const { container } = render(<HomeActiveTasks />);
    await waitFor(() => expect(mocks.listRuns).toHaveBeenCalledTimes(1));
    expect(container).toBeEmptyDOMElement();
  });

  it('does not ask for runs when nobody is signed in', () => {
    useAuthStore.setState({ user: null });
    const { container } = render(<HomeActiveTasks />);
    expect(mocks.listRuns).not.toHaveBeenCalled();
    expect(container).toBeEmptyDOMElement();
  });

  it('offers each unfinished work as one plain row that opens it', async () => {
    const waiting = run({ conversationTitle: 'Fix the discount below zero', state: 'paused' });
    const chat = run({
      conversationTitle: 'Tell Lena',
      state: 'awaiting_approval',
      workMode: 'chat',
    });
    const done = run({ conversationTitle: 'Draft launch email', state: 'ready_for_review' });
    serve([waiting, done, chat]);
    render(<HomeActiveTasks />);

    const list = await screen.findByRole('list', { name: 'Unfinished work' });
    expect(
      within(list)
        .getAllByRole('link')
        .map((row) => row.textContent),
    ).toEqual(['Continue: Fix the discount below zero', 'Continue: Tell Lena']);
    const row = within(list).getByRole('link', { name: 'Continue: Fix the discount below zero' });
    expect(row).toHaveAttribute('href', `/chat/${waiting.conversationId}`);
    expect(row.className).not.toMatch(/\bborder\b/);
  });

  it('shows three at most', async () => {
    serve(Array.from({ length: HOME_ACTIVE_VISIBLE_LIMIT + 2 }, () => run({ state: 'running' })));
    render(<HomeActiveTasks />);

    const list = await screen.findByTestId('home-active-tasks');
    expect(HOME_ACTIVE_VISIBLE_LIMIT).toBe(3);
    expect(within(list).getAllByRole('listitem')).toHaveLength(3);
  });

  it('says the tasks could not load when the account could not be read, and lists them after Retry', async () => {
    useAuthStore.setState({ user: null });
    useBillingStore.setState({
      user: null,
      error: '/api/me returned 503',
      isLoading: false,
      initialized: true,
    });
    const reread = vi.fn(async () => {
      useBillingStore.setState({ user: { id: 'user-1' }, error: null });
      useAuthStore.setState({ user: { id: 'user-1' } as never });
    });
    const { refreshUser } = useBillingStore.getState();
    const { fetchUser } = useAuthStore.getState();
    useBillingStore.setState({ refreshUser: reread });
    useAuthStore.setState({ fetchUser: async () => undefined });
    serve([run({ conversationTitle: 'Compile vendor list' })]);
    render(<HomeActiveTasks />);

    expect(screen.getByText('Could not load your active tasks.')).toBeInTheDocument();
    expect(mocks.listRuns).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByText('Continue: Compile vendor list')).toBeInTheDocument();
    expect(reread).toHaveBeenCalledTimes(1);

    useBillingStore.setState({ refreshUser, user: null });
    useAuthStore.setState({ fetchUser });
  });

  it('leaves it to the page to say that there is no connection', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    mocks.listRuns.mockRejectedValue(new Error('Failed to fetch'));
    render(<HomeActiveTasks />);
    await waitFor(() => expect(mocks.listRuns).toHaveBeenCalled());
    await act(async () => {});
    expect(screen.queryByText('Could not load your active tasks.')).toBeNull();
    vi.restoreAllMocks();
  });

  it('keeps the line and the focus on Retry while the account is read again', async () => {
    useAuthStore.setState({ user: null });
    const { fetchUser } = useAuthStore.getState();
    useAuthStore.setState({ fetchUser: async () => undefined });
    mocks.requestMe.mockResolvedValue(new Response('{}', { status: 503 }));
    await useBillingStore.getState().refreshUser();
    render(<HomeActiveTasks />);
    const retry = screen.getByRole('button', { name: 'Retry' });
    retry.focus();

    let answer: (response: Response) => void = () => undefined;
    mocks.requestMe.mockReturnValue(
      new Promise<Response>((resolve) => {
        answer = resolve;
      }),
    );
    fireEvent.click(retry);
    expect(retry).toBeInTheDocument();
    expect(retry).toHaveFocus();
    expect(retry).toHaveAttribute('aria-busy', 'true');
    const asked = mocks.requestMe.mock.calls.length;
    fireEvent.click(retry);
    expect(mocks.requestMe).toHaveBeenCalledTimes(asked);

    await act(async () => answer(new Response('{}', { status: 503 })));
    expect(retry).toHaveFocus();
    expect(retry).not.toHaveAttribute('aria-busy');

    useBillingStore.getState()._reset();
    useAuthStore.setState({ fetchUser });
  });

  it('shows Retry as busy while the tasks are asked for again', async () => {
    mocks.listRuns.mockRejectedValueOnce(new Error('503'));
    render(<HomeActiveTasks />);
    const retry = await screen.findByRole('button', { name: 'Retry' });
    let fail: (reason: Error) => void = () => undefined;
    mocks.listRuns.mockReturnValue(
      new Promise((_, reject) => {
        fail = reject;
      }),
    );
    retry.focus();
    fireEvent.click(retry);
    await waitFor(() => expect(retry).toHaveAttribute('aria-busy', 'true'));
    await act(async () => fail(new Error('503')));
    expect(retry).not.toHaveAttribute('aria-busy');
    expect(retry).toHaveFocus();
  });
});
