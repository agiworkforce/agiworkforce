import { describe, expect, it } from 'vitest';
import { createChangedRows, type NamedRow } from './changed-rows';

interface Row extends NamedRow {
  pinned: boolean;
}

const LAST_USED = '2026-07-16T00:00:00.000Z';
const row = (title: string, serverVersion?: string, pinned = false): Row => ({
  id: 'one',
  title,
  updatedAt: LAST_USED,
  pinned,
  ...(serverVersion === undefined ? {} : { serverVersion }),
});

describe('changes that leave the last use of a row as it was', () => {
  it('keeps the newer version, whichever is answered last', () => {
    const rows = createChangedRows<Row>();
    const name = rows.send('one', 'New', 'Old');
    rows.settle(name);
    rows.answer(row('New', '10'));
    rows.answer(row('New', '11', true));

    expect(rows.read(row('Old', '9'))).toMatchObject({ title: 'New', pinned: true });
    expect(rows.answer(row('New', '10'))).toMatchObject({ pinned: true });
    expect(rows.read(row('Named elsewhere', '12'))).toMatchObject({ title: 'Named elsewhere' });
  });

  it('without a version, keeps the change over what was asked for before its answer', () => {
    const rows = createChangedRows<Row>();
    const askedBefore = rows.mark();
    const name = rows.send('one', 'New', 'Old');
    rows.settle(name);
    rows.answer(row('New'));

    expect(rows.read(row('Old'), askedBefore).title).toBe('New');
    expect(rows.read(row('Named elsewhere'), rows.mark()).title).toBe('Named elsewhere');
  });
});
