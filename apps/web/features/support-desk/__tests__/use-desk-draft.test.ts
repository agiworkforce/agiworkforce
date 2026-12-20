import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';

import { useDeskDraft } from '../lib/use-desk-draft';

const TICKET = '11111111-1111-4111-8111-111111111111';

beforeEach(() => {
  window.sessionStorage.clear();
});

describe('useDeskDraft', () => {
  it('keeps an unsent reply across a remount, as after a refresh', () => {
    const first = renderHook(() => useDeskDraft(TICKET, 'reply'));
    act(() => first.result.current.setText('Half-written answer'));
    const clientId = first.result.current.clientId;
    first.unmount();

    const second = renderHook(() => useDeskDraft(TICKET, 'reply'));
    expect(second.result.current.text).toBe('Half-written answer');
    expect(second.result.current.clientId).toBe(clientId);
  });

  it('keeps the reply and the note apart', () => {
    const reply = renderHook(() => useDeskDraft(TICKET, 'reply'));
    const note = renderHook(() => useDeskDraft(TICKET, 'note'));
    act(() => reply.result.current.setText('to the customer'));
    act(() => note.result.current.setText('for the team'));
    expect(reply.result.current.text).toBe('to the customer');
    expect(note.result.current.text).toBe('for the team');
  });

  it('reuses the client id for a retry of the same text, and makes a new one once edited', () => {
    const { result } = renderHook(() => useDeskDraft(TICKET, 'reply'));
    act(() => result.current.setText('Hello'));
    const firstId = result.current.clientId;
    act(() => result.current.markAttempted());
    expect(result.current.clientId).toBe(firstId);
    act(() => result.current.setText('Hello again'));
    expect(result.current.clientId).not.toBe(firstId);
  });

  it('starts a fresh message after a confirmed send', () => {
    const { result } = renderHook(() => useDeskDraft(TICKET, 'reply'));
    act(() => result.current.setText('Sent text'));
    const sentId = result.current.clientId;
    act(() => result.current.clear());
    expect(result.current.text).toBe('');
    expect(result.current.clientId).not.toBe(sentId);
    expect(window.sessionStorage.length).toBe(0);
  });
});
