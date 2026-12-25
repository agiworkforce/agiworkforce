import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { hostBridgeStub } from '@/test/host-bridge-stub';

const mocks = vi.hoisted(() => ({
  disableWebPush: vi.fn(),
  enableWebPush: vi.fn(),
  isWebPushSupported: vi.fn(),
  readNotificationPermission: vi.fn(),
  registerNotificationWorker: vi.fn(),
  readNotificationWorker: vi.fn(),
  getSubscription: vi.fn(),
}));

type OriginalWebPushClientModule = typeof import('../../lib/web-push-client');

vi.mock('../../lib/web-push-client', async (importOriginal) => ({
  ...(await importOriginal<OriginalWebPushClientModule>()),
  disableWebPush: mocks.disableWebPush,
  enableWebPush: mocks.enableWebPush,
  isWebPushSupported: mocks.isWebPushSupported,
  readNotificationPermission: mocks.readNotificationPermission,
  registerNotificationWorker: mocks.registerNotificationWorker,
  readNotificationWorker: mocks.readNotificationWorker,
}));

const { WebPushToggle } = await import('../WebPushToggle');

const SWITCH = { name: 'Browser notifications' };

beforeEach(() => {
  vi.clearAllMocks();
  mocks.isWebPushSupported.mockReturnValue(true);
  mocks.readNotificationPermission.mockReturnValue('default');
  mocks.getSubscription.mockResolvedValue(null);
  mocks.registerNotificationWorker.mockResolvedValue({
    pushManager: { getSubscription: mocks.getSubscription },
  });
  mocks.readNotificationWorker.mockResolvedValue({
    pushManager: { getSubscription: mocks.getSubscription },
  });
  mocks.enableWebPush.mockResolvedValue('enabled');
  mocks.disableWebPush.mockResolvedValue(true);
});

