import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';

import { cleanupAllStores } from '@shared/stores/authentication-store';

import { hasStoredDraft, useDeskDraft } from '../lib/use-desk-draft';

const TICKET = '22222222-2222-4222-8222-222222222222';
const STORE_MODULE_LOAD_MS = 60_000;

function storedText(): string {
  const values: string[] = [];
  for (let i = 0; i < window.sessionStorage.length; i++) {
    const key = window.sessionStorage.key(i);
    if (key) values.push(key, window.sessionStorage.getItem(key) ?? '');
  }
  return values.join('\n');
}

beforeEach(() => {
  window.sessionStorage.clear();
});

describe('a desk draft and the account cleanup', () => {
  it(
    'does not outlive sign-out in the tab that wrote it',
    async () => {
      const reply = renderHook(() => useDeskDraft(TICKET, 'reply'));
      const note = renderHook(() => useDeskDraft(TICKET, 'note'));
      act(() => reply.result.current.setText('Refund approved, wording to check'));
      act(() => note.result.current.setText('Customer is on the Team plan'));
      expect(hasStoredDraft(TICKET)).toBe(true);
      reply.unmount();
      note.unmount();

      // The cleanup sign-out and an account change both run, with its own key patterns.
      await cleanupAllStores();

      expect(hasStoredDraft(TICKET)).toBe(false);
      expect(storedText()).not.toContain('Refund approved');
      expect(storedText()).not.toContain('Team plan');
      const next = renderHook(() => useDeskDraft(TICKET, 'reply'));
      expect(next.result.current.text).toBe('');
    },
    STORE_MODULE_LOAD_MS,
  );
});
