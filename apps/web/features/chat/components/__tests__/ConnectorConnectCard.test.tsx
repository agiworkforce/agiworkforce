import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ConnectorConnectRequest } from '@agiworkforce/unified-chat';

const connectors = vi.hoisted(() => ({
  requestedPermissions: null as Record<
    string,
    { scope: string; sentence: string; access: 'read' | 'write' }[]
  > | null,
}));

type UseConnectorsModule = typeof import('@/features/connectors/hooks/use-connectors');

vi.mock('@/features/connectors/hooks/use-connectors', async (importOriginal) => ({
  ...(await importOriginal<UseConnectorsModule>()),
  useRequestedConnectorPermissions: () => connectors.requestedPermissions,
}));

import { ConnectorConnectCard } from '../ConnectorConnectCard';

afterEach(() => {
  cleanup();
  connectors.requestedPermissions = null;
});

const READONLY = 'https://www.googleapis.com/auth/gmail.readonly';
const COMPOSE = 'https://www.googleapis.com/auth/gmail.compose';
const CHALLENGE_SCOPES = [
  READONLY,
  COMPOSE,
  'https://mail.google.com/',
  'https://www.googleapis.com/auth/gmail.modify',
  'https://www.googleapis.com/auth/gmail.send',
];

const STEP_UP: ConnectorConnectRequest = {
  connectorId: 'gmail',
  connectorName: 'Gmail',
  toolName: 'send_message',
  qualifiedToolName: 'gmail__send_message',
  reason: 'insufficient_scope',
  connectUrl: '/api/connectors/oauth/start?connectorId=gmail',
  scopes: CHALLENGE_SCOPES,
};

function requestedList(): string[] {
  const list = screen.queryByRole('list', { name: 'Requested permissions' });
  return list
    ? within(list)
        .getAllByRole('listitem')
        .map((item) => item.textContent ?? '')
    : [];
}

describe('the web "needs more permission" card', () => {
  it('lists only the scopes the Reconnect request carries, never the challenge extras', () => {
    connectors.requestedPermissions = {
      gmail: [
        { scope: READONLY, sentence: 'Reads your Gmail messages and attachments.', access: 'read' },
        { scope: COMPOSE, sentence: 'Creates and edits drafts.', access: 'write' },
      ],
    };
    render(<ConnectorConnectCard request={STEP_UP} />);

    expect(screen.getByText('Gmail needs more permission')).toBeTruthy();
    expect(requestedList()).toEqual([
      'Reads your Gmail messages and attachments.',
      'Creates and edits drafts in your Gmail account and can send them.',
    ]);
    expect(screen.queryByText('https://mail.google.com/')).toBeNull();
    expect(screen.getByTestId('connector-connect-link').getAttribute('href')).toContain(
      'connectorId=gmail',
    );
  });

  it('shows none of the challenge scopes when the server has not said what it requests', () => {
    render(<ConnectorConnectCard request={STEP_UP} />);

    expect(requestedList()).toEqual([]);
    for (const scope of CHALLENGE_SCOPES) expect(screen.queryByText(scope)).toBeNull();
  });
});
