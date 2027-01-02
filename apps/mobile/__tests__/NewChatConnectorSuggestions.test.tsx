import { act, render } from '@testing-library/react-native';
import { connectorReleased } from '@agiworkforce/types';

const mockFetchDirectory = jest.fn();
const mockBrowseListings = jest.fn();

jest.mock('lucide-react-native', () => new Proxy({}, { get: () => () => null }));
jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, options?: { name?: string }) =>
      options?.name ? `${key}:${options.name}` : key,
  }),
}));
jest.mock('@/lib/mmkv', () => ({
  whenMmkvReady: jest.fn((callback: () => void) => callback()),
  rehydrateWhenMmkvReady: jest.fn(),
  mmkvStorage: { getItem: jest.fn(() => null), setItem: jest.fn(), removeItem: jest.fn() },
  storage: { getString: jest.fn(), set: jest.fn(), delete: jest.fn() },
}));
jest.mock('@/services/connectors', () => ({
  fetchConnectorDirectory: (...args: unknown[]) => mockFetchDirectory(...args),
  browseConnectorListings: (...args: unknown[]) => mockBrowseListings(...args),
}));

import { NewChatConnectorSuggestions } from '../src/features/chat/components/NewChatConnectorSuggestions';

const RELEASED = ['cloudflare', 'linear', 'monday', 'datadog'];
const UNRELEASED = ['box', 'figma', 'jira'];

function listing(id: string, featured = false) {
  return { id, name: id.toUpperCase(), featured };
}

describe('new chat connector suggestions', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('uses connectors that are released in this build', () => {
    expect(RELEASED.every((id) => connectorReleased(id))).toBe(true);
    expect(UNRELEASED.some((id) => connectorReleased(id))).toBe(false);
  });

  it('suggests only released connectors the server says are available', async () => {
    mockFetchDirectory.mockResolvedValue({
      connectors: [{ connectorId: 'monday' }],
      available: ['box', 'figma', 'cloudflare', 'linear', 'monday'],
    });
    mockBrowseListings.mockResolvedValue({
      entries: [
        listing('box', true),
        listing('figma', true),
        listing('monday', true),
        listing('linear'),
        listing('cloudflare'),
        listing('datadog'),
      ],
    });

    const screen = render(<NewChatConnectorSuggestions />);

    expect(await screen.findByText('LINEAR')).toBeTruthy();
    expect(screen.getByText('CLOUDFLARE')).toBeTruthy();
    expect(screen.queryByText('SLACK')).toBeNull();
    expect(screen.queryByText('OUTLOOK')).toBeNull();
    expect(screen.queryByText('MONDAY')).toBeNull();
    expect(screen.queryByText('DATADOG')).toBeNull();
  });

  it('offers an expired connection again instead of treating it as connected', async () => {
    mockFetchDirectory.mockResolvedValue({
      connectors: [
        { connectorId: 'monday', health: 'needs-reauthorization' },
        { connectorId: 'linear', needsReauthorization: true },
        { connectorId: 'cloudflare' },
      ],
      available: ['cloudflare', 'linear', 'monday'],
    });
    mockBrowseListings.mockResolvedValue({
      entries: [listing('monday', true), listing('linear'), listing('cloudflare')],
    });

    const screen = render(<NewChatConnectorSuggestions />);

    expect(await screen.findByText('MONDAY')).toBeTruthy();
    expect(screen.getByText('LINEAR')).toBeTruthy();
    expect(screen.queryByText('CLOUDFLARE')).toBeNull();
  });

  it('suggests nothing when the server lists no available connector', async () => {
    mockFetchDirectory.mockResolvedValue({ connectors: [], available: [] });
    mockBrowseListings.mockResolvedValue({
      entries: [listing('cloudflare', true), listing('box', true)],
    });

    const screen = render(<NewChatConnectorSuggestions />);
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    expect(mockBrowseListings).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId('new-chat-connector-suggestions')).toBeNull();
    expect(screen.queryByText('CLOUDFLARE')).toBeNull();
    expect(screen.queryByText('SLACK')).toBeNull();
  });
});
