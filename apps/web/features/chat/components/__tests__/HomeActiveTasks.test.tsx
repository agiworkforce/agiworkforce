import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CloudAgentRun } from '@agiworkforce/cloud-contracts';
import { useAuthStore } from '@shared/stores/authentication-store';
import { useBillingStore } from '@shared/stores/web-auth-store';
import {
  HomeActiveTasks,
  HOME_ACTIVE_POLL_INTERVAL_MS,
  HOME_ACTIVE_VISIBLE_LIMIT,
} from '../HomeActiveTasks';

type ReactI18nextModule = typeof import('react-i18next');

const mocks = vi.hoisted(() => ({
  listRuns: vi.fn(),
  setArchived: vi.fn<(runId: string, archived: boolean) => Promise<unknown>>(),
  toastSuccess: vi.fn(),
  toastError: vi.fn(),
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
    ns: ['v3'],
    defaultNS: 'v3',
    interpolation: { escapeValue: false },
  });
  const t = instance.getFixedT('en', 'v3');
  return { ...(await importOriginal<ReactI18nextModule>()), useTranslation: () => ({ t }) };
});

vi.mock('sonner', () => ({ toast: { success: mocks.toastSuccess, error: mocks.toastError } }));

vi.mock('@/features/tasks/services/cloud-tasks-client', () => ({
  createWebCloudTasksClient: () => ({ listRuns: mocks.listRuns }),
  setWebCloudTaskArchived: mocks.setArchived,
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
  mocks.setArchived.mockReset();
  mocks.toastSuccess.mockReset();
  mocks.toastError.mockReset();
  useAuthStore.setState({ user: { id: 'user-1' } as never });
});

afterEach(() => {
  cleanup();
  useAuthStore.setState({ user: null });
});

describe('HomeActiveTasks', () => {
  it('stays hidden when the account has no active Work or research runs', async () => {
    serve([run({ workMode: 'chat', state: 'ready_for_review' })]);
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
    expect(await screen.findByText('Compile vendor list')).toBeInTheDocument();
    expect(reread).toHaveBeenCalledTimes(1);

    useBillingStore.setState({ refreshUser, user: null });
    useAuthStore.setState({ fetchUser });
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

  it('lists active tasks with their state and a live marker on running ones', async () => {
    const running = run({ conversationTitle: 'Compile vendor list', state: 'running' });
    const review = run({ conversationTitle: 'Draft launch email', state: 'ready_for_review' });
    serve([running, review]);
    render(<HomeActiveTasks />);

    const section = await screen.findByTestId('home-active-tasks');
    expect(within(section).getByRole('heading', { name: 'Active' })).toBeInTheDocument();
    const runningRow = screen.getByTestId(`home-active-task-${running.id}`);
    expect(runningRow).toHaveAttribute('href', `/chat/${running.conversationId}`);
    expect(runningRow).toHaveTextContent('Compile vendor list');
    expect(screen.getByTestId(`home-active-task-live-${running.id}`)).toBeInTheDocument();
    expect(screen.queryByTestId(`home-active-task-live-${review.id}`)).not.toBeInTheDocument();
  });

  it('offers Clear active only when a finished task is listed', async () => {
    serve([run({ state: 'running' }), run({ state: 'awaiting_input' })]);
    render(<HomeActiveTasks />);
    await screen.findByTestId('home-active-tasks');
    expect(screen.queryByRole('button', { name: 'Clear active' })).not.toBeInTheDocument();
  });

  it('Clear active archives the finished tasks and leaves running ones listed', async () => {
    const running = run({ state: 'running' });
    const review = run({ state: 'ready_for_review' });
    const failed = run({ state: 'failed', workMode: 'research' });
    serve([running, review, failed]);
    mocks.setArchived.mockResolvedValue({});
    render(<HomeActiveTasks />);

    fireEvent.click(await screen.findByRole('button', { name: 'Clear active' }));

    await waitFor(() =>
      expect(screen.queryByTestId(`home-active-task-${review.id}`)).not.toBeInTheDocument(),
    );
    expect(mocks.setArchived.mock.calls).toEqual([
      [review.id, true],
      [failed.id, true],
    ]);
    expect(screen.queryByTestId(`home-active-task-${failed.id}`)).not.toBeInTheDocument();
    expect(screen.getByTestId(`home-active-task-${running.id}`)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Clear active' })).not.toBeInTheDocument();
    expect(mocks.toastSuccess).toHaveBeenCalledWith(
      'Cleared 2 finished tasks',
      expect.objectContaining({ action: expect.objectContaining({ label: 'Undo' }) }),
    );
  });

  it('keeps a task listed and says so when archiving it fails', async () => {
    const review = run({ state: 'ready_for_review' });
    serve([review]);
    mocks.setArchived.mockRejectedValue(new Error('conflict'));
    render(<HomeActiveTasks />);

    fireEvent.click(await screen.findByRole('button', { name: 'Clear active' }));

    await waitFor(() =>
      expect(mocks.toastError).toHaveBeenCalledWith('Could not clear 1 task. Try again.'),
    );
    expect(screen.getByTestId(`home-active-task-${review.id}`)).toBeInTheDocument();
    expect(mocks.toastSuccess).not.toHaveBeenCalled();
  });

  it('Undo restores the cleared tasks', async () => {
    const review = run({ state: 'completed' });
    serve([review]);
    mocks.setArchived.mockResolvedValue({});
    render(<HomeActiveTasks />);

    fireEvent.click(await screen.findByRole('button', { name: 'Clear active' }));
    await waitFor(() => expect(mocks.toastSuccess).toHaveBeenCalled());
    const options = mocks.toastSuccess.mock.calls[0]?.[1] as { action: { onClick: () => void } };
    options.action.onClick();

    await waitFor(() => expect(mocks.setArchived).toHaveBeenCalledWith(review.id, false));
    await waitFor(() => expect(mocks.listRuns).toHaveBeenCalledTimes(2));
  });

  it('shows a retry when the list cannot load', async () => {
    mocks.listRuns.mockRejectedValueOnce(new Error('offline'));
    render(<HomeActiveTasks />);

    expect(await screen.findByTestId('home-active-tasks-error')).toHaveTextContent(
      'Could not load your active tasks.',
    );
    serve([run({ state: 'running' })]);
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByTestId('home-active-tasks')).toBeInTheDocument();
  });

  it('caps the list and links the rest to Tasks', async () => {
    serve(Array.from({ length: HOME_ACTIVE_VISIBLE_LIMIT + 2 }, () => run({ state: 'running' })));
    render(<HomeActiveTasks />);

    const section = await screen.findByTestId('home-active-tasks');
    expect(within(section).getAllByRole('listitem')).toHaveLength(HOME_ACTIVE_VISIBLE_LIMIT);
    expect(within(section).getByRole('link', { name: 'Tasks' })).toHaveAttribute('href', '/tasks');
  });
});

describe('HomeActiveTasks left on screen', () => {
  const HOUR_MS = 60 * 60_000;

  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it.each([
    ['awaiting_input', false],
    ['running', true],
  ] as const)('with a task in %s, keeps being read untouched: %s', async (state, followed) => {
    serve([run({ state })]);
    render(<HomeActiveTasks />);
    await act(async () => void (await vi.advanceTimersByTimeAsync(0)));
    await act(async () => void (await vi.advanceTimersByTimeAsync(60_000)));
    expect(mocks.listRuns.mock.calls.length).toBeGreaterThan(1);
    await act(async () => void (await vi.advanceTimersByTimeAsync(HOUR_MS)));
    const before = mocks.listRuns.mock.calls.length;
    await act(async () => void (await vi.advanceTimersByTimeAsync(HOUR_MS)));
    expect(mocks.listRuns.mock.calls.length > before).toBe(followed);
  });

  it('does not put a cleared task back when an older read answers', async () => {
    const running = run({ state: 'running' });
    const done = run({ state: 'completed' });
    serve([running, done]);
    mocks.setArchived.mockResolvedValue({});
    render(<HomeActiveTasks />);
    await act(async () => void (await vi.advanceTimersByTimeAsync(0)));
    let answer!: (page: { runs: CloudAgentRun[]; nextCursor: null }) => void;
    mocks.listRuns.mockImplementationOnce(() => new Promise((resolve) => (answer = resolve)));
    await act(
      async () => void (await vi.advanceTimersByTimeAsync(HOME_ACTIVE_POLL_INTERVAL_MS * 2)),
    );
    expect(mocks.listRuns).toHaveBeenCalledTimes(2);
    serve([running]);

    await act(
      async () => void fireEvent.click(screen.getByRole('button', { name: 'Clear active' })),
    );
    expect(screen.queryByTestId(`home-active-task-${done.id}`)).not.toBeInTheDocument();
    const shown: boolean[] = [];
    mocks.listRuns.mockImplementationOnce(async () => {
      shown.push(screen.queryByTestId(`home-active-task-${done.id}`) !== null);
      return { runs: [running], nextCursor: null };
    });
    await act(async () => answer({ runs: [running, done], nextCursor: null }));

    expect(screen.queryByTestId(`home-active-task-${done.id}`)).not.toBeInTheDocument();
    expect(shown).toEqual([false]);
    expect(screen.getByTestId(`home-active-task-${running.id}`)).toBeInTheDocument();
  });

  it('keeps a restored task when a read from before the restore answers last', async () => {
    const running = run({ state: 'running' });
    const done = run({ state: 'completed' });
    serve([running, done]);
    mocks.setArchived.mockResolvedValue({});
    render(<HomeActiveTasks />);
    await act(async () => void (await vi.advanceTimersByTimeAsync(0)));
    await act(
      async () => void fireEvent.click(screen.getByRole('button', { name: 'Clear active' })),
    );
    let answer!: (page: { runs: CloudAgentRun[]; nextCursor: null }) => void;
    mocks.listRuns.mockImplementationOnce(() => new Promise((resolve) => (answer = resolve)));
    await act(
      async () => void (await vi.advanceTimersByTimeAsync(HOME_ACTIVE_POLL_INTERVAL_MS * 2)),
    );
    expect(mocks.listRuns).toHaveBeenCalledTimes(2);

    const undo = mocks.toastSuccess.mock.calls[0]?.[1] as { action: { onClick: () => void } };
    await act(async () => undo.action.onClick());
    expect(screen.getByTestId(`home-active-task-${done.id}`)).toBeInTheDocument();
    await act(async () => answer({ runs: [running], nextCursor: null }));

    expect(screen.getByTestId(`home-active-task-${done.id}`)).toBeInTheDocument();
  });
});
