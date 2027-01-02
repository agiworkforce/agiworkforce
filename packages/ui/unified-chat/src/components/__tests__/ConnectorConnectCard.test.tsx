import { afterEach, describe, it, expect, vi } from 'vitest';
import { cleanup, render, screen, fireEvent, within } from '@testing-library/react';
import { describeConnectorScope } from '@agiworkforce/cloud-contracts';

afterEach(cleanup);

import { ConnectorConnectCard, ConnectorConnectProvider } from '../ConnectorConnectCard';
import type { ConnectorConnectRequest } from '../../lib/connector-connect-required';

function request(overrides: Partial<ConnectorConnectRequest> = {}): ConnectorConnectRequest {
  return {
    connectorId: 'linear',
    connectorName: 'Linear',
    toolName: 'search_issues',
    qualifiedToolName: 'mcp__linear__search_issues',
    reason: 'not_connected',
    connectUrl: '/api/connectors/oauth/start?connectorId=linear',
    scopes: ['read', 'write:issues'],
    ...overrides,
  };
}

describe('ConnectorConnectCard · connectable provider', () => {
  it('names the connector and what it asks for, and no tool name', () => {
    const { container } = render(<ConnectorConnectCard request={request()} />);

    expect(screen.getByRole('group', { name: 'Connect Linear' })).toBeTruthy();
    expect(
      screen.getByText('This needs your Linear account, which isn’t connected yet.'),
    ).toBeTruthy();
    expect(container.textContent).not.toContain('search_issues');
    expect(
      screen.getByText('Reads issues, projects, and comments in your workspace.'),
    ).toBeTruthy();
    expect(screen.getByText('write:issues')).toBeTruthy();
  });

  it('without a surface handler, links to the verified start path and returns to this page', () => {
    window.history.pushState({}, '', '/chat/abc?x=1');
    render(<ConnectorConnectCard request={request()} />);

    const href = screen.getByTestId('connector-connect-link').getAttribute('href') ?? '';
    expect(href).toBe(
      '/api/connectors/oauth/start?connectorId=linear&returnPath=%2Fchat%2Fabc%3Fx%3D1',
    );
  });

  it('with a surface handler, Connect calls it with the request instead of navigating', () => {
    const connect = vi.fn();
    render(
      <ConnectorConnectProvider value={{ connect }}>
        <ConnectorConnectCard request={request()} />
      </ConnectorConnectProvider>,
    );

    expect(screen.queryByTestId('connector-connect-link')).toBeNull();
    fireEvent.click(screen.getByTestId('connector-connect-button'));
    expect(connect).toHaveBeenCalledWith(request());
    expect(
      screen.getByText(
        'This reply continues once Linear is connected, unless it already made a change.',
      ),
    ).toBeTruthy();
  });

  it('with a surface handler, offers no button for a connector this deployment cannot connect', () => {
    const connect = vi.fn();
    render(
      <ConnectorConnectProvider value={{ connect }}>
        <ConnectorConnectCard request={request({ connectUrl: null, scopes: [] })} />
      </ConnectorConnectProvider>,
    );
    expect(screen.queryByTestId('connector-connect-button')).toBeNull();
    expect(screen.queryByText(/continues once/)).toBeNull();
  });

  it('labels a re-authorization as Reconnect', () => {
    render(<ConnectorConnectCard request={request({ reason: 'authorization_expired' })} />);
    expect(screen.getByRole('group', { name: 'Reconnect Linear' })).toBeTruthy();
    expect(screen.getByTestId('connector-connect-link').textContent).toContain('Reconnect Linear');
  });

  it('without a surface handler, says to run the turn again after connecting, and Retry re-runs it', () => {
    const onRetryTurn = vi.fn();
    render(<ConnectorConnectCard request={request()} onRetryTurn={onRetryTurn} />);

    expect(screen.getByText('After connecting, run this turn again.')).toBeTruthy();
    expect(screen.queryByText(/does not resume/i)).toBeNull();

    fireEvent.click(screen.getByTestId('connector-connect-retry'));
    expect(onRetryTurn).toHaveBeenCalledTimes(1);
  });

  it('hides Retry when the surface has no regenerate wiring rather than rendering a dead button', () => {
    render(<ConnectorConnectCard request={request()} />);
    expect(screen.queryByTestId('connector-connect-retry')).toBeNull();
  });

  it('collapses a long scope list instead of flooding the card', () => {
    const scopes = Array.from({ length: 12 }, (_, i) => `scope-${i}`);
    render(<ConnectorConnectCard request={request({ scopes })} />);

    expect(screen.getByText('scope-7')).toBeTruthy();
    expect(screen.queryByText('scope-8')).toBeNull();
    expect(screen.getByText('+4 more')).toBeTruthy();
  });
});

