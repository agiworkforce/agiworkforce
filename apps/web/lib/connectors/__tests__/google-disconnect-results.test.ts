import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import { connectorResultsNotice } from '../google-disconnect-results';

describe('the notice after a Google connector is disconnected', () => {
  it('is said after the disconnect where the question did not say it', () => {
    expect(connectorResultsNotice('Gmail', undefined, false)).toBeNull();
    expect(connectorResultsNotice('Gmail', 'removed', true)).toBeNull();
    expect(connectorResultsNotice('Gmail', 'removed', false)).toBe(
      'What Gmail sent was removed from your chats. Your messages and the answers stay.',
    );
    expect(connectorResultsNotice('Gmail', 'pending', true)).toBe(
      'What Gmail sent is still being removed from your chats.',
    );
  });
});
