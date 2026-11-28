import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import type { ChatMessage } from '@agiworkforce/unified-chat';
import { ChatMessageList } from '../ChatMessageList';

const transcript = [
  { id: 'u1', role: 'user', content: 'Write a post.', createdAt: new Date().toISOString() },
  { id: 'a1', role: 'assistant', content: 'Here it is.', createdAt: new Date().toISOString() },
] as unknown as ChatMessage[];

describe('transcript row positioning', () => {
  it('places rows with top, never a transform, so a sticky header inside a row resolves', () => {
    render(<ChatMessageList messages={transcript} onRegenerate={vi.fn()} />);

    const rows = [screen.getByTestId('transcript-end')];
    for (const row of rows) {
      expect(row.style.position).toBe('absolute');
      expect(row.style.transform).toBe('');
      expect(row.style.top).toMatch(/px$/);
    }
  });

  it('starts a short conversation at the top of the transcript, with no spacer above it', () => {
    render(<ChatMessageList messages={transcript} onRegenerate={vi.fn()} />);

    expect(screen.queryByTestId('transcript-top-spacer')).toBeNull();
    const firstRow = screen.getByText('Write a post.').closest<HTMLElement>('[style*="position"]');
    expect(firstRow).not.toBeNull();
    expect(firstRow!.style.top).toBe('0px');
  });
});

type ReadonlyIdentityModule = typeof import('@/lib/identity/useSessionSnapshot');
vi.mock('@/lib/identity/useSessionSnapshot', async (original) => {
  const lifetime = { isCurrent: () => true };
  const capture = () => lifetime;
  return {
    ...(await original<ReadonlyIdentityModule>()),
    useReadonlyIdentityLifetime: () => capture,
    useSessionSnapshot: () => () => null,
  };
});