describe('WebPushToggle', () => {
  it('uses system notification settings in the desktop host', async () => {
    window.agiHost = hostBridgeStub();
    try {
      render(<WebPushToggle />);

      expect(
        await screen.findByText(/Manage Agent notifications in General desktop settings/),
      ).toBeInTheDocument();
      expect(screen.getByRole('switch', SWITCH)).toBeDisabled();
      expect(mocks.registerNotificationWorker).not.toHaveBeenCalled();
    } finally {
      delete window.agiHost;
    }
  });

  it('reads off when the browser holds no subscription', async () => {
    render(<WebPushToggle />);

    await waitFor(() =>
      expect(screen.getByRole('switch', SWITCH)).toHaveAttribute('aria-checked', 'false'),
    );
    expect(screen.getByText(/Get told when a run finishes/)).toBeInTheDocument();
    expect(mocks.registerNotificationWorker).not.toHaveBeenCalled();
    expect(mocks.enableWebPush).not.toHaveBeenCalled();
  });

  it('reads on when this browser is already registered', async () => {
    mocks.getSubscription.mockResolvedValue({ endpoint: 'https://push.example.test/a' });

    render(<WebPushToggle />);

    await waitFor(() =>
      expect(screen.getByRole('switch', SWITCH)).toHaveAttribute('aria-checked', 'true'),
    );
  });

  it('is the way back on after the one-time offer was dismissed', async () => {
    render(<WebPushToggle />);
    await waitFor(() => expect(screen.getByRole('switch', SWITCH)).toBeEnabled());

    await userEvent.click(screen.getByRole('switch', SWITCH));

    expect(mocks.enableWebPush).toHaveBeenCalledTimes(1);
    await waitFor(() =>
      expect(screen.getByRole('switch', SWITCH)).toHaveAttribute('aria-checked', 'true'),
    );
  });

  it('is the way back off again', async () => {
    mocks.getSubscription.mockResolvedValue({ endpoint: 'https://push.example.test/a' });
    render(<WebPushToggle />);
    await waitFor(() =>
      expect(screen.getByRole('switch', SWITCH)).toHaveAttribute('aria-checked', 'true'),
    );

    await userEvent.click(screen.getByRole('switch', SWITCH));

    expect(mocks.disableWebPush).toHaveBeenCalledTimes(1);
    await waitFor(() =>
      expect(screen.getByRole('switch', SWITCH)).toHaveAttribute('aria-checked', 'false'),
    );
  });

  it('keeps the switch on and says so when the browser could not be unsubscribed', async () => {
    mocks.getSubscription.mockResolvedValue({ endpoint: 'https://push.example.test/a' });
    mocks.disableWebPush.mockResolvedValue(false);
    render(<WebPushToggle />);
    await waitFor(() =>
      expect(screen.getByRole('switch', SWITCH)).toHaveAttribute('aria-checked', 'true'),
    );

    await userEvent.click(screen.getByRole('switch', SWITCH));

    expect(await screen.findByText(/could not be turned off/)).toBeInTheDocument();
    expect(screen.getByRole('switch', SWITCH)).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByRole('switch', SWITCH)).toBeEnabled();
  });

  it('reads off after an incomplete removal once the browser no longer holds the subscription', async () => {
    mocks.getSubscription
      .mockResolvedValueOnce({ endpoint: 'https://push.example.test/a' })
      .mockResolvedValue(null);
    mocks.disableWebPush.mockResolvedValue(false);
    render(<WebPushToggle />);
    await waitFor(() =>
      expect(screen.getByRole('switch', SWITCH)).toHaveAttribute('aria-checked', 'true'),
    );

    await userEvent.click(screen.getByRole('switch', SWITCH));

    await waitFor(() =>
      expect(screen.getByRole('switch', SWITCH)).toHaveAttribute('aria-checked', 'false'),
    );
    expect(screen.queryByText(/could not be turned off/)).not.toBeInTheDocument();
  });

  it('says so and stays inert when the site is blocked in browser settings', async () => {
    mocks.readNotificationPermission.mockReturnValue('denied');

    render(<WebPushToggle />);

    await waitFor(() => expect(screen.getByText(/blocked for this site/)).toBeInTheDocument());
    expect(screen.getByRole('switch', SWITCH)).toBeDisabled();
  });

  it('recovers when permission is restored while browser settings are open', async () => {
    mocks.readNotificationPermission.mockReturnValue('denied');
    render(<WebPushToggle />);
    await waitFor(() => expect(screen.getByRole('switch', SWITCH)).toBeDisabled());

    mocks.readNotificationPermission.mockReturnValue('default');
    window.dispatchEvent(new Event('focus'));

    await waitFor(() => expect(screen.getByRole('switch', SWITCH)).toBeEnabled());
    expect(screen.getByText(/Get told when a run finishes/)).toBeInTheDocument();
  });

  it('reports an unsupported browser rather than offering a switch that does nothing', () => {
    mocks.isWebPushSupported.mockReturnValue(false);

    render(<WebPushToggle />);

    expect(screen.getByText('Browser push is unavailable here.')).toBeInTheDocument();
    expect(screen.getByRole('switch', SWITCH)).toBeDisabled();
  });

  it('falls back to off when the permission prompt is refused mid-toggle', async () => {
    mocks.enableWebPush.mockResolvedValue('denied');
    render(<WebPushToggle />);
    await waitFor(() => expect(screen.getByRole('switch', SWITCH)).toBeEnabled());

    await userEvent.click(screen.getByRole('switch', SWITCH));

    await waitFor(() => expect(screen.getByText(/blocked for this site/)).toBeInTheDocument());
  });

  it.each([
    ['not_offered', /not set up on this server/],
    ['failed', /our server could not save this browser/],
    ['unavailable', /this browser could not be registered/],
    ['dismissed', /got no answer/],
  ])('says why it stays off when turning on ends as %s', async (result, reason) => {
    mocks.enableWebPush.mockResolvedValue(result);
    render(<WebPushToggle />);
    await waitFor(() => expect(screen.getByRole('switch', SWITCH)).toBeEnabled());

    await userEvent.click(screen.getByRole('switch', SWITCH));

    expect(await screen.findByText(reason)).toBeInTheDocument();
    expect(screen.getByRole('switch', SWITCH)).toHaveAttribute('aria-checked', 'false');
    expect(screen.getByRole('switch', SWITCH)).toBeEnabled();
  });

  it('keeps the reason when the window gets focus back after the permission question', async () => {
    mocks.enableWebPush.mockResolvedValue('failed');
    render(<WebPushToggle />);
    await waitFor(() => expect(screen.getByRole('switch', SWITCH)).toBeEnabled());
    await userEvent.click(screen.getByRole('switch', SWITCH));
    await screen.findByText(/our server could not save/);
    const reads = mocks.readNotificationWorker.mock.calls.length;

    window.dispatchEvent(new Event('focus'));

    await waitFor(() =>
      expect(mocks.readNotificationWorker.mock.calls.length).toBeGreaterThan(reads),
    );
    expect(screen.getByText(/our server could not save/)).toBeInTheDocument();
  });
});
