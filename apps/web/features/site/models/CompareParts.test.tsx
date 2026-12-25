import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { CompareMatrix } from './CompareMatrix';
import { FitBalance } from './FitBalance';

const app = (id: string, href: string | null = `/compare/${id}`) => ({
  id,
  name: id,
  company: id,
  href,
  facts: { models: `${id} models` },
});

describe('CompareMatrix', () => {
  it('shows every app, then ours beside the one chosen', () => {
    render(
      <>
        <h2 id="title">Apps</h2>
        <CompareMatrix
          labelledBy="title"
          ours={app('Ours', null)}
          others={[app('First'), app('Second')]}
          questions={[{ id: 'models', label: 'Whose models' }]}
        />
      </>,
    );
    const columns = () =>
      screen.getAllByRole('columnheader').map((header) => header.textContent?.slice(1));
    expect(columns()).toHaveLength(3);
    fireEvent.click(screen.getByRole('radio', { name: /Second/ }));
    expect(columns()).toHaveLength(2);
    expect(screen.getByText('Second models')).toBeInTheDocument();
    expect(screen.queryByText('First models')).toBeNull();
    fireEvent.click(screen.getByRole('radio', { name: 'Every app' }));
    expect(columns()).toHaveLength(3);
  });
});

describe('FitBalance', () => {
  it('counts only the reader’s own ticks, and starts without a lean', () => {
    render(
      <FitBalance
        sides={[
          { id: 'us', name: 'Ours', company: 'Ours', reasons: ['A', 'B'] },
          { id: 'them', name: 'Theirs', company: 'Theirs', reasons: ['C', 'D'] },
        ]}
      />,
    );
    expect(screen.getByText('Tick what is true for you.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('checkbox', { name: 'C' }));
    expect(
      screen.getByText('You ticked 0 of 2 for Ours and 1 of 2 for Theirs.'),
    ).toBeInTheDocument();
  });
});
