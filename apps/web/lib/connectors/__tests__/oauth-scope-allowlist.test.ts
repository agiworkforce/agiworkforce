import { describe, expect, it } from 'vitest';

import {
  CONNECTOR_OAUTH_SCOPE_CEILINGS,
  SCOPE_REVIEW_PENDING,
  canonicalConnectorScope,
} from '../oauth-scope-allowlist';
import { grantCoversScopes, grantRequiresReconsent, scopeEscalation } from '../scopes-escalation';

const GMAIL_CEILING = CONNECTOR_OAUTH_SCOPE_CEILINGS['gmail'] as readonly string[];
const GMAIL_READ = GMAIL_CEILING.find((scope) => scope.endsWith('gmail.readonly')) as string;
const GMAIL_COMPOSE = GMAIL_CEILING.find((scope) => scope.endsWith('gmail.compose')) as string;
const GMAIL_SEND = 'https://www.googleapis.com/auth/gmail.send';

describe('scopeEscalation', () => {
  it('reports nothing when the grant already covers the request', () => {
    const result = scopeEscalation('gmail', [GMAIL_READ, GMAIL_COMPOSE], [GMAIL_READ]);
    expect(result).toEqual({ escalated: false, added: [], refused: [] });
  });

  it('names the scope a connector newly asks for', () => {
    const result = scopeEscalation('gmail', [GMAIL_READ], [GMAIL_READ, GMAIL_COMPOSE]);
    expect(result.escalated).toBe(true);
    expect(result.added).toEqual([GMAIL_COMPOSE]);
  });

  it('refuses gmail.send, which no flow requests now that compose covers sending', () => {
    expect(
      scopeEscalation(
        'gmail',
        [GMAIL_READ, GMAIL_COMPOSE],
        [GMAIL_READ, GMAIL_COMPOSE, GMAIL_SEND],
      ),
    ).toEqual({ escalated: false, added: [], refused: [GMAIL_SEND] });
  });

  it('does not read a spelling change as an escalation', () => {
    const short = canonicalConnectorScope(GMAIL_COMPOSE);
    expect(short).not.toBe(GMAIL_COMPOSE);
    expect(scopeEscalation('gmail', [GMAIL_COMPOSE], [GMAIL_COMPOSE]).escalated).toBe(false);
    expect(scopeEscalation('gmail', [short], [GMAIL_COMPOSE]).escalated).toBe(false);
  });

  it('refuses a scope above the ceiling instead of counting it as an escalation', () => {
    const result = scopeEscalation(
      'gmail',
      [GMAIL_READ],
      [GMAIL_READ, 'https://www.googleapis.com/auth/gmail.modify'],
    );
    expect(result.escalated).toBe(false);
    expect(result.refused).toEqual(['https://www.googleapis.com/auth/gmail.modify']);
  });

  it('does not count a duplicate spelling of the same added scope twice', () => {
    const result = scopeEscalation('gmail', [GMAIL_READ], [GMAIL_COMPOSE, GMAIL_COMPOSE]);
    expect(result.added).toEqual([GMAIL_COMPOSE]);
  });
});

