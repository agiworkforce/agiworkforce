import { describe, expect, it } from 'vitest';
import {
  CONNECTOR_HEALTH_STATES,
  GOOGLE_CONNECTOR_DATA_NOTE,
  connectorDisconnectDataNote,
  ConnectorConnectionSchema,
  ListConnectorsResponseSchema,
  ConnectRequestSchema,
  ConnectSuccessResponseSchema,
  ConnectConflictResponseSchema,
  DisconnectResponseSchema,
  CustomConnectorSchema,
  ListCustomConnectorsResponseSchema,
  CreateCustomConnectorRequestSchema,
  CreateCustomConnectorResponseSchema,
  DeleteCustomConnectorResponseSchema,
  webDomainAllowed,
  normalizeWebDomain,
  ConversationToolGrantSchema,
  RevokeConversationToolGrantResponseSchema,
  conversationToolGrantPath,
  conversationToolGrantRevokeConfirmation,
  conversationToolGrantsPath,
} from '../connectors';

describe('normalizeWebDomain', () => {
  it.each([
    [' *.WWW.Example.COM:443/path ', 'example.com'],
    ['.example.com/path', 'example.com'],
    ['https://www.example.com/a\nb', 'example.com'],
    ['example.com/path\nmore', null],
    ['example.com/path\rmore', null],
    ['example.com/path\u2028more', null],
    ['example.com/path\u2029more', null],
    ['example.com/path\n/more', null],
    ['example.com/path\n', 'example.com'],
    ['example.com/path with spaces', 'example.com'],
    ['localhost', null],
    ['Nature.com.', 'nature.com'],
    ['https://nature.com./x', 'nature.com'],
    ['www.nature.com.:443', 'nature.com'],
    ['nature.com..', null],
  ])('normalizes %j without changing its policy meaning', (raw, expected) => {
    expect(normalizeWebDomain(raw)).toBe(expected);
  });

  it('bounds normalization of a long malformed path', () => {
    const raw = `example.com${'/'.repeat(60_000)}\nx`;
    const started = performance.now();
    const domain = normalizeWebDomain(raw);
    const elapsed = performance.now() - started;
    expect(domain).toBeNull();
    expect(elapsed).toBeLessThan(500);
  });
});

