import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import type { AgentThreadCard as AgentThreadCardData } from '@agiworkforce/cloud-contracts';
import { AgentThreadCard } from '../AgentThreadCard';

afterEach(cleanup);

function card(link: string): AgentThreadCardData {
  return {
    kind: 'result',
    source: { type: 'run', runId: '33333333-3333-4333-8333-333333333333' },
    title: 'Competitor launches this week',
    summary: 'Three launches.',
    status: 'ready_for_review',
    link,
  };
}

describe('AgentThreadCard · links that leave the host app', () => {
  it.each([
    ['javascript:', 'javascript:alert(document.cookie)'],
    ['absolute https', 'https://attacker.example/chat/tasks'],
    ['protocol-relative', '//attacker.example/chat/tasks'],
    ['backslash', '/\\attacker.example/chat/tasks'],
    ['tab after the slash', '/\t/attacker.example/chat/tasks'],
    ['sentinel host, protocol-relative', '//in-app.invalid/chat/tasks'],
    ['sentinel host, backslash', '/\\in-app.invalid/chat/tasks'],
    ['sentinel host, tab', '/\t/in-app.invalid/chat/tasks'],
    ['sentinel host with credentials', '//u:p@in-app.invalid/chat/tasks'],
    ['newline after the slash', '/\n/attacker.example/chat/tasks'],
  ])('shows a card with a %s link and offers nothing to open', (_, link) => {
    const onOpen = vi.fn();
    render(<AgentThreadCard card={card(link)} onOpen={onOpen} />);

    expect(screen.getByText('Competitor launches this week')).toBeTruthy();
    expect(screen.queryByRole('link')).toBeNull();
    expect(onOpen).not.toHaveBeenCalled();
  });

  it('links an in-app path', () => {
    const link = '/chat/tasks?run=33333333-3333-4333-8333-333333333333';
    render(<AgentThreadCard card={card(link)} />);

    expect(screen.getByRole('link').getAttribute('href')).toBe(link);
  });
});
