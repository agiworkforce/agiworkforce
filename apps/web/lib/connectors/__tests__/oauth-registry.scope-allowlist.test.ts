import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

import { logger } from '@/lib/logger';

import { CONNECTOR_CAPABILITIES } from '../catalog';
import {
  __resetConnectorOAuthRegistryCacheForTests,
  buildAuthorizationUrl,
  getConnectorOAuthProvider,
} from '../oauth-registry';
import {
  CONNECTOR_OAUTH_SCOPE_CEILINGS,
  FORBIDDEN_CONNECTOR_OAUTH_SCOPES,
  SCOPE_REVIEW_PENDING,
  filterConnectorScopes,
  isConnectorScopeCeilingEnforced,
} from '../oauth-scope-allowlist';

const REDIRECT_URI = 'https://app.example.com/api/connectors/oauth/callback';

const GOOGLE_IDENTITY = ['openid', 'https://www.googleapis.com/auth/userinfo.email'];

function withGoogleIdentity(scopes: readonly string[]): string[] {
  return [...scopes, ...GOOGLE_IDENTITY.filter((scope) => !scopes.includes(scope))];
}

function requestedScopeParam(connectorId: string): string[] | undefined {
  const provider = getConnectorOAuthProvider(connectorId)!;
  return new URL(
    buildAuthorizationUrl({
      provider,
      redirectUri: REDIRECT_URI,
      state: 'a'.repeat(64),
      codeChallenge: 'challenge-value',
      resource: 'https://mcp.example.com/mcp',
    }),
  ).searchParams
    .get('scope')
    ?.split(' ');
}

const ENV_KEYS = [
  'CONNECTOR_OAUTH_PROVIDERS_JSON',
  'CONNECTOR_OAUTH_REDIRECT_BASE_URL',
  'NEXT_PUBLIC_APP_URL',
  'CONNECTOR_OAUTH_LINEAR_CLIENT_ID',
  'CONNECTOR_OAUTH_LINEAR_CLIENT_SECRET',
  'CONNECTOR_OAUTH_GMAIL_CLIENT_ID',
  'CONNECTOR_OAUTH_GMAIL_CLIENT_SECRET',
  'CONNECTOR_OAUTH_GOOGLE_DRIVE_CLIENT_ID',
  'CONNECTOR_OAUTH_GOOGLE_DRIVE_CLIENT_SECRET',
  'CONNECTOR_OAUTH_GOOGLE_CALENDAR_CLIENT_ID',
  'CONNECTOR_OAUTH_GOOGLE_CALENDAR_CLIENT_SECRET',
  'CONNECTOR_OAUTH_GOOGLE_CONTACTS_CLIENT_ID',
  'CONNECTOR_OAUTH_GOOGLE_CONTACTS_CLIENT_SECRET',
  'CONNECTOR_OAUTH_NOTION_CLIENT_ID',
  'CONNECTOR_OAUTH_NOTION_CLIENT_SECRET',
  'CONNECTOR_OAUTH_AIRTABLE_CLIENT_ID',
  'CONNECTOR_OAUTH_AIRTABLE_CLIENT_SECRET',
];

function envPrefix(connectorId: string): string {
  return `CONNECTOR_OAUTH_${connectorId.toUpperCase().replace(/-/g, '_')}`;
}

function configure(connectorId: string, scopes: readonly string[]): void {
  process.env['CONNECTOR_OAUTH_PROVIDERS_JSON'] = JSON.stringify({
    providers: [
      {
        connectorId,
        authorizationUrl: 'https://auth.example.com/authorize',
        tokenUrl: 'https://auth.example.com/token',
        mcpUrl: 'https://mcp.example.com/sse',
        scopes,
      },
    ],
  });
  process.env[`${envPrefix(connectorId)}_CLIENT_ID`] = 'client-id-value';
  process.env[`${envPrefix(connectorId)}_CLIENT_SECRET`] = 'client-secret-value';
  __resetConnectorOAuthRegistryCacheForTests();
}

beforeEach(() => {
  for (const key of ENV_KEYS) delete process.env[key];
  process.env['CONNECTOR_OAUTH_REDIRECT_BASE_URL'] = 'https://app.example.com';
  __resetConnectorOAuthRegistryCacheForTests();
});

