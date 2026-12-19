import { describe, expect, it } from 'vitest';

import { gmailDraftIdForCard } from '../mail-card-draft';

const CARD = {
  to: ['friend@example.test'],
  cc: [],
  bcc: [],
  subject: 'Lunch',
  body: 'Noon on Friday?',
};

function draftTool(id: string, subject: string, to: string, overrides = {}) {
  return {
    name: 'mcp__gmail__create_draft',
    status: 'completed',
    result: JSON.stringify({ id, subject, toRecipients: [{ email: to }], threadId: 't' }),
    ...overrides,
  };
}

describe('the Gmail draft an email card stands for', () => {
  it('is the one draft the answer created', () => {
    expect(
      gmailDraftIdForCard({ tools: [draftTool('d1', 'Re: Lunch', 'friend@example.test')] }, CARD),
    ).toBe('d1');
  });

  it('is the draft whose subject or recipients match when the answer made several', () => {
    const tools = [
      draftTool('d1', 'Lunch', 'friend@example.test'),
      draftTool('d2', 'Budget', 'boss@example.test'),
    ];
    expect(gmailDraftIdForCard({ tools }, CARD)).toBe('d1');
    expect(
      gmailDraftIdForCard({ tools }, { ...CARD, subject: 'Other', to: ['x@example.test'] }),
    ).toBe(null);
  });

  it('ignores failed calls, other connectors and unreadable results', () => {
    expect(
      gmailDraftIdForCard(
        {
          tools: [
            draftTool('d1', 'Lunch', 'friend@example.test', { status: 'failed' }),
            draftTool('d2', 'Lunch', 'friend@example.test', { name: 'mcp__outlook__create_draft' }),
            { name: 'mcp__gmail__create_draft', status: 'completed', result: 'not json' },
          ],
        },
        CARD,
      ),
    ).toBeNull();
    expect(gmailDraftIdForCard(null, CARD)).toBeNull();
  });
});
