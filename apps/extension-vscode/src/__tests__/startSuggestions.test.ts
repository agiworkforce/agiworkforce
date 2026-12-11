import { describe, expect, it } from 'vitest';
import { oneLine } from '../features/sidebar-webview/startSuggestions';

describe('oneLine', () => {
  it('keeps the first sentence of a description written for the model', () => {
    expect(
      oneLine(
        'When the user wants to plan an A/B test, use this skill. Also use it for experiments.',
        100,
      ),
    ).toBe('When the user wants to plan an A/B test, use this skill.');
  });

  it('cuts a sentence that is still too long', () => {
    const shown = oneLine(
      'Write a changelog entry that summarises every user visible change in the release',
      40,
    );

    expect(shown.length).toBeLessThanOrEqual(40);
    expect(shown.endsWith('…')).toBe(true);
  });

  it('keeps a short description as it is', () => {
    expect(oneLine('Review a change')).toBe('Review a change');
  });
});
