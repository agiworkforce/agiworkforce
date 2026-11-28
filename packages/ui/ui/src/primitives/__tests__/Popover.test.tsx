import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Popover, PopoverContent, PopoverTrigger } from '../Popover';

describe('Popover', () => {
  it('stops accepting pointer input once it is closing, while the exit animation still runs', () => {
    render(
      <Popover open>
        <PopoverTrigger>Open</PopoverTrigger>
        <PopoverContent aria-label="Panel">
          <button type="button">Reset</button>
        </PopoverContent>
      </Popover>,
    );

    const classes = screen.getByRole('dialog', { name: 'Panel' }).className.split(' ');
    expect(classes).toContain('data-[state=closed]:pointer-events-none');
    expect(classes).toContain('data-[state=closed]:animate-out');
  });
});
