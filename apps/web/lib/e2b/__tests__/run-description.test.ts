import { describe, expect, it } from 'vitest';

import { executionRunDescription } from '../run-description';

describe('executionRunDescription', () => {
  it('keeps a plain phrase as the step label, capitalised and without a trailing period', () => {
    expect(executionRunDescription({ description: 'build, validate and render the deck.' })).toBe(
      'Build, validate and render the deck',
    );
  });

  it('drops words that look like paths', () => {
    expect(
      executionRunDescription({
        description:
          'Run /home/user/.skills/presentation-creation/scripts/deck_check.py on Topic.pptx',
      }),
    ).toBe('Run on Topic.pptx');
    expect(executionRunDescription({ description: 'Open ~/notes and .env' })).toBe('Open and');
  });

  it('shows nothing when the text carries a secret', () => {
    expect(
      executionRunDescription({ description: `Upload with key ${'AKIA'}IOSFODNN7EXAMPLE` }),
    ).toBeNull();
  });

  it('folds lines and caps the length at a word', () => {
    const label = executionRunDescription({
      description: `Build the deck\nthen ${'check every slide again '.repeat(10)}`,
    });
    expect(label).not.toContain('\n');
    expect(label!.length).toBeLessThanOrEqual(80);
    expect(label!.endsWith(' ')).toBe(false);
  });

  it('shows nothing for a missing or empty description', () => {
    expect(executionRunDescription({})).toBeNull();
    expect(executionRunDescription({ description: '   ' })).toBeNull();
    expect(executionRunDescription(undefined)).toBeNull();
  });
});