describe('ConnectorConnectionSchema / ListConnectorsResponseSchema', () => {
  it('accepts a user-sourced row (route.ts:151-158)', () => {
    const row = {
      id: 'conn_1',
      connectorId: 'slack',
      authType: 'oauth',
      connectedAt: '2026-07-01T00:00:00.000Z',
      updatedAt: '2026-07-01T00:00:00.000Z',
      source: 'user',
    };
    expect(ConnectorConnectionSchema.safeParse(row).success).toBe(true);
  });

  it('accepts the synthetic github-app row with empty connectedAt/updatedAt (route.ts:164-174)', () => {
    const row = {
      id: 'github-app-123',
      connectorId: 'github',
      authType: 'github_app',
      connectedAt: '',
      updatedAt: '',
      source: 'github-app',
    };
    expect(ConnectorConnectionSchema.safeParse(row).success).toBe(true);
  });

  it('accepts a custom-sourced row: id is the row uuid, connectorId is custom-<shortId> (route.ts:180-194)', () => {
    const row = {
      id: 'a1b2c3d4-e5f6-7890-abcd-ef1234567890', // list/DELETE key
      connectorId: 'custom-a1b2c3d4e5', // matches the chat tool loop's serverId
      authType: 'custom_mcp',
      connectedAt: '2026-07-11T00:00:00.000Z',
      updatedAt: '2026-07-11T00:00:00.000Z',
      source: 'custom',
      name: 'Internal MCP',
    };
    expect(ConnectorConnectionSchema.safeParse(row).success).toBe(true);
  });

  it('accepts a row without a name (built-in and github-app rows never have one)', () => {
    const row = {
      id: 'conn_1',
      connectorId: 'slack',
      authType: 'oauth',
      connectedAt: '',
      updatedAt: '',
      source: 'user',
    };
    expect(ConnectorConnectionSchema.safeParse(row).success).toBe(true);
  });

  it('accepts the full GET /api/connectors response shape (route.ts:193)', () => {
    const response = {
      connectors: [
        {
          id: 'conn_1',
          connectorId: 'notion',
          authType: 'oauth',
          connectedAt: '2026-07-01T00:00:00.000Z',
          updatedAt: '2026-07-01T00:00:00.000Z',
          source: 'user',
        },
      ],
      available: ['local-filesystem', 'terminal', 'github'],
    };
    expect(ListConnectorsResponseSchema.safeParse(response).success).toBe(true);
  });

  it('accepts the oauth-sourced row the route emits, with scopes and reauthorization', () => {
    const row = {
      id: 'oauth-notion',
      connectorId: 'notion',
      authType: 'oauth',
      connectedAt: '2026-09-01T00:00:00.000Z',
      updatedAt: '2026-09-01T00:00:00.000Z',
      source: 'oauth',
      scopes: ['read', 'write'],
      needsReauthorization: true,
      health: 'needs-reauthorization',
    };
    expect(ConnectorConnectionSchema.safeParse(row).success).toBe(true);
  });

  it('accepts a directory-linked custom row with its tool and directory ids', () => {
    const row = {
      id: 'a1b2c3d4-e5f6-7890-abcd-ef1234567890',
      connectorId: 'linear',
      toolConnectorId: 'custom-a1b2c3d4e5',
      directoryId: 'linear',
      authType: 'custom_mcp',
      connectedAt: '2026-09-01T00:00:00.000Z',
      updatedAt: '2026-09-01T00:00:00.000Z',
      source: 'custom',
      name: 'Linear',
      health: 'connected',
    };
    expect(ConnectorConnectionSchema.safeParse(row).success).toBe(true);
  });

  it('accepts the setup and pending siblings the route returns beside the list', () => {
    const response = {
      connectors: [],
      available: ['github'],
      setup: {
        slack: { kind: 'oauth', missingEnv: ['SLACK_CLIENT_ID'], message: 'Slack is not set up.' },
      },
      pending: ['notion'],
    };
    expect(ListConnectorsResponseSchema.safeParse(response).success).toBe(true);
  });

  /*
   * A connector whose recent calls failed used to sink the whole list: the enum
   * omitted `not-responding` and the VS Code client showed nothing at all.
   */
  it('accepts the whole list when a connector is not responding', () => {
    const response = {
      connectors: [
        {
          id: 'conn_1',
          connectorId: 'slack',
          authType: 'oauth',
          connectedAt: '2026-09-01T00:00:00.000Z',
          updatedAt: '2026-09-01T00:00:00.000Z',
          source: 'oauth',
          health: 'not-responding',
        },
        {
          id: 'a1b2c3d4-e5f6-7890-abcd-ef1234567890',
          connectorId: 'linear',
          toolConnectorId: 'custom-a1b2c3d4e5',
          directoryId: 'linear',
          authType: 'custom_mcp',
          connectedAt: '2026-09-01T00:00:00.000Z',
          updatedAt: '2026-09-01T00:00:00.000Z',
          source: 'custom',
          name: 'Linear',
          health: 'not-responding',
        },
      ],
      available: ['slack', 'github'],
      setup: {
        notion: {
          kind: 'oauth',
          missingEnv: ['NOTION_CLIENT_ID'],
          message: 'Notion is not set up.',
        },
      },
      pending: ['figma'],
    };
    const parsed = ListConnectorsResponseSchema.safeParse(response);
    expect(parsed.success).toBe(true);
    expect(parsed.success && parsed.data.connectors).toHaveLength(2);
  });

  it('accepts every declared health state, so the enum and the schema cannot drift', () => {
    for (const health of CONNECTOR_HEALTH_STATES) {
      const parsed = ConnectorConnectionSchema.safeParse({
        id: 'conn_1',
        connectorId: 'slack',
        authType: 'oauth',
        connectedAt: '2026-09-01T00:00:00.000Z',
        updatedAt: '2026-09-01T00:00:00.000Z',
        source: 'user',
        health,
      });
      expect(parsed.success, `health "${health}" was rejected`).toBe(true);
    }
  });

  it('names the six states the route can produce', () => {
    expect([...CONNECTOR_HEALTH_STATES]).toEqual([
      'connected',
      'connectable',
      'needs-reauthorization',
      'not-responding',
      'not-configured',
      'unsupported-here',
    ]);
  });

  it('rejects an unknown health value', () => {
    expect(
      ConnectorConnectionSchema.safeParse({
        id: 'conn_1',
        connectorId: 'slack',
        authType: 'oauth',
        connectedAt: '',
        updatedAt: '',
        source: 'user',
        health: 'degraded',
      }).success,
    ).toBe(false);
  });

  it('rejects an unknown source value', () => {
    const row = {
      id: 'conn_1',
      connectorId: 'slack',
      authType: 'oauth',
      connectedAt: '',
      updatedAt: '',
      source: 'admin-provisioned',
    };
    expect(ConnectorConnectionSchema.safeParse(row).success).toBe(false);
  });
});

