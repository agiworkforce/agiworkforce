import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { SiteSharingOptions } from '../SiteSharingOptions';

describe('SiteSharingOptions', () => {
  it('fades the choice that is not on offer and never the sentence that says why', () => {
    render(
      <SiteSharingOptions idPrefix="site" value="public" workspace={null} onChange={vi.fn()} />,
    );

    const choice = screen.getByRole('radio', { name: /Your workspace/ });
    expect(choice).toBeDisabled();
    const row = choice.closest('label')!;
    expect(row.className.split(' ').filter((name) => /^has-.*opacity/.test(name))).toEqual([]);
    expect(screen.getByText('Your workspace')).toHaveClass('text-[var(--chat-text-muted)]');
    expect(
      screen.getByText('Join or create a workspace to share with its members only.'),
    ).toHaveClass('text-[var(--chat-text-secondary)]');
  });
});
