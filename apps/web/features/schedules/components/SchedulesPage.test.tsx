import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ComponentProps } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SCHEDULE_RUN_REPLAYED_NOTICE } from '@agiworkforce/cloud-contracts';
import { describeSweepCadence, SWEEP_INTERVAL_MS } from '@/lib/schedules/schedule-time';
import { IN_FLIGHT_TURN_SETTLED_EVENT } from '@/lib/hooks/inFlightTurnRecovery';
import { SchedulesPage as ProductionSchedulesPage } from './SchedulesPage';

vi.mock('@/features/connectors/hooks/use-connectors', async (importOriginal) => ({
  ...(await importOriginal<UseConnectorsModule>()),
  useConnectors: () => ({
    connectedIds: new Set<string>(),
    customNames: {},
    toolConnectorIds: {},
    loading: false,
    error: null,
    retry: vi.fn(),
  }),
}));
import { ScheduleApiError, type ScheduleApi } from '../services/schedule-api';
import type { ScheduleRun, ScheduleTask } from '../types';
import {
  getBillingPlanPricing,
  PRIVACY_MODE_DISPLAY,
  scheduledTasksMinimumPlan,
} from '@agiworkforce/types';

type UseConnectorsModule = typeof import('@/features/connectors/hooks/use-connectors');

const CLOUD = PRIVACY_MODE_DISPLAY.managed.label;

function SchedulesPage(
  props: Omit<ComponentProps<typeof ProductionSchedulesPage>, 'subscriptionTier'> & {
    subscriptionTier?: ComponentProps<typeof ProductionSchedulesPage>['subscriptionTier'];
  },
) {
  return <ProductionSchedulesPage subscriptionTier="premium" {...props} />;
}

const schedule: ScheduleTask = {
  id: 'schedule-1',
  userId: 'user-1',
  name: 'Morning brief',
  description: 'Weekday priorities',
  scheduleType: 'cron',
  cronExpression: '30 9 * * 1-5',
  executeAt: null,
  intervalMs: null,
  timezone: 'America/Chicago',
  isEnabled: true,
  expiresAt: null,
  maxExecutions: 20,
  executionCount: 2,
  actionType: 'agent',
  actionConfig: null,
  prompt: 'Summarize my priorities.',
  model: 'auto-balanced',
  status: 'active',
  lastExecutedAt: '2026-07-14T14:30:00.000Z',
  nextExecutionAt: '2026-07-15T14:30:00.000Z',
  lastError: null,
  metadata: {
    productRecurrence: 'weekly',
    timeOfDay: '09:30',
    daysOfWeek: [1, 2, 3, 4, 5],
  },
  createdAt: '2026-07-01T00:00:00.000Z',
  updatedAt: '2026-07-14T14:30:00.000Z',
};

const successfulRun: ScheduleRun = {
  id: 'run-1',
  taskId: schedule.id,
  status: 'success',
  triggerSource: 'manual',
  scheduledFor: '2026-07-15T12:00:00.000Z',
  startedAt: '2026-07-15T12:00:00.000Z',
  completedAt: '2026-07-15T12:00:01.000Z',
  durationMs: 1_000,
  result: { text: 'Three priorities are ready.', model: 'test-model' },
  error: null,
  idempotencyKey: 'manual:request-key',
  leaseExpiresAt: null,
  attemptCount: 1,
};

/**
 * A unit is offered while the sweep allows an interval shorter than the next larger unit,
 * so a 15-minute sweep offers Minutes for its 15-minute floor and an hourly one does not.
 */
function unitsOfferedAt(sweepIntervalMs: number): string[] {
  const nextLargerUnitMs = { minutes: 60 * 60_000, hours: 24 * 60 * 60_000 };
  return (['minutes', 'hours', 'days'] as const).filter(
    (unit) => unit === 'days' || sweepIntervalMs < nextLargerUnitMs[unit],
  );
}

function page(schedules: ScheduleTask[] = [], sweepIntervalMs: number | null = null) {
  return { schedules, pagination: { limit: 50, offset: 0 }, hasMore: false, sweepIntervalMs };
}

function runsPage(runs: ScheduleRun[] = [], hasMore = false, offset = 0) {
  return { runs, pagination: { limit: 20, offset }, hasMore };
}

