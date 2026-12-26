import React from 'react';
import { Alert, StyleSheet } from 'react-native';
import { act, fireEvent, render, within } from '@testing-library/react-native';

const mockBack = jest.fn();
const mockPush = jest.fn();
const mockReplace = jest.fn();
const mockScheduleForm = jest.fn(() => null);
let mockSearchParams: {
  id?: string;
  template?: string;
  prompt?: string;
  model?: string;
  projectId?: string;
} = {};

jest.mock('expo-router', () => ({
  ...jest.requireActual('@/__mocks__/expo-router.mock').expoRouterMock(),
  useRouter: () => ({
    back: mockBack,
    push: mockPush,
    replace: mockReplace,
    canGoBack: jest.fn(() => true),
  }),
  useLocalSearchParams: () => mockSearchParams,
}));

jest.mock('expo-router/react-navigation', () => ({
  usePreventRemove: jest.fn(() => jest.fn()),
}));

jest.mock('react-native-safe-area-context', () => ({
  SafeAreaView: ({ children }: { children: React.ReactNode }) => children,
}));

jest.mock('lucide-react-native', () => ({
  ArrowLeft: jest.fn().mockReturnValue(null),
}));

jest.mock('../src/features/schedules/components/ScheduleForm', () => ({
  ScheduleForm: (props: unknown) => mockScheduleForm(props),
}));

jest.mock('../lib/mmkv', () => ({
  whenMmkvReady: jest.fn((callback) => callback()),
  rehydrateWhenMmkvReady: jest.fn(),
  mmkvStorage: {
    getItem: jest.fn().mockReturnValue(null),
    setItem: jest.fn(),
    removeItem: jest.fn(),
  },
}));

import CreateScheduleScreen from '../app/(app)/schedules/create';
import { useChatAppModeStore } from '../src/features/chat/store/appModeStore';
import { useWaitlistStore } from '../src/features/waitlist/store';
import { useScheduleStore, type Schedule } from '../src/features/schedules/store';
import { useTierStore } from '../src/features/billing/store';
import { DEFAULT_AUTO_MODE_ID } from '../lib/models';

