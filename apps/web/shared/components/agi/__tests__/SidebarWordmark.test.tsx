import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { SidebarWordmark } from '../SidebarWordmark';

describe('SidebarWordmark', () => {
  it('says whose app this is in one word, without a mark, and opens a new chat', () => {
    const { container } = render(<SidebarWordmark />);
    const name = screen.getByRole('link', { name: 'AGI, New chat' });
    expect(name).toHaveTextContent(/^AGI$/);
    expect(name).toHaveAttribute('href', '/chat');
    expect(container.querySelector('img, svg')).toBeNull();
  });
});
