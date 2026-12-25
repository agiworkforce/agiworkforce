import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryEditor, type MemoryEditorDataAdapter } from '../MemoryEditor';
import type { MemoryFact } from '../../stores/memoryStore';

function adapter(facts: MemoryFact[]): MemoryEditorDataAdapter {
  return {
    scope: 'cloud',
    facts,
    syncStatus: 'synced',
    hydrateFromServer: vi.fn(async () => undefined),
    add: vi.fn(),
    update: vi.fn(),
    setPinned: vi.fn(),
    remove: vi.fn(),
    clear: vi.fn(),
  };
}

describe('MemoryEditor updated date', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2024-03-10T12:00:00.000Z'));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('shows when each memory was last updated, not when it was first saved', () => {
    render(
      <MemoryEditor
        adapter={adapter([
          {
            id: 'a',
            text: 'Prefers short answers',
            source: 'user',
            createdAt: '2024-01-05T12:00:00.000Z',
            updatedAt: '2024-03-02T12:00:00.000Z',
          },
        ])}
      />,
    );

    expect(screen.getByText('Added by you · Updated 8 days ago')).toBeTruthy();
    expect(screen.queryByText(/edited/)).toBeNull();
  });

  it('says today for a memory updated today', () => {
    const iso = '2024-03-10T09:00:00.000Z';
    render(
      <MemoryEditor
        adapter={adapter([{ id: 'a', text: 'Works in Lisbon', createdAt: iso, updatedAt: iso }])}
      />,
    );

    expect(screen.getByText('Added · Updated today')).toBeTruthy();
  });
});