describe('Create schedule template handoff', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockSearchParams = {};
    useChatAppModeStore.setState({ appMode: 'cloud' });
    useWaitlistStore.setState({ cloudUnlocked: true });
    useTierStore.setState({ tier: 'premium' });
    useScheduleStore.setState({
      schedules: [],
      loading: false,
      error: null,
    });
  });

  it('prefills the form by resolving the allowlisted template ID', () => {
    mockSearchParams = { template: 'meeting-prep' };

    render(<CreateScheduleScreen />);

    expect(mockScheduleForm).toHaveBeenCalledWith(
      expect.objectContaining({
        initialData: expect.objectContaining({
          name: 'Meeting prep',
          recurrence: 'weekly',
          daysOfWeek: [1, 2, 3, 4, 5],
        }),
      }),
    );
  });

  it('prefills the form from a chat prompt saved as a task', () => {
    mockSearchParams = { prompt: 'Summarise overnight sales', model: DEFAULT_AUTO_MODE_ID };

    render(<CreateScheduleScreen />);

    expect(mockScheduleForm).toHaveBeenCalledWith(
      expect.objectContaining({
        initialData: expect.objectContaining({
          name: 'Summarise overnight sales',
          prompt: 'Summarise overnight sales',
          model: DEFAULT_AUTO_MODE_ID,
        }),
      }),
    );
  });

  it('creates a routine inside the project it was started from', async () => {
    mockSearchParams = { projectId: 'project-9' };
    const createSchedule = jest.fn().mockResolvedValue(true);
    useScheduleStore.setState({ createSchedule });

    render(<CreateScheduleScreen />);
    const props = (
      mockScheduleForm.mock.calls.at(-1) as unknown as [
        { onSubmit: (data: unknown) => Promise<void> },
      ]
    )[0];
    await props.onSubmit({ name: 'Digest', prompt: 'Summarise', model: DEFAULT_AUTO_MODE_ID });

    expect(createSchedule).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'Digest', projectId: 'project-9' }),
    );
  });

  it('ignores unknown template IDs', () => {
    mockSearchParams = { template: 'unknown-template' };

    render(<CreateScheduleScreen />);

    expect(mockScheduleForm).toHaveBeenCalledWith(
      expect.objectContaining({
        initialData: undefined,
      }),
    );
  });

  it('prefers an existing schedule over a template when editing', () => {
    const existingSchedule: Schedule = {
      id: 'schedule-1',
      name: 'Existing schedule',
      prompt: 'Keep the saved prompt.',
      model: DEFAULT_AUTO_MODE_ID,
      recurrence: 'daily',
      scheduledAt: null,
      timeOfDay: '10:00',
      timezone: 'America/Chicago',
      isActive: true,
      lastRunAt: null,
      nextRunAt: null,
      lastRunStatus: null,
      createdAt: '2026-07-01T00:00:00.000Z',
      updatedAt: '2026-07-01T00:00:00.000Z',
    };
    mockSearchParams = { id: existingSchedule.id, template: 'daily-focus' };
    useScheduleStore.setState({ schedules: [existingSchedule] });

    render(<CreateScheduleScreen />);

    expect(mockScheduleForm).toHaveBeenCalledWith(
      expect.objectContaining({
        initialData: existingSchedule,
      }),
    );
  });

  it('draws the load-failure retry from theme colours so its label stays readable in every theme', async () => {
    mockSearchParams = { id: 'missing-schedule' };
    const fetchSchedules = useScheduleStore.getState().fetchSchedules;
    useScheduleStore.setState({
      fetchSchedules: jest.fn(async () => {
        useScheduleStore.setState({ error: 'offline' });
      }),
    });

    try {
      const { findByLabelText } = render(<CreateScheduleScreen />);
      const retry = await findByLabelText('Retry loading schedule');
      const label = within(retry).getByText('Try Again');
      const buttonStyle = StyleSheet.flatten(retry.props.style);
      const labelStyle = StyleSheet.flatten(label.props.style);

      expect(buttonStyle.backgroundColor).toBeTruthy();
      expect(labelStyle.color).toBeTruthy();
      expect(labelStyle.color).not.toBe(buttonStyle.backgroundColor);
      expect(String(label.props.className ?? '')).not.toContain('text-black');
    } finally {
      useScheduleStore.setState({ fetchSchedules });
    }
  });

  it('tells the form when a create failed instead of leaving it to look saved', async () => {
    useScheduleStore.setState({ createSchedule: jest.fn().mockRejectedValue(new Error('down')) });
    render(<CreateScheduleScreen />);
    const props = mockScheduleForm.mock.lastCall?.[0] as unknown as {
      onSubmit: (data: unknown) => Promise<boolean>;
    };

    await expect(props.onSubmit({ name: 'Digest', prompt: 'Summarise' })).resolves.toBe(false);
    expect(mockBack).not.toHaveBeenCalled();
  });

  it('does not go Back a second time when the create ends after the person left', async () => {
    let settle: (created: boolean) => void = () => undefined;
    useScheduleStore.setState({
      createSchedule: jest.fn(() => new Promise<boolean>((resolve) => (settle = resolve))),
    });
    const screen = render(<CreateScheduleScreen />);
    const props = mockScheduleForm.mock.lastCall?.[0] as unknown as {
      onSubmit: (data: unknown) => Promise<boolean>;
    };
    const saving = props.onSubmit({ name: 'Digest', prompt: 'Summarise' });
    screen.unmount();
    settle(true);
    await saving;

    expect(mockBack).not.toHaveBeenCalled();
  });

  it('shows progress, not a missing schedule, while a delete is on its way', async () => {
    mockSearchParams = { id: 'schedule-1' };
    let settle: (deleted: boolean) => void = () => undefined;
    useScheduleStore.setState({
      schedules: [{ id: 'schedule-1', name: 'Existing schedule' }] as never,
      fetchSchedules: jest.fn().mockResolvedValue(undefined),
      deleteSchedule: jest.fn(() => {
        useScheduleStore.setState({ schedules: [] });
        return new Promise<boolean>((resolve) => (settle = resolve));
      }),
    });
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    const screen = render(<CreateScheduleScreen />);
    const formProps = mockScheduleForm.mock.lastCall?.[0] as unknown as { onDelete: () => void };
    formProps.onDelete();
    act(() => {
      void alert.mock.lastCall?.[2]?.find((button) => button.text === 'Delete')?.onPress?.();
    });

    expect(screen.queryByText('Schedule not found')).toBeNull();
    expect(screen.getByLabelText('Deleting schedule')).toBeTruthy();
    await act(async () => settle(true));
    expect(mockBack).toHaveBeenCalledTimes(1);
    alert.mockRestore();
  });

  it('keeps the edit screen open when deletion fails', async () => {
    mockSearchParams = { id: 'schedule-1' };
    useScheduleStore.setState({
      schedules: [{ id: 'schedule-1', name: 'Existing schedule' }] as never,
      deleteSchedule: jest.fn().mockResolvedValue(false),
    });
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);

    render(<CreateScheduleScreen />);
    const formProps = mockScheduleForm.mock.lastCall?.[0] as { onDelete: () => void };
    formProps.onDelete();
    const buttons = alert.mock.lastCall?.[2];
    await buttons?.find((button) => button.text === 'Delete')?.onPress?.();

    expect(mockBack).not.toHaveBeenCalled();
    alert.mockRestore();
  });

  it('asks before Back discards an edited form and leaves only on Discard', () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    const { getByLabelText } = render(<CreateScheduleScreen />);
    const formProps = mockScheduleForm.mock.lastCall?.[0] as unknown as {
      onDirtyChange: (dirty: boolean) => void;
    };
    act(() => formProps.onDirtyChange(true));

    fireEvent.press(getByLabelText('Go back'));

    expect(mockBack).not.toHaveBeenCalled();
    expect(alert).toHaveBeenCalledWith(
      'Discard changes?',
      'You have unsaved changes.',
      expect.any(Array),
    );
    const buttons = alert.mock.lastCall?.[2];
    act(() => buttons?.find((button) => button.text === 'Discard')?.onPress?.());
    expect(mockBack).toHaveBeenCalledTimes(1);
    alert.mockRestore();
  });

  it('leaves an untouched form without asking', () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    const { getByLabelText } = render(<CreateScheduleScreen />);

    fireEvent.press(getByLabelText('Go back'));

    expect(alert).not.toHaveBeenCalled();
    expect(mockBack).toHaveBeenCalledTimes(1);
    alert.mockRestore();
  });

  it('names what deleting a schedule removes instead of asking if the person is sure', () => {
    mockSearchParams = { id: 'schedule-1' };
    useScheduleStore.setState({
      schedules: [{ id: 'schedule-1', name: 'Existing schedule' }] as never,
    });
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);

    render(<CreateScheduleScreen />);
    const formProps = mockScheduleForm.mock.lastCall?.[0] as unknown as { onDelete: () => void };
    formProps.onDelete();

    expect(alert).toHaveBeenCalledWith(
      'Delete schedule?',
      '"Existing schedule" stops running, and its run history and event triggers are deleted. This cannot be undone.',
      expect.any(Array),
    );
    alert.mockRestore();
  });
});
