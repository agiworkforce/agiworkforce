import React from 'react';
import { render, screen } from '@testing-library/react-native';
import { WAITING_ACTIVITY_LABEL } from '@agiworkforce/unified-chat/thinking-duration';
import { StreamingIndicator } from '@/src/features/chat/components/StreamingIndicator';
import { REPLY_SKELETON_LABEL } from '@/src/features/chat/components/MessageSkeleton';

describe('StreamingIndicator', () => {
  it('shows a skeleton of the reply, never Thinking or Preparing, while nothing is happening yet', () => {
    render(<StreamingIndicator waiting />);
    expect(screen.getByTestId('reply-skeleton')).toBeTruthy();
    expect(screen.getByLabelText(REPLY_SKELETON_LABEL)).toBeTruthy();
    expect(screen.queryByText(WAITING_ACTIVITY_LABEL)).toBeNull();
    expect(screen.queryByText(/Preparing/)).toBeNull();
  });

  it('says what the turn is doing when it has a status of its own', () => {
    render(<StreamingIndicator label="Searching the web" waiting />);
    expect(screen.getByText('Searching the web')).toBeTruthy();
    expect(screen.queryByTestId('reply-skeleton')).toBeNull();
  });

  it('shows the mark alone, with no skeleton, while reasoning or a tool speaks for the turn', () => {
    render(<StreamingIndicator />);
    expect(screen.getByLabelText('Generating response')).toBeTruthy();
    expect(screen.queryByTestId('reply-skeleton')).toBeNull();
    expect(screen.queryByText(WAITING_ACTIVITY_LABEL)).toBeNull();
  });
});
