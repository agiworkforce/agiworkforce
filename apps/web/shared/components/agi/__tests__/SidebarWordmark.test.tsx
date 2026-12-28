import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { SidebarWordmark } from '../SidebarWordmark';

describe('SidebarWordmark', () => {
  it('says whose app this is in one word, without a mark, and opens a new chat', () => {
    const { container } = render(<SidebarWordmark />);
    const name = screen.getByRole('link', { name: 'AGI, New chat' });
    expect(name).toHaveTextContent(/^AGI$/);
    expect(name).toHaveAttribute('href', '/chat');
    expect(container.querySelector('img, svg')).toBeNull();
  });

  it('tells the list that lies over the page to close, also when the page stays the same', () => {
    const onPress = vi.fn();
    render(<SidebarWordmark onPress={onPress} />);
    fireEvent.click(screen.getByRole('link', { name: 'AGI, New chat' }));
    expect(onPress).toHaveBeenCalledTimes(1);
  });
});
