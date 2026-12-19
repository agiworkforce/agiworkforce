import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import { SUPPORT_DESK_VIEWS } from '@agiworkforce/cloud-contracts/support';

import { DESK_VIEW_ORDER, DESK_VIEW_PREDICATES } from '../desk-views';
import { canDeskTransition, waitingOnFor } from '../case-service';
import { decodeDeskCursor, encodeDeskCursor, InvalidDeskCursorError } from '../desk-store';

/**
 * The staff path through the desk: every view is a predicate over stored columns, the
 * transitions a specialist may make, who owes the next message in each status, and the
 * inbox cursor. The behaviour against a database is in case-service.live.test.ts.
 */
describe('desk views', () => {
  it('defines a predicate and an order for every view in the contract', () => {
    for (const view of SUPPORT_DESK_VIEWS) {
      expect(DESK_VIEW_PREDICATES[view]).toBeTruthy();
      expect(DESK_VIEW_ORDER[view]).toMatch(/^(work|recent)$/);
    }
  });

  it('reads only stored state, never message text', () => {
    for (const predicate of Object.values(DESK_VIEW_PREDICATES)) {
      expect(predicate).not.toMatch(/support_handoff_messages|body/);
    }
  });

  it('scopes "assigned to me" to the viewer and nothing else to the viewer', () => {
    expect(DESK_VIEW_PREDICATES.mine).toContain('$1');
    for (const view of SUPPORT_DESK_VIEWS.filter((name) => name !== 'mine')) {
      expect(DESK_VIEW_PREDICATES[view]).not.toContain('$1');
    }
  });
});

describe('desk transitions', () => {
  it('lets a specialist move a case anywhere but where it is, and reopen a finished one', () => {
    expect(canDeskTransition('open', 'open')).toBe(false);
    expect(canDeskTransition('closed', 'in_progress')).toBe(true);
    expect(canDeskTransition('resolved', 'open')).toBe(true);
    expect(canDeskTransition('in_progress', 'open')).toBe(false);
    expect(canDeskTransition('awaiting_customer', 'resolved')).toBe(true);
  });

  it('knows who owes the next message in each status', () => {
    expect(waitingOnFor('open')).toBe('support');
    expect(waitingOnFor('in_progress')).toBe('support');
    expect(waitingOnFor('awaiting_customer')).toBe('customer');
    expect(waitingOnFor('resolved')).toBe('none');
    expect(waitingOnFor('closed')).toBe('none');
  });
});

describe('desk inbox cursor', () => {
  it('round-trips a keyset position and refuses anything the server did not issue', () => {
    const position = {
      sortValue: '2026-12-14T16:00:00.000000Z|2|2026-12-13T10:00:00.000000Z',
      id: '0b4a4c1e-6f3b-4c0a-9f36-6b3e1f2a7c55',
    };
    expect(decodeDeskCursor(encodeDeskCursor(position))).toEqual(position);
    expect(decodeDeskCursor(undefined)).toBeNull();
    expect(() => decodeDeskCursor('not-a-cursor')).toThrow(InvalidDeskCursorError);
    expect(() => decodeDeskCursor(encodeDeskCursor({ sortValue: 'x', id: 'not-a-uuid' }))).toThrow(
      InvalidDeskCursorError,
    );
  });
});
