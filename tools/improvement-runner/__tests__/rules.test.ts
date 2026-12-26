import { describe, expect, it } from 'vitest';

import { describeFindings, readFix, readInvestigation, readReview } from '../src/answers.ts';
import { commitSubject } from '../src/commit-message.ts';
import { readConfig, splitCommand } from '../src/config.ts';
import { plainMarkdown } from '../src/pull-request.ts';
import { createRedactor } from '../src/redact.ts';
import { laneOf, pathsNamedIn } from '../src/rules.ts';
import { Spending } from '../src/spending.ts';
import { weakenedTest } from '../src/test-strength.ts';

import { issue } from './world.ts';

describe('a weakened test', () => {
  const test = `
// it('is only talked about')
describe('a', () => {
  it('adds', () => { expect(add(1, 2)).toBe(3); });
  it.each([1, 2])('takes %s', (n) => { expect(add(n, 0)).toBe(n); });
});`;

  it.each([
    ['nothing changed', test, null],
    ['one was added', `${test}\nit('b', () => { expect(add(2, 2)).toBe(4); });`, null],
    ['a case was commented out', test.replace("  it('adds'", "  // it('adds'"), /lose 1/],
    [
      'a case is only a string now',
      test.replace("it('adds', () => {", "note('it(adds)', () => {"),
      /lose 1/,
    ],
    ['a group is skipped', test.replace('describe(', `describe.${'skip'}(`), /skip/],
    ['a case is a todo', test.replace("it('adds'", `it.${'todo'}('adds'`), /skip/],
    ['one case is focused', test.replace("it('adds'", "fit('adds'"), /skip/],
    ['a case is expected to fail', test.replace("it('adds'", "it.fails('adds'"), /skip/],
    ['an assertion is gone', test.replace('expect(add(1, 2)).toBe(3);', 'add(1, 2);'), /less/],
  ])('is noticed when %s', (_name, after, expected) => {
    const found = weakenedTest(test, after);
    if (expected === null) expect(found).toBeNull();
    else expect(found).toMatch(expected);
  });

  it.each([
    [
      'Rust',
      '#[test]\nfn a() { assert_eq!(add(1, 1), 2); }\n#[test]\nfn b() { assert!(ready()); }',
      '#[test]\nfn a() { assert_eq!(add(1, 1), 2); assert!(ready()); }',
    ],
    [
      'Python',
      'def test_a():\n    assert x\n\ndef test_b():\n    assert y\n',
      'def test_a():\n    assert x\n',
    ],
    ['Swift', 'func testOne() { XCTAssertTrue(a) }', 'func helperOne() { XCTAssertTrue(a) }'],
  ])('is noticed in %s', (_language, before, after) => {
    expect(weakenedTest(before, after)).toMatch(/lose 1/);
  });

  it('notices an ignored Rust test', () => {
    const before = '#[test]\nfn a() { assert!(x); }';
    expect(weakenedTest(before, before.replace('fn', `#[${'ignore'}]\nfn`))).toMatch(/skip/);
  });
});

describe('the commit subject', () => {
  const plain = 'fix: correct the problem recorded as agi-42';
  it.each([
    ['fix(web): keep the draft', 'fix(web): keep the draft'],
    ['Fix(Web): Keep the AGI draft.', 'fix(web): keep the agi draft'],
    ['fix: a\n\nCo-Authored-By: someone', 'fix: a'],
    ['keeps the draft', plain],
    ['wip: keep the draft', plain],
    [`fix: ${'a'.repeat(100)}`, plain],
    ['', plain],
  ])('of %j is %j', (proposed, expected) => {
    expect(commitSubject(proposed, issue())).toBe(expected);
  });

  it('says nothing about a security problem', () => {
    expect(commitSubject('fix: stop anyone reading baskets', issue({ kind: 'security' }))).toBe(
      plain,
    );
  });
});

