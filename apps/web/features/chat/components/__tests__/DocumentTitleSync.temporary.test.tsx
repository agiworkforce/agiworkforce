import { describe, it, expect, beforeEach } from 'vitest';
import { renderHook } from '@testing-library/react';
import { useChatStore } from '@shared/stores/web-chat-store';
import { useDocumentTitleSync } from '../DocumentTitleSync';

const ID = 'c-temp-1';

beforeEach(() => {
  useChatStore.setState({
    conversations: [{ id: ID, title: 'Reply with the single word: kestrel' }],
  } as never);
  document.title = '';
});

describe('useDocumentTitleSync', () => {
  it('keeps the message out of the tab title in a temporary chat', () => {
    renderHook(() => useDocumentTitleSync(ID, true));
    expect(document.title).toBe('Temporary chat · AGI');
    expect(document.title).not.toContain('kestrel');
  });

  it('uses the chat title in a saved chat', () => {
    renderHook(() => useDocumentTitleSync(ID, false));
    expect(document.title).toBe('Reply with the single word: kestrel · AGI');
  });
});
