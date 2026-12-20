import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { AgentPanel, type AgentPanelProps } from '../AgentPanel';

afterEach(cleanup);

function withOutput(href: string): AgentPanelProps {
  return {
    agentName: 'Research assistant',
    tab: 'outputs',
    activity: { status: 'ready', items: [] },
    upcoming: { status: 'ready', items: [] },
    memory: {
      section: { status: 'ready', items: [] },
      enabled: true,
      onEnabledChange: vi.fn(),
      onDelete: vi.fn(),
      onDeleteAll: vi.fn(),
    },
    outputs: { status: 'ready', items: [{ id: 'f1', name: 'brief.pdf', href }] },
  };
}

describe('AgentPanel outputs · file addresses that are not a host path or http(s)', () => {
  it.each([
    ['javascript:', 'javascript:alert(document.cookie)'],
    ['data:', 'data:text/html,<script>alert(1)</script>'],
    ['host-less', 'attacker.example/brief.pdf'],
    ['protocol-relative', '//attacker.example/brief.pdf'],
    ['backslash', '/\\attacker.example/brief.pdf'],
    ['tab after the slash', '/\t/attacker.example/brief.pdf'],
    ['newline after the slash', '/\n/attacker.example/brief.pdf'],
    ['sentinel host, protocol-relative', '//in-app.invalid/brief.pdf'],
    ['sentinel host, backslash', '/\\in-app.invalid/brief.pdf'],
    ['sentinel host, tab', '/\t/in-app.invalid/brief.pdf'],
    ['sentinel host with credentials', '//u:p@in-app.invalid/brief.pdf'],
  ])('names a %s output as plain text', (_, href) => {
    render(<AgentPanel {...withOutput(href)} />);

    expect(screen.getByText('brief.pdf')).toBeTruthy();
    expect(screen.queryByRole('link')).toBeNull();
  });

  it.each([
    ['a host path', '/library/item/f1'],
    ['an https address', 'https://files.example.org/brief.pdf'],
  ])('links %s', (_, href) => {
    render(<AgentPanel {...withOutput(href)} />);

    expect(screen.getByRole('link', { name: 'brief.pdf' }).getAttribute('href')).toBe(href);
  });
});
