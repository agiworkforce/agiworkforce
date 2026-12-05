import React from 'react';
import { act, render, screen } from '@testing-library/react-native';
import {
  LIVE_COUNTER_AFTER_MS,
  WAITING_ACTIVITY_LABEL,
} from '@agiworkforce/unified-chat/thinking-duration';
import { StreamingIndicator } from '@/src/features/chat/components/StreamingIndicator';

const START_MS = Date.parse('2026-12-04T10:46:39.000Z');

beforeEach(() => {
  jest.useFakeTimers();
  jest.setSystemTime(START_MS);
});

afterEach(() => {
  jest.useRealTimers();
});

describe('StreamingIndicator', () => {
  it('says only the waiting word while the wait is quick, then adds the time waited', () => {
    render(<StreamingIndicator waiting waitingSinceMs={START_MS} />);
    expect(screen.getByText(WAITING_ACTIVITY_LABEL)).toBeTruthy();
    expect(screen.queryByText(/Preparing/)).toBeNull();

    act(() => {
      jest.advanceTimersByTime(LIVE_COUNTER_AFTER_MS + 1_000);
    });
    expect(screen.getByText(`${WAITING_ACTIVITY_LABEL} 6s`)).toBeTruthy();
  });

  it('says the waiting word without a counter when the wait has no known start', () => {
    render(<StreamingIndicator waiting />);
    act(() => {
      jest.advanceTimersByTime(LIVE_COUNTER_AFTER_MS * 2);
    });
    expect(screen.getByText(WAITING_ACTIVITY_LABEL)).toBeTruthy();
  });

  it('prefers the turn’s own label, and shows the mark alone when not waiting', () => {
    const view = render(
      <StreamingIndicator label="Reconnecting…" waiting waitingSinceMs={START_MS} />,
    );
    expect(screen.getByText('Reconnecting…')).toBeTruthy();

    view.rerender(<StreamingIndicator />);
    expect(screen.getByLabelText('Generating response')).toBeTruthy();
    expect(screen.queryByText(WAITING_ACTIVITY_LABEL)).toBeNull();
  });
});
