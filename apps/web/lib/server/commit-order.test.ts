import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

const { commitOrderCeiling, settledCursor } = await import('./commit-order');

describe('settledCursor', () => {
  it('moves to the next cursor while everything up to it is committed', () => {
    expect(settledCursor('10', '47', '47')).toBe('47');
    expect(settledCursor('10', '47', '900')).toBe('47');
  });

  it('stops at the ceiling when a delivered row lies above it', () => {
    expect(settledCursor('10', '47', '43')).toBe('43');
    expect(settledCursor('9', '100', '99')).toBe('99');
  });

  it('stays where it was while a write is open', () => {
    expect(settledCursor('10', '47', null)).toBe('10');
  });

  it('never moves backwards, even when the sequence is behind the cursor', () => {
    expect(settledCursor('100', '100', '9')).toBe('100');
  });
});

describe('commitOrderCeiling', () => {
  it('answers null when the database says a write stayed open', async () => {
    const query = vi.fn(async () => [{ ceiling: null }]);
    await expect(commitOrderCeiling({ query } as never, 'cloud_sync', 'user')).resolves.toBeNull();
  });

  it('keeps a number past the safe integer range exact', async () => {
    const query = vi.fn(async () => [{ ceiling: '9007199254740993' }]);
    await expect(commitOrderCeiling({ query } as never, 'cloud_sync', 'user')).resolves.toBe(
      '9007199254740993',
    );
    expect(query).toHaveBeenCalledWith(expect.any(String), ['cloud_sync', 'user']);
  });
});
