import { describe, expect, it } from 'vitest';
import { webSearchAskedInText } from './asked-in-text';

describe('webSearchAskedInText', () => {
  it('counts a search verb, a request for sources, or a time word on a question', () => {
    expect(webSearchAskedInText('Search the web for heat pump rebates')).toBe(true);
    expect(webSearchAskedInText('What changed in the tax rules this week? Cite sources.')).toBe(
      true,
    );
    expect(webSearchAskedInText("What's the latest on the Artemis launch?")).toBe(true);
  });

  it('does not count a time word inside a writing request', () => {
    expect(
      webSearchAskedInText('Draft an email to my landlord asking them to fix the heater this week'),
    ).toBe(false);
    expect(
      webSearchAskedInText('Write a short note to my team about what we shipped this week'),
    ).toBe(false);
  });

  it("does not count a time word in a question about the user's own calendar", () => {
    expect(webSearchAskedInText('do i have any interviews this week.')).toBe(false);
    expect(webSearchAskedInText("what's on my calendar today")).toBe(false);
  });
});
