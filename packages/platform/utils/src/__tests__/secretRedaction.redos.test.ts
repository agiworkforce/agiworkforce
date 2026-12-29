import { threadCpuUsage } from 'node:process';
import { describe, expect, it } from 'vitest';

import { redactSecrets } from '../logger';
import {
  REDACTION_POLICIES,
  SECRET_DETECTION_RULES,
  SECRET_PATTERN_RULES,
  redactWithPolicy,
  type RedactionPolicy,
  type SecretPatternRule,
} from '../secretRedaction';
import { cutKeyRuleByParts } from './historicalRules';

/**
 * Four times the text costs about 4 times as much when a rule is linear and 16 times when it is
 * quadratic, whatever the speed of the machine, so growth is what decides and 8 stands between.
 */
const LENGTH = 25_000;
const SCALE = 4;
const MAX_GROWTH = 8;
/** Under this a cost is too small to divide by, and too small to matter. */
const NEGLIGIBLE_MS = 8;
const CEILING_MS = 1_000;
/**
 * A rule that matches a few lines in many ways costs as much for every one of them: linear, and slow
 * all the same. The rules take under 0.3 microseconds for a character on a laptop; one that
 * multiplies its ways took 170.
 */
const BLOCKS_LENGTH = 4_000;
const MAX_MICROSECONDS_PER_CHARACTER = 5;
const RUNS = 5;
/**
 * What a growth that looks too steep is measured over again: long enough for a machine that counts
 * CPU in whole milliseconds and shares its caches.
 */
const STEADY_MS = 40;

type Work = (text: string) => unknown;
type Hostile = (length: number) => string;

/** What the work costs once, as the mean of as many times as fill `atLeastMs`. */
function cpuMs(work: () => unknown, atLeastMs = 0): number {
  const started = threadCpuUsage();
  let spentMs = 0;
  let times = 0;
  do {
    work();
    times += 1;
    const { user, system } = threadCpuUsage(started);
    spentMs = (user + system) / 1_000;
  } while (spentMs < atLeastMs);
  return spentMs / times;
}

/**
 * Other work on the machine only ever adds to a measurement, so the least of several is taken, until
 * it is under `enoughMs` or the runs have cost so much that noise no longer decides.
 */
function leastCpuMs(work: () => unknown, enoughMs: number, spendMs: number, atLeastMs = 0): number {
  let least = Infinity;
  let spent = 0;
  for (let run = 0; run < RUNS && spent < spendMs && least >= enoughMs; run += 1) {
    const elapsedMs = cpuMs(work, atLeastMs);
    spent += elapsedMs;
    least = Math.min(least, elapsedMs);
  }
  return least;
}

function expectCheapCharacters(work: Work, hostile: Hostile): void {
  const text = hostile(BLOCKS_LENGTH);
  work(hostile(1_000));
  const allowedMs = (text.length * MAX_MICROSECONDS_PER_CHARACTER) / 1_000;
  const elapsedMs = leastCpuMs(() => work(text), allowedMs, CEILING_MS);
  expect(elapsedMs, `CPU for each character: ${elapsedMs}ms for ${text.length}`).toBeLessThan(
    allowedMs,
  );
}

function expectLinearCpu(work: Work, hostile: Hostile): void {
  const small = hostile(LENGTH);
  const large = hostile(LENGTH * SCALE);
  work(hostile(1_000));
  const measure = (atLeastMs: number) => {
    const smallMs = leastCpuMs(() => work(small), 0, CEILING_MS / 10, atLeastMs);
    const allowedMs = Math.min(CEILING_MS, Math.max(NEGLIGIBLE_MS, smallMs * MAX_GROWTH));
    const largeMs = leastCpuMs(() => work(large), allowedMs, CEILING_MS, atLeastMs);
    return { smallMs, allowedMs, largeMs };
  };
  const quick = measure(0);
  const { smallMs, allowedMs, largeMs } =
    quick.largeMs < quick.allowedMs ? quick : measure(STEADY_MS);
  expect(
    largeMs,
    `linear CPU growth: ${smallMs}ms for ${small.length} characters, ${largeMs}ms for ${large.length}`,
  ).toBeLessThan(allowedMs);
}

const repeated =
  (unit: string): Hostile =>
  (length) =>
    unit.repeat(Math.ceil(length / unit.length)).slice(0, length);
const after =
  (head: string, rest: Hostile, tail = ''): Hostile =>
  (length) =>
    `${head}${rest(length)}${tail}`;

const BEGIN = `-----BEGIN ${'RSA'} PRIVATE KEY-----`;
const END = `-----END ${'RSA'} PRIVATE KEY-----`;

