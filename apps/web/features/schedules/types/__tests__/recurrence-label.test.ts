import { describe, expect, it } from 'vitest';

import { recurrenceLabel } from '../index';

describe('recurrenceLabel', () => {
  it('names a weekly schedule by how often it really runs', () => {
    expect(recurrenceLabel('weekly', [1, 2, 3, 4, 5])).toBe('Weekdays');
    expect(recurrenceLabel('weekly', [0, 1, 2, 3, 4, 5, 6])).toBe('Every day');
    expect(recurrenceLabel('weekly', [1, 3])).toBe('2 days a week');
    expect(recurrenceLabel('weekly', [5])).toBe('Weekly');
    expect(recurrenceLabel('weekly')).toBe('Weekly');
  });

  it('writes the event label in sentence case', () => {
    expect(recurrenceLabel('event')).toBe('On an event');
  });
});
