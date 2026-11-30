import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import {
  AGENT_THREAD_CARD_KINDS,
  AgentThreadCardSchema,
  type AgentThreadCard as AgentThreadCardData,
} from '@agiworkforce/cloud-contracts';
import { AgentThreadCard } from '../AgentThreadCard';

afterEach(cleanup);

const CARD: AgentThreadCardData = AgentThreadCardSchema.parse({
  kind: 'result',
  source: { type: 'run', runId: '33333333-3333-4333-8333-333333333333' },
  title: 'Competitor launches this week',
  summary: 'Three launches. One changes our pricing story.',
  status: 'ready_for_review',
  link: '/chat/tasks?run=33333333-3333-4333-8333-333333333333',
});

describe('AgentThreadCard', () => {
  it('names the kind, the title, the status and the summary', () => {
    render(<AgentThreadCard card={CARD} ageLabel="2 hours ago" />);

    expect(
      screen.getByRole('article', { name: 'Result: Competitor launches this week' }),
    ).toBeTruthy();
    expect(screen.getByText('Ready for review')).toBeTruthy();
    expect(screen.getByText('Three launches. One changes our pricing story.')).toBeTruthy();
    expect(screen.getByText('2 hours ago')).toBeTruthy();
  });

  it.each(AGENT_THREAD_CARD_KINDS)('words the %s kind', (kind) => {
    render(<AgentThreadCard card={{ ...CARD, kind }} />);

    const words = {
      result: 'Result',
      update: 'Update',
      question: 'Question',
      delegated: 'Delegated task',
    };
    expect(screen.getByRole('article', { name: new RegExp(`^${words[kind]}:`) })).toBeTruthy();
  });

  it('links to the in-app path with a name that tells the cards apart', () => {
    render(<AgentThreadCard card={CARD} />);

    const link = screen.getByRole('link', { name: 'View details: Competitor launches this week' });
    expect(link.getAttribute('href')).toBe(CARD.link);
  });

  it('hands a plain click to the host router and leaves a modified click to the browser', () => {
    const onOpen = vi.fn();
    render(<AgentThreadCard card={CARD} onOpen={onOpen} />);
    const link = screen.getByRole('link');

    expect(fireEvent.click(link)).toBe(false);
    expect(onOpen).toHaveBeenCalledWith(CARD.link);

    onOpen.mockClear();
    expect(fireEvent.click(link, { ctrlKey: true })).toBe(true);
    expect(onOpen).not.toHaveBeenCalled();
  });

  it('shows no summary line when there is none', () => {
    render(<AgentThreadCard card={{ ...CARD, summary: '' }} />);

    expect(screen.queryByText('Three launches. One changes our pricing story.')).toBeNull();
  });

  it('shows a focus ring and a 44px target on a coarse pointer', () => {
    render(<AgentThreadCard card={CARD} />);

    const link = screen.getByRole('link');
    expect(link.className).toContain('focus-visible:ring-2');
    expect(link.className).toContain('pointer-coarse:min-h-11');
  });
});
