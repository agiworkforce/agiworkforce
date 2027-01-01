import { describe, expect, it } from 'vitest';
import { policyCapDescription, policyCapSentence } from './spend-caps';

const caps = (
  policyCapCredits: number | null,
  limitCredits: number | null,
  enforcement: 'off' | 'notify' | 'block',
  limitKnown = true,
) => ({ policyCapCredits, limitCredits, enforcement, limitKnown });

describe('the two monthly caps of a workspace', () => {
  it.each([
    [caps(null, 4_000, 'notify'), 'Policy sets no monthly cap.'],
    [
      caps(10_000, 4_000, 'notify'),
      'Policy also caps the month at 10,000 credits, and that cap stops work.',
    ],
    [
      caps(10_000, null, 'block'),
      'Policy also caps the month at 10,000 credits, and that cap stops work.',
    ],
    [
      caps(10_000, 4_000, 'block'),
      'Policy also caps the month at 10,000 credits. This limit is lower, so it stops work first.',
    ],
    [
      caps(10_000, 20_000, 'block'),
      'Policy also caps the month at 10,000 credits, so that cap stops work first.',
    ],
  ])('tells Usage what Policy holds', (input, sentence) => {
    expect(policyCapSentence(input)).toBe(sentence);
  });

  it.each([
    [caps(null, null, 'notify'), 'No cap. Usage sets no limit either.'],
    [caps(null, null, 'notify', false), 'No cap. Policy does not limit cloud use.'],
    [
      caps(null, 4_000, 'block'),
      'No cap here. The limit in Usage stops cloud use at 4,000 credits a month.',
    ],
    [
      caps(null, 4_000, 'notify'),
      'No cap. The limit in Usage is 4,000 credits and only sends notices.',
    ],
    [caps(null, 4_000, 'off'), 'No cap. The limit in Usage is 4,000 credits and is only recorded.'],
    [
      caps(10_000, null, 'notify', false),
      'Cloud use stops once this workspace passes 10,000 credits a month.',
    ],
    [
      caps(10_000, 20_000, 'block'),
      'Cloud use stops once this workspace passes 10,000 credits a month. The limit in Usage is 20,000 credits, so this cap stops work first.',
    ],
  ])('tells Policy what Usage holds', (input, sentence) => {
    expect(policyCapDescription(input)).toBe(sentence);
  });
});