describe('ConnectorConnectCard · a permission the person refused', () => {
  const CALENDAR = 'https://www.googleapis.com/auth/calendar.events';
  const refused = request({
    connectorId: 'google-calendar',
    connectorName: 'Google Calendar',
    toolName: 'agi_reconnect',
    qualifiedToolName: 'mcp__google-calendar__agi_reconnect',
    reason: 'insufficient_scope',
    connectUrl: '/api/connectors/oauth/start?connectorId=google-calendar',
    scopes: [
      CALENDAR,
      'https://www.googleapis.com/auth/calendar.calendarlist.readonly',
      'openid',
      'email',
      'https://www.googleapis.com/auth/userinfo.email',
      'https://vendor.example/undescribed',
    ],
  });

  it('says what is missing and lists it in the words of the connect dialog', () => {
    const { container } = render(<ConnectorConnectCard request={refused} onRetryTurn={vi.fn()} />);

    expect(screen.getByText('Google Calendar needs more permission')).toBeTruthy();
    expect(
      screen.getByText('Google Calendar is connected, but without a permission this needs.'),
    ).toBeTruthy();
    const listed = within(screen.getByRole('list', { name: 'Requested permissions' }))
      .getAllByRole('listitem')
      .map((item) => item.textContent);
    expect(listed).toEqual([
      describeConnectorScope(CALENDAR)?.sentence,
      'Reads the list of Google calendars you subscribe to.',
      'Confirms your identity when you sign in.',
      'Reads your email address.',
      'https://vendor.example/undescribed',
    ]);
    for (const internal of ['agi_reconnect', 'mcp__', 'googleapis.com', 'Requested by']) {
      expect(container.textContent).not.toContain(internal);
    }
    expect(screen.getByTestId('connector-connect-link').textContent).toBe(
      'Reconnect Google Calendar',
    );
    expect(screen.getByTestId('connector-connect-retry').textContent).toBe('Retry this turn');
  });
});

describe('ConnectorConnectCard · a sign-in whose scopes are not known in advance', () => {
  it('names the provider consent screen instead of an empty list', () => {
    render(<ConnectorConnectCard request={request({ scopes: [] })} />);

    expect(screen.queryByLabelText('Requested permissions')).toBeNull();
    expect(screen.getByTestId('connector-connect-note').textContent).toBe(
      'Its exact permissions are named on the provider’s own consent screen.',
    );
    expect(screen.getByTestId('connector-connect-link')).toBeTruthy();
  });

  it('says nothing about permissions when the connector cannot be connected', () => {
    render(<ConnectorConnectCard request={request({ connectUrl: null, scopes: [] })} />);

    expect(screen.queryByTestId('connector-connect-note')).toBeNull();
    expect(screen.queryByText(/lists no scopes/)).toBeNull();
  });
});

describe('ConnectorConnectCard · unconfigured provider (the honest default today)', () => {
  const unavailable = request({ connectUrl: null, scopes: [] });

  it('offers no Connect button and says the deployment cannot connect it', () => {
    render(<ConnectorConnectCard request={unavailable} />);

    expect(screen.queryByTestId('connector-connect-link')).toBeNull();
    expect(screen.getByText(/can’t be connected here/)).toBeTruthy();
    expect(screen.getByText('Sign-in to Linear is not set up here.')).toBeTruthy();
  });

  it('offers no Retry either, re-running cannot fix missing configuration', () => {
    render(<ConnectorConnectCard request={unavailable} onRetryTurn={vi.fn()} />);
    expect(screen.queryByTestId('connector-connect-retry')).toBeNull();
  });
});

describe('ConnectorConnectCard · untrusted display data', () => {
  it('renders connector names and scopes as text, never as markup', () => {
    const { container } = render(
      <ConnectorConnectCard
        request={request({
          connectorName: '<img src=x onerror="alert(1)">Evil',
          scopes: ['<script>alert(1)</script>', '<b>bold</b>'],
        })}
      />,
    );

    expect(container.querySelector('img')).toBeNull();
    expect(container.querySelector('script')).toBeNull();
    expect(container.querySelector('b')).toBeNull();
    expect(screen.getByText('<script>alert(1)</script>')).toBeTruthy();
    expect(screen.getByText('<b>bold</b>')).toBeTruthy();
    expect(container.textContent).toContain('<img src=x onerror="alert(1)">Evil');
  });
});
