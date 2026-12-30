import React from 'react';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { ScrollView, StyleSheet } from 'react-native';
import { READING_COLUMN_MAX_WIDTH } from '@/src/shared/layout/contentColumn';

const mockModelPicker = jest.fn().mockReturnValue(null);

jest.mock('../src/shared/hooks/useUnsavedChangesGuard', () => ({
  useUnsavedChangesGuard: jest.fn(),
  confirmDiscardChanges: jest.fn((discard: () => void) => discard()),
}));

jest.mock('expo-haptics', () => ({
  impactAsync: jest.fn(async () => undefined),
  ImpactFeedbackStyle: { Light: 'light' },
}));

jest.mock('lucide-react-native', () => ({
  CalendarDays: jest.fn().mockReturnValue(null),
  ChevronDown: jest.fn().mockReturnValue(null),
  Clock: jest.fn().mockReturnValue(null),
  Check: jest.fn().mockReturnValue(null),
  Globe: jest.fn().mockReturnValue(null),
  X: jest.fn().mockReturnValue(null),
}));

jest.mock('../stores/settingsStore', () => ({
  useSettingsStore: (selector: (state: { hapticsEnabled: boolean }) => unknown) =>
    selector({ hapticsEnabled: false }),
}));

jest.mock('../src/features/model-picker/components/ModelPickerSheet', () => ({
  ModelPickerSheet: (props: unknown) => mockModelPicker(props),
}));

jest.mock('../src/features/model-picker/service', () => ({
  getDisplayName: (id: string) => id,
}));

import { ScheduleForm } from '../src/features/schedules/components/ScheduleForm';
import { DEFAULT_AUTO_MODE_ID } from '../lib/models';

describe('Mobile schedule form', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('uses only Cloud models and submits the exact displayed one-time instant', () => {
    const onSubmit = jest.fn();
    const screen = render(
      <ScheduleForm
        initialData={{
          name: 'Investor follow-up',
          prompt: 'Summarize the launch feedback.',
          model: DEFAULT_AUTO_MODE_ID,
          recurrence: 'once',
          scheduledAt: '2030-07-15T13:30:00.000Z',
          timeOfDay: '09:30',
          timezone: 'America/New_York',
        }}
        onSubmit={onSubmit}
        onCancel={jest.fn()}
      />,
    );

    expect(mockModelPicker).toHaveBeenCalledWith(expect.objectContaining({ modelScope: 'cloud' }));
    expect(screen.queryByLabelText('Recurrence: Custom')).toBeNull();
    expect(screen.queryByLabelText('Recurrence: Interval')).toBeNull();
    const shownDate = new Date(2030, 6, 15, 12).toLocaleDateString(undefined, {
      weekday: 'short',
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
    expect(screen.getByLabelText(`Date: ${shownDate}`)).toBeTruthy();
    expect(screen.getByLabelText('Schedules use saved prompt text only')).toBeTruthy();
    expect(
      screen.getByText(
        "Photos, files and chat attachments aren't used in scheduled runs. Put what matters in the prompt.",
      ),
    ).toBeTruthy();

    fireEvent.press(screen.getByLabelText('Create Schedule'));

    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({
        recurrence: 'once',
        scheduledAt: '2030-07-15T13:30:00.000Z',
        timeOfDay: '09:30',
        timezone: 'America/New_York',
      }),
    );
    expect(onSubmit.mock.calls[0]?.[0]).not.toHaveProperty('attachments');
  });

  it('counts as changed again when the save is refused, so Back asks', async () => {
    const onDirtyChange = jest.fn();
    let settle: (saved: boolean) => void = () => undefined;
    const onSubmit = jest.fn(() => new Promise<boolean>((resolve) => (settle = resolve)));
    const screen = render(
      <ScheduleForm onSubmit={onSubmit} onCancel={jest.fn()} onDirtyChange={onDirtyChange} />,
    );
    fireEvent.changeText(screen.getByLabelText('Schedule Name'), 'Morning news');
    fireEvent.changeText(screen.getByLabelText('Prompt'), 'Summarize the headlines.');
    expect(onDirtyChange).toHaveBeenLastCalledWith(true);

    fireEvent.press(screen.getByLabelText('Create Schedule'));
    await waitFor(() => expect(onDirtyChange).toHaveBeenLastCalledWith(false));

    await act(async () => settle(false));
    expect(onDirtyChange).toHaveBeenLastCalledWith(true);
    expect(screen.getByLabelText('Schedule Name').props.value).toBe('Morning news');
  });

  it('stays unchanged once the save went through', async () => {
    const onDirtyChange = jest.fn();
    const screen = render(
      <ScheduleForm
        onSubmit={jest.fn().mockResolvedValue(true)}
        onCancel={jest.fn()}
        onDirtyChange={onDirtyChange}
      />,
    );
    fireEvent.changeText(screen.getByLabelText('Schedule Name'), 'Morning news');
    fireEvent.changeText(screen.getByLabelText('Prompt'), 'Summarize the headlines.');
    await act(async () => {
      fireEvent.press(screen.getByLabelText('Create Schedule'));
    });
    expect(onDirtyChange).toHaveBeenLastCalledWith(false);
  });

  it('holds the form to the reading column on a wide pane', () => {
    const screen = render(<ScheduleForm onSubmit={jest.fn()} onCancel={jest.fn()} />);

    expect(
      StyleSheet.flatten(screen.UNSAFE_getByType(ScrollView).props.contentContainerStyle),
    ).toMatchObject({
      width: '100%',
      maxWidth: READING_COLUMN_MAX_WIDTH,
      alignSelf: 'center',
      paddingBottom: 40,
    });
  });

  it('draws the Prompt field as one bordered box that grows with the text', () => {
    const screen = render(<ScheduleForm onSubmit={jest.fn()} onCancel={jest.fn()} />);

    const prompt = screen.getByLabelText('Prompt');
    const own = StyleSheet.flatten(prompt.props.style);
    expect(own.borderWidth).toBe(1);
    expect(own.height).toBe('auto');

    let ancestor = prompt.parent;
    while (ancestor) {
      if (typeof ancestor.type === 'string') {
        const style = StyleSheet.flatten(ancestor.props.style) ?? {};
        expect(style.borderWidth ?? 0).toBe(0);
        expect(String(ancestor.props.className ?? '')).not.toMatch(/\bborder\b/);
      }
      ancestor = ancestor.parent;
    }
  });

  it('does not silently rewrite a legacy unsupported cadence when editing', () => {
    const onSubmit = jest.fn();
    const screen = render(
      <ScheduleForm
        initialData={{
          id: 'schedule-1',
          name: 'Legacy hourly task',
          prompt: 'Check the queue.',
          model: DEFAULT_AUTO_MODE_ID,
          recurrence: 'interval',
          intervalMs: 60 * 60_000,
          timeOfDay: '09:00',
          timezone: 'UTC',
          isActive: true,
        }}
        onSubmit={onSubmit}
        onCancel={jest.fn()}
      />,
    );

    expect(
      screen.getByText(
        /This schedule can['’]t be edited here\. Pick Once, Daily, Weekly or Monthly\./i,
      ),
    ).toBeTruthy();
    fireEvent.press(screen.getByLabelText('Save Changes'));
    expect(onSubmit).not.toHaveBeenCalled();
    expect(screen.getByText('Choose Once, Daily, Weekly, or Monthly')).toBeTruthy();

    fireEvent.press(screen.getByLabelText('Recurrence: Daily'));
    fireEvent.press(screen.getByLabelText('Save Changes'));
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ recurrence: 'daily' }));
  });
});
