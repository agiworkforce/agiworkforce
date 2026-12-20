import { describe, expect, it, vi } from 'vitest';
type ModuleLibServerNeonDb = typeof import('@/lib/server/neon-db');
type ModuleLibSupportConversation = typeof import('@/lib/support/conversation');

vi.mock('server-only', () => ({}));
vi.mock('@/lib/server/neon-db', async (importOriginal) => ({
  ...(await importOriginal<ModuleLibServerNeonDb>()),
  getNeonDb: () => ({}),
}));
vi.mock('@/lib/support/conversation', async (importOriginal) => ({
  ...(await importOriginal<ModuleLibSupportConversation>()),
  mintConversationAccessToken: vi.fn(),
}));

import { conversationLinkKind, customerConversationUrl, deskCaseUrl } from '../dispatch';

describe('support email links', () => {
  it('puts an access token in the fragment, never in the query', () => {
    const url = new URL(customerConversationUrl('conv-1', 'secret-token'));
    expect(url.searchParams.get('conversation')).toBe('conv-1');
    expect(url.searchParams.has('access')).toBe(false);
    expect(url.search).not.toContain('secret-token');
    expect(new URLSearchParams(url.hash.slice(1)).get('access')).toBe('secret-token');
  });

  it('gives a signed-in owner a plain link, and staff a desk link', () => {
    expect(new URL(customerConversationUrl('conv-1')).hash).toBe('');
    expect(new URL(deskCaseUrl('case-1')).pathname).toBe('/admin/support');
  });
});

describe('which conversation link an email carries', () => {
  const open = { event_type: 'staff_reply', ticket_status: 'in_progress' };

  it('opens an access link only while the case is open and the customer cannot sign in', () => {
    expect(conversationLinkKind({ ...open, owner_user_id: null, escalation_reason: null })).toBe(
      'access_link',
    );
    expect(
      conversationLinkKind({ ...open, owner_user_id: 'user_1', escalation_reason: 'recovery' }),
    ).toBe('access_link');
    expect(
      conversationLinkKind({
        ...open,
        owner_user_id: 'user_1',
        escalation_reason: 'user_requested',
      }),
    ).toBe('signed_in');
  });

  it('never mints a link when the case is resolved, so resolving does not re-arm access', () => {
    for (const row of [
      { event_type: 'case_resolved', ticket_status: 'resolved' },
      { event_type: 'staff_reply', ticket_status: 'closed' },
      { event_type: 'case_resolved', ticket_status: 'in_progress' },
    ]) {
      expect(conversationLinkKind({ ...row, owner_user_id: null, escalation_reason: null })).toBe(
        'none',
      );
      expect(
        conversationLinkKind({ ...row, owner_user_id: 'user_1', escalation_reason: 'recovery' }),
      ).toBe('signed_in');
    }
  });
});
