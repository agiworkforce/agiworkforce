import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { REMOTE_CONTROL_COMING_SOON_DETAIL } from '@agiworkforce/types';

vi.mock('@/lib/remoteControlSupport', () => ({
  REMOTE_CONTROL_UNAVAILABLE: "Remote Control isn't available in this version.",
  remoteControlSupported: () => false,
}));

import { MobileCompanionPanel } from './MobileCompanionPanel';

describe('MobileCompanionPanel', () => {
  it('names the feature Remote, the term the pairing contracts use', () => {
    render(<MobileCompanionPanel />);

    expect(screen.getByRole('heading', { level: 2, name: 'Remote' })).toBeTruthy();
    expect(screen.queryByText('Mobile Companion')).toBeNull();
  });

  it('says Coming soon, with no pairing code to scan, while Remote Control is not released', () => {
    render(<MobileCompanionPanel />);

    expect(screen.getByText(REMOTE_CONTROL_COMING_SOON_DETAIL)).toBeTruthy();
    expect(screen.queryByText("Remote Control isn't available in this version.")).toBeNull();
    expect(screen.queryByRole('button')).toBeNull();
  });
});
