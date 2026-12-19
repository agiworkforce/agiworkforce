import React from 'react';
import { act, render } from '@testing-library/react-native';
import { useHardwareBackDismiss } from '@/src/shared/hooks/useHardwareBackDismiss';
import {
  __resetPromptQueueForTests,
  presentWhenIdle,
} from '@/src/features/onboarding/promptCoordinator';

function Sheet({ open }: { open: boolean }) {
  useHardwareBackDismiss(open, jest.fn());
  return null;
}

beforeEach(() => {
  __resetPromptQueueForTests();
});

describe('an open inline sheet holds the first-run prompt queue', () => {
  it('keeps a waiting notice back until the sheet closes', () => {
    const present = jest.fn();
    const view = render(<Sheet open />);

    act(() => presentWhenIdle('terms-notice', present));
    expect(present).not.toHaveBeenCalled();

    view.rerender(<Sheet open={false} />);
    expect(present).toHaveBeenCalledTimes(1);
  });

  it('lets a notice through at once while no sheet is open', () => {
    const present = jest.fn();
    render(<Sheet open={false} />);

    act(() => presentWhenIdle('terms-notice', present));

    expect(present).toHaveBeenCalledTimes(1);
  });

  it('releases its hold when the sheet unmounts while open', () => {
    const present = jest.fn();
    const view = render(<Sheet open />);
    act(() => presentWhenIdle('library-tip', present));

    view.unmount();

    expect(present).toHaveBeenCalledTimes(1);
  });
});
