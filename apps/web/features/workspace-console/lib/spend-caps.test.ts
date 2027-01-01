import { describe, expect, it } from 'vitest';
import { policyCapDescription, policyCapSentence } from './spend-caps';

const caps = (
  policyCapCredits: number | null,
  limitCredits: number | null,
  limitBlocks: boolean,
  limitKnown = true,
) => ({ policyCapCredits, limitCredits, limitBlocks, limitKnown });

describe('the two monthly caps of a workspace', () => {
  it.each([
    [caps(null, 4_000, false), 'Policy sets no monthly cap.'],
    [
      caps(10_000, 4_000, false),
      'Policy also caps the month at 10,000 credits, and that cap stops work.',
    ],
    [
      caps(10_000, null, true),
      'Policy also caps the month at 10,000 credits, and that cap stops work.',
    ],
    [
      caps(10_000, 4_000, true),
      'Policy also caps the month at 10,000 credits. This limit is lower, so it stops work first.',
    ],
    [
      caps(10_000, 20_000, true),
      'Policy also caps the month at 10,000 credits, so that cap stops work first.',
    ],
  ])('tells Usage what Policy holds', (input, sentence) => {
    expect(policyCapSentence(input)).toBe(sentence);
  });

  it.each([
    [caps(null, null, false), 'No cap. Usage sets no limit either.'],
    [caps(null, null, false, false), 'No cap. Policy does not limit cloud use.'],
    [
      caps(null, 4_000, true),
      'No cap here. The limit in Usage stops cloud use at 4,000 credits a month.',
    ],
    [
      caps(null, 4_000, false),
      'No cap. The limit in Usage is 4,000 credits and only sends notices.',
    ],
    [
      caps(10_000, null, false, false),
      'Cloud use stops once this workspace passes 10,000 credits a month.',
    ],
    [
      caps(10_000, 20_000, true),
      'Cloud use stops once this workspace passes 10,000 credits a month. The limit in Usage is 20,000 credits, so this cap stops work first.',
    ],
  ])('tells Policy what Usage holds', (input, sentence) => {
    expect(policyCapDescription(input)).toBe(sentence);
  });
});
