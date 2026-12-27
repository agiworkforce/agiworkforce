import { BROWSER_PAIRING_LABELS } from '@agiworkforce/types';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import {
  DesktopRuntimeError,
  type BrowserPairingState,
} from '@agiworkforce/local-runtime-contract';
import { hostBridgeStub } from '@/test/host-bridge-stub';
import { HOSTED_SETTINGS_NAV_FIELDS } from '@/features/settings/components/web-settings-navigation';

type RuntimeClientModule = typeof import('../lib/runtime-client');

const readBrowserPairing = vi.fn();
const unpairBrowser = vi.fn();
const routerPush = vi.hoisted(() => vi.fn());

vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: routerPush,
    replace: vi.fn(),
    prefetch: vi.fn(),
    back: vi.fn(),
  }),
}));

vi.mock('../lib/runtime-client', async (importOriginal) => ({
  ...(await importOriginal<RuntimeClientModule>()),
  readBrowserPairing,
  installBrowserHost: vi.fn(),
  unpairBrowser,
}));

const { BrowserPairingSection } = await import('../components/BrowserPairingSection');

const NOT_LISTENING: BrowserPairingState = {
  bridgePort: 47_811,
  bridgeListening: false,
  paired: false,
  extensionId: null,
  fingerprint: null,
  pairedAtMs: null,
  connected: false,
  hostInstalled: false,
  installedManifestPaths: [],
  pendingRequest: null,
};

beforeEach(() => {
  vi.clearAllMocks();
  window.agiHost = hostBridgeStub();
});

describe('BrowserPairingSection', () => {
  it('says why the pairing bridge is not listening when the shell knows', async () => {
    readBrowserPairing.mockResolvedValue({
      ...NOT_LISTENING,
      unavailableReason:
        'Another app on this computer is already using the browser bridge on port 47811. Quit it, then reopen this app to pair a browser here.',
    });

    render(<BrowserPairingSection />);

    expect(
      await screen.findByText(/Another app on this computer is already using the browser bridge/),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Quit and reopen Desktop/)).not.toBeInTheDocument();
  });

  it('falls back to the general line when the shell gave no reason', async () => {
    readBrowserPairing.mockResolvedValue(NOT_LISTENING);

    render(<BrowserPairingSection />);

    expect(
      await screen.findByText(/The local pairing bridge is not listening/),
    ).toBeInTheDocument();
  });

  // The steps that ask are the ones `browserSteps.test.ts` in the desktop app proves.
  it('promises a question only for what the app always asks about', async () => {
    readBrowserPairing.mockResolvedValue(NOT_LISTENING);

    render(<BrowserPairingSection />);

    const intro = await screen.findByText(/^Pair the Extension with this Mac/u);
    expect(intro).not.toHaveTextContent(/every action/iu);
    expect(intro).toHaveTextContent(
      'reading, clicking and typing can go on without another question',
    );
    expect(intro).toHaveTextContent('a download or reading the console or network always asks');
    expect(intro).toHaveTextContent('one by one or all ordinary websites at once');
  });

  it('keeps showing the browser as paired, with the reason, when unpairing could not be saved', async () => {
    readBrowserPairing.mockResolvedValue({
      ...NOT_LISTENING,
      bridgeListening: true,
      paired: true,
      connected: true,
      hostInstalled: true,
    });
    unpairBrowser.mockRejectedValue(
      new DesktopRuntimeError({
        code: 'io-error',
        message: 'The change could not be saved on this computer, so it is still paired.',
      }),
    );

    render(<BrowserPairingSection />);
    fireEvent.click(await screen.findByRole('button', { name: 'Unpair' }));
    const question = await screen.findByRole('alertdialog');
    fireEvent.click(within(question).getByRole('button', { name: 'Unpair' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'The browser was not unpaired. The change could not be saved on this computer, so it is still paired.',
    );
    expect(screen.getByText(/Paired and answering/u)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Unpair' })).toBeInTheDocument();
  });

  it('opens the extension page from Install extension', async () => {
    readBrowserPairing.mockResolvedValue({ ...NOT_LISTENING, bridgeListening: true });

    render(<BrowserPairingSection />);

    fireEvent.click(await screen.findByRole('button', { name: 'Install extension' }));

    expect(routerPush).toHaveBeenCalledWith('/chrome-extension');
  });

  // The code is what a person reads off the app and types into the extension.
  // A page that showed it could read it, and confirm a pairing by itself.
  it('names the steps as the extension does', async () => {
    readBrowserPairing.mockResolvedValue({ ...NOT_LISTENING, bridgeListening: true });

    render(<BrowserPairingSection />);

    const steps = await screen.findByText(/Nothing has asked to pair yet/u);
    expect(steps).toHaveTextContent(BROWSER_PAIRING_LABELS.menuItem);
    expect(steps).toHaveTextContent(BROWSER_PAIRING_LABELS.pair);
    expect(screen.queryByText(/Connect to Desktop/u)).not.toBeInTheDocument();
  });

  it('says a pairing is waiting and where its code is, without showing a code', async () => {
    readBrowserPairing.mockResolvedValue({
      ...NOT_LISTENING,
      bridgeListening: true,
      pendingRequest: {
        requestId: 'request-1',
        extensionId: 'a'.repeat(32),
        expiresAtMs: Date.now() + 60_000,
        code: '123456',
      },
    });

    render(<BrowserPairingSection />);

    expect(
      await screen.findByText(/The code is in a dialog Desktop opened on this Mac/),
    ).toBeInTheDocument();
    expect(screen.queryByText('123456')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Pairing code')).not.toBeInTheDocument();
  });
});

describe('BrowserPairingSection search index', () => {
  it('is the Capabilities region the desktop settings search lists as Chrome', async () => {
    readBrowserPairing.mockResolvedValue(NOT_LISTENING);

    render(<BrowserPairingSection />);

    const labels = (HOSTED_SETTINGS_NAV_FIELDS.capabilities ?? []).map((field) => field.label);
    expect(labels).toContain('Chrome');
    expect(await screen.findByRole('region', { name: 'Chrome' })).toBeInTheDocument();
  });
});
