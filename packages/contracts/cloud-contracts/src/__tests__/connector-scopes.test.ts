import { describe, expect, it } from 'vitest';
import {
  CONNECTOR_OAUTH_SCOPE_CEILINGS,
  GOOGLE_SIGN_IN_CONNECTOR_IDS,
  SCOPE_REVIEW_PENDING,
  connectorSignsInWithGoogle,
  describeConnectorScope,
  describeGrantedConnectorScopes,
  canonicalConnectorScope,
  getConnectorAccountIdentityScopes,
  getConnectorScopeDescriptions,
  getConnectorToolScopeRequirement,
  summarizeConnectorScopes,
} from '../index';

describe('connector scope tables from the package root', () => {
  it('describes every scope an enforced ceiling admits', () => {
    for (const [connectorId, ceiling] of Object.entries(CONNECTOR_OAUTH_SCOPE_CEILINGS)) {
      if (ceiling === SCOPE_REVIEW_PENDING) continue;
      for (const scope of ceiling) {
        expect(describeConnectorScope(scope), `${connectorId}: ${scope}`).not.toBeNull();
      }
    }
  });

  it('gives the sentences for a known ceiling, and says when a ceiling is pending or absent', () => {
    const gmail = getConnectorScopeDescriptions('gmail');
    expect(gmail.status).toBe('known');
    if (gmail.status === 'known') {
      expect(gmail.entries.map((entry) => entry.sentence)).toContain(
        'Creates and edits drafts in your Gmail account and can send them.',
      );
    }
    expect(getConnectorScopeDescriptions('airtable')).toEqual({ status: 'pending' });
    expect(getConnectorScopeDescriptions('not-a-connector')).toEqual({ status: 'none' });
    expect(summarizeConnectorScopes('gmail')?.writeCount).toBeGreaterThan(0);
  });

  it('lists a permission once when the ceiling accepts it under two spellings', () => {
    for (const connectorId of ['gmail', 'outlook', 'teams']) {
      const descriptions = getConnectorScopeDescriptions(connectorId);
      expect(descriptions.status).toBe('known');
      if (descriptions.status !== 'known') continue;
      const sentences = descriptions.entries.map((entry) => entry.sentence);
      expect(new Set(sentences).size, connectorId).toBe(sentences.length);
    }
    expect(summarizeConnectorScopes('outlook')).toMatchObject({ readCount: 7, writeCount: 2 });
  });

  it('describes a granted Google scope in its fully qualified form', () => {
    expect(
      describeGrantedConnectorScopes(['https://www.googleapis.com/auth/gmail.readonly']),
    ).toEqual([
      {
        scope: 'https://www.googleapis.com/auth/gmail.readonly',
        sentence: 'Reads your Gmail messages and attachments.',
        access: 'read',
      },
    ]);
  });

  it('lists a permission granted under two spellings once', () => {
    const described = describeGrantedConnectorScopes([
      'openid',
      'email',
      'profile',
      'https://www.googleapis.com/auth/userinfo.email',
      'https://www.googleapis.com/auth/userinfo.profile',
      'https://www.googleapis.com/auth/calendar.readonly',
    ]);

    expect(described.map((entry) => entry.scope)).toEqual([
      'openid',
      'email',
      'profile',
      'https://www.googleapis.com/auth/calendar.readonly',
    ]);
    expect(new Set(described.map((entry) => entry.sentence)).size).toBe(described.length);
  });

  it('labels an undescribed scope read only when its own name marks it read-only', () => {
    const access = (scope: string) => describeGrantedConnectorScopes([scope])[0]?.access;
    // Airtable, Cloudflare and Datadog scopes the 2026-12-20 proving session showed as Write.
    for (const scope of ['data.records:read', 'schema.bases:read', 'user:read', 'metrics_read']) {
      expect(access(scope), scope).toBe('read');
    }
    for (const scope of ['data.records:write', 'read:write', 'admin_read', 'repo', 'readable']) {
      expect(access(scope), scope).toBe('write');
    }
  });

  it('asks Atlassian for the platform account scope its site lookup needs', () => {
    for (const connectorId of ['jira', 'confluence']) {
      const ceiling = CONNECTOR_OAUTH_SCOPE_CEILINGS[connectorId];
      expect(ceiling, connectorId).toContain('read:account');
    }
    expect(describeConnectorScope('read:account')?.access).toBe('read');
  });
});

