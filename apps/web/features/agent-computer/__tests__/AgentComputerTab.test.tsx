import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('../components/AgentComputerView', () => ({
  AgentComputerView: ({ agentName }: { agentName: string }) => (
    <div data-testid="computer-view">{agentName}</div>
  ),
}));

import { agentComputerHref, agentComputerTab } from '../lib/AgentComputerTab';

const agent = { id: '0190a000-0000-7000-8000-0000000000a1', name: 'Home agent' };

describe('agentComputerTab', () => {
  it.each([undefined, 'cloud'] as const)(
    'supplies no Computer tab content for an agent whose environment is %s',
    (environment) => {
      expect(agentComputerTab({ ...agent, environment })).toBeUndefined();
    },
  );

  it('supplies the view for an agent whose environment is computer', () => {
    const content = agentComputerTab({ ...agent, environment: 'computer' });
    expect(content).toBeDefined();
    render(<>{content}</>);
    expect(screen.getByTestId('computer-view').textContent).toBe('Home agent');
  });

  it('links the Take over action to the computer page of that agent', () => {
    expect(agentComputerHref(agent.id)).toBe(`/chat/computer/${agent.id}`);
  });
});