function createApi(overrides: Partial<ScheduleApi> = {}): ScheduleApi {
  return {
    listSchedules: vi.fn(async () => page()),
    getSchedule: vi.fn(async () => schedule),
    createSchedule: vi.fn(async () => schedule),
    updateSchedule: vi.fn(async () => schedule),
    setScheduleEnabled: vi.fn<ScheduleApi['setScheduleEnabled']>(async (_id, active) => ({
      ...schedule,
      isEnabled: active,
      status: active ? 'active' : 'paused',
      nextExecutionAt: active ? schedule.nextExecutionAt : null,
    })),
    deleteSchedule: vi.fn(async () => undefined),
    listRuns: vi.fn(async () => runsPage()),
    runNow: vi.fn(async () => ({ run: successfulRun, replay: false })),
    resolveRunApproval: vi.fn(async () => successfulRun),
    listRecentRuns: vi.fn(async () => ({
      runs: [{ ...successfulRun, taskName: schedule.name }],
      nextCursor: null,
      hasMore: false,
    })),
    getScheduleShare: vi.fn(async () => null),
    shareSchedule: vi.fn(async () => ({
      token: 'abcdefghijklmnopqrstuvwx',
      snapshot: {
        name: schedule.name,
        description: null,
        prompt: schedule.prompt ?? '',
        model: null,
        scheduleType: schedule.scheduleType,
        cronExpression: null,
        intervalMs: null,
        recurrenceRule: null,
        dayparts: null,
        metadata: null,
        missedExecutionPolicy: 'run_once' as const,
        retryMaxAttempts: 0,
        retryBackoffSeconds: 300,
      },
      createdAt: '2026-07-15T12:00:00.000Z',
    })),
    unshareSchedule: vi.fn(async () => undefined),
    getSharedSchedule: vi.fn(async () => {
      throw new Error('No shared schedule in this test');
    }),
    ...overrides,
  };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

type User = ReturnType<typeof userEvent.setup>;

async function choose(user: User, task: string, action: string) {
  await user.click(screen.getByRole('button', { name: `More actions for ${task}` }));
  await user.click(screen.getByRole('menuitem', { name: action }));
}

describe('SchedulesPage', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.stubGlobal(
      'ResizeObserver',
      class ResizeObserver {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    );
  });

  it('keeps the header to a heading, one sentence, and the create action', async () => {
    const api = createApi();
    render(<SchedulesPage api={api} onOpenChat={() => undefined} />);
    await screen.findByText('No scheduled tasks yet');

    expect(screen.getByRole('heading', { name: 'Scheduled' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'New task' })).toBeInTheDocument();
    expect(screen.queryByText(`${CLOUD}`)).not.toBeInTheDocument();
    expect(screen.queryByText('Text Output')).not.toBeInTheDocument();
    expect(screen.queryByText('Managed Models')).not.toBeInTheDocument();
    expect(screen.queryByText('No Chat Memory')).not.toBeInTheDocument();
    expect(screen.queryByText('No Tools')).not.toBeInTheDocument();
  });

  it('keeps Free-plan schedules readable without offering creation or mutation controls', async () => {
    const api = createApi({ listSchedules: vi.fn(async () => page([schedule])) });
    render(<SchedulesPage api={api} subscriptionTier="free" onOpenChat={() => undefined} />);

    await screen.findByRole('heading', { name: schedule.name });
    const minimumPlan = scheduledTasksMinimumPlan();
    expect(minimumPlan).not.toBeNull();
    expect(
      screen.getByText(
        `Scheduled tasks are available on ${getBillingPlanPricing(minimumPlan!).label} and higher plans.`,
      ),
    ).toBeVisible();
    expect(screen.getByRole('button', { name: 'Upgrade plan' })).toBeVisible();
    expect(screen.queryByRole('button', { name: 'New task' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'More ways to create a task' })).toBeNull();
    expect(screen.getByRole('switch', { name: `Pause ${schedule.name}` })).toBeDisabled();
    await userEvent.click(
      screen.getByRole('button', { name: `More actions for ${schedule.name}` }),
    );
    expect(screen.getByRole('menuitem', { name: 'Edit' })).toBeDisabled();
    expect(screen.getByRole('menuitem', { name: 'Run history' })).toBeEnabled();
  });

  it('opens the run history of the schedule a notification link names', async () => {
    const other: ScheduleTask = { ...schedule, id: 'schedule-2', name: 'Evening wrap' };
    const scrollIntoView = vi.spyOn(HTMLElement.prototype, 'scrollIntoView');
    const api = createApi({ listSchedules: vi.fn(async () => page([other, schedule])) });

    render(<SchedulesPage api={api} onOpenChat={() => undefined} focusScheduleId={schedule.id} />);

    await waitFor(() => expect(api.listRuns).toHaveBeenCalledTimes(1));
    expect(vi.mocked(api.listRuns).mock.calls[0]?.[0]).toBe(schedule.id);
    expect(scrollIntoView).toHaveBeenCalledTimes(1);
  });

  it('fetches a linked schedule outside the first page and opens its history', async () => {
    const other: ScheduleTask = { ...schedule, id: 'schedule-2', name: 'Evening wrap' };
    const api = createApi({ listSchedules: vi.fn(async () => page([other])) });
    render(<SchedulesPage api={api} onOpenChat={() => undefined} focusScheduleId={schedule.id} />);

    await waitFor(() => expect(api.listRuns).toHaveBeenCalledTimes(1));
    expect(api.getSchedule).toHaveBeenCalledExactlyOnceWith(schedule.id, expect.any(AbortSignal));
    expect(vi.mocked(api.listRuns).mock.calls[0]?.[0]).toBe(schedule.id);
    expect(api.listSchedules).toHaveBeenCalledTimes(1);
  });

  it('opens a prefilled create dialog for a prompt handed over from a chat, and creates nothing yet', async () => {
    const api = createApi();
    const prompt = 'Summarise the overnight support tickets\nand list the three most urgent.';
    const onDraftPromptSeeded = vi.fn();
    render(
      <SchedulesPage
        api={api}
        onOpenChat={() => undefined}
        draftPrompt={prompt}
        onDraftPromptSeeded={onDraftPromptSeeded}
      />,
    );

    const dialog = await screen.findByRole('dialog', { name: 'New task' });
    expect(onDraftPromptSeeded).toHaveBeenCalledTimes(1);
    expect(within(dialog).getByLabelText('Task name')).toHaveValue(
      'Summarise the overnight support tickets',
    );
    expect(
      within(dialog).getByDisplayValue(prompt, { normalizer: (value) => value }),
    ).toBeInTheDocument();
    expect(api.createSchedule).not.toHaveBeenCalled();
  });

  it('opens a new schedule that runs as the agent named in the link', async () => {
    const api = createApi();
    const user = userEvent.setup();
    render(
      <SchedulesPage
        api={api}
        onOpenChat={() => undefined}
        agents={[{ id: '0190a000-0000-7000-8000-0000000000a1', name: 'Release notes writer' }]}
        draftAgentId="0190a000-0000-7000-8000-0000000000a1"
      />,
    );
    const dialog = await screen.findByRole('dialog', { name: 'New task' });
    expect(within(dialog).getByLabelText('Run as agent')).toHaveValue(
      '0190a000-0000-7000-8000-0000000000a1',
    );
    expect(within(dialog).getByLabelText('Task name')).toHaveValue('Release notes writer');
    await user.type(within(dialog).getByLabelText('Task instructions'), 'Draft the weekly notes.');
    fireEvent.change(within(dialog).getByLabelText('Run at'), {
      target: { value: '2099-07-16T09:00' },
    });
    await user.click(within(dialog).getByRole('button', { name: 'Create task' }));
    await waitFor(() => expect(api.createSchedule).toHaveBeenCalled());
    expect(vi.mocked(api.createSchedule).mock.calls[0]?.[0]).toMatchObject({
      agentId: '0190a000-0000-7000-8000-0000000000a1',
    });
  });

  it('hides the agent choice from an account with no agents', async () => {
    const api = createApi();
    const user = userEvent.setup();
    render(<SchedulesPage api={api} onOpenChat={() => undefined} />);
    await screen.findByText('No scheduled tasks yet');
    await user.click(screen.getByRole('button', { name: 'New task' }));
    const dialog = screen.getByRole('dialog', { name: 'New task' });
    expect(within(dialog).queryByLabelText('Run as agent')).toBeNull();
  });

  it(`moves the ${CLOUD} model constraint into the create dialog as helper text`, async () => {
    const api = createApi();
    const user = userEvent.setup();
    render(<SchedulesPage api={api} onOpenChat={() => undefined} />);
    await screen.findByText('No scheduled tasks yet');

    await user.click(screen.getByRole('button', { name: 'New task' }));
    const dialog = screen.getByRole('dialog', { name: 'New task' });
    expect(
      within(dialog).getByText('Limited to the models that can run tasks in the cloud.'),
    ).toBeInTheDocument();
  });

  it('shows a real loading state, then an actionable empty state', async () => {
    const request = deferred<ReturnType<typeof page>>();
    const api = createApi({ listSchedules: vi.fn(() => request.promise) });

    render(<SchedulesPage api={api} onOpenChat={() => undefined} />);
    expect(screen.getByRole('status', { name: 'Loading tasks' })).toBeInTheDocument();

    await act(async () => request.resolve(page()));

    expect(await screen.findByText('No scheduled tasks yet')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'New task' })).toBeEnabled();
  });

  it('explains list failures and retries without reloading the route', async () => {
    const listSchedules = vi
      .fn<ScheduleApi['listSchedules']>()
      .mockRejectedValueOnce(new Error('Could not reach the schedules service.'))
      .mockResolvedValueOnce(page([schedule]));
    const api = createApi({ listSchedules });
    const user = userEvent.setup();

    render(<SchedulesPage api={api} onOpenChat={() => undefined} />);
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Could not reach the schedules service.',
    );

    await user.click(screen.getByRole('button', { name: 'Try again' }));

    expect(await screen.findByRole('heading', { name: 'Morning brief' })).toBeInTheDocument();
    expect(listSchedules).toHaveBeenCalledTimes(2);
  });

  it('preserves schedules and clears a paginated list error after retrying the same page', async () => {
    const secondSchedule = { ...schedule, id: 'schedule-2', name: 'Evening brief' };
    const listSchedules = vi
      .fn<ScheduleApi['listSchedules']>()
      .mockResolvedValueOnce({
        schedules: [schedule],
        pagination: { limit: 50, offset: 0 },
        hasMore: true,
        sweepIntervalMs: null,
      })
      .mockRejectedValueOnce(new Error('The next schedule page failed.'))
      .mockResolvedValueOnce({
        schedules: [secondSchedule],
        pagination: { limit: 50, offset: 50 },
        hasMore: false,
        sweepIntervalMs: null,
      });
    const api = createApi({ listSchedules });
    const user = userEvent.setup();

    render(<SchedulesPage api={api} onOpenChat={() => undefined} />);
    await screen.findByRole('heading', { name: 'Morning brief' });
    await user.click(screen.getByRole('button', { name: 'Load more tasks' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('The next schedule page failed.');
    expect(screen.getByRole('heading', { name: 'Morning brief' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('heading', { name: 'Evening brief' })).toBeInTheDocument();
    expect(screen.queryByText('The next schedule page failed.')).not.toBeInTheDocument();
    expect(listSchedules).toHaveBeenNthCalledWith(3, {
      limit: 50,
      offset: 50,
      signal: undefined,
    });
  });

  it('keeps invalid create input in the dialog, reports inline errors, and focuses the first field', async () => {
    const api = createApi();
    const user = userEvent.setup();
    render(
      <SchedulesPage
        api={api}
        now={() => new Date('2026-07-15T12:00:00.000Z')}
        onOpenChat={() => undefined}
      />,
    );
    await screen.findByText('No scheduled tasks yet');

    await user.click(screen.getByRole('button', { name: 'New task' }));
    const dialog = screen.getByRole('dialog', { name: 'New task' });
    // On-demand, not a standing recurring automation, is the safer default
    // for a fresh dialog (sched-gap-17).
    expect(within(dialog).getByLabelText<HTMLSelectElement>('Frequency')).toHaveValue('once');
    await user.click(within(dialog).getByRole('button', { name: 'Create task' }));

    expect(within(dialog).getByText('Enter a name for the task.')).toBeInTheDocument();
    expect(
      within(dialog).getByText('Enter instructions for the scheduled task.'),
    ).toBeInTheDocument();
    expect(within(dialog).getByText('Choose when this task should run.')).toBeInTheDocument();
    expect(within(dialog).getByLabelText('Task name')).toHaveFocus();
    expect(api.createSchedule).not.toHaveBeenCalled();
  });

  it('confirms discarding unsaved changes with the shared dialog, not a native window.confirm', async () => {
    const api = createApi();
    const user = userEvent.setup();
    render(
      <SchedulesPage
        api={api}
        now={() => new Date('2026-07-15T12:00:00.000Z')}
        onOpenChat={() => undefined}
      />,
    );
    await screen.findByText('No scheduled tasks yet');

    await user.click(screen.getByRole('button', { name: 'New task' }));
    const dialog = screen.getByRole('dialog', { name: 'New task' });
    await user.type(within(dialog).getByLabelText('Task name'), 'Draft brief');

    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));

    const confirmation = screen.getByRole('alertdialog', { name: 'Discard unsaved changes?' });
    expect(screen.getAllByRole('dialog', { hidden: true })).toHaveLength(1);

    await user.click(within(confirmation).getByRole('button', { name: 'Keep editing' }));
    expect(screen.queryByRole('alertdialog', { name: 'Discard unsaved changes?' })).toBeNull();
    expect(
      within(screen.getByRole('dialog', { name: 'New task' })).getByLabelText('Task name'),
    ).toHaveValue('Draft brief');

    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    await user.click(
      within(screen.getByRole('alertdialog', { name: 'Discard unsaved changes?' })).getByRole(
        'button',
        { name: 'Discard changes' },
      ),
    );
    expect(screen.queryByRole('dialog', { name: 'New task' })).toBeNull();
    expect(screen.queryByRole('alertdialog', { name: 'Discard unsaved changes?' })).toBeNull();
  });

  it('closes the editor without a confirmation when nothing changed', async () => {
    const api = createApi();
    const user = userEvent.setup();
    render(
      <SchedulesPage
        api={api}
        now={() => new Date('2026-07-15T12:00:00.000Z')}
        onOpenChat={() => undefined}
      />,
    );
    await screen.findByText('No scheduled tasks yet');

    await user.click(screen.getByRole('button', { name: 'New task' }));
    screen.getByRole('dialog', { name: 'New task' });
    await user.click(screen.getByRole('button', { name: 'Cancel' }));

    expect(screen.queryByRole('alertdialog', { name: 'Discard unsaved changes?' })).toBeNull();
    expect(screen.queryByRole('dialog', { name: 'New task' })).toBeNull();
  });

  it('offers only interval units the deployed sweep can deliver and names its real cadence', async () => {
    const api = createApi();
    const user = userEvent.setup();
    render(
      <SchedulesPage
        api={api}
        now={() => new Date('2026-07-15T12:00:00.000Z')}
        onOpenChat={() => undefined}
      />,
    );
    await screen.findByText('No scheduled tasks yet');

    await user.click(screen.getByRole('button', { name: 'New task' }));
    const dialog = screen.getByRole('dialog', { name: 'New task' });
    await user.selectOptions(within(dialog).getByLabelText('Frequency'), 'interval');

    const unitSelect = within(dialog).getByLabelText<HTMLSelectElement>('Interval unit');
    const offered = [...unitSelect.options].map((option) => option.value);
    // Derived from the sweep, not pinned to a literal list.
    expect(offered).toEqual(unitsOfferedAt(SWEEP_INTERVAL_MS));
    expect(offered).toContain(unitSelect.value);
    expect(
      within(dialog).getByText(new RegExp(`swept ${describeSweepCadence().cadence}`)),
    ).toBeInTheDocument();

    await user.selectOptions(within(dialog).getByLabelText('Frequency'), 'custom');
    expect(
      within(dialog).getByText(new RegExp(`swept ${describeSweepCadence().cadence}`)),
    ).toBeInTheDocument();
  });

  // WEB-SCHEDULE-SWEEP-CADENCE-COPY-01
  it('states and enforces the sweep cadence the server reports', async () => {
    const api = createApi({ listSchedules: vi.fn(async () => page([], 60 * 60_000)) });
    const user = userEvent.setup();
    render(
      <SchedulesPage
        api={api}
        now={() => new Date('2026-07-15T12:00:00.000Z')}
        onOpenChat={() => undefined}
      />,
    );
    await screen.findByText('No scheduled tasks yet');

    await user.click(screen.getByRole('button', { name: 'New task' }));
    const dialog = screen.getByRole('dialog', { name: 'New task' });
    await user.selectOptions(within(dialog).getByLabelText('Frequency'), 'interval');

    expect(
      within(dialog).getByText(
        'Scheduled tasks are swept once an hour, so the shortest supported interval is 1 hour.',
      ),
    ).toBeInTheDocument();
    const unitSelect = within(dialog).getByLabelText<HTMLSelectElement>('Interval unit');
    expect([...unitSelect.options].map((option) => option.value)).not.toContain('minutes');
  });

  it('keeps an existing hourly interval through an unrelated edit', async () => {
    const legacySchedule: ScheduleTask = {
      ...schedule,
      name: 'Legacy hourly brief',
      scheduleType: 'interval',
      cronExpression: null,
      intervalMs: 60 * 60_000,
      metadata: { productRecurrence: 'interval' },
    };
    const updateSchedule = vi.fn<ScheduleApi['updateSchedule']>(async (_id, payload) => ({
      ...legacySchedule,
      name: payload.name,
    }));
    const api = createApi({
      listSchedules: vi.fn(async () => page([legacySchedule])),
      updateSchedule,
    });
    const user = userEvent.setup();

    render(
      <SchedulesPage
        api={api}
        now={() => new Date('2026-07-15T12:00:00.000Z')}
        onOpenChat={() => undefined}
      />,
    );
    await screen.findByRole('heading', { name: 'Legacy hourly brief' });
    await choose(user, 'Legacy hourly brief', 'Edit');

    const dialog = screen.getByRole('dialog', { name: 'Edit task' });
    const unitSelect = within(dialog).getByLabelText<HTMLSelectElement>('Interval unit');
    expect(unitSelect).toHaveValue('hours');
    expect([...unitSelect.options].map((option) => option.value)).toEqual(
      unitsOfferedAt(SWEEP_INTERVAL_MS),
    );

    const name = within(dialog).getByLabelText('Task name');
    await user.clear(name);
    await user.type(name, 'Renamed legacy brief');
    await user.click(within(dialog).getByRole('button', { name: 'Save changes' }));

    await waitFor(() =>
      expect(updateSchedule).toHaveBeenCalledWith(
        legacySchedule.id,
        expect.objectContaining({
          name: 'Renamed legacy brief',
          recurrence: 'interval',
          intervalMs: 60 * 60_000,
        }),
      ),
    );
  });

  it('creates a supported schedule, updates the list, and announces success', async () => {
    const created = { ...schedule, id: 'schedule-created', name: 'Daily plan' };
    const api = createApi({ createSchedule: vi.fn(async () => created) });
    const user = userEvent.setup();
    render(
      <SchedulesPage
        api={api}
        now={() => new Date('2026-07-15T12:00:00.000Z')}
        onOpenChat={() => undefined}
      />,
    );
    await screen.findByText('No scheduled tasks yet');

    await user.click(screen.getByRole('button', { name: 'New task' }));
    const dialog = screen.getByRole('dialog', { name: 'New task' });
    await user.type(within(dialog).getByLabelText('Task name'), 'Daily plan');
    await user.type(
      within(dialog).getByLabelText('Task instructions'),
      'Prepare a concise plan for the day.',
    );
    // The dialog now defaults to on-demand ("One time"; sched-gap-17), so a
    // fresh create requires an explicit Run at value.
    fireEvent.change(within(dialog).getByLabelText('Run at'), {
      target: { value: '2026-07-16T09:00' },
    });
    await user.click(within(dialog).getByRole('button', { name: 'Create task' }));

    await waitFor(() => expect(api.createSchedule).toHaveBeenCalledTimes(1));
    expect(await screen.findByRole('heading', { name: 'Daily plan' })).toBeInTheDocument();
    expect(screen.getByRole('status', { name: 'Result' })).toHaveTextContent('Task created.');
    expect(screen.queryByRole('dialog', { name: 'New task' })).not.toBeInTheDocument();
  });

  async function submitRefusedSchedule(error: ScheduleApiError) {
    const api = createApi({
      createSchedule: vi.fn(async () => {
        throw error;
      }),
    });
    const user = userEvent.setup();
    render(
      <SchedulesPage
        api={api}
        now={() => new Date('2026-07-15T12:00:00.000Z')}
        onOpenChat={() => undefined}
      />,
    );
    await screen.findByText('No scheduled tasks yet');
    await user.click(screen.getByRole('button', { name: 'New task' }));
    const dialog = screen.getByRole('dialog', { name: 'New task' });
    await user.type(
      within(dialog).getByLabelText('Task instructions'),
      'Prepare a concise plan for the day.',
    );
    fireEvent.change(within(dialog).getByLabelText('Run at'), {
      target: { value: '2026-07-16T09:00' },
    });
    await user.click(within(dialog).getByRole('button', { name: 'Create task' }));
    await waitFor(() => expect(api.createSchedule).toHaveBeenCalledTimes(1));
    return within(dialog).findByRole('alert');
  }

  it('shows a plan-limit refusal with only what the user can do about it', async () => {
    const message =
      'Premium plans can have up to 10 active scheduled tasks. You have 10. Pause or delete one, or upgrade to add another.';

    const alert = await submitRefusedSchedule(
      new ScheduleApiError(message, 403, 'SUBSCRIPTION_REQUIRED'),
    );

    expect(alert.textContent).toBe(message);
  });

  it('shows the saved-schedule ceiling without pointing at the fields', async () => {
    const message =
      'You have 200 saved schedules, the most one account can keep. Delete one you no longer need to add another.';

    const alert = await submitRefusedSchedule(new ScheduleApiError(message, 409, 'CONFLICT'));

    expect(alert.textContent).toBe(message);
  });

  it('points at the fields when the server refuses a value in them', async () => {
    const alert = await submitRefusedSchedule(
      new ScheduleApiError(
        'Scheduled tasks are swept every 15 minutes, so faster ones are rejected.',
        400,
        'VALIDATION_ERROR',
      ),
    );

    expect(alert.textContent).toBe(
      'Scheduled tasks are swept every 15 minutes, so faster ones are rejected. Review the fields below or retry.',
    );
  });

  it('edits the selected routine notification policy from its own menu', async () => {
    const api = createApi({ listSchedules: vi.fn(async () => page([schedule])) });
    const user = userEvent.setup();
    render(
      <SchedulesPage
        api={api}
        now={() => new Date('2026-07-15T12:00:00.000Z')}
        onOpenChat={() => undefined}
      />,
    );
    await screen.findByRole('heading', { name: 'Morning brief' });
    await user.click(screen.getByRole('button', { name: 'More actions for Morning brief' }));
    await user.click(screen.getByRole('menuitem', { name: 'Notification settings' }));
    const dialog = screen.getByRole('dialog', { name: 'Edit task' });
    await user.click(within(dialog).getByRole('switch', { name: 'When completed' }));
    await user.click(within(dialog).getByRole('button', { name: 'Save changes' }));
    await waitFor(() =>
      expect(api.updateSchedule).toHaveBeenCalledWith(
        'schedule-1',
        expect.objectContaining({
          notificationSettings: {
            onSuccess: false,
            onFailure: true,
            onApproval: true,
            push: true,
            email: true,
          },
        }),
      ),
    );
  });

  it('edits, pauses, resumes, and manually runs an active schedule with a stable key', async () => {
    const updated = { ...schedule, name: 'Updated brief' };
    const updateSchedule = vi.fn(async () => updated);
    const setScheduleEnabled = vi
      .fn<ScheduleApi['setScheduleEnabled']>()
      .mockResolvedValueOnce({
        ...updated,
        isEnabled: false,
        status: 'paused',
        nextExecutionAt: null,
      })
      .mockResolvedValueOnce(updated);
    const runNow = vi.fn(async () => ({ run: successfulRun, replay: false }));
    const api = createApi({
      listSchedules: vi.fn(async () => page([schedule])),
      updateSchedule,
      setScheduleEnabled,
      runNow,
    });
    const user = userEvent.setup();

    render(
      <SchedulesPage
        api={api}
        createIdempotencyKey={() => 'request-key'}
        now={() => new Date('2026-07-15T12:00:00.000Z')}
        onOpenChat={() => undefined}
      />,
    );
    await screen.findByRole('heading', { name: 'Morning brief' });

    await choose(user, 'Morning brief', 'Edit');
    const dialog = screen.getByRole('dialog', { name: 'Edit task' });
    const name = within(dialog).getByLabelText('Task name');
    await user.clear(name);
    await user.type(name, 'Updated brief');
    await user.click(within(dialog).getByRole('button', { name: 'Save changes' }));
    expect(await screen.findByRole('heading', { name: 'Updated brief' })).toBeInTheDocument();

    await user.click(screen.getByRole('switch', { name: 'Pause Updated brief' }));
    expect(await screen.findByRole('switch', { name: 'Resume Updated brief' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'More actions for Updated brief' }));
    expect(screen.getByRole('menuitem', { name: 'Run now' })).toBeDisabled();
    await user.keyboard('{Escape}');

    await user.click(screen.getByRole('switch', { name: 'Resume Updated brief' }));
    await user.click(screen.getByRole('button', { name: 'More actions for Updated brief' }));
    await user.click(screen.getByRole('menuitem', { name: 'Run now' }));

    await waitFor(() => expect(runNow).toHaveBeenCalledWith(schedule.id, 'request-key'));
    expect(screen.getByRole('status', { name: 'Result' })).toHaveTextContent('The task finished.');
  });

  it('says no new run started when Run now is answered with an earlier run', async () => {
    const api = createApi({
      listSchedules: vi.fn(async () => page([schedule])),
      runNow: vi.fn(async () => ({ run: successfulRun, replay: true })),
    });
    const user = userEvent.setup();
    render(<SchedulesPage api={api} onOpenChat={() => undefined} />);
    await screen.findByRole('heading', { name: 'Morning brief' });

    await user.click(screen.getByRole('button', { name: 'More actions for Morning brief' }));
    await user.click(screen.getByRole('menuitem', { name: 'Run now' }));

    await waitFor(() =>
      expect(screen.getByRole('status', { name: 'Result' })).toHaveTextContent(
        SCHEDULE_RUN_REPLAYED_NOTICE,
      ),
    );
  });

  it('loads paginated run history and renders structured result and failure output honestly', async () => {
    const failedRun: ScheduleRun = {
      ...successfulRun,
      id: 'run-2',
      status: 'failed',
      result: null,
      error: 'Provider request failed.',
    };
    const listRuns = vi
      .fn<ScheduleApi['listRuns']>()
      .mockResolvedValueOnce(runsPage([successfulRun], true, 0))
      .mockResolvedValueOnce(runsPage([failedRun], false, 20));
    const api = createApi({
      listSchedules: vi.fn(async () => page([schedule])),
      listRuns,
    });
    const user = userEvent.setup();

    render(<SchedulesPage api={api} onOpenChat={() => undefined} />);
    await screen.findByRole('heading', { name: 'Morning brief' });
    await choose(user, 'Morning brief', 'Run history');

    expect(await screen.findByText('Three priorities are ready.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Load More Runs' }));
    expect(await screen.findByText('Provider request failed.')).toBeInTheDocument();
    expect(listRuns).toHaveBeenNthCalledWith(2, schedule.id, { limit: 20, offset: 20 });
  });

  it('preserves loaded history and retries a failed next page from the same offset', async () => {
    const nextRun = { ...successfulRun, id: 'run-2', result: { text: 'Second page output.' } };
    const listRuns = vi
      .fn<ScheduleApi['listRuns']>()
      .mockResolvedValueOnce(runsPage([successfulRun], true, 0))
      .mockRejectedValueOnce(new Error('History page is temporarily unavailable.'))
      .mockResolvedValueOnce(runsPage([nextRun], false, 20));
    const api = createApi({
      listSchedules: vi.fn(async () => page([schedule])),
      listRuns,
    });
    const user = userEvent.setup();

    render(<SchedulesPage api={api} onOpenChat={() => undefined} />);
    await screen.findByRole('heading', { name: 'Morning brief' });
    await choose(user, 'Morning brief', 'Run history');
    await screen.findByText('Three priorities are ready.');

    await user.click(screen.getByRole('button', { name: 'Load More Runs' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'History page is temporarily unavailable.',
    );
    expect(screen.getByText('Three priorities are ready.')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Retry Loading More Runs' }));
    expect(await screen.findByText('Second page output.')).toBeInTheDocument();
    expect(listRuns).toHaveBeenNthCalledWith(3, schedule.id, { limit: 20, offset: 20 });
  });

  it('closes the run history panel non-destructively, leaving the schedule untouched', async () => {
    const api = createApi({ listSchedules: vi.fn(async () => page([schedule])) });
    const user = userEvent.setup();

    render(<SchedulesPage api={api} onOpenChat={() => undefined} />);
    await screen.findByRole('heading', { name: 'Morning brief' });

    await choose(user, 'Morning brief', 'Run history');
    expect(await screen.findByRole('heading', { name: 'Run history' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Close run history of Morning brief' }));
    expect(screen.queryByRole('heading', { name: 'Run history' })).not.toBeInTheDocument();
    // Closing is a view-only dismiss: the schedule itself, and any destructive
    // confirmation, are untouched (sched-gap-11).
    expect(screen.getByRole('heading', { name: 'Morning brief' })).toBeInTheDocument();
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(api.deleteSchedule).not.toHaveBeenCalled();
  });

  it('flags a due schedule as running now the instant its live run is detected', async () => {
    const dueSchedule: ScheduleTask = {
      ...schedule,
      nextExecutionAt: new Date(Date.now() - 5_000).toISOString(),
    };
    const inFlightRun: ScheduleRun = {
      ...successfulRun,
      id: 'run-in-flight',
      status: 'running',
      completedAt: null,
      durationMs: null,
    };
    const listRuns = vi.fn<ScheduleApi['listRuns']>().mockResolvedValue(runsPage([inFlightRun]));
    const api = createApi({
      listSchedules: vi.fn(async () => page([dueSchedule])),
      listRuns,
    });

    render(<SchedulesPage api={api} onOpenChat={() => undefined} />);
    await screen.findByRole('heading', { name: 'Morning brief' });

    await waitFor(() =>
      expect(listRuns).toHaveBeenCalledWith(
        dueSchedule.id,
        expect.objectContaining({ limit: 1, offset: 0 }),
      ),
    );
    expect(await screen.findByText('Running')).toBeInTheDocument();
  });

  it('requires destructive confirmation and removes a deleted schedule only after success', async () => {
    const request = deferred<void>();
    const deleteSchedule = vi.fn(() => request.promise);
    const api = createApi({
      listSchedules: vi.fn(async () => page([schedule])),
      deleteSchedule,
    });
    const user = userEvent.setup();

    render(<SchedulesPage api={api} onOpenChat={() => undefined} />);
    await screen.findByRole('heading', { name: 'Morning brief' });
    await user.click(screen.getByRole('button', { name: 'More actions for Morning brief' }));
    await user.click(screen.getByRole('menuitem', { name: 'Delete' }));

    const confirmation = screen.getByRole('alertdialog', { name: 'Delete task?' });
    await user.click(within(confirmation).getByRole('button', { name: 'Delete task' }));
    expect(within(confirmation).getByRole('button', { name: 'Deleting…' })).toBeDisabled();
    expect(
      screen.getByRole('heading', { name: 'Morning brief', hidden: true }),
    ).toBeInTheDocument();

    await act(async () => request.resolve());
    expect(await screen.findByText('No scheduled tasks yet')).toBeInTheDocument();
    expect(screen.getByRole('status', { name: 'Result' })).toHaveTextContent('Task deleted.');
  });

  it('removes a schedule the server no longer has when it answers the delete with 404', async () => {
    const api = createApi({
      listSchedules: vi.fn(async () => page([schedule])),
      deleteSchedule: vi.fn(async () => {
        throw new ScheduleApiError('Schedule not found', 404, 'NOT_FOUND');
      }),
    });
    const user = userEvent.setup();

    render(<SchedulesPage api={api} onOpenChat={() => undefined} />);
    await screen.findByRole('heading', { name: 'Morning brief' });
    await user.click(screen.getByRole('button', { name: 'More actions for Morning brief' }));
    await user.click(screen.getByRole('menuitem', { name: 'Delete' }));
    const confirmation = screen.getByRole('alertdialog', { name: 'Delete task?' });
    await user.click(within(confirmation).getByRole('button', { name: 'Delete task' }));

    expect(await screen.findByText('No scheduled tasks yet')).toBeInTheDocument();
    expect(screen.queryByText('Schedule not found')).not.toBeInTheDocument();
    expect(screen.queryByText(/connection/i)).not.toBeInTheDocument();
    expect(screen.getByRole('status', { name: 'Result' })).toHaveTextContent('Task deleted.');
  });

  it('keeps a deleted schedule gone when a list read that started before the delete returns it', async () => {
    const evening = { ...schedule, id: 'schedule-2', name: 'Evening brief' };
    const nextPage = deferred<Awaited<ReturnType<ScheduleApi['listSchedules']>>>();
    const listSchedules = vi
      .fn<ScheduleApi['listSchedules']>()
      .mockResolvedValueOnce({
        schedules: [schedule],
        pagination: { limit: 50, offset: 0 },
        hasMore: true,
        sweepIntervalMs: null,
      })
      .mockImplementationOnce(() => nextPage.promise);
    const api = createApi({ listSchedules });
    const user = userEvent.setup();

    render(<SchedulesPage api={api} onOpenChat={() => undefined} />);
    await screen.findByRole('heading', { name: 'Morning brief' });
    await user.click(screen.getByRole('button', { name: 'Load more tasks' }));
    await user.click(screen.getByRole('button', { name: 'More actions for Morning brief' }));
    await user.click(screen.getByRole('menuitem', { name: 'Delete' }));
    const confirmation = screen.getByRole('alertdialog', { name: 'Delete task?' });
    await user.click(within(confirmation).getByRole('button', { name: 'Delete task' }));
    expect(await screen.findByText('No scheduled tasks yet')).toBeInTheDocument();

    await act(async () =>
      nextPage.resolve({
        schedules: [schedule, evening],
        pagination: { limit: 50, offset: 50 },
        hasMore: false,
        sweepIntervalMs: null,
      }),
    );

    expect(await screen.findByRole('heading', { name: 'Evening brief' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Morning brief' })).not.toBeInTheDocument();
  });

  it('filters the schedule list by status without dropping the other rows from state', async () => {
    const active = { ...schedule, id: 'schedule-active', name: 'Active brief' };
    const completed = {
      ...schedule,
      id: 'schedule-completed',
      name: 'Finished brief',
      status: 'completed' as const,
      isEnabled: false,
      nextExecutionAt: null,
    };
    const api = createApi({ listSchedules: vi.fn(async () => page([active, completed])) });
    const user = userEvent.setup();

    render(<SchedulesPage api={api} onOpenChat={() => undefined} />);
    await screen.findByRole('heading', { name: 'Active brief' });
    expect(screen.getByRole('heading', { name: 'Finished brief' })).toBeInTheDocument();

    const filters = screen.getByRole('group', { name: 'Filter tasks by status' });
    expect(within(filters).getByRole('button', { name: 'All 2' })).toBeInTheDocument();
    // Zero-count statuses (paused, failed, expired) stay hidden from the tab row.
    expect(within(filters).queryByRole('button', { name: /Paused/ })).not.toBeInTheDocument();

    await user.click(within(filters).getByRole('button', { name: 'Completed 1' }));
    expect(screen.getByRole('heading', { name: 'Finished brief' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Active brief' })).not.toBeInTheDocument();

    await user.click(within(filters).getByRole('button', { name: 'All 2' }));
    expect(screen.getByRole('heading', { name: 'Active brief' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Finished brief' })).toBeInTheDocument();
  });

  it('disables unsupported and terminal actions while preserving history and deletion', async () => {
    const unsupported = { ...schedule, actionType: 'workflow' as const, name: 'Legacy workflow' };
    const completed = {
      ...schedule,
      id: 'schedule-2',
      name: 'Finished brief',
      status: 'completed' as const,
      isEnabled: false,
      nextExecutionAt: null,
    };
    const api = createApi({ listSchedules: vi.fn(async () => page([unsupported, completed])) });
    const user = userEvent.setup();

    render(<SchedulesPage api={api} onOpenChat={() => undefined} />);
    await screen.findByRole('heading', { name: 'Legacy workflow' });

    const legacyCard = screen.getByRole('article', { name: 'Legacy workflow' });
    const finishedCard = screen.getByRole('article', { name: 'Finished brief' });

    await user.click(within(legacyCard).getByRole('button', { name: 'Legacy workflow' }));
    expect(
      within(legacyCard).getByText('This kind of action is not supported.'),
    ).toBeInTheDocument();

    await user.click(
      within(legacyCard).getByRole('button', { name: 'More actions for Legacy workflow' }),
    );
    expect(within(legacyCard).getByRole('menuitem', { name: 'Run now' })).toBeDisabled();
    expect(within(legacyCard).getByRole('menuitem', { name: 'Edit' })).toBeDisabled();
    expect(
      within(legacyCard).getByRole('menuitem', { name: 'Notification settings' }),
    ).toBeDisabled();

    await user.click(
      within(finishedCard).getByRole('button', { name: 'More actions for Finished brief' }),
    );
    expect(within(finishedCard).getByRole('menuitem', { name: 'Run now' })).toBeDisabled();
    expect(within(finishedCard).getByRole('menuitem', { name: 'Edit' })).toBeDisabled();
    expect(within(finishedCard).getByRole('menuitem', { name: 'Run history' })).toBeEnabled();
    expect(within(finishedCard).getByRole('menuitem', { name: 'Delete' })).toBeEnabled();
  });

  it('shows which project a schedule belongs to and can filter the list by it', async () => {
    const scoped = { ...schedule, id: 'schedule-2', name: 'Launch brief', projectId: 'project-1' };
    const api = createApi({ listSchedules: vi.fn(async () => page([schedule, scoped])) });
    const user = userEvent.setup();

    render(
      <SchedulesPage
        api={api}
        projects={[{ id: 'project-1', name: 'Marketing launch' }]}
        onOpenChat={() => undefined}
      />,
    );
    await screen.findByRole('heading', { name: 'Launch brief' });

    const card = screen.getByRole('article', { name: 'Launch brief' });
    await user.click(within(card).getAllByRole('button')[0]!);
    expect(within(card).getByText('Marketing launch')).toBeInTheDocument();

    const filters = screen.getByRole('group', { name: 'Filter tasks by project' });
    await user.click(within(filters).getByRole('button', { name: 'Marketing launch' }));

    expect(screen.getByRole('heading', { name: 'Launch brief' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: schedule.name })).not.toBeInTheDocument();

    await user.click(within(filters).getByRole('button', { name: 'All Projects' }));
    expect(screen.getByRole('heading', { name: schedule.name })).toBeInTheDocument();
  });

  it('offers no filter for a project that is not there', async () => {
    const left = { ...schedule, id: 'schedule-2', name: 'Launch brief', projectId: 'project-gone' };
    const api = createApi({ listSchedules: vi.fn(async () => page([schedule, left])) });
    render(<SchedulesPage api={api} projects={[]} onOpenChat={() => undefined} />);

    expect(await screen.findByRole('heading', { name: 'Launch brief' })).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'Filter tasks by project' })).toBeNull();
  });

  it("keeps a project's name of one long word inside the page", async () => {
    const longName = 'a'.repeat(200);
    const scoped = { ...schedule, projectId: 'project-1' };
    const { unmount } = render(
      <SchedulesPage
        api={createApi()}
        scope={{ projectId: 'project-1', projectName: longName }}
        onOpenChat={() => undefined}
      />,
    );
    const sentence = await screen.findByText(/^Recurring tasks that run with a/);
    expect(sentence).toHaveClass('wrap-break-word');
    expect(sentence.parentElement).toHaveClass('min-w-0');
    unmount();

    render(
      <SchedulesPage
        api={createApi({ listSchedules: vi.fn(async () => page([scoped])) })}
        projects={[{ id: 'project-1', name: longName }]}
        onOpenChat={() => undefined}
      />,
    );
    const filter = await screen.findByRole('button', { name: longName });
    expect(filter).toHaveClass('max-w-full');
    expect(within(filter).getByText(longName)).toHaveClass('truncate');
  });

  it('scopes the list request and locks a new task to the current project', async () => {
    const listSchedules = vi.fn(async () => page());
    const createSchedule = vi.fn<ScheduleApi['createSchedule']>(async (input) => ({
      ...schedule,
      id: 'schedule-3',
      name: input.name,
      projectId: input.projectId ?? null,
    }));
    const api = createApi({ listSchedules, createSchedule });
    const user = userEvent.setup();

    render(
      <SchedulesPage
        api={api}
        now={() => new Date('2026-07-15T12:00:00.000Z')}
        scope={{ projectId: 'project-1', projectName: 'Marketing launch' }}
        onOpenChat={() => undefined}
      />,
    );

    expect(await screen.findByText(/No scheduled tasks in this project yet/)).toBeInTheDocument();
    expect(listSchedules).toHaveBeenCalledWith(expect.objectContaining({ projectId: 'project-1' }));

    await user.click(screen.getByRole('button', { name: 'New task in this project' }));
    const dialog = screen.getByRole('dialog', { name: 'New task' });
    await user.type(within(dialog).getByLabelText('Task name'), 'Weekly digest');
    await user.type(within(dialog).getByLabelText('Task instructions'), 'Summarize this project.');
    fireEvent.change(within(dialog).getByLabelText('Run at'), {
      target: { value: '2026-07-16T09:00' },
    });
    await user.click(within(dialog).getByRole('button', { name: 'Create task' }));

    await waitFor(() => expect(createSchedule).toHaveBeenCalledTimes(1));
    expect(createSchedule.mock.calls[0]?.[0]).toMatchObject({ projectId: 'project-1' });
  });
});

describe('SchedulesPage shared schedules and refused fields', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.stubGlobal(
      'ResizeObserver',
      class ResizeObserver {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    );
  });

  const share = {
    token: 'abcdefghijklmnopqrstuvwx',
    snapshot: {
      name: schedule.name,
      description: null,
      prompt: 'Summarize my priorities.',
      model: null,
      scheduleType: schedule.scheduleType,
      cronExpression: null,
      intervalMs: null,
      recurrenceRule: null,
      dayparts: null,
      metadata: null,
      missedExecutionPolicy: 'run_once' as const,
      retryMaxAttempts: 0,
      retryBackoffSeconds: 300,
    },
    createdAt: '2026-07-15T12:00:00.000Z',
  };

  async function openCreateDialog(api: ScheduleApi) {
    const user = userEvent.setup();
    render(<SchedulesPage api={api} onOpenChat={() => undefined} />);
    await screen.findByText('No scheduled tasks yet');
    await user.click(screen.getByRole('button', { name: 'New task' }));
    return { user, dialog: await screen.findByRole('dialog') };
  }

  it.each([
    ['Execution Limits', 'Maximum runs', '0'],
    ['When It May Run, And What Happens If It Fails', 'Retries After A Failed Run', '7'],
  ])('opens the fold "%s" and focuses the refused field', async (fold, label, value) => {
    const api = createApi();
    const { user, dialog } = await openCreateDialog(api);
    await user.type(within(dialog).getByLabelText('Task instructions'), 'Summarize');
    fireEvent.change(within(dialog).getByLabelText('Run at'), {
      target: { value: '2099-01-01T09:00' },
    });
    const field = within(dialog).getByLabelText(label);
    fireEvent.change(field, { target: { value } });

    await user.click(within(dialog).getByRole('button', { name: 'Create task' }));

    expect(within(dialog).getByText(fold).closest('details')).toHaveAttribute('open');
    expect(field).toHaveFocus();
    expect(api.createSchedule).not.toHaveBeenCalled();
  });

  it('leaves focus where the user types while another field is still refused', async () => {
    const { user, dialog } = await openCreateDialog(createApi());
    await user.click(within(dialog).getByRole('button', { name: 'Create task' }));
    expect(within(dialog).getByLabelText('Task name')).toHaveFocus();

    const description = within(dialog).getByLabelText('Description');
    await user.type(description, 'Why');

    expect(description).toHaveFocus();
    expect(description).toHaveValue('Why');
  });

  it('says a shared schedule was not added when the plan has no schedules', async () => {
    const api = createApi();
    render(
      <SchedulesPage
        api={api}
        subscriptionTier="free"
        sharedScheduleToken={share.token}
        onOpenChat={() => undefined}
      />,
    );

    expect(await screen.findByText(/The shared task was not added\./)).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('reports the shared schedule as added once it is saved, not when it is only shown', async () => {
    const onSharedScheduleAdded = vi.fn();
    const daily = { productRecurrence: 'daily', timeOfDay: '09:00' };
    const api = createApi({
      getSharedSchedule: vi.fn(async () => ({
        ...share,
        snapshot: { ...share.snapshot, metadata: daily },
      })),
    });
    const user = userEvent.setup();
    render(
      <SchedulesPage
        api={api}
        sharedScheduleToken={share.token}
        onSharedScheduleAdded={onSharedScheduleAdded}
        onOpenChat={() => undefined}
      />,
    );
    const dialog = await screen.findByRole('dialog');
    expect(onSharedScheduleAdded).not.toHaveBeenCalled();

    await user.click(within(dialog).getByRole('button', { name: 'Create task' }));

    await waitFor(() => expect(onSharedScheduleAdded).toHaveBeenCalledTimes(1));
  });

  it('asks to check the connection once when the list cannot be reached', async () => {
    const api = createApi({
      listSchedules: vi.fn(async () => {
        throw new ScheduleApiError(
          'Could not reach the schedules service. Check your connection and retry.',
          0,
        );
      }),
    });
    render(<SchedulesPage api={api} onOpenChat={() => undefined} />);

    const alert = await screen.findByRole('alert');
    expect(alert.textContent?.match(/check your connection/gi)).toHaveLength(1);
  });

  it('shows the link a schedule already has, with Stop sharing, without publishing again', async () => {
    const user = userEvent.setup();
    const api = createApi({
      listSchedules: vi.fn(async () => page([schedule])),
      getScheduleShare: vi.fn(async () => share),
    });
    render(<SchedulesPage api={api} onOpenChat={() => undefined} />);
    await user.click(
      await screen.findByRole('button', { name: `More actions for ${schedule.name}` }),
    );
    await user.click(await screen.findByRole('menuitem', { name: 'Share' }));

    const link = await screen.findByLabelText<HTMLInputElement>('Share link');
    expect(link.value).toContain(`/share/schedules/${share.token}`);
    expect(screen.getByRole('button', { name: 'Stop sharing' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Create link' })).not.toBeInTheDocument();
    expect(api.shareSchedule).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: 'Update link' }));
    expect(api.shareSchedule).toHaveBeenCalledWith(schedule.id);
  });
});

describe('SchedulesPage row menu and result panel (slice E item 6)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.stubGlobal(
      'ResizeObserver',
      class ResizeObserver {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    );
  });

  it('lists every action of a task once, in one order', async () => {
    const api = createApi({ listSchedules: vi.fn(async () => page([schedule])) });
    const user = userEvent.setup();

    render(<SchedulesPage api={api} onOpenChat={() => undefined} />);
    await screen.findByRole('heading', { name: 'Morning brief' });
    await user.click(screen.getByRole('button', { name: 'More actions for Morning brief' }));

    const items = screen.getAllByRole('menuitem').map((el) => el.textContent?.trim());
    expect(items).toEqual([
      'Run now',
      'Latest result',
      'Run history',
      'Edit',
      'Share',
      'Notification settings',
      'Delete',
    ]);
  });

  it('opens the chat the latest run wrote its answer into', async () => {
    const conversationId = '5f2d9c1e-8a4b-4c3d-9e2f-1a2b3c4d5e6f';
    const listRuns = vi.fn(async () => runsPage([{ ...successfulRun, conversationId }]));
    const onOpenChat = vi.fn();
    const api = createApi({ listSchedules: vi.fn(async () => page([schedule])), listRuns });
    const user = userEvent.setup();

    render(<SchedulesPage api={api} onOpenChat={onOpenChat} />);
    await screen.findByRole('heading', { name: 'Morning brief' });
    await choose(user, 'Morning brief', 'Latest result');

    expect(await screen.findByText('Three priorities are ready.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Open chat' }));
    expect(onOpenChat).toHaveBeenCalledTimes(1);
    expect(onOpenChat).toHaveBeenCalledWith(conversationId);
  });

  it('tells an open copy of the task chat to read itself again after Run now writes into it', async () => {
    const conversationId = '5f2d9c1e-8a4b-4c3d-9e2f-1a2b3c4d5e6f';
    const runNow = vi.fn(async () => ({
      run: { ...successfulRun, conversationId },
      replay: false,
    }));
    const api = createApi({ listSchedules: vi.fn(async () => page([schedule])), runNow });
    const settled = vi.fn();
    window.addEventListener(IN_FLIGHT_TURN_SETTLED_EVENT, settled);
    const user = userEvent.setup();

    render(
      <SchedulesPage api={api} createIdempotencyKey={() => 'request-key'} onOpenChat={vi.fn()} />,
    );
    await screen.findByRole('heading', { name: 'Morning brief' });
    await user.click(screen.getByRole('button', { name: 'More actions for Morning brief' }));
    await user.click(screen.getByRole('menuitem', { name: 'Run now' }));

    await waitFor(() => expect(settled).toHaveBeenCalledTimes(1));
    window.removeEventListener(IN_FLIGHT_TURN_SETTLED_EVENT, settled);
    expect((settled.mock.calls[0]?.[0] as CustomEvent).detail).toEqual({ conversationId });
  });

  it('offers no Open chat for a run that wrote no chat, instead of starting an empty one', async () => {
    const listRuns = vi.fn(async () => runsPage([{ ...successfulRun, conversationId: null }]));
    const onOpenChat = vi.fn();
    const api = createApi({ listSchedules: vi.fn(async () => page([schedule])), listRuns });
    const user = userEvent.setup();

    render(<SchedulesPage api={api} onOpenChat={onOpenChat} />);
    await screen.findByRole('heading', { name: 'Morning brief' });
    await choose(user, 'Morning brief', 'Latest result');

    expect(await screen.findByText('Three priorities are ready.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Open chat' })).not.toBeInTheDocument();
    expect(onOpenChat).not.toHaveBeenCalled();
  });

  it('creates a share link and copies it when Share is chosen', async () => {
    const api = createApi({ listSchedules: vi.fn(async () => page([schedule])) });
    const user = userEvent.setup();
    // Defined after setup(): user-event installs its own clipboard stub on
    // navigator when it starts, which would otherwise shadow this one.
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: vi.fn().mockResolvedValue(undefined) },
      writable: true,
      configurable: true,
    });

    render(<SchedulesPage api={api} onOpenChat={() => undefined} />);
    await screen.findByRole('heading', { name: 'Morning brief' });
    await user.click(screen.getByRole('button', { name: 'More actions for Morning brief' }));
    await user.click(screen.getByRole('menuitem', { name: 'Share' }));
    await user.click(await screen.findByRole('button', { name: 'Create link' }));
    await user.click(await screen.findByRole('button', { name: 'Copy link' }));

    await waitFor(() =>
      expect(navigator.clipboard.writeText).toHaveBeenCalledWith(
        expect.stringContaining('/share/schedules/abcdefghijklmnopqrstuvwx'),
      ),
    );
  });

  describe('header controls, search and templates', () => {
    const soonest: ScheduleTask = {
      ...schedule,
      id: 'schedule-soonest',
      name: 'Soonest brief',
      nextExecutionAt: '2026-07-15T09:00:00.000Z',
      createdAt: '2026-06-01T00:00:00.000Z',
    };
    const newest: ScheduleTask = {
      ...schedule,
      id: 'schedule-newest',
      name: 'Newest digest',
      description: 'Competitor pricing watch',
      nextExecutionAt: '2026-07-20T09:00:00.000Z',
      createdAt: '2026-07-10T00:00:00.000Z',
    };
    const cardNames = new Set([soonest.name, newest.name]);

    afterEach(() => {
      vi.unstubAllGlobals();
    });
    const renderedOrder = () =>
      screen
        .getAllByRole('heading')
        .map((heading) => heading.textContent ?? '')
        .filter((name) => cardNames.has(name));

    function stubPointer(fine: boolean) {
      vi.stubGlobal(
        'matchMedia',
        vi.fn((query: string) => ({
          matches: fine && query === '(pointer: fine)',
          media: query,
          onchange: null,
          addListener: vi.fn(),
          removeListener: vi.fn(),
          addEventListener: vi.fn(),
          removeEventListener: vi.fn(),
          dispatchEvent: vi.fn(),
        })),
      );
    }

    it('sorts by next run by default and by creation date when chosen', async () => {
      const api = createApi({ listSchedules: vi.fn(async () => page([newest, soonest])) });
      const user = userEvent.setup();
      render(<SchedulesPage api={api} onOpenChat={() => undefined} />);
      await screen.findByRole('heading', { name: soonest.name });

      expect(renderedOrder()).toEqual([soonest.name, newest.name]);
      const sort = screen.getByRole('button', { name: 'Sort by Next run' });
      expect(sort).toHaveTextContent('Sort byNext run');

      await user.click(sort);
      await user.click(await screen.findByRole('menuitemradio', { name: 'Recently created' }));

      expect(renderedOrder()).toEqual([newest.name, soonest.name]);
      expect(screen.getByRole('button', { name: 'Sort by Recently created' })).toBeInTheDocument();
    });

    it('offers create from scratch and from a template in the new task split menu', async () => {
      const api = createApi({ listSchedules: vi.fn(async () => page([schedule])) });
      const user = userEvent.setup();
      render(<SchedulesPage api={api} onOpenChat={() => undefined} />);
      await screen.findByRole('heading', { name: schedule.name });

      const group = screen.getByRole('group', { name: 'Create a task' });
      await user.click(within(group).getByRole('button', { name: 'More ways to create a task' }));
      await user.click(await screen.findByRole('menuitem', { name: 'Start from a template' }));

      const gallery = await screen.findByRole('region', { name: 'Start from a template' });
      const templates = within(gallery).getByRole('list', { name: 'Task templates' });
      await waitFor(() => expect(within(templates).getAllByRole('button')[0]).toHaveFocus());

      expect(within(templates).getAllByTestId('schedule-template-icon')).toHaveLength(
        within(templates).getAllByRole('button').length,
      );
      await user.click(within(gallery).getByRole('button', { name: 'Close templates' }));
      expect(screen.queryByRole('region', { name: 'Start from a template' })).toBeNull();

      await user.click(within(group).getByRole('button', { name: 'More ways to create a task' }));
      await user.click(await screen.findByRole('menuitem', { name: 'Create from scratch' }));
      expect(await screen.findByRole('dialog', { name: 'New task' })).toBeInTheDocument();
    });

    it('opens the create dialog from the primary new task button', async () => {
      const api = createApi();
      const user = userEvent.setup();
      render(<SchedulesPage api={api} onOpenChat={() => undefined} />);
      await screen.findByText('No scheduled tasks yet');

      await user.click(screen.getByRole('button', { name: 'New task' }));
      expect(await screen.findByRole('dialog', { name: 'New task' })).toBeInTheDocument();
      expect(api.createSchedule).not.toHaveBeenCalled();
    });

    it('focuses the search on a fine pointer and filters by name and description', async () => {
      stubPointer(true);
      const api = createApi({ listSchedules: vi.fn(async () => page([newest, soonest])) });
      const user = userEvent.setup();
      render(<SchedulesPage api={api} onOpenChat={() => undefined} />);
      await screen.findByRole('heading', { name: soonest.name });

      const search = screen.getByRole('searchbox', { name: 'Search scheduled tasks' });
      expect(search).toHaveAttribute('placeholder', 'Search scheduled tasks...');
      expect(search).toHaveFocus();

      await user.type(search, 'competitor');
      expect(renderedOrder()).toEqual([newest.name]);

      await user.clear(search);
      await user.type(search, 'nothing like this');
      expect(renderedOrder()).toEqual([]);
      expect(screen.getByText(/No tasks matching "nothing like this"/)).toBeInTheDocument();

      await user.click(screen.getByRole('button', { name: 'Show all tasks' }));
      expect(search).toHaveValue('');
      expect(renderedOrder()).toEqual([soonest.name, newest.name]);
    });

    it('leaves focus alone on a touch screen and inside a project', async () => {
      stubPointer(false);
      const api = createApi();
      const { unmount } = render(<SchedulesPage api={api} onOpenChat={() => undefined} />);
      const search = await screen.findByRole('searchbox', { name: 'Search scheduled tasks' });
      expect(search).not.toHaveFocus();
      unmount();

      stubPointer(true);
      render(
        <SchedulesPage
          api={api}
          onOpenChat={() => undefined}
          scope={{ projectId: 'project-1', projectName: 'Launch' }}
        />,
      );
      expect(
        await screen.findByRole('searchbox', { name: 'Search scheduled tasks' }),
      ).not.toHaveFocus();
    });

    it('keeps the create split button at a 44px touch height on both halves', async () => {
      const api = createApi({ listSchedules: vi.fn(async () => page([schedule])) });
      render(<SchedulesPage api={api} onOpenChat={() => undefined} />);
      const create = await screen.findByRole('button', { name: 'New task' });
      const more = screen.getByRole('button', { name: 'More ways to create a task' });
      expect(create.className).toContain('pointer-coarse:min-h-11');
      expect(more.className).toContain('pointer-coarse:min-h-11');
    });

    it('lays the templates out in two columns in reading order', async () => {
      const api = createApi();
      render(<SchedulesPage api={api} onOpenChat={() => undefined} />);
      await screen.findByText('No scheduled tasks yet');

      const templates = screen.getByRole('list', { name: 'Task templates' });
      expect(templates).toHaveClass('sm:grid-cols-2');
      expect(templates.className).not.toMatch(/grid-cols-3/);
      expect(
        within(templates)
          .getAllByRole('button')
          .map((button) => button.querySelector('span > span')?.textContent),
      ).toEqual([
        'Weekly review',
        'Meeting prep',
        'Inbox triage',
        'Content ideas',
        'Daily briefing',
        'Monitor a page',
      ]);
    });
  });
});
