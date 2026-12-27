import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type {
  BackgroundActivity,
  DesktopRuntimeEvent,
  HostBridge,
} from '@agiworkforce/local-runtime-contract';
import { hostBridgeStub } from '@/test/host-bridge-stub';
import { BackgroundActivitySection } from '../components/BackgroundActivitySection';

const RUNNING: BackgroundActivity = {
  codingRuntimes: [],
  commands: [
    {
      runId: 'run-1',
      command: 'pnpm dev',
      rootId: 'root-1',
      rootName: 'project',
      startedAtMs: 1,
      background: true,
    },
  ],
  computerUse: 'idle',
  remoteControl: 'idle',
  browserPaired: false,
};

afterEach(() => {
  delete window.agiHost;
});

describe('what runs on this Mac', () => {
  it('drops a stopped command from the list when the app says that it has ended', async () => {
    let activity = RUNNING;
    let tell: (event: DesktopRuntimeEvent) => void = () => undefined;
    const invokeRuntime = vi.fn(async () => ({ ok: true as const, value: activity }));
    window.agiHost = hostBridgeStub({
      platform: 'electron-darwin',
      invokeRuntime: invokeRuntime as unknown as HostBridge['invokeRuntime'],
      onRuntimeEvent: (listener) => {
        tell = listener;
        return () => undefined;
      },
    });
    render(<BackgroundActivitySection />);

    await userEvent.click(await screen.findByRole('button', { name: 'Stop pnpm dev' }));
    expect(invokeRuntime).toHaveBeenCalledWith('background_stop', { kind: 'command', id: 'run-1' });
    expect(screen.getByText('pnpm dev')).toBeInTheDocument();

    activity = { ...RUNNING, commands: [] };
    await act(async () => tell({ kind: 'background-commands-changed' }));
    expect(screen.queryByText('pnpm dev')).not.toBeInTheDocument();
    expect(screen.getByText('Nothing is running in the background.')).toBeInTheDocument();
  });
});
