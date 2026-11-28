import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { StockQuoteCardBody, StockQuoteChart } from '@agiworkforce/types';
import { StockQuoteCard } from './StockQuoteCard';

afterEach(cleanup);

const day: StockQuoteChart = {
  range: '1D',
  timeZone: 'America/New_York',
  points: [
    [1795600800, 150],
    [1795617000, 144],
    [1795640400, 149.3],
    [1795654500, 151.2],
  ],
  regularStart: 1795617000,
  regularEnd: 1795640400,
};

const body: StockQuoteCardBody = {
  symbol: 'NVDA',
  name: 'NVIDIA Corporation',
  exchange: 'NASDAQ',
  currency: 'USD',
  price: 149.3,
  change: -6.08,
  changePercent: -3.91,
  asOf: '2026-11-25T21:00:01Z',
  session: 'closed',
  extended: {
    session: 'post',
    price: 151.22,
    change: 1.92,
    changePercent: 1.29,
    asOf: '2026-11-26T00:59:59Z',
  },
  previousClose: 155.38,
  chart: day,
  stats: [
    { label: 'Market cap', value: '$3.6T' },
    { label: 'P/E ratio', value: '16.04' },
  ],
  source: { name: 'Financial Modeling Prep', url: 'https://financialmodelingprep.com' },
};

describe('StockQuoteCard', () => {
  it('shows the close, the change, after hours, the chart and the stats', () => {
    render(<StockQuoteCard body={body} />);
    expect(screen.getByTestId('stock-quote-price').textContent).toBe('$149.30');
    expect(screen.getByText('−6.08 (▼ 3.91%)')).toBeTruthy();
    expect(screen.getByTestId('stock-quote-extended').textContent).toContain('After hours');
    expect(screen.getByText(/At close: Nov 25, 4:00 PM EST/)).toBeTruthy();
    expect(screen.getByTestId('stock-quote-chart')).toBeTruthy();
    expect(screen.getByTestId('stock-quote-baseline')).toBeTruthy();
    expect(screen.getByText('Prev close $155.38')).toBeTruthy();
    expect(screen.getAllByTestId('stock-quote-extended-shade')).toHaveLength(2);
    expect(screen.getByTestId('stock-quote-stats').textContent).toContain('Market cap$3.6T');
    expect(screen.queryByTestId('stock-quote-sample')).toBeNull();
  });

  it('loads another range once and keeps it', async () => {
    const month: StockQuoteChart = {
      range: '1M',
      timeZone: 'America/New_York',
      points: [
        [1793000000, 180],
        [1795640400, 149.3],
      ],
    };
    const fetchChart = vi.fn(async () => month);
    render(<StockQuoteCard body={body} fetchChart={fetchChart} />);
    await act(async () => {
      fireEvent.click(screen.getByTestId('stock-quote-range-1M'));
    });
    expect(fetchChart).toHaveBeenCalledWith('NVDA', '1M');
    expect(screen.getByTestId('stock-quote-range-1M').getAttribute('aria-selected')).toBe('true');
    expect(screen.queryByTestId('stock-quote-baseline')).toBeTruthy();
    expect(screen.queryByText(/Prev close/)).toBeNull();
    await act(async () => {
      fireEvent.click(screen.getByTestId('stock-quote-range-1D'));
      fireEvent.click(screen.getByTestId('stock-quote-range-1M'));
    });
    expect(fetchChart).toHaveBeenCalledTimes(1);
  });

  it('labels sample data', () => {
    render(<StockQuoteCard body={{ ...body, sample: true }} />);
    expect(screen.getByTestId('stock-quote-sample').textContent).toBe('Sample data');
    expect(screen.getByText('Made-up prices for testing. Not market data.')).toBeTruthy();
  });

  it('says so when a range has no chart', async () => {
    render(<StockQuoteCard body={body} fetchChart={async () => null} />);
    await act(async () => {
      fireEvent.click(screen.getByTestId('stock-quote-range-5Y'));
    });
    expect(screen.getByText('Chart not available for this range.')).toBeTruthy();
  });
});
