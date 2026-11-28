import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

interface ConnectorState {
  connectedIds: Set<string>;
  availableIds: Set<string>;
  mutatingIds: Set<string>;
  loading: boolean;
  error: string | null;
  connect: (id: string, authType: string) => Promise<void>;
}

const mocks = vi.hoisted(() => ({
  connectors: {
    connectedIds: new Set<string>(),
    availableIds: new Set<string>(),
    mutatingIds: new Set<string>(),
    loading: false,
    error: null,
    connect: async () => undefined,
  } as ConnectorState,
}));

type UseConnectorsModule = typeof import('@/features/connectors/hooks/use-connectors');

vi.mock('@/features/connectors/hooks/use-connectors', async (importOriginal) => ({
  ...(await importOriginal<UseConnectorsModule>()),
  useConnectors: () => mocks.connectors,
}));

import { ConnectorSuggestionCard } from '../ConnectorSuggestionCard';

function setConnectors(overrides: Partial<ConnectorState> = {}) {
  mocks.connectors = {
    connectedIds: new Set<string>(),
    availableIds: new Set(['gmail', 'google-calendar']),
    mutatingIds: new Set<string>(),
    loading: false,
    error: null,
    connect: vi.fn(async () => undefined),
    ...overrides,
  };
}

describe('ConnectorSuggestionCard', () => {
  beforeEach(() => setConnectors());

  it('offers each suggested app that is available and not connected', () => {
    render(<ConnectorSuggestionCard connectorIds={['google-calendar', 'gmail']} />);
    expect(screen.getByTestId('connector-suggestion-card')).toBeTruthy();
    expect(screen.getAllByRole('button', { name: 'Connect' })).toHaveLength(2);
  });

  it('starts the connection for the app the user picks', () => {
    render(<ConnectorSuggestionCard connectorIds={['google-calendar']} />);
    fireEvent.click(screen.getByRole('button', { name: 'Connect' }));
    expect(mocks.connectors.connect).toHaveBeenCalledWith('google-calendar', 'oauth');
  });

  it('leaves out apps already connected', () => {
    setConnectors({ connectedIds: new Set(['gmail']) });
    render(<ConnectorSuggestionCard connectorIds={['google-calendar', 'gmail']} />);
    expect(screen.getAllByRole('button', { name: 'Connect' })).toHaveLength(1);
  });

  it('renders nothing when no suggested app can be connected here', () => {
    setConnectors({ availableIds: new Set() });
    const { container } = render(<ConnectorSuggestionCard connectorIds={['gmail']} />);
    expect(container.innerHTML).toBe('');
  });
});
