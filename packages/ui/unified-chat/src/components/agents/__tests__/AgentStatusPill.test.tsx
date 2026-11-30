import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import {
  AGENT_PRESENCES,
  AGENT_RUN_LABELS,
  agentPresenceText,
} from '@agiworkforce/cloud-contracts';
import { AgentStatusPill, agentStatusText } from '../AgentStatusPill';

afterEach(cleanup);

const PRESENCE_WORDS = {
  working: 'Working',
  needs_input: 'Needs input',
  ready_for_review: 'Ready for review',
  paused: 'Paused',
  idle: 'Idle',
} as const;

describe('AgentStatusPill', () => {
  it.each(AGENT_PRESENCES)('renders the %s label with an accessible name', (presence) => {
    const { container } = render(<AgentStatusPill status={presence} />);

    expect(screen.getByText(PRESENCE_WORDS[presence])).toBeTruthy();
    expect(container.textContent).toBe(`Status: ${PRESENCE_WORDS[presence]}`);
  });

  it('takes its words from the contract, not from a copy', () => {
    for (const presence of AGENT_PRESENCES) {
      expect(agentStatusText(presence)).toBe(agentPresenceText(presence));
    }
  });

  it.each(AGENT_RUN_LABELS)('has a word for the %s run label', (label) => {
    expect(agentStatusText(label).length).toBeGreaterThan(0);
  });

  it('words the three run outcomes', () => {
    expect(agentStatusText('done')).toBe('Done');
    expect(agentStatusText('failed')).toBe('Failed');
    expect(agentStatusText('stopped')).toBe('Stopped');
  });

  it('shows a replacement word, such as Partly done, without losing the status', () => {
    render(<AgentStatusPill status="done" text="Partly done" />);

    expect(
      screen.getByText('Partly done').closest('[data-status]')?.getAttribute('data-status'),
    ).toBe('done');
  });

  it('never uses small type', () => {
    const { container } = render(<AgentStatusPill status="working" />);

    expect(container.firstElementChild?.className).toContain('text-sm');
    expect(container.firstElementChild?.className).not.toMatch(/text-(xs|caption)/);
  });
});
