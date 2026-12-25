import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { ModelTable, type ListedModel } from './ModelTable';

const model = (id: string, input: number, output: number): ListedModel => ({
  id,
  name: id,
  developer: 'Developer',
  developerId: 'developer',
  openWeight: false,
  context: '1M',
  reads: 'Text',
  input,
  output,
});

const GROUPS = [
  { id: 'fast', label: 'Fast', summary: 'Quick.', plans: 'All', models: [model('Small', 1, 4)] },
  { id: 'big', label: 'Big', summary: 'Strong.', plans: 'Max', models: [model('Large', 2, 10)] },
];

describe('ModelTable', () => {
  it('lists each group under its own heading with its prices', () => {
    render(<ModelTable groups={GROUPS} />);
    expect(screen.getByRole('heading', { name: 'Fast' })).toBeInTheDocument();
    const row = screen.getByRole('row', { name: /Large/ });
    expect(row).toHaveTextContent('$2.00');
    expect(row).toHaveTextContent('$10.00');
    expect(row).not.toHaveTextContent(/\dx/);
  });

  it('reads every price as a multiple of the chosen model, until cleared', () => {
    render(<ModelTable groups={GROUPS} />);
    fireEvent.click(screen.getByRole('button', { name: 'Small' }));
    const large = within(screen.getByRole('row', { name: /Large/ }));
    expect(large.getByText('2x')).toBeInTheDocument();
    expect(large.getByText('2.5x')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Clear' }));
    expect(large.queryByText('2x')).toBeNull();
  });
});
