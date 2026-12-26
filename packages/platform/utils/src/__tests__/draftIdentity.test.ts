import { expect, it } from 'vitest';
import { createDraftIdentity } from '../draftIdentity';

it('keeps the id of a report for as long as its content is the same', () => {
  let next = 0;
  const identity = createDraftIdentity(() => `report-${(next += 1)}`);
  const first = identity.identify('words', 'bug');
  expect(identity.identify('words', 'bug')).toBe(first);
  expect(identity.identify('other words', 'bug').reportId).toBe('report-2');
  identity.settle();
  expect(identity.identify('other words', 'bug').reportId).toBe('report-3');
});
