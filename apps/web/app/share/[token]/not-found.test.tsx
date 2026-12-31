import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import SharedConversationNotFound from './not-found';

describe('SharedConversationNotFound', () => {
  it('places the unavailable-share heading, explanation and recovery link in one native main', () => {
    render(<SharedConversationNotFound />);

    const main = screen.getByRole('main');
    expect(main.tagName).toBe('MAIN');
    expect(main).toHaveAttribute('id', 'main-content');
    const states = document.querySelectorAll('[data-route-state="not-found"]');
    expect(states).toHaveLength(1);
    expect(states[0]).toBe(main);
    expect(main).toBeVisible();
    expect(
      within(main).getByRole('heading', { level: 1, name: 'Shared conversation unavailable' }),
    ).toBeVisible();
    expect(
      within(main).getByText(
        /This link may be expired, removed or mistyped\. Ask the sender for a new one\./i,
      ),
    ).toBeVisible();
    expect(within(main).getByRole('link', { name: 'Open chat' })).toHaveAttribute('href', '/');
  });
});
