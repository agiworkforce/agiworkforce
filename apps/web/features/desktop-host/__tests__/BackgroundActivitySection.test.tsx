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

  it('says what a crash left running, without a Stop, until the app says that it has ended', async () => {
    let activity: BackgroundActivity = {
      ...RUNNING,
      commands: [],
      leftCommands: [
        { id: 'run-1', programs: ['sh', 'sleep'] },
        { id: 'run-2', programs: null },
        { id: 'run-3', programs: null },
      ],
    };
    let tell: (event: DesktopRuntimeEvent) => void = () => undefined;
    window.agiHost = hostBridgeStub({
      platform: 'electron-darwin',
      invokeRuntime: (async () => ({
        ok: true as const,
        value: activity,
      })) as unknown as HostBridge['invokeRuntime'],
      onRuntimeEvent: (listener) => {
        tell = listener;
        return () => undefined;
      },
    });
    render(<BackgroundActivitySection />);

    expect(await screen.findByText('sh, sleep')).toBeInTheDocument();
    expect(screen.getByText(/Still running from before the app closed/u)).toBeInTheDocument();
    expect(screen.getByText('2 commands may still be running')).toBeInTheDocument();
    expect(screen.queryByText('Nothing is running in the background.')).not.toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();

    activity = { ...activity, leftCommands: [{ id: 'run-2', programs: null }] };
    await act(async () => tell({ kind: 'background-commands-changed' }));
    expect(screen.queryByText('sh, sleep')).not.toBeInTheDocument();
    expect(screen.getByText('A command may still be running')).toBeInTheDocument();

    activity = { ...activity, leftCommands: [] };
    await act(async () => tell({ kind: 'background-commands-changed' }));
    expect(screen.getByText('Nothing is running in the background.')).toBeInTheDocument();
  });
});