describe('ConnectRequestSchema / ConnectSuccessResponseSchema / ConnectConflictResponseSchema', () => {
  it('accepts a request with only connectorId (authType optional, route.ts:215-217)', () => {
    expect(ConnectRequestSchema.safeParse({ connectorId: 'notion' }).success).toBe(true);
  });

  it('accepts the 201 success body, now including source (route.ts:295-309)', () => {
    const body = {
      connector: {
        id: 'conn_1',
        connectorId: 'notion',
        authType: 'oauth',
        connectedAt: '2026-07-01T00:00:00.000Z',
        updatedAt: '2026-07-01T00:00:00.000Z',
        source: 'user',
      },
    };
    expect(ConnectSuccessResponseSchema.safeParse(body).success).toBe(true);
  });

  it('rejects the 201 body if source is missing (the asymmetry that was fixed server-side)', () => {
    const body = {
      connector: {
        id: 'conn_1',
        connectorId: 'notion',
        authType: 'oauth',
        connectedAt: '2026-07-01T00:00:00.000Z',
        updatedAt: '2026-07-01T00:00:00.000Z',
      },
    };
    expect(ConnectSuccessResponseSchema.safeParse(body).success).toBe(false);
  });

  it('accepts the github conflict body (installStartPath, no authType, route.ts:235-242)', () => {
    const body = {
      error: 'GitHub connects through the GitHub App install flow, not a directory toggle.',
      connectorId: 'github',
      installStartPath: '/api/github/install/start',
    };
    expect(ConnectConflictResponseSchema.safeParse(body).success).toBe(true);
  });

  it('accepts the generic 501 body (authType, no installStartPath, route.ts:250-258)', () => {
    const body = {
      error: "This provider can't be connected here. Use its own sign-in or credentials.",
      connectorId: 'salesforce',
      authType: 'oauth',
    };
    expect(ConnectConflictResponseSchema.safeParse(body).success).toBe(true);
  });
});

describe('DisconnectResponseSchema', () => {
  it('accepts { success: true } (route.ts:345, 364)', () => {
    expect(DisconnectResponseSchema.safeParse({ success: true }).success).toBe(true);
  });

  it('carries a notice when the vendor did not confirm revocation', () => {
    const body = {
      success: true,
      vendorNotice:
        'Disconnected here, but Sentry did not confirm that it revoked access, so access may ' +
        'remain until you remove it in your Sentry account settings.',
    };
    expect(DisconnectResponseSchema.parse(body)).toEqual(body);
    expect(DeleteCustomConnectorResponseSchema.parse(body)).toEqual(body);
    expect(DisconnectResponseSchema.safeParse({ success: true, vendorNotice: '' }).success).toBe(
      false,
    );
  });
});