afterEach(() => {
  for (const key of ENV_KEYS) delete process.env[key];
  __resetConnectorOAuthRegistryCacheForTests();
});

describe('connector OAuth scope ceiling, operator descriptors cannot exceed it', () => {
  it('drops a scope above the ceiling and keeps the ones on it', () => {
    configure('linear', ['read', 'write', 'admin']);
    expect(getConnectorOAuthProvider('linear')?.scopes).toEqual(['read', 'write']);
  });

  it('logs the connector and the exact scopes it dropped', () => {
    configure('linear', ['read', 'admin', 'app:mentionable']);
    getConnectorOAuthProvider('linear');
    expect(logger.warn).toHaveBeenCalledWith(
      { connectorId: 'linear', dropped: ['admin', 'app:mentionable'] },
      expect.stringContaining('above the documented ceiling'),
    );
  });

  it('passes an entirely on-ceiling scope set through unchanged and logs nothing', () => {
    const requested = [
      ...GOOGLE_IDENTITY,
      'https://www.googleapis.com/auth/gmail.readonly',
      'https://www.googleapis.com/auth/gmail.compose',
    ];
    configure('gmail', requested);
    expect(getConnectorOAuthProvider('gmail')?.scopes).toEqual(requested);
    expect(logger.warn).not.toHaveBeenCalled();
  });

  it('keeps an empty scope list empty without warning', () => {
    configure('gmail', []);
    expect(getConnectorOAuthProvider('gmail')?.scopes).toEqual([]);
    expect(logger.warn).not.toHaveBeenCalled();
  });

  it('refuses the broad Gmail scopes the desktop client still requests, and gmail.send', () => {
    configure('gmail', [
      'https://mail.google.com/',
      'https://www.googleapis.com/auth/gmail.modify',
      'https://www.googleapis.com/auth/gmail.send',
      'https://www.googleapis.com/auth/gmail.compose',
    ]);
    expect(getConnectorOAuthProvider('gmail')?.scopes).toEqual(
      withGoogleIdentity(['https://www.googleapis.com/auth/gmail.compose']),
    );
  });

  it('admits read-only whole-Drive search alongside drive.file', () => {
    configure('google-drive', [
      'https://www.googleapis.com/auth/drive.readonly',
      'https://www.googleapis.com/auth/drive.file',
    ]);
    expect(getConnectorOAuthProvider('google-drive')?.scopes).toEqual(
      withGoogleIdentity([
        'https://www.googleapis.com/auth/drive.readonly',
        'https://www.googleapis.com/auth/drive.file',
      ]),
    );
  });

  it('drops the name and picture scopes a Drive descriptor lists, and keeps them for Contacts', () => {
    const everySignInScope = [
      'openid',
      'profile',
      'email',
      'https://www.googleapis.com/auth/userinfo.email',
      'https://www.googleapis.com/auth/userinfo.profile',
    ];
    const driveRead = 'https://www.googleapis.com/auth/drive.readonly';
    configure('google-drive', [...everySignInScope, driveRead]);
    expect(getConnectorOAuthProvider('google-drive')?.scopes).toEqual([
      'openid',
      'email',
      'https://www.googleapis.com/auth/userinfo.email',
      driveRead,
    ]);
    expect(logger.warn).toHaveBeenCalledWith(
      {
        connectorId: 'google-drive',
        dropped: ['profile', 'https://www.googleapis.com/auth/userinfo.profile'],
      },
      expect.stringContaining('above the documented ceiling'),
    );

    const contactsRead = 'https://www.googleapis.com/auth/contacts.readonly';
    configure('google-contacts', [...everySignInScope, contactsRead]);
    expect(getConnectorOAuthProvider('google-contacts')?.scopes).toEqual([
      ...everySignInScope,
      contactsRead,
    ]);
  });

  it('requests Gmail draft access while excluding mailbox modification and full access', () => {
    const permitted = [
      'https://www.googleapis.com/auth/gmail.readonly',
      'https://www.googleapis.com/auth/gmail.compose',
    ];
    configure('gmail', [
      ...permitted,
      'https://www.googleapis.com/auth/gmail.send',
      'https://www.googleapis.com/auth/gmail.modify',
      'https://mail.google.com/',
    ]);
    expect(getConnectorOAuthProvider('gmail')?.scopes).toEqual(withGoogleIdentity(permitted));
    expect(requestedScopeParam('gmail')).toEqual(withGoogleIdentity(permitted));
  });

  it('refuses unrestricted Drive access while permitting existing-file reads and per-file writes', () => {
    configure('google-drive', [
      'https://www.googleapis.com/auth/drive',
      'https://www.googleapis.com/auth/drive.file',
      'https://www.googleapis.com/auth/drive.readonly',
    ]);
    expect(getConnectorOAuthProvider('google-drive')?.scopes).toEqual(
      withGoogleIdentity([
        'https://www.googleapis.com/auth/drive.file',
        'https://www.googleapis.com/auth/drive.readonly',
      ]),
    );
  });

  it.each([
    {
      connectorId: 'gmail',
      scopes: [
        'https://www.googleapis.com/auth/gmail.readonly',
        'https://www.googleapis.com/auth/gmail.compose',
      ],
    },
    {
      connectorId: 'google-drive',
      scopes: [
        'https://www.googleapis.com/auth/drive.readonly',
        'https://www.googleapis.com/auth/drive.file',
      ],
    },
    {
      connectorId: 'google-calendar',
      scopes: [
        'https://www.googleapis.com/auth/calendar.calendarlist.readonly',
        'https://www.googleapis.com/auth/calendar.events',
      ],
    },
    {
      connectorId: 'google-contacts',
      scopes: [
        'https://www.googleapis.com/auth/contacts.readonly',
        'https://www.googleapis.com/auth/userinfo.profile',
      ],
    },
  ])(
    'keeps the product scopes for $connectorId in order and appends the identity scopes',
    ({ connectorId, scopes }) => {
      configure(connectorId, scopes);
      expect(getConnectorOAuthProvider(connectorId)?.scopes).toEqual(withGoogleIdentity(scopes));
      expect(requestedScopeParam(connectorId)).toEqual(withGoogleIdentity(scopes));
      expect(logger.warn).not.toHaveBeenCalled();
    },
  );

  it('refuses the read-write People scope for the read-only contacts connector', () => {
    const permitted = [
      'https://www.googleapis.com/auth/contacts.readonly',
      'https://www.googleapis.com/auth/userinfo.profile',
    ];
    configure('google-contacts', [...permitted, 'https://www.googleapis.com/auth/contacts']);
    expect(isConnectorScopeCeilingEnforced('google-contacts')).toBe(true);
    expect(getConnectorOAuthProvider('google-contacts')?.scopes).toEqual(
      withGoogleIdentity(permitted),
    );
    expect(logger.warn).toHaveBeenCalledWith(
      {
        connectorId: 'google-contacts',
        dropped: ['https://www.googleapis.com/auth/contacts'],
      },
      expect.stringContaining('above the documented ceiling'),
    );
  });

  it('drops what Google is not asked for, even when the live setting still lists it', () => {
    const dropped = (connectorId: string, wanted: string[], tooMuch: string) => {
      configure(
        connectorId,
        [...wanted, tooMuch].map((name) => `https://www.googleapis.com/auth/${name}`),
      );
      expect(requestedScopeParam(connectorId)).toEqual(
        withGoogleIdentity(wanted.map((name) => `https://www.googleapis.com/auth/${name}`)),
      );
    };
    dropped(
      'google-calendar',
      ['calendar.calendarlist.readonly', 'calendar.events'],
      'calendar.readonly',
    );
    dropped('google-contacts', ['contacts.readonly', 'userinfo.profile'], 'directory.readonly');
    dropped('google-drive', ['drive.readonly', 'drive.file'], 'drive.metadata.readonly');
  });

  it('requests no scope at all for a provider whose OAuth has no scope parameter', () => {
    configure('notion', ['read_content', 'update_content']);
    const provider = getConnectorOAuthProvider('notion');
    expect(provider?.scopes).toEqual([]);
    expect(
      new URL(
        buildAuthorizationUrl({
          provider: provider!,
          redirectUri: REDIRECT_URI,
          state: 'a'.repeat(64),
          codeChallenge: 'challenge-value',
          resource: 'https://mcp.example.com/mcp',
        }),
      ).searchParams.has('scope'),
    ).toBe(false);
  });

  it('sends only the surviving scopes on the authorization URL', () => {
    configure('linear', ['read', 'admin', 'write']);
    const provider = getConnectorOAuthProvider('linear')!;
    const url = new URL(
      buildAuthorizationUrl({
        provider,
        redirectUri: REDIRECT_URI,
        state: 'a'.repeat(64),
        codeChallenge: 'challenge-value',
        resource: 'https://mcp.example.com/mcp',
      }),
    );
    expect(url.searchParams.get('scope')).toBe('read write');
  });

  it('leaves a connector with no reviewed ceiling untouched rather than failing closed', () => {
    configure('airtable', ['schema.bases:read']);
    expect(getConnectorOAuthProvider('airtable')?.scopes).toEqual(['schema.bases:read']);
  });
});

