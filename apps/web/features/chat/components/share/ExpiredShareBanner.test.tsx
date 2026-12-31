import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { ExpiredShareBanner } from './ExpiredShareBanner';

describe('ExpiredShareBanner', () => {
  it('does not imply that a revoked share is a broken site route', () => {
    render(<ExpiredShareBanner />);

    expect(screen.getByRole('heading')).toHaveTextContent('Shared conversation unavailable');
    expect(
      screen.getByText(
        /This link may be expired, removed or mistyped\. Ask the sender for a new one\./i,
      ),
    ).toBeVisible();
    expect(screen.queryByText(/7 days/i)).toBeNull();
  });

  it('paints from theme tokens so it stays readable in light theme', () => {
    const { container } = render(<ExpiredShareBanner />);

    expect(container.querySelector('.bg-background')).not.toBeNull();
    expect(screen.getByRole('heading')).toHaveClass('text-foreground');
    expect(container.innerHTML).not.toMatch(/bg-gray-950|text-gray-400|text-gray-300|bg-white\/5/);
  });
});
