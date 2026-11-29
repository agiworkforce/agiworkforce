import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { parseInteractiveCardDelta } from '@agiworkforce/cloud-contracts';
import type { ClarifyCardBody, InteractiveCard } from '@agiworkforce/types';
import { ClarifyCard, type ClarifyCardContext } from './ClarifyCard';

afterEach(cleanup);

const BODY: ClarifyCardBody = {
  questions: [
    {
      id: 'q1',
      header: 'Mood',
      question: 'What kind of day are you in the mood for?',
      options: [
        { id: 'o1', label: 'Relaxed', description: 'Slow pace' },
        { id: 'o2', label: 'Packed', description: 'See everything' },
      ],
      multiSelect: false,
      isOther: true,
      isSecret: false,
    },
  ],
  state: { status: 'pending' },
};

function card(): InteractiveCard {
  const parsed = parseInteractiveCardDelta({
    card: {
      schemaVersion: 1,
      cardId: 'card-1',
      kind: 'clarify.v1',
      createdAt: '2026-08-05T10:00:00.000Z',
      fallback: { headline: 'A few questions', text: 'Mood?' },
      producedBy: { toolCallId: 'card-1', toolName: 'ask_clarifying_questions' },
      body: BODY,
    },
  });
  if (!parsed) throw new Error('fixture did not parse as an envelope');
  return parsed;
}

function renderCard(ctx: ClarifyCardContext) {
  return render(<ClarifyCard card={card()} body={BODY} ctx={ctx} />);
}

describe('ClarifyCard', () => {
  it('shows each option description as text, not only on hover', () => {
    renderCard({ canRespond: true, onRespond: vi.fn() });
    expect(screen.getByText('Slow pace')).toBeTruthy();
    expect(screen.getByText('See everything')).toBeTruthy();
    const relaxed = screen.getByRole('button', { name: 'Relaxed' });
    expect(relaxed.hasAttribute('title')).toBe(false);
    expect(relaxed.getAttribute('aria-describedby')).toContain('-hint');
  });

  it('gives options and actions a visible focus ring and touch-sized targets', () => {
    renderCard({ canRespond: true, onRespond: vi.fn() });
    fireEvent.click(screen.getByRole('button', { name: 'Relaxed' }));
    for (const name of ['Relaxed', 'Send answers', "I'll just type it"]) {
      const className = screen.getByRole('button', { name }).className;
      expect(className).toContain('focus-visible:ring-2');
      expect(className).toContain('pointer-coarse:min-h-11');
      expect(className).not.toContain('text-xs');
    }
  });

  it('groups the options under their question', () => {
    renderCard({ canRespond: true, onRespond: vi.fn() });
    expect(
      screen.getByRole('group', { name: /Mood\s*What kind of day are you in the mood for\?/ }),
    ).toBeTruthy();
  });

  it('says why the options are disabled while a reply is streaming', () => {
    renderCard({ canRespond: false, sendBlockedReason: 'Available when the reply finishes.' });
    expect(screen.getByRole('status').textContent).toBe('Available when the reply finishes.');
    const relaxed = screen.getByRole('button', { name: 'Relaxed' }) as HTMLButtonElement;
    expect(relaxed.disabled).toBe(true);
    expect(relaxed.getAttribute('aria-describedby')).toContain(
      screen.getByRole('status').getAttribute('id') ?? 'missing',
    );
  });

  it('still gives a reason when the surface supplies none', () => {
    renderCard({ canRespond: false });
    expect(screen.getByRole('status').textContent).toBe('Answering is not available in this view.');
  });
});
