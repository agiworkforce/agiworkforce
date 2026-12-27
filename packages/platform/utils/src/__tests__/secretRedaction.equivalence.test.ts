import { describe, expect, it } from 'vitest';

import { SECRET_PATTERN_RULES, redactWithSteps, ruleMatches } from '../secretRedaction';
import { cutKeyRuleByParts } from './historicalRules';

/**
 * What keeps the key and token rules linear must not change what they match. Each is compared with
 * the plain pattern searched over the whole text, which is slow on hostile input and certainly right.
 */
const reference = {
  'private-key': SECRET_PATTERN_RULES['private-key'].pattern,
  'private-key-any-type': SECRET_PATTERN_RULES['private-key-any-type'].pattern,
  'private-key-cut-short': cutKeyRuleByParts(),
  jwt: /eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g,
  'jwt-any-signature': /eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]+/g,
  'jwt-short-signature': /eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{6,}/g,
} as const;
type Rule = keyof typeof reference;

const KEY = 'PRIVATE KEY';
const KEY_PIECES = [
  ...['', 'RSA ', 'EC ', 'ENCRYPTED ', 'PGP ', 'OTHER '].flatMap((type) => [
    `-----BEGIN ${type}${KEY}-----`,
    `-----END ${type}${KEY}-----`,
    `END ${type}${KEY}-----`,
  ]),
  `-----BEGIN ${'PGP'} ${KEY} BLOCK-----`,
  `-----END ${'PGP'} ${KEY} BLOCK-----`,
  `-----END ${'PUBLIC'} KEY-----`,
  '-----BEGIN ',
  '-----END ',
  KEY,
  '-----',
  '--',
  'aB3'.repeat(16),
  'Proc-Type: 4,ENCRYPTED',
  '\n',
  '\r\n',
  '\\n',
  ' ',
];
const CUT_KEY_PIECES = [
  ...[1, 2, 3].map(() => `-----BEGIN ${'RSA'} ${KEY}-----\n`),
  `-----BEGIN ${KEY}-----\\n`,
  ...[
    'Version:',
    'Proc-Type:',
    'DEK-Info: ',
    'Comment: x',
    'Comment',
    '|',
    ': ',
    '>',
    '=',
    ' ',
    '\t',
    '12\t',
    '\r',
  ],
  ...['+', '-', '"', '",', '\\n', ' \\', 'x'.repeat(59), 'aB3'.repeat(13), 'aB3'.repeat(22)],
  ...['\n', '\n', '\n', '\n', '\n', '\r\n', `${'aB3'.repeat(22)}\n`, `${'aB3'.repeat(22)}\n`],
];
const TOKEN_PIECES = ['eyJ', 'eyJ-', 'aB3-_', 'aB3aB3aB3a.', 'eyJaB3aB3aB3a.', '.', '-', ' ', '@'];

const PIECES: Record<Rule, readonly string[]> = {
  'private-key': KEY_PIECES,
  'private-key-any-type': KEY_PIECES,
  'private-key-cut-short': CUT_KEY_PIECES,
  jwt: TOKEN_PIECES,
  'jwt-any-signature': TOKEN_PIECES,
  'jwt-short-signature': TOKEN_PIECES,
};

/** The same numbers on every run (mulberry32). */
function numbers(seed: number): (below: number) => number {
  let state = seed;
  return (below) => {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), state | 1);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
    return ((mixed ^ (mixed >>> 14)) >>> 0) % below;
  };
}

function texts(pieces: readonly string[], count: number): string[] {
  const next = numbers(count);
  return Array.from({ length: count }, () =>
    Array.from({ length: 1 + next(14) }, () => pieces[next(pieces.length)]).join(''),
  );
}

const positions = (matches: Iterable<RegExpExecArray>) =>
  Array.from(matches, (match) => [match.index, match[0]]);

describe('a rule kept linear matches what its plain pattern matches', () => {
  it.each(Object.keys(reference) as Rule[])('%s', (rule) => {
    const corpus = texts(PIECES[rule], 6_000);
    let changed = 0;
    for (const text of corpus) {
      const expected = text.replace(reference[rule], '[X]');
      if (expected !== text) changed += 1;
      expect(redactWithSteps(text, [{ rule, replacement: '[X]' }])).toBe(expected);
      expect(positions(ruleMatches(text, rule))).toEqual(positions(text.matchAll(reference[rule])));
    }
    expect(changed).toBeGreaterThan(corpus.length / 50);
    expect(changed).toBeLessThan(corpus.length);
  });

  it('ends a key at an END that shares its dashes with the marker before it', () => {
    const text = `-----BEGIN ${KEY}-----END ${KEY}-----END ${KEY}-----BEGIN ${KEY}-----`;
    expect(redactWithSteps(text, [{ rule: 'private-key', replacement: '[X]' }])).toBe(
      `[X]BEGIN ${KEY}-----`,
    );
  });
});
