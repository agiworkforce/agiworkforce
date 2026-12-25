import { render } from '@testing-library/react-native';
import type { ScheduleRun } from '../store';

let mockRuns: ScheduleRun[] = [];
let mockRunsError: Record<string, string> = {};

jest.mock('lucide-react-native', () => {
  const icon = jest.fn().mockReturnValue(null);
  return new Proxy({}, { get: (_target, name) => (name === '__esModule' ? true : icon) });
});

jest.mock('@/src/features/chat/components/ReportFlagButton', () => ({
  ReportSheet: () => null,
}));

jest.mock('../store', () => ({
  useScheduleStore: (selector: (state: Record<string, unknown>) => unknown) =>
    selector({
      fetchRuns: jest.fn(),
      getRuns: () => mockRuns,
      runsLoadingBySchedule: {},
      runsErrorBySchedule: mockRunsError,
      approvalPendingByRun: {},
      resolveRunApproval: jest.fn(),
    }),
}));

import { ScheduleRunHistory } from '../components/ScheduleRunHistory';

// What a person approves is what they read, so a long value is shown whole, never clipped.
const LONG_INPUT = `to: ana@example.com\nsubject: Quarterly numbers\n${'line of the message body\n'.repeat(12)}last line`;

describe('the approval card of a scheduled run', () => {
  it('shows the whole action it asks to approve', () => {
    mockRuns = [
      {
        id: 'run-1',
        scheduleId: 'schedule-1',
        status: 'awaiting_approval',
        startedAt: '2026-11-14T10:00:00.000Z',
        completedAt: null,
        result: null,
        error: null,
        timingNote: null,
        pendingApproval: {
          requestedAt: '2026-11-14T10:00:00.000Z',
          expiresAt: '2099-11-14T10:00:00.000Z',
          toolCalls: [
            {
              id: 'call-1',
              name: 'mcp__gmail__send_email_with_a_long_connector_tool_name',
              summary: 'Send the digest',
              input: LONG_INPUT,
            },
          ],
        },
      },
    ];
    const screen = render(<ScheduleRunHistory scheduleId="schedule-1" />);

    const input = screen.getByText(LONG_INPUT);
    expect(input.props.numberOfLines).toBeUndefined();
    const name = screen.getByText('mcp__gmail__send_email_with_a_long_connector_tool_name');
    expect(name.props.numberOfLines).toBeUndefined();
  });

  it('says why an approval or a refresh failed while the runs stay on screen', () => {
    mockRunsError = {
      'schedule-1': 'The approval could not be sent. Check your connection and retry.',
    };
    try {
      const screen = render(<ScheduleRunHistory scheduleId="schedule-1" />);
      expect(screen.getByRole('alert')).toHaveTextContent(
        'The approval could not be sent. Check your connection and retry.',
      );
      expect(screen.getByText(LONG_INPUT)).toBeTruthy();
    } finally {
      mockRunsError = {};
    }
  });
});
