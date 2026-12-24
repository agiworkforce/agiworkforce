import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { contactMailto } from '@/lib/legal-constants';
import { Hours } from '../Hours';
import { LinkedCard } from '../LinkedCard';
import { NameWall } from '../NameWall';

const SUBJECT = 'Customer reference permission';

describe('the wall of customer names', () => {
  it('opens a plain letter until a name is written, then carries the name', async () => {
    render(<NameWall subject={SUBJECT} />);
    const letter = screen.getByRole('link', { name: 'Tell us' });
    expect(letter).toHaveAttribute('href', contactMailto(SUBJECT));

    await userEvent.type(screen.getByLabelText('Your company'), '  Example Co ');

    expect(letter).toHaveAttribute('href', contactMailto(SUBJECT, 'Our company: Example Co'));
  });

  it('keeps the wall itself out of the accessibility tree', () => {
    render(<NameWall subject={SUBJECT} />);
    expect(screen.queryByRole('list')).toBeNull();
  });
});

describe('a card held between two things', () => {
  it('names the card by its heading and hides the drawing', () => {
    render(
      <LinkedCard from="A" to="B" state="apart" labelledBy="title" busy>
        <h1 id="title">Connect A to B</h1>
      </LinkedCard>,
    );
    const card = screen.getByRole('region', { name: 'Connect A to B' });
    expect(card).toHaveAttribute('aria-busy', 'true');
    expect(card.querySelector('[data-state="apart"]')).toHaveAttribute('aria-hidden', 'true');
  });
});

describe('the hours of a maintenance window', () => {
  const HOUR = 60 * 60 * 1000;
  const now = Date.UTC(2026, 11, 24, 12);

  beforeEach(() => {
    vi.useFakeTimers({ now });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  function placed(startsIn: number, endsIn: number) {
    const { container } = render(
      <Hours
        window={{ startsAt: new Date(now + startsIn), endsAt: new Date(now + endsIn) }}
        start="start"
        end="end"
      />,
    );
    const { style } = container.firstElementChild as HTMLElement;
    return {
      start: Number(style.getPropertyValue('--start')),
      now: Number(style.getPropertyValue('--now')),
    };
  }

  it('puts now before a window that has not started', () => {
    expect(placed(HOUR, 4 * HOUR)).toEqual({ start: 0.25, now: 0 });
  });

  it('puts now inside a window that is under way', () => {
    expect(placed(-HOUR, HOUR)).toEqual({ start: 0, now: 0.5 });
  });
});
