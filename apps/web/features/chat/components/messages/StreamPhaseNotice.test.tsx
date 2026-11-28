import { afterEach, describe, expect, it } from 'vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import { PRODUCT_NAMES } from '@agiworkforce/types';
import { StreamPhaseNotice } from './StreamPhaseNotice';
import { useStreamPhaseStore } from '../../stores/stream-phase-store';

afterEach(() => {
  cleanup();
  act(() => useStreamPhaseStore.setState({ phases: {} }));
});

function setPhase(phase: 'stopping' | 'reconnecting') {
  act(() => useStreamPhaseStore.getState().setPhase('m1', phase));
}

describe('the notice shown while a stop request is in flight', () => {
  it('says only "Stopping…" in a plain chat and is not a live region', () => {
    const { container } = render(<StreamPhaseNotice messageId="m1" />);
    setPhase('stopping');

    expect(screen.getByText('Stopping…')).toBeTruthy();
    expect(container.textContent).not.toMatch(/cloud/i);
    expect(container.querySelector('[role="status"]:not([aria-hidden="true"])')).toBeNull();
  });

  it('names the Work task from the product names registry for a Work turn', () => {
    render(<StreamPhaseNotice messageId="m1" workTask />);
    setPhase('stopping');

    expect(screen.getByText(`Stopping the ${PRODUCT_NAMES.work} task…`)).toBeTruthy();
  });

  it('still announces a reconnect', () => {
    render(<StreamPhaseNotice messageId="m1" />);
    setPhase('reconnecting');

    expect(screen.getByRole('status').textContent).toContain('Reconnecting…');
  });
});
