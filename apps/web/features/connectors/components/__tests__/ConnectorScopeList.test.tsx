import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { describeGrantedConnectorScopes } from '@agiworkforce/cloud-contracts';

import { ConnectorScopeList } from '../ConnectorScopeList';

const GMAIL_REQUESTED = describeGrantedConnectorScopes([
  'https://www.googleapis.com/auth/gmail.readonly',
  'https://www.googleapis.com/auth/gmail.compose',
]);

describe('ConnectorScopeList', () => {
  it('lists only what the authorize request carries, each with a plain sentence and a badge', () => {
    render(<ConnectorScopeList connectorId="gmail" requested={GMAIL_REQUESTED} />);

    expect(screen.getByText('Permissions requested')).toBeVisible();
    expect(screen.getByText('Reads your Gmail messages and attachments.')).toBeVisible();
    expect(
      screen.getByText('Creates and edits drafts in your Gmail account and can send them.'),
    ).toBeVisible();
    expect(screen.queryByText('Sends email from your Gmail account.')).toBeNull();
    expect(screen.queryByText(/email address/i)).toBeNull();
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
    expect(screen.getAllByText('Read').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Write').length).toBeGreaterThan(0);
  });

  it('lists nothing from the declared permissions when the server has not said what it requests', () => {
    render(<ConnectorScopeList connectorId="gmail" />);

    expect(screen.queryByText('Permissions requested')).toBeNull();
    expect(screen.queryByText('Sends email from your Gmail account.')).toBeNull();
    expect(screen.queryByRole('listitem')).toBeNull();
    expect(screen.getByText(/own consent screen/)).toBeVisible();
  });

  it('says a provider whose request carries no scopes does not use them', () => {
    render(<ConnectorScopeList connectorId="notion" requested={[]} />);

    expect(screen.getByText(/This provider sets permissions on its own side\./)).toBeVisible();
    expect(screen.queryByText('Permissions requested')).toBeNull();
  });

  it('explains an unreviewed provider in plain language and points to its consent screen', () => {
    render(<ConnectorScopeList connectorId="calendly" />);

    expect(screen.getByText(/can also change it/)).toBeVisible();
    expect(screen.getByText(/own consent screen/)).toBeVisible();
  });

  it('explains what a connector with no scope ceiling can do', () => {
    render(<ConnectorScopeList connectorId="github" />);

    expect(screen.getByLabelText('What this connector can do')).toBeVisible();
  });
});
