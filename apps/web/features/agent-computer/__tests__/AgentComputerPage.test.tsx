import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { ManagedCloudAgent } from '@agiworkforce/cloud-contracts';

vi.mock('../components/AgentComputerView', () => ({
  AgentComputerView: ({ agentName }: { agentName: string }) => (
    <div data-testid="computer-view">{agentName}</div>
  ),
}));

import { AgentComputerPage } from '../components/AgentComputerPage';

const AGENT_ID = '0190a000-0000-7000-8000-0000000000a1';

function agents(environment: ManagedCloudAgent['environment']) {
  return {
    get: vi.fn(
      async () => ({ id: AGENT_ID, name: 'Home agent', environment }) as ManagedCloudAgent,
    ),
  };
}

describe('AgentComputerPage', () => {
  it('shows the computer of an agent whose environment is computer', async () => {
    render(<AgentComputerPage agentId={AGENT_ID} agents={agents('computer')} />);
    expect((await screen.findByTestId('computer-view')).textContent).toBe('Home agent');
    expect(screen.getByRole('heading', { name: "Home agent's computer" })).toBeInTheDocument();
  });

  it('says so, and opens no view, for an agent without a cloud computer', async () => {
    render(<AgentComputerPage agentId={AGENT_ID} agents={agents('cloud')} />);
    await screen.findByText('This agent does not have a cloud computer.');
    expect(screen.queryByTestId('computer-view')).toBeNull();
  });

  it('shows why the agent could not be loaded, and a way back', async () => {
    const failing = { get: vi.fn(async () => Promise.reject(new Error('Agent not found'))) };
    render(<AgentComputerPage agentId={AGENT_ID} agents={failing} />);
    expect((await screen.findByRole('alert')).textContent).toContain('Agent not found');
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
      'This computer cannot be opened',
    );
    expect(screen.getByRole('link', { name: 'Back to agents' })).toHaveAttribute(
      'href',
      '/chat/agents',
    );
  });
});
