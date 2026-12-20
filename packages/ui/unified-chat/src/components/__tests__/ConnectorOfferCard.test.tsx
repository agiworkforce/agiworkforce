import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';

import { ConnectorOfferCard, type ConnectorOfferRow } from '../ConnectorOfferCard';

afterEach(cleanup);

function row(overrides: Partial<ConnectorOfferRow> = {}): ConnectorOfferRow {
  return {
    id: 'notion',
    name: 'Notion',
    description: 'Search and edit your pages',
    state: 'connect',
    ...overrides,
  };
}

function renderCard(rows: ConnectorOfferRow[]) {
  const handlers = { onConnect: vi.fn(), onUpgrade: vi.fn(), onDismiss: vi.fn() };
  render(<ConnectorOfferCard rows={rows} {...handlers} />);
  return handlers;
}

describe('ConnectorOfferCard', () => {
  it('names the app it needs, with Not now and Connect on its row', () => {
    const handlers = renderCard([row()]);

    expect(screen.getByText('Needs Notion to continue')).toBeTruthy();
    expect(screen.getByText('Search and edit your pages')).toBeTruthy();
    fireEvent.click(screen.getByTestId('connector-offer-connect'));
    expect(handlers.onConnect).toHaveBeenCalledWith('notion');
    fireEvent.click(screen.getByTestId('connector-offer-dismiss'));
    expect(handlers.onDismiss).toHaveBeenCalledTimes(1);
  });

  it('offers Upgrade, not Connect, on a plan without connectors', () => {
    const handlers = renderCard([row({ state: 'upgrade' })]);

    expect(screen.queryByTestId('connector-offer-connect')).toBeNull();
    fireEvent.click(screen.getByTestId('connector-offer-upgrade'));
    expect(handlers.onUpgrade).toHaveBeenCalledWith('notion');
    expect(handlers.onConnect).not.toHaveBeenCalled();
  });

  it('says Coming soon as text, with nothing to press, for an unreleased app', () => {
    renderCard([row({ id: 'gmail', name: 'Gmail', state: 'coming_soon' })]);

    const label = screen.getByTestId('connector-offer-coming-soon');
    expect(label.textContent).toBe('Coming soon');
    expect(label.tagName).not.toBe('BUTTON');
    expect(screen.queryByTestId('connector-offer-connect')).toBeNull();
    expect(screen.queryByTestId('connector-offer-upgrade')).toBeNull();
    expect(screen.getAllByRole('button').map((button) => button.textContent)).toEqual(['Not now']);
  });

  it('lists several apps under one line with one Not now', () => {
    renderCard([
      row({ id: 'google-calendar', name: 'Google Calendar' }),
      row({ id: 'gmail', name: 'Gmail', state: 'coming_soon' }),
    ]);

    expect(screen.getByText('Needs one of these apps to continue')).toBeTruthy();
    expect(screen.getAllByTestId('connector-offer-row')).toHaveLength(2);
    expect(screen.getAllByTestId('connector-offer-dismiss')).toHaveLength(1);
  });

  it('disables Connect while that app is connecting', () => {
    renderCard([row({ busy: true })]);
    const button = screen.getByTestId('connector-offer-connect') as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    expect(button.textContent).toBe('Connecting…');
  });

  it('renders nothing without rows', () => {
    const { container } = render(
      <ConnectorOfferCard rows={[]} onConnect={vi.fn()} onUpgrade={vi.fn()} onDismiss={vi.fn()} />,
    );
    expect(container.firstChild).toBeNull();
  });
});