describe('custom-connector contract (apps/web/app/api/connectors/custom/route.ts)', () => {
  const customConnector = {
    id: 'a1b2c3d4-e5f6-7890-abcd-ef1234567890',
    shortId: 'a1b2c3d4e5',
    name: 'Internal MCP',
    url: 'https://mcp.internal.example.com/sse',
    transport: 'sse',
    createdAt: '2026-07-01T00:00:00.000Z',
    updatedAt: '2026-07-01T00:00:00.000Z',
  };

  it('CustomConnectorSchema accepts the real row shape and carries no secret fields', () => {
    const parsed = CustomConnectorSchema.safeParse(customConnector);
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(Object.keys(parsed.data).sort()).toEqual(
        ['id', 'shortId', 'name', 'url', 'transport', 'createdAt', 'updatedAt'].sort(),
      );
    }
  });

  it('CustomConnectorSchema rejects a row missing shortId (user-connector-tools.ts always returns it)', () => {
    const { shortId: _omitted, ...rest } = customConnector;
    expect(CustomConnectorSchema.safeParse(rest).success).toBe(false);
  });

  it('CustomConnectorSchema rejects an unknown transport', () => {
    expect(
      CustomConnectorSchema.safeParse({ ...customConnector, transport: 'websocket' }).success,
    ).toBe(false);
  });

  it('ListCustomConnectorsResponseSchema accepts an array of custom connectors (custom/route.ts:130)', () => {
    expect(
      ListCustomConnectorsResponseSchema.safeParse({ connectors: [customConnector] }).success,
    ).toBe(true);
  });

  it('CreateCustomConnectorRequestSchema accepts name/url only (transport and authToken optional, custom/route.ts:165-175)', () => {
    expect(
      CreateCustomConnectorRequestSchema.safeParse({
        name: 'Internal MCP',
        url: 'https://mcp.internal.example.com/sse',
      }).success,
    ).toBe(true);
  });

  it('CreateCustomConnectorRequestSchema accepts an explicit transport and an authToken', () => {
    expect(
      CreateCustomConnectorRequestSchema.safeParse({
        name: 'Internal MCP',
        url: 'https://mcp.internal.example.com',
        transport: 'streamable-http',
        authToken: 'secret-token',
      }).success,
    ).toBe(true);
  });

  it('CreateCustomConnectorRequestSchema rejects a name over 200 chars (custom/route.ts:159)', () => {
    expect(
      CreateCustomConnectorRequestSchema.safeParse({
        name: 'x'.repeat(201),
        url: 'https://mcp.internal.example.com',
      }).success,
    ).toBe(false);
  });

  it('CreateCustomConnectorResponseSchema requires toolCount as a sibling of connector (custom/route.ts:256-269)', () => {
    expect(
      CreateCustomConnectorResponseSchema.safeParse({
        connector: customConnector,
        toolCount: 5,
      }).success,
    ).toBe(true);
    expect(
      CreateCustomConnectorResponseSchema.safeParse({ connector: customConnector }).success,
    ).toBe(false);
  });

  it('rejects a POST response whose connector is missing shortId (custom/route.ts:257-269 always returns it)', () => {
    const { shortId: _omitted, ...connectorWithoutShortId } = customConnector;
    expect(
      CreateCustomConnectorResponseSchema.safeParse({
        connector: connectorWithoutShortId,
        toolCount: 5,
      }).success,
    ).toBe(false);
  });

  it('accepts the real POST response shape (shortId included, custom/route.ts:257-272)', () => {
    expect(
      CreateCustomConnectorResponseSchema.safeParse({
        connector: customConnector,
        toolCount: 5,
      }).success,
    ).toBe(true);
  });

  it('DeleteCustomConnectorResponseSchema matches the built-in disconnect shape', () => {
    expect(DeleteCustomConnectorResponseSchema.safeParse({ success: true }).success).toBe(true);
  });
});

