import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type UseConnectorsModule = typeof import('@/features/connectors/hooks/use-connectors');
import { cleanup, fireEvent, render, screen } from '@testing-library/react';

const connectors = vi.hoisted(() => ({
  connectedIds: new Set<string>(),
  mutatingIds: new Set<string>(),
  connect: vi.fn(),
}));
vi.mock('@/features/connectors/hooks/use-connectors', async (importOriginal) => ({
  ...(await importOriginal<UseConnectorsModule>()),
  useConnectors: () => connectors,
}));
const upgrade = vi.hoisted(() => ({ openUpgrade: vi.fn() }));
vi.mock('@shared/lib/app-commands', () => upgrade);

import { ConnectorOfferBlock } from '../ConnectorOfferBlock';

const OFFER = [
  { id: 'notion', state: 'connect' },
  { id: 'gmail', state: 'coming_soon' },
];

beforeEach(() => {
  connectors.connectedIds = new Set();
  connectors.mutatingIds = new Set();
  connectors.connect.mockReset();
  upgrade.openUpgrade.mockReset();
  window.localStorage.clear();
});
afterEach(cleanup);

describe('ConnectorOfferBlock', () => {
  it('draws the server’s offer and connects through the consent path with this reply as the intent', () => {
    render(<ConnectorOfferBlock messageId="reply-1" conversationId="conv-1" offer={OFFER} />);

    expect(screen.getAllByTestId('connector-offer-row').map((row) => row.dataset['state'])).toEqual(
      ['connect', 'coming_soon'],
    );
    fireEvent.click(screen.getByTestId('connector-offer-connect'));
    expect(connectors.connect).toHaveBeenCalledWith('notion', 'oauth', {
      intent: { conversationId: 'conv-1', messageId: 'reply-1' },
    });
  });

  it('sends a plan without connectors to the existing upgrade flow', () => {
    render(
      <ConnectorOfferBlock
        messageId="reply-1"
        conversationId="conv-1"
        offer={[{ id: 'notion', state: 'upgrade' }]}
      />,
    );
    fireEvent.click(screen.getByTestId('connector-offer-upgrade'));
    expect(upgrade.openUpgrade).toHaveBeenCalledTimes(1);
    expect(connectors.connect).not.toHaveBeenCalled();
  });

  it.each(['local', 'byok'])('shows no connect in a %s chat', (privacyMode) => {
    const { container } = render(
      <ConnectorOfferBlock
        messageId="reply-1"
        conversationId="conv-1"
        offer={OFFER}
        privacyMode={privacyMode}
      />,
    );
    expect(container.firstChild).toBeNull();
  });

  it('drops an app connected since the reply, and shows nothing when none is left', () => {
    connectors.connectedIds = new Set(['notion']);
    const { container } = render(
      <ConnectorOfferBlock
        messageId="reply-1"
        conversationId="conv-1"
        offer={[{ id: 'notion', state: 'connect' }]}
      />,
    );
    expect(container.firstChild).toBeNull();
  });

  it('ignores a malformed offer', () => {
    const { container } = render(
      <ConnectorOfferBlock
        messageId="reply-1"
        conversationId="conv-1"
        offer={[{ id: 'notion', state: 'send' }]}
      />,
    );
    expect(container.firstChild).toBeNull();
  });

  it('Not now hides the card for this reply, and it stays hidden after a reload', () => {
    const first = render(
      <ConnectorOfferBlock messageId="reply-1" conversationId="conv-1" offer={OFFER} />,
    );
    fireEvent.click(screen.getByTestId('connector-offer-dismiss'));
    expect(first.container.firstChild).toBeNull();
    first.unmount();

    const again = render(
      <ConnectorOfferBlock messageId="reply-1" conversationId="conv-1" offer={OFFER} />,
    );
    expect(again.container.firstChild).toBeNull();
  });
});