describe('account identity scopes', () => {
  it('asks every Google connector only for what names the account: sign-in and the email', () => {
    for (const connectorId of GOOGLE_SIGN_IN_CONNECTOR_IDS) {
      expect(getConnectorAccountIdentityScopes(connectorId), connectorId).toEqual([
        'openid',
        'https://www.googleapis.com/auth/userinfo.email',
      ]);
    }
  });

  it('leaves the profile scope to the descriptor of the connector whose tool reads it', () => {
    const profile = 'https://www.googleapis.com/auth/userinfo.profile';
    expect(CONNECTOR_OAUTH_SCOPE_CEILINGS['google-contacts']).toContain(profile);
    expect(getConnectorToolScopeRequirement('google-contacts', 'get_user_profile')).not.toBeNull();
    for (const connectorId of GOOGLE_SIGN_IN_CONNECTOR_IDS) {
      expect(getConnectorAccountIdentityScopes(connectorId), connectorId).not.toContain(profile);
      expect(getConnectorAccountIdentityScopes(connectorId), connectorId).not.toContain('profile');
    }
  });

  it('lets no Google connector but Contacts ask for the name and picture', () => {
    const profile = ['profile', 'https://www.googleapis.com/auth/userinfo.profile'];
    for (const connectorId of GOOGLE_SIGN_IN_CONNECTOR_IDS) {
      const ceiling = CONNECTOR_OAUTH_SCOPE_CEILINGS[connectorId] as readonly string[];
      const admitted = profile.filter((scope) => ceiling.includes(scope));
      expect(admitted, connectorId).toEqual(connectorId === 'google-contacts' ? profile : []);
      expect(ceiling, connectorId).toEqual(
        expect.arrayContaining([
          'openid',
          'email',
          'https://www.googleapis.com/auth/userinfo.email',
        ]),
      );
    }
  });

  it('reads both spellings Google uses for the email and profile scopes as one permission', () => {
    expect(canonicalConnectorScope('https://www.googleapis.com/auth/userinfo.email')).toBe('email');
    expect(canonicalConnectorScope('https://www.googleapis.com/auth/userinfo.profile')).toBe(
      'profile',
    );
    expect(canonicalConnectorScope('email')).toBe('email');
    expect(canonicalConnectorScope('https://www.googleapis.com/auth/gmail.readonly')).toBe(
      'gmail.readonly',
    );
    expect(describeConnectorScope('https://www.googleapis.com/auth/userinfo.email')?.sentence).toBe(
      describeConnectorScope('email')?.sentence,
    );
  });

  it('stays inside every ceiling and grants no data scope', () => {
    for (const [connectorId, ceiling] of Object.entries(CONNECTOR_OAUTH_SCOPE_CEILINGS)) {
      const identity = getConnectorAccountIdentityScopes(connectorId);
      if (identity.length === 0) continue;
      expect(Array.isArray(ceiling), connectorId).toBe(true);
      for (const scope of identity) {
        expect(ceiling as readonly string[], `${connectorId}: ${scope}`).toContain(scope);
        expect(describeConnectorScope(scope)?.access, `${connectorId}: ${scope}`).toBe('read');
      }
    }
  });

  it('adds nothing for a connector outside the Google identity rule', () => {
    for (const connectorId of ['outlook', 'salesforce', 'linear', 'not-a-connector']) {
      expect(getConnectorAccountIdentityScopes(connectorId), connectorId).toEqual([]);
    }
  });
});

describe('connectors that sign in with Google', () => {
  it('names every connector whose ceiling admits a Google API scope, and no other', () => {
    expect(GOOGLE_SIGN_IN_CONNECTOR_IDS).toEqual(
      expect.arrayContaining(['gmail', 'google-calendar', 'google-drive', 'google-contacts']),
    );
    for (const connectorId of GOOGLE_SIGN_IN_CONNECTOR_IDS) {
      expect(connectorSignsInWithGoogle(connectorId), connectorId).toBe(true);
    }
    for (const connectorId of ['outlook', 'onedrive', 'linear', 'airtable', 'not-a-connector']) {
      expect(connectorSignsInWithGoogle(connectorId), connectorId).toBe(false);
      expect(GOOGLE_SIGN_IN_CONNECTOR_IDS, connectorId).not.toContain(connectorId);
    }
  });
});
