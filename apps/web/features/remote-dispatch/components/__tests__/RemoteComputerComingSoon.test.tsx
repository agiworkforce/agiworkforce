import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import {
  REMOTE_CONTROL_COMING_SOON_DETAIL,
  REMOTE_CONTROL_COMING_SOON_LABEL,
} from '@agiworkforce/types';

const connect = vi.hoisted(() => vi.fn());

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('../../lib/remote-dispatch-client', () => ({ connectRemoteDispatch: connect }));

const { RemoteComputerPage } = await import('../RemoteComputerPage');

describe('Your computer page while Remote Control is coming soon', () => {
  it('says Coming soon, offers no way to connect and opens no connection', () => {
    render(<RemoteComputerPage />);

    expect(screen.getByRole('heading', { level: 1, name: /Your computer/ })).toHaveTextContent(
      REMOTE_CONTROL_COMING_SOON_LABEL,
    );
    expect(screen.getByText(REMOTE_CONTROL_COMING_SOON_DETAIL)).toBeVisible();
    expect(screen.queryByLabelText('Pairing link')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Connect' })).toBeNull();
    expect(connect).not.toHaveBeenCalled();
  });
});
