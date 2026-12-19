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

const RELEASED = ['notion', 'linear', 'jira', 'sentry'];
const UNRELEASED = ['gmail', 'google-calendar'];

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
      connectors: [{ connectorId: 'jira' }],
      available: ['gmail', 'google-calendar', 'notion', 'linear', 'jira'],
    });
    mockBrowseListings.mockResolvedValue({
      entries: [
        listing('gmail', true),
        listing('google-calendar', true),
        listing('jira', true),
        listing('linear'),
        listing('notion'),
        listing('sentry'),
      ],
    });

    const screen = render(<NewChatConnectorSuggestions />);

    expect(await screen.findByText('LINEAR')).toBeTruthy();
    expect(screen.getByText('NOTION')).toBeTruthy();
    expect(screen.queryByText('GMAIL')).toBeNull();
    expect(screen.queryByText('GOOGLE-CALENDAR')).toBeNull();
    expect(screen.queryByText('JIRA')).toBeNull();
    expect(screen.queryByText('SENTRY')).toBeNull();
  });

  it('offers an expired connection again instead of treating it as connected', async () => {
    mockFetchDirectory.mockResolvedValue({
      connectors: [
        { connectorId: 'jira', health: 'needs-reauthorization' },
        { connectorId: 'linear', needsReauthorization: true },
        { connectorId: 'notion' },
      ],
      available: ['notion', 'linear', 'jira'],
    });
    mockBrowseListings.mockResolvedValue({
      entries: [listing('jira', true), listing('linear'), listing('notion')],
    });

    const screen = render(<NewChatConnectorSuggestions />);

    expect(await screen.findByText('JIRA')).toBeTruthy();
    expect(screen.getByText('LINEAR')).toBeTruthy();
    expect(screen.queryByText('NOTION')).toBeNull();
  });

  it('suggests nothing when the server lists no available connector', async () => {
    mockFetchDirectory.mockResolvedValue({ connectors: [], available: [] });
    mockBrowseListings.mockResolvedValue({
      entries: [listing('notion', true), listing('gmail', true)],
    });

    const screen = render(<NewChatConnectorSuggestions />);
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    expect(mockBrowseListings).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId('new-chat-connector-suggestions')).toBeNull();
    expect(screen.queryByText('NOTION')).toBeNull();
    expect(screen.queryByText('GMAIL')).toBeNull();
  });
});
