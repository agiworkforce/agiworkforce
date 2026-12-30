import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SlideTextEditor } from './SlideTextEditor';
import { DEFAULT_DECK_THEME } from './deck-themes';

describe('SlideTextEditor on a phone', () => {
  const phone = vi.spyOn(window.navigator, 'userAgent', 'get');
  afterEach(() => {
    phone.mockRestore();
  });

  it('formats a slide that ends in a list from the first press', async () => {
    phone.mockReturnValue('Mozilla/5.0 (Linux; Android 16)');
    const onChange = vi.fn();
    render(
      <SlideTextEditor
        value={'## Plan\n\n- A point\n- Another point'}
        onChange={onChange}
        theme={DEFAULT_DECK_THEME}
        index={0}
      />,
    );

    const bold = await screen.findByRole('button', { name: 'Bold' });
    expect(onChange).not.toHaveBeenCalled();
    fireEvent.click(bold);
    await waitFor(() => expect(bold).toHaveAttribute('aria-pressed', 'true'));
    expect(screen.getByRole('textbox', { name: 'Slide 1 text' })).toHaveTextContent(
      'Another point',
    );
  });
});
