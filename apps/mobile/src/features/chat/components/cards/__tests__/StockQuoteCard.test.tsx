import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { STOCK_QUOTE_CHART_PATH } from '@agiworkforce/cloud-contracts';
import type { StockQuoteCardBody, StockQuoteChart } from '@agiworkforce/types';
import type { CloudAccountEpoch } from '@/src/features/auth/services/cloudAccountSession';
import { StockQuoteCard } from '../StockQuoteCard';

const mockGet = jest.fn();
const mockOpen = jest.fn();
let mockActiveAccount: CloudAccountEpoch | null;

jest.mock('@/services/api', () => ({
  api: { get: (...args: unknown[]) => mockGet(...args) },
}));

jest.mock('@/lib/safeOpenURL', () => ({
  openUntrustedUrlInAppBrowser: (url: string) => mockOpen(url),
}));

jest.mock('@/src/features/auth/services/cloudAccountSession', () => ({
  captureCloudAccountEpoch: () => (mockActiveAccount ? { ...mockActiveAccount } : null),
  isCloudAccountEpochCurrent: (snapshot: CloudAccountEpoch) =>
    snapshot.ownerId === mockActiveAccount?.ownerId && snapshot.epoch === mockActiveAccount.epoch,
}));

const DAY: StockQuoteChart = {
  range: '1D',
  timeZone: 'America/New_York',
  points: [
    [1795617000, 100],
    [1795640400, 103],
  ],
};

const MONTH: StockQuoteChart = {
  range: '1M',
  timeZone: 'America/New_York',
  points: [
    [1793000000, 90],
    [1795640400, 103],
  ],
};

const QUOTE: StockQuoteCardBody = {
  symbol: 'TEST',
  name: 'Example Company',
  exchange: 'Example Exchange',
  currency: 'USD',
  price: 103,
  change: -2,
  changePercent: -1.9,
  asOf: '2026-11-25T21:00:01Z',
  session: 'closed',
  previousClose: 105,
  extended: {
    session: 'post',
    price: 104,
    change: 1,
    changePercent: 0.97,
    asOf: '2026-11-26T00:59:59Z',
  },
  chart: DAY,
  stats: [{ label: 'Market cap', value: '$1B' }],
  source: { name: 'Example Data', url: 'https://example.com/quotes' },
};

describe('StockQuoteCard', () => {
  beforeEach(() => {
    mockGet.mockReset();
    mockOpen.mockReset();
    mockActiveAccount = { ownerId: 'account-a', epoch: 1 };
  });

  it('renders the regular and extended quotes with their source and market stats', async () => {
    mockOpen.mockResolvedValue(true);
    render(<StockQuoteCard body={QUOTE} />);
    expect(screen.getByRole('header', { name: 'Example Company' })).toBeOnTheScreen();
    expect(screen.getByText('$103.00')).toBeOnTheScreen();
    expect(screen.getByText('−2.00 (▼ 1.90%)')).toBeOnTheScreen();
    expect(screen.getByText(/At close: Nov 25, 4:00 PM EST/)).toBeOnTheScreen();
    expect(screen.getByText(/After hours/)).toBeOnTheScreen();
    expect(screen.getByText('Previous close $105.00')).toBeOnTheScreen();
    expect(screen.getByText('Market cap')).toBeOnTheScreen();
    expect(screen.getByText('$1B')).toBeOnTheScreen();
    expect(screen.getByRole('adjustable', { name: 'TEST price chart, 1D' })).toBeOnTheScreen();
    fireEvent.press(screen.getByRole('link', { name: 'Data from Example Data' }));
    await waitFor(() => expect(mockOpen).toHaveBeenCalledWith(QUOTE.source.url));
  });

  it('fetches and caches a selected chart range through the authenticated API', async () => {
    mockGet.mockResolvedValue({ chart: MONTH });
    render(<StockQuoteCard body={QUOTE} canLoadFromCloud />);
    fireEvent.press(screen.getByRole('tab', { name: '1M' }));
    expect(
      await screen.findByRole('adjustable', { name: 'TEST price chart, 1M' }),
    ).toBeOnTheScreen();
    expect(mockGet).toHaveBeenCalledWith(
      `${STOCK_QUOTE_CHART_PATH}?symbol=TEST&range=1M`,
      expect.objectContaining({ signal: expect.anything(), accountEpoch: mockActiveAccount }),
    );
    fireEvent.press(screen.getByRole('tab', { name: '1D' }));
    fireEvent.press(screen.getByRole('tab', { name: '1M' }));
    expect(mockGet).toHaveBeenCalledTimes(1);
  });

  it('rejects nonmatching chart responses and allows a range retry', async () => {
    mockGet.mockResolvedValueOnce({ chart: DAY }).mockResolvedValueOnce({ chart: MONTH });
    render(<StockQuoteCard body={QUOTE} canLoadFromCloud />);
    fireEvent.press(screen.getByRole('tab', { name: '1M' }));
    expect(await screen.findByText('Chart not available for this range.')).toBeOnTheScreen();
    fireEvent.press(screen.getByRole('tab', { name: '1M' }));
    expect(
      await screen.findByRole('adjustable', { name: 'TEST price chart, 1M' }),
    ).toBeOnTheScreen();
    expect(mockGet).toHaveBeenCalledTimes(2);
  });

  it('does not mix sample quotes with live chart queries or source links', () => {
    render(<StockQuoteCard body={{ ...QUOTE, sample: true }} canLoadFromCloud />);
    expect(screen.getByText('Sample data for testing.')).toBeOnTheScreen();
    expect(screen.queryByRole('tab', { name: '1M' })).not.toBeOnTheScreen();
    expect(screen.queryByRole('link', { name: 'Data from Example Data' })).not.toBeOnTheScreen();
    expect(mockGet).not.toHaveBeenCalled();
  });

  it('keeps chart requests local until a Cloud account is active', () => {
    mockActiveAccount = null;
    render(<StockQuoteCard body={QUOTE} canLoadFromCloud />);
    fireEvent.press(screen.getByRole('tab', { name: '1M' }));
    expect(mockGet).not.toHaveBeenCalled();
  });

  it('discards an old account response and fetches the range for the new account', async () => {
    let finish: (value: { chart: StockQuoteChart }) => void = () => {
      throw new Error('stock chart request did not start');
    };
    const firstRequest = new Promise<{ chart: StockQuoteChart }>((resolve) => {
      finish = resolve;
    });
    mockGet.mockReturnValueOnce(firstRequest).mockResolvedValueOnce({ chart: MONTH });
    render(<StockQuoteCard body={QUOTE} canLoadFromCloud />);
    fireEvent.press(screen.getByRole('tab', { name: '1M' }));
    expect(mockGet).toHaveBeenCalledTimes(1);
    mockActiveAccount = { ownerId: 'account-b', epoch: 2 };
    finish({ chart: MONTH });
    expect(await screen.findByText('Chart not available for this range.')).toBeOnTheScreen();
    expect(
      screen.queryByRole('adjustable', { name: 'TEST price chart, 1M' }),
    ).not.toBeOnTheScreen();
    fireEvent.press(screen.getByRole('tab', { name: '1M' }));
    expect(
      await screen.findByRole('adjustable', { name: 'TEST price chart, 1M' }),
    ).toBeOnTheScreen();
    expect(mockGet).toHaveBeenLastCalledWith(
      `${STOCK_QUOTE_CHART_PATH}?symbol=TEST&range=1M`,
      expect.objectContaining({ accountEpoch: mockActiveAccount }),
    );
  });
});
