import { describe, expect, it } from 'vitest';
import { AGENTIC_SEARCH_LABEL } from '@agiworkforce/types';
import { OTHER_USAGE_LABEL, mergeRowsByLabel, usageSubjectLabel } from './usage-labels';

describe('usageSubjectLabel', () => {
  it('names a rate card feature and falls back for an unknown id', () => {
    expect(usageSubjectLabel('web_search_perplexity')).toBe(AGENTIC_SEARCH_LABEL);
    expect(usageSubjectLabel('uwk4pwp5a9usuxie4d69')).toBe(OTHER_USAGE_LABEL);
    expect(usageSubjectLabel(null)).toBe(OTHER_USAGE_LABEL);
  });
});

describe('mergeRowsByLabel', () => {
  it('sums rows that share a label', () => {
    const rows = mergeRowsByLabel(
      [
        { key: 'a', label: 'Agentic search', requests: 1 },
        { key: 'b', label: 'Agentic search', requests: 2 },
        { key: 'c', label: 'Other usage', requests: 5 },
      ],
      (into, row) => ({ ...into, requests: into.requests + row.requests }),
    );
    expect(rows).toEqual([
      { key: 'a', label: 'Agentic search', requests: 3 },
      { key: 'c', label: 'Other usage', requests: 5 },
    ]);
  });
});
