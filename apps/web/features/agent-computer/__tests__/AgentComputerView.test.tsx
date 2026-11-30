import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { AgentComputerView } from '../components/AgentComputerView';
import type { AgentComputerApi, ComputerView, ConnectRfb } from '../lib/agent-computer-controller';

function viewOf(holder: 'agent' | 'person', password: string): ComputerView {
  return {
    control: { holder, epoch: 1 },
    stream: {
      websocketUrl: 'wss://6080-x.example.test/websockify',
      password,
      viewOnly: holder === 'agent',
    },
  };
}

function setup() {
  const api: AgentComputerApi = {
    open: vi.fn(async () => viewOf('agent', 'ViewOne23')),
    take: vi.fn(async () => viewOf('person', 'FullOne23')),
    giveBack: vi.fn(async () => viewOf('agent', 'ViewTwo23')),
    wake: vi.fn(async () => undefined),
  };
  const connect: ConnectRfb = vi.fn(async (_target, options) => {
    queueMicrotask(options.onConnect);
    return { disconnect: vi.fn(), focus: vi.fn() };
  });
  const continueRun = vi.fn(async () => 'steered' as const);
  const view = (
    <AgentComputerView
      agentId="0190a000-0000-7000-8000-0000000000a1"
      agentName="Home agent"
      api={() => api}
      connect={connect}
      continueRun={continueRun}
    />
  );
  return { api, connect, continueRun, view };
}

describe('AgentComputerView', () => {
  it('watches view-only, then takes over and returns control, which resumes the run', async () => {
    const user = userEvent.setup();
    const { api, continueRun, view } = setup();
    render(view);

    const take = await screen.findByRole('button', { name: 'Take over' });
    await waitFor(() => expect(take).toBeEnabled());
    expect(screen.getByRole('status', { name: '' }).textContent).toContain('Watching Home agent');

    await user.click(take);
    const giveBack = await screen.findByRole('button', { name: 'Return control' });
    expect(api.take).toHaveBeenCalledTimes(1);
    expect(screen.getByText(/You have control/)).toBeInTheDocument();

    await user.click(giveBack);
    await screen.findByText('Home agent is carrying on.');
    expect(api.giveBack).toHaveBeenCalledTimes(1);
    expect(continueRun).toHaveBeenCalledTimes(1);
  });

  it('gives control back and resumes the run when the view is closed while the person holds it', async () => {
    const user = userEvent.setup();
    const { api, continueRun, view } = setup();
    const { unmount } = render(view);
    const take = await screen.findByRole('button', { name: 'Take over' });
    await waitFor(() => expect(take).toBeEnabled());
    await user.click(take);
    await screen.findByRole('button', { name: 'Return control' });

    await act(async () => {
      unmount();
    });
    await waitFor(() => expect(continueRun).toHaveBeenCalledTimes(1));
    expect(api.giveBack).toHaveBeenCalledTimes(1);
  });

  it('releases control from a page hide, in that tick, with a request that outlives the page', async () => {
    const user = userEvent.setup();
    const { api, view } = setup();
    render(view);
    const take = await screen.findByRole('button', { name: 'Take over' });
    await waitFor(() => expect(take).toBeEnabled());
    await user.click(take);
    await screen.findByRole('button', { name: 'Return control' });

    window.dispatchEvent(new Event('pagehide'));
    expect(api.giveBack).toHaveBeenCalledWith({ keepalive: true });
  });

  it('tells the person to write to the thread when no run could take the message', async () => {
    const user = userEvent.setup();
    const { view } = setup();
    const needs = { ...view.props, continueRun: vi.fn(async () => 'needs-message' as const) };
    render(<AgentComputerView {...needs} />);
    const take = await screen.findByRole('button', { name: 'Take over' });
    await waitFor(() => expect(take).toBeEnabled());
    await user.click(take);
    await user.click(await screen.findByRole('button', { name: 'Return control' }));
    await screen.findByText(/Send it a message in its thread/);
  });

  it('offers Try again after a dropped connection even while the person holds control', async () => {
    const user = userEvent.setup();
    const { api, connect, view } = setup();
    render(view);
    const take = await screen.findByRole('button', { name: 'Take over' });
    await waitFor(() => expect(take).toBeEnabled());
    await user.click(take);
    await screen.findByRole('button', { name: 'Return control' });

    const options = vi.mocked(connect).mock.calls.at(-1)![1];
    act(() => options.onDisconnect());
    await user.click(await screen.findByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(api.open).toHaveBeenCalledTimes(2));
  });

  it('offers Try again when the computer cannot be opened', async () => {
    const user = userEvent.setup();
    const { api, view } = setup();
    vi.mocked(api.open).mockRejectedValueOnce(
      new Error('Resume the agent to use its cloud computer.'),
    );
    render(view);
    await screen.findByRole('alert');
    expect(screen.getByRole('alert').textContent).toContain('Resume the agent');
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(api.open).toHaveBeenCalledTimes(2));
  });
});
