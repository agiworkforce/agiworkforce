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

  it('without a version, orders the answers to changes by when they were sent', () => {
    const rows = createChangedRows<Row>();
    const name = rows.send('one', 'New', 'Old');
    const renameAsked = rows.mark();
    const pinAsked = rows.mark();

    rows.answer(row('New', undefined, true), pinAsked);
    rows.settle(name);
    expect(rows.answer(row('New'), renameAsked)).toMatchObject({ title: 'New', pinned: true });
    expect(rows.answer(row('New'), rows.mark())).toMatchObject({ pinned: false });
  });

  it('without a version, keeps the change over a read that was sent after it but missed it', () => {
    const rows = createChangedRows<Row>();
    const name = rows.send('one', 'New', 'Old');
    const renameAsked = rows.mark();
    const readAsked = rows.mark();
    const lateAsked = rows.mark();

    expect(rows.read(row('Old'), readAsked).title).toBe('New');
    rows.settle(name);
    expect(rows.answer(row('New'), renameAsked).title).toBe('New');
    expect(rows.read(row('Old'), lateAsked).title).toBe('New');
  });

  it('without a version, keeps the later of two reads of a row nobody changed here', () => {
    const rows = createChangedRows<Row>();
    const first = rows.mark();
    const second = rows.mark();

    expect(rows.read(row('Named elsewhere'), second).title).toBe('Named elsewhere');
    expect(rows.read(row('Old'), first).title).toBe('Named elsewhere');
    expect(rows.read({ ...row('Old'), updatedAt: '2026-07-17T00:00:00.000Z' }, first).title).toBe(
      'Old',
    );
  });
});