describe('settings', () => {
  const complete = {
    IMPROVEMENT_API_URL: 'https://example.com/',
    IMPROVEMENT_RUNNER_TOKEN: 'x'.repeat(32),
    IMPROVEMENT_RUNNER_ID: 'mac-1',
    IMPROVEMENT_REPOSITORY: '/srv/clone',
    IMPROVEMENT_GITHUB_REPOSITORY: 'acme/shop',
    IMPROVEMENT_GITHUB_TOKEN: 'y'.repeat(32),
    IMPROVEMENT_ENGINE: 'claude',
  };

  it('reads a complete set', () => {
    const { config, problems } = readConfig(complete);
    expect(problems).toEqual([]);
    expect(config).toMatchObject({ apiUrl: 'https://example.com', deployCommand: null });
  });

  it('names everything that is missing at once', () => {
    expect(readConfig({}).problems).toHaveLength(7);
  });

  it.each([
    [{ IMPROVEMENT_API_URL: 'http://example.com' }, /https/],
    [{ IMPROVEMENT_API_URL: 'nonsense' }, /not an address/],
    [{ IMPROVEMENT_RUNNER_ID: 'Mac 1' }, /RUNNER_ID/],
    [{ IMPROVEMENT_REPOSITORY: 'clone' }, /full path/],
    [{ IMPROVEMENT_GITHUB_REPOSITORY: 'acme/shop/../x' }, /owner\/name/],
    [{ IMPROVEMENT_ENGINE: 'other' }, /claude or agi/],
    [{ IMPROVEMENT_DEPLOY_COMMAND: 'deploy {sha}' }, /PRODUCTION_URL is needed/],
    [{ IMPROVEMENT_DEPLOY_COMMAND: `deploy "x` }, /quote is not closed/],
  ])('refuses %j', (change, expected) => {
    expect(readConfig({ ...complete, ...change }).problems.join(' ')).toMatch(expected);
  });

  it('splits a command into arguments and expands nothing', () => {
    expect(splitCommand(`deploy --to 'a b' "" x"y z" $HOME;ls`)).toEqual([
      'deploy',
      '--to',
      'a b',
      '',
      'xy z',
      '$HOME;ls',
    ]);
  });
});

describe('what a model answers', () => {
  const investigation = {
    outcome: 'cause_found',
    rootCause: 'x',
    evidence: ['a.ts:1'],
    files: ['a.ts', '/etc/passwd', '../b'],
    confidence: 7,
  };

  it('is cut to what the server takes', () => {
    const read = readInvestigation({ ...investigation, rootCause: 'y'.repeat(9_000) });
    expect(read.rootCause).toHaveLength(6_000);
    expect(read).toMatchObject({ files: ['a.ts'], confidence: 1, proposedChange: null });
  });

  it.each([
    null,
    'text',
    [],
    { ...investigation, outcome: 'fixed' },
    { ...investigation, evidence: [] },
  ])('is refused in another form: %j', (value) => {
    expect(() => readInvestigation(value)).toThrow();
  });

  it('counts a finding of unknown weight as blocking', () => {
    const [finding] = readReview({ findings: [{ severity: 'maybe', file: 'a', problem: 'b' }] });
    expect(finding?.blocking).toBe(true);
    expect(describeFindings([finding!])).toBe('a: b ');
  });

  it('must say what was done', () => {
    expect(() => readFix({ outcome: 'changed', summary: ' ', rootCause: 'x' })).toThrow();
  });
});

describe('the rules for a change', () => {
  const lanes = [
    {
      id: 'web',
      name: 'Web',
      ownedWritePaths: ['apps/web/**'],
      blockedPaths: [],
      requiredChecks: [],
    },
    {
      id: 'api',
      name: 'API',
      ownedWritePaths: ['apps/web/app/api/**'],
      blockedPaths: [],
      requiredChecks: [],
    },
    {
      id: 'guards',
      name: 'Guards',
      ownedWritePaths: ['scripts/check-*.mjs'],
      blockedPaths: [],
      requiredChecks: [],
    },
  ];

  it('come from the lane that names the path most closely', () => {
    expect(laneOf(lanes, 'apps/web/app/api/x/route.ts')?.id).toBe('api');
    expect(laneOf(lanes, 'apps/web/lib/x.ts')?.id).toBe('web');
    expect(laneOf(lanes, 'scripts/check-a.mjs')?.id).toBe('guards');
    expect(laneOf(lanes, 'scripts/dev/check-a.mjs')).toBeNull();
    expect(laneOf(lanes, 'apps/website/x.ts')).toBeNull();
  });

  it('finds the files a finding names', () => {
    const texts = ['Read in apps/web/app/[id]/page.tsx:12 and (packages/ui/a.ts).', null];
    expect(pathsNamedIn(texts)).toEqual(['apps/web/app/[id]/page.tsx', 'packages/ui/a.ts']);
  });
});

describe('text that leaves the machine', () => {
  it('carries no secret, known or by its shape', () => {
    const redact = createRedactor(['the-known-secret-value']);
    const leak = `a the-known-secret-value ghp_${'a'.repeat(36)} sk-ant-${'b'.repeat(30)} Bearer ${'c'.repeat(20)}`;
    expect(redact(leak)).toBe('a [removed] [removed] [removed] Bearer [removed]');
  });

  it('cannot mention, close, load or hide anything on GitHub', () => {
    const text = plainMarkdown('@owner fixes #12 ![x](http://e.com/p.png) <!-- hidden -->');
    expect(text).not.toMatch(/@owner|#12|(?<!\\)!\[|<!--|http:\/\//);
  });
});

describe('the budget', () => {
  it('ends the work when nothing useful can be paid for', () => {
    const spending = new Spending(100_000);
    expect(spending.allowance()).toBe(100_000);
    expect(spending.allowance(0.15)).toBe(85_000);
    spending.record(null, 85_000);
    expect(() => spending.allowance()).toThrow(/used up/);
  });
});