describe('connector OAuth identity scopes, so the connected account can be named', () => {
  const GMAIL_DATA = [
    'https://www.googleapis.com/auth/gmail.readonly',
    'https://www.googleapis.com/auth/gmail.compose',
  ];

  it('asks Google for the identity scopes when the Gmail descriptor lists only its data scopes', () => {
    configure('gmail', GMAIL_DATA);
    const requested = requestedScopeParam('gmail');
    expect(requested).toEqual([...GMAIL_DATA, ...GOOGLE_IDENTITY]);
    const ceiling = CONNECTOR_OAUTH_SCOPE_CEILINGS['gmail'];
    expect(Array.isArray(ceiling)).toBe(true);
    expect(requested?.filter((scope) => !(ceiling as readonly string[]).includes(scope))).toEqual(
      [],
    );
    expect(requested?.filter((scope) => scope.includes('/auth/gmail.'))).toEqual(GMAIL_DATA);
    expect(logger.warn).not.toHaveBeenCalled();
  });

  it.each([
    {
      connectorId: 'google-drive',
      scopes: [
        ...GOOGLE_IDENTITY,
        'https://www.googleapis.com/auth/drive.file',
        'https://www.googleapis.com/auth/drive.readonly',
      ],
    },
    {
      connectorId: 'google-calendar',
      scopes: [
        ...GOOGLE_IDENTITY,
        'https://www.googleapis.com/auth/calendar.calendarlist.readonly',
        'https://www.googleapis.com/auth/calendar.events',
      ],
    },
    {
      connectorId: 'google-contacts',
      scopes: [...GOOGLE_IDENTITY, 'https://www.googleapis.com/auth/contacts.readonly'],
    },
  ])(
    'leaves the $connectorId request that already names the account exactly as described',
    ({ connectorId, scopes }) => {
      configure(connectorId, scopes);
      expect(requestedScopeParam(connectorId)).toEqual(scopes);
    },
  );

  it('adds nothing to a connector outside the Google identity rule', () => {
    configure('linear', ['read', 'write']);
    expect(requestedScopeParam('linear')).toEqual(['read', 'write']);
  });
});