/** Inputs that made a rule backtrack quadratically before it was bounded, and their neighbours. */
const ADVERSARIAL = {
  'scheme-like word runs': repeated('a-'),
  'dotted word runs': repeated('a.'),
  'repeated database schemes without an @': repeated('redis://a:'),
  'repeated url userinfo without an @': repeated('h://a:'),
  'credential names without an assignment': repeated('token-'),
  'credential names run together': repeated('token'),
  'an unclosed quoted credential': after(`token:'`, repeated('xtoken:')),
  'a credential name before endless whitespace': after('token', repeated(' ')),
  'password words': repeated('password '),
  'passwords said and not told': repeated('password is '),
  'a password quoted and never closed': repeated('pass="\\\\"'),
  'key markers without a key': repeated(`${BEGIN}\n`),
  'key markers on one line': repeated(BEGIN),
  'key markers of a PGP block': repeated(`-----BEGIN ${'PGP'} PRIVATE KEY BLOCK-----`),
  'key markers behind a whole key': after(`${BEGIN}\nkey\n${END}`, repeated(BEGIN)),
  'key markers before an END of something else': after(
    '',
    repeated(BEGIN),
    '-----END PUBLIC KEY-----',
  ),
  'END markers without a BEGIN': repeated(END),
  'BEGIN and END sharing their dashes': repeated(`-----BEGIN ${'RSA'} PRIVATE KEY-----END `),
  'an endless type in a key marker': after('-----BEGIN ', repeated('PRIVATE KEY ')),
  'a key marker before endless empty lines': after(BEGIN, repeated('\n')),
  'a cut key with endless lines': after(`${BEGIN}\n`, repeated(`${'k'.repeat(64)}\n`)),
  'a key marker before endless headers': after(`${BEGIN}\n`, repeated('Version: a:\n')),
  'a cut key with endless ambiguous lines': after(
    `${BEGIN}\n`,
    repeated(`+ "${'k'.repeat(64)}" +\n`),
    '!',
  ),
  'a cut key without line breaks': after(BEGIN, repeated('\\n ')),
  'cut keys behind lines that name headers': repeated(
    `${BEGIN}${`\n${'Version:'.repeat(7)}`.repeat(6)}\n!`,
  ),
  'cut keys behind lines of separators': repeated(
    `${BEGIN}${`\n${'| :> '.repeat(12)}`.repeat(6)}\n!`,
  ),
  'cut keys behind headers on one line': repeated(
    `${BEGIN}${'Proc-Type: DEK-Info:\\n'.repeat(12)}!`,
  ),
  'cut keys whose lines end in several ways': repeated(
    `${BEGIN}\n${`- +"${'k+'.repeat(24)}==\\n" + \n`.repeat(3)}!`,
  ),
  'key prefixes without a key': repeated('sk-'),
  'token heads without a dot': repeated('eyJ'),
  'token heads between dashes': repeated('eyJ-'),
  'token heads before a payload without an end': after(`eyJ${'a'.repeat(20)}.`, repeated('eyJ')),
  // One letter outside Latin-1 keeps V8 from skipping to a token head, as other engines never do.
  'half token heads in a text of wide letters': after('日 ', repeated('ey')),
  'half token heads between dashes, wide': after('日 ', repeated('y-e')),
  'a long run of token letters, wide': after('日 ', repeated('QUJDRGVm')),
  'programs that take a password': repeated('mysql '),
  'compound names without a value': repeated('api_key password= '),
} satisfies Record<string, Hostile>;

const REDACTORS: Record<string, Work> = {
  ...Object.fromEntries(
    (Object.keys(REDACTION_POLICIES) as RedactionPolicy[]).map((policy) => [
      policy,
      (text: string) => redactWithPolicy(text, policy),
    ]),
  ),
  'the logger': redactSecrets,
};

describe('every redaction policy stays linear on hostile input', () => {
  const cases = Object.entries(REDACTORS).flatMap(([name, redact]) =>
    Object.entries(ADVERSARIAL).map(([input, hostile]) => [name, input, redact, hostile] as const),
  );

  it.each(cases)('%s on %s', (_name, _input, redact, hostile) => {
    expectCheapCharacters(redact, hostile);
    expectLinearCpu(redact, hostile);
  });

  it('gives no detection rule an end, which the web scanner would not know to look for', () => {
    const ends = SECRET_DETECTION_RULES.filter((rule) => {
      const { end }: SecretPatternRule = SECRET_PATTERN_RULES[rule];
      return end !== undefined;
    });
    expect(ends).toEqual([]);
  });
});

describe('the CPU instruments', () => {
  it('excludes time spent off the CPU', () => {
    const waited = 100;
    const started = performance.now();
    const elapsedMs = cpuMs(() => {
      expect(Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, waited)).toBe(
        'timed-out',
      );
    });
    expect(performance.now() - started).toBeGreaterThanOrEqual(waited - 1);
    expect(elapsedMs).toBeLessThan(waited / 2);
  });

  it('rejects the historical cut key rule for its cost and not for its growth', () => {
    const pattern = cutKeyRuleByParts();
    const hostile = ADVERSARIAL['cut keys behind lines that name headers'];
    expect(() => expectCheapCharacters((text) => text.replace(pattern, ''), hostile)).toThrow(
      'CPU for each character',
    );
  }, 60_000);

  const unbounded = (rule: 'database-url-credentials' | 'jwt', from: RegExp, to: string) => {
    const { source, flags } = SECRET_PATTERN_RULES[rule].pattern;
    const historical = new RegExp(source.replace(from, to), flags);
    expect(historical.source).not.toBe(source);
    return historical;
  };

  it.each([
    [
      'database rule without its bounds',
      unbounded('database-url-credentials', /\{\d+,\d+\}/g, '+'),
      ADVERSARIAL['repeated database schemes without an @'],
    ],
    [
      'token rule tried at every eyJ',
      unbounded('jwt', /\(\?<!.*?\)/, ''),
      ADVERSARIAL['token heads without a dot'],
    ],
    [
      'private key rule searched to the end of the text',
      SECRET_PATTERN_RULES['private-key'].pattern,
      ADVERSARIAL['key markers on one line'],
    ],
  ])(
    'rejects the historical %s',
    (_name, pattern, hostile) => {
      expect(() => expectLinearCpu((text) => text.replace(pattern, ''), hostile)).toThrow(
        'linear CPU growth',
      );
    },
    60_000,
  );
});
