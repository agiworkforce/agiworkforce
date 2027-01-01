import { describe, expect, it } from 'vitest';

import {
  grantCoversConnectorTool,
  partitionToolsByGrantedScopes,
  reconnectableScopesForGrant,
  scopesToRequestForConnectorTool,
  withheldToolAvailability,
  withheldToolsDescription,
} from '../tool-scope-requirements';

const G = (name: string) => `https://www.googleapis.com/auth/${name}`;
const GMAIL_GRANT = [G('gmail.readonly'), G('gmail.compose')];
const CALENDAR_REQUEST = [G('calendar.calendarlist.readonly'), G('calendar.events')];

/** The 30 tools Google's Gmail MCP server listed without a token on 2026-12-19. */
const GMAIL_SERVER_TOOLS = [
  'create_draft',
  'update_draft',
  'send_message',
  'reply',
  'forward',
  'list_drafts',
  'get_draft',
  'get_thread',
  'get_message',
  'search_threads',
  'label_thread',
  'unlabel_thread',
  'apply_sensitive_thread_label',
  'trash_thread',
  'untrash_thread',
  'mark_thread_spam',
  'unmark_thread_spam',
  'list_labels',
  'label_message',
  'update_message_labels',
  'unlabel_message',
  'apply_sensitive_message_label',
  'trash_message',
  'untrash_message',
  'mark_message_spam',
  'unmark_message_spam',
  'create_label',
  'create_filter',
  'update_label',
  'list_filters',
];

describe('connector tools a grant can run', () => {
  // WEB-GMAIL-TOOLS-BEYOND-GRANTED-SCOPES-01
  it('withholds the Gmail forward, label, trash, spam and filter tools from a readonly and compose grant', () => {
    const { offered, withheld } = partitionToolsByGrantedScopes(
      'gmail',
      GMAIL_SERVER_TOOLS.map((toolName) => ({ toolName })),
      GMAIL_GRANT,
      GMAIL_GRANT,
    );

    expect(offered.map((tool) => tool.toolName).sort()).toEqual(
      [
        'create_draft',
        'get_draft',
        'get_message',
        'get_thread',
        'list_drafts',
        'list_filters',
        'list_labels',
        'reply',
        'search_threads',
        'send_message',
        'update_draft',
      ].sort(),
    );
    expect(withheld).toHaveLength(19);
    expect(withheld.every((tool) => tool.scopesToRequest === null)).toBe(true);
  });

  it('offers a reconnect for a scope the ceiling admits but an older grant lacks', () => {
    const readOnly = [G('gmail.readonly')];
    expect(grantCoversConnectorTool('gmail', 'create_draft', readOnly)).toBe(false);
    expect(scopesToRequestForConnectorTool('gmail', 'create_draft', readOnly, GMAIL_GRANT)).toEqual(
      [G('gmail.compose')],
    );
    expect(reconnectableScopesForGrant('gmail', readOnly, GMAIL_GRANT)).toEqual([
      G('gmail.compose'),
    ]);
    expect(reconnectableScopesForGrant('gmail', GMAIL_GRANT, GMAIL_GRANT)).toEqual([]);
  });

  it('applies the same rule to Calendar, Drive and Contacts', () => {
    const calendarRead = [G('calendar.readonly')];
    expect(grantCoversConnectorTool('google-calendar', 'list_events', calendarRead)).toBe(true);
    expect(grantCoversConnectorTool('google-calendar', 'create_event', calendarRead)).toBe(false);
    expect(
      scopesToRequestForConnectorTool(
        'google-calendar',
        'create_event',
        calendarRead,
        CALENDAR_REQUEST,
      ),
    ).toEqual([G('calendar.events')]);

    const driveMetadataOnly = [G('drive.metadata.readonly')];
    expect(grantCoversConnectorTool('google-drive', 'search_files', driveMetadataOnly)).toBe(true);
    expect(grantCoversConnectorTool('google-drive', 'read_file_content', driveMetadataOnly)).toBe(
      false,
    );

    expect(
      grantCoversConnectorTool('google-contacts', 'search_directory_people', [
        G('contacts.readonly'),
      ]),
    ).toBe(false);
  });

  it('offers no reconnect for a permission the request leaves out, which would never end', () => {
    const eventsOnly = [G('calendar.events')];
    const listing = [{ toolName: 'list_calendars' }];
    expect(
      withheldToolAvailability('google-calendar', listing, eventsOnly, eventsOnly).get(
        'list_calendars',
      ),
    ).toBe('not-requested');
    expect(reconnectableScopesForGrant('google-calendar', eventsOnly, eventsOnly)).toEqual([]);
    expect(
      withheldToolAvailability('google-calendar', listing, eventsOnly, CALENDAR_REQUEST).get(
        'list_calendars',
      ),
    ).toBe('needs-reconnect');
  });

  it('judges nothing it has no requirement for, nor a grant that reports no scopes', () => {
    expect(grantCoversConnectorTool('linear', 'create_issue', ['read'])).toBe(true);
    expect(grantCoversConnectorTool('gmail', 'request_access_unknown', GMAIL_GRANT)).toBe(true);
    expect(grantCoversConnectorTool('gmail', 'trash_thread', [])).toBe(true);
  });

  it('tells the model why a withheld tool is missing and whether reconnecting helps', () => {
    expect(
      withheldToolsDescription('Gmail', [
        { toolName: 'trash_thread', scopesToRequest: null },
        { toolName: 'create_draft', scopesToRequest: [G('gmail.compose')] },
      ]),
    ).toBe(
      'Gmail is connected, but its authorization does not cover some of its tools. ' +
        'Not available here, because this app does not ask Gmail for the permission they need: trash_thread. If the user asks for one, say so plainly. ' +
        'Available after the user reconnects Gmail with an added permission: create_draft. Call this tool when the user asks for one; it shows them a button to reconnect.',
    );
  });
});

describe('withheld tool availability for the settings page', () => {
  // WEB-CONNECTOR-PAGE-LISTS-WITHHELD-TOOLS-01
  it('marks every Gmail tool a readonly and compose grant cannot run as not requested', () => {
    const availability = withheldToolAvailability(
      'gmail',
      GMAIL_SERVER_TOOLS.map((toolName) => ({ toolName })),
      GMAIL_GRANT,
      GMAIL_GRANT,
    );
    expect(availability.size).toBe(19);
    expect(availability.get('forward')).toBeDefined();
    expect(availability.get('label_message')).toBe('not-requested');
    expect(availability.has('create_draft')).toBe(false);
    expect([...availability.values()].every((value) => value === 'not-requested')).toBe(true);
  });

  it('marks a tool reconnecting would unlock as needing a reconnect', () => {
    const availability = withheldToolAvailability(
      'gmail',
      [{ toolName: 'create_draft' }, { toolName: 'get_message' }, { toolName: 'trash_message' }],
      [G('gmail.readonly')],
      GMAIL_GRANT,
    );
    expect(Object.fromEntries(availability)).toEqual({
      create_draft: 'needs-reconnect',
      trash_message: 'not-requested',
    });
  });

  it('judges nothing for a grant that reports no scopes or a connector with no requirements', () => {
    const tools = GMAIL_SERVER_TOOLS.map((toolName) => ({ toolName }));
    expect(withheldToolAvailability('gmail', tools, [], GMAIL_GRANT).size).toBe(0);
    expect(withheldToolAvailability('custom-abc', tools, GMAIL_GRANT, []).size).toBe(0);
  });
});