describe('connector OAuth scope ceiling, the table itself', () => {
  it('covers every oauth2 connector in the catalog', () => {
    const missing = Object.values(CONNECTOR_CAPABILITIES)
      .filter((record) => record.authScheme === 'oauth2')
      .map((record) => record.id)
      .filter((id) => CONNECTOR_OAUTH_SCOPE_CEILINGS[id] === undefined);
    expect(missing).toEqual([]);
  });

  it('marks an unresearched provider as pending instead of leaving it enforced-empty', () => {
    expect(CONNECTOR_OAUTH_SCOPE_CEILINGS['calendly']).toBe(SCOPE_REVIEW_PENDING);
    expect(isConnectorScopeCeilingEnforced('calendly')).toBe(false);
    expect(isConnectorScopeCeilingEnforced('gmail')).toBe(true);
    expect(filterConnectorScopes('calendly', ['anything']).scopes).toEqual(['anything']);
  });

  it('never admits an administrative or unrestricted scope for an enforced connector', () => {
    for (const [connectorId, ceiling] of Object.entries(CONNECTOR_OAUTH_SCOPE_CEILINGS)) {
      if (ceiling === SCOPE_REVIEW_PENDING) continue;
      const overlap = ceiling.filter((scope) => FORBIDDEN_CONNECTOR_OAUTH_SCOPES.includes(scope));
      expect(overlap, `${connectorId} admits an over-broad scope`).toEqual([]);
    }
  });
});