describe('webDomainAllowed', () => {
  const blocked = { allow: [], deny: ['blocked.com'] };

  it('holds a trailing-dot host to the same rule', () => {
    expect(webDomainAllowed(blocked, 'https://blocked.com./page')).toBe(false);
    expect(webDomainAllowed(blocked, 'https://www.blocked.com./page')).toBe(false);
    expect(webDomainAllowed(blocked, 'https://docs.blocked.com/')).toBe(false);
    expect(webDomainAllowed(blocked, 'https://notblocked.com/')).toBe(true);
  });

  it('refuses everything off an allow list, and a block beats an allow', () => {
    const rules = { allow: ['example.com'], deny: ['private.example.com'] };
    expect(webDomainAllowed(rules, 'https://example.com/')).toBe(true);
    expect(webDomainAllowed(rules, 'https://private.example.com/')).toBe(false);
    expect(webDomainAllowed(rules, 'https://other.org/')).toBe(false);
    expect(webDomainAllowed(rules, 'not a url')).toBe(false);
    expect(webDomainAllowed(blocked, 'not a url')).toBe(true);
    expect(webDomainAllowed(null, 'https://anything.org/')).toBe(true);
  });
});

describe('conversation tool grants', () => {
  const grant = {
    id: '33333333-3333-4333-8333-333333333333',
    connectorId: 'github',
    toolName: 'create_issue',
    riskTier: 'medium',
    destructive: false,
    grantedAt: '2026-11-15T08:00:00.000Z',
  };

  it('addresses the grants under the conversation', () => {
    expect(conversationToolGrantsPath('chat 1')).toBe(
      '/api/chat/conversations/chat%201/tool-grants',
    );
    expect(conversationToolGrantPath('chat-1', 'a/b')).toBe(
      '/api/chat/conversations/chat-1/tool-grants/a%2Fb',
    );
  });

  it('accepts a grant and refuses an unknown risk tier or a missing time', () => {
    expect(ConversationToolGrantSchema.safeParse(grant).success).toBe(true);
    expect(ConversationToolGrantSchema.safeParse({ ...grant, riskTier: 'unknown' }).success).toBe(
      false,
    );
    expect(ConversationToolGrantSchema.safeParse({ ...grant, grantedAt: 'today' }).success).toBe(
      false,
    );
  });

  it('confirms only a removal of exactly one grant', () => {
    expect(
      RevokeConversationToolGrantResponseSchema.safeParse({ success: true, removed: 1 }).success,
    ).toBe(true);
    expect(
      RevokeConversationToolGrantResponseSchema.safeParse({ success: true, removed: 0 }).success,
    ).toBe(false);
  });

  it('names what changes before a grant is withdrawn', () => {
    expect(conversationToolGrantRevokeConfirmation('Create issue')).toEqual({
      title: 'Stop allowing Create issue?',
      message: 'Create issue will ask for your approval again the next time this chat uses it.',
      confirmLabel: 'Stop allowing',
    });
  });
});

describe('connectorDisconnectDataNote', () => {
  it('says what goes, what stays, and the general rule where the address is not known', () => {
    const google = 'https://drivemcp.googleapis.com/mcp';
    expect(connectorDisconnectDataNote('Gmail', { id: 'gmail' })).toContain(
      'cannot be brought back',
    );
    expect(connectorDisconnectDataNote('Mine', { id: 'custom-1', url: google })).toContain(
      'What Mine sent to your chats is removed too',
    );
    expect(connectorDisconnectDataNote('Mine', { id: 'custom-1' })).toBe(
      GOOGLE_CONNECTOR_DATA_NOTE,
    );
    for (const kept of [{ id: 'custom-1', url: null }, { id: 'notion' }]) {
      expect(connectorDisconnectDataNote('Mine', kept)).toBe('Chats keep what it already fetched.');
    }
  });
});
