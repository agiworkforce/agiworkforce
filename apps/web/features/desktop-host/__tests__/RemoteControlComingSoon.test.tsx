import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  REMOTE_CONTROL_COMING_SOON_DETAIL,
  REMOTE_CONTROL_COMING_SOON_LABEL,
} from '@agiworkforce/types';

const readRemoteControl = vi.fn();
const startRemoteControl = vi.fn();
const stopRemoteControl = vi.fn();
const bridge = { shell: 'electron', platform: 'darwin', appVersion: '1.8.0' };

vi.mock('../lib/runtime-client', () => ({
  readRemoteControl,
  startRemoteControl,
  stopRemoteControl,
}));
vi.mock('../lib/host', () => ({ useDesktopHost: () => bridge }));

const { RemoteControlSection } = await import('../components/RemoteControlSection');

describe('Remote Control section while it is coming soon', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('says Coming soon and starts nothing', () => {
    render(<RemoteControlSection />);

    const section = screen.getByRole('region', { name: 'Remote Control' });
    expect(section).toHaveTextContent(REMOTE_CONTROL_COMING_SOON_LABEL);
    expect(section).toHaveTextContent(REMOTE_CONTROL_COMING_SOON_DETAIL);
    expect(screen.queryByRole('button')).toBeNull();
    expect(readRemoteControl).not.toHaveBeenCalled();
    expect(startRemoteControl).not.toHaveBeenCalled();
  });
});
