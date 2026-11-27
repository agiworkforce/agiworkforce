import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Select, SelectContent, SelectItem, SelectTrigger } from '../Select';

describe('Select', () => {
  it('stops accepting pointer input once the list is closing, while the exit animation still runs', () => {
    render(
      <Select open value="a">
        <SelectTrigger>Pick</SelectTrigger>
        <SelectContent>
          <SelectItem value="a">A</SelectItem>
        </SelectContent>
      </Select>,
    );

    const classes = screen.getByRole('listbox').className.split(' ');
    expect(classes).toContain('data-[state=closed]:pointer-events-none');
    expect(classes).toContain('data-[state=closed]:animate-out');
  });
});