describe('grantRequiresReconsent', () => {
  it('requires re-consent when the connector widened what it declares', () => {
    expect(
      grantRequiresReconsent({
        connectorId: 'gmail',
        grantedScopes: [GMAIL_READ],
        declaredScopes: [GMAIL_READ, GMAIL_COMPOSE],
      }),
    ).toBe(true);
  });

  it('requires re-consent for an existing Gmail grant without compose access', () => {
    expect(
      grantRequiresReconsent({
        connectorId: 'gmail',
        grantedScopes: [GMAIL_READ],
        declaredScopes: [GMAIL_READ, GMAIL_COMPOSE],
      }),
    ).toBe(true);
    expect(grantCoversScopes([GMAIL_READ], [GMAIL_COMPOSE])).toBe(false);
  });

  it('requires re-consent before reading existing Drive file contents', () => {
    const grantedScopes = [
      'https://www.googleapis.com/auth/drive.file',
      'https://www.googleapis.com/auth/drive.metadata.readonly',
    ];
    const existingFileRead = 'https://www.googleapis.com/auth/drive.readonly';
    expect(
      scopeEscalation('google-drive', grantedScopes, [...grantedScopes, existingFileRead]),
    ).toEqual({ escalated: true, added: [existingFileRead], refused: [] });
    expect(grantCoversScopes(grantedScopes, [existingFileRead])).toBe(false);
  });

  it('requires re-consent before listing calendars with an events-only grant', () => {
    const events = 'https://www.googleapis.com/auth/calendar.events';
    const calendarListRead = 'https://www.googleapis.com/auth/calendar.calendarlist.readonly';
    expect(scopeEscalation('google-calendar', [events], [events, calendarListRead])).toEqual({
      escalated: true,
      added: [calendarListRead],
      refused: [],
    });
    expect(
      grantRequiresReconsent({
        connectorId: 'google-calendar',
        grantedScopes: [events],
        declaredScopes: [events, calendarListRead],
      }),
    ).toBe(true);
    expect(grantCoversScopes([events], [calendarListRead])).toBe(false);
  });

  it('requires explicit consent to add People directory and profile access', () => {
    const contactsRead = 'https://www.googleapis.com/auth/contacts.readonly';
    const directoryRead = 'https://www.googleapis.com/auth/directory.readonly';
    const profileRead = 'https://www.googleapis.com/auth/userinfo.profile';
    const declaredScopes = [contactsRead, directoryRead, profileRead];
    expect(scopeEscalation('google-contacts', [contactsRead], declaredScopes)).toEqual({
      escalated: true,
      added: [directoryRead, profileRead],
      refused: [],
    });
    expect(
      grantRequiresReconsent({
        connectorId: 'google-contacts',
        grantedScopes: [contactsRead],
        declaredScopes,
      }),
    ).toBe(true);
    expect(grantCoversScopes([contactsRead], [directoryRead, profileRead])).toBe(false);
  });

  it('leaves an unchanged connector alone', () => {
    expect(
      grantRequiresReconsent({
        connectorId: 'gmail',
        grantedScopes: GMAIL_CEILING,
        declaredScopes: [GMAIL_READ, GMAIL_COMPOSE],
      }),
    ).toBe(false);
  });

  it('does not read the short email scope as a widening of a grant Google recorded by its long name', () => {
    const granted = [
      'openid',
      'https://www.googleapis.com/auth/userinfo.email',
      'https://www.googleapis.com/auth/drive.readonly',
    ];
    const requested = ['openid', 'email', 'https://www.googleapis.com/auth/drive.readonly'];
    expect(scopeEscalation('google-drive', granted, requested)).toEqual({
      escalated: false,
      added: [],
      refused: [],
    });
    expect(grantCoversScopes(granted, ['email'])).toBe(true);
  });

  it('refuses the name and picture for Drive and never counts them as added', () => {
    const driveRead = 'https://www.googleapis.com/auth/drive.readonly';
    expect(scopeEscalation('google-drive', [driveRead], [driveRead, 'profile'])).toEqual({
      escalated: false,
      added: [],
      refused: ['profile'],
    });
  });

  it('stays quiet for a connector whose ceiling is still under review', () => {
    const pending = Object.entries(CONNECTOR_OAUTH_SCOPE_CEILINGS).find(
      ([, ceiling]) => ceiling === SCOPE_REVIEW_PENDING,
    );
    if (!pending) return;
    expect(
      grantRequiresReconsent({
        connectorId: pending[0],
        grantedScopes: [],
        declaredScopes: ['anything'],
      }),
    ).toBe(false);
  });
});

describe('grantCoversScopes', () => {
  it('answers in canonical form', () => {
    expect(grantCoversScopes([canonicalConnectorScope(GMAIL_COMPOSE)], [GMAIL_COMPOSE])).toBe(true);
    expect(grantCoversScopes([GMAIL_READ], [GMAIL_COMPOSE])).toBe(false);
  });
});
