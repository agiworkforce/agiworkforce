import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import {
  blockContext,
  ignoredAmong,
  ignoreQueryMap,
  isIntentional,
  ratchetBaseline,
  shutdownWindowDeclarationErrors,
  siteRouteResolver,
  validateAllowlist,
  withoutQuotedLinks,
} from './check-reference-integrity.mjs';
import {
  buildPathIndex,
  extractComments,
  markdownProseLines,
  resolveReference,
} from './lib/comment-scan.mjs';

test('a link quoted whole in code is no link, one beside code still is', () => {
  assert.equal(withoutQuotedLinks('Type `see [a](b.md)` here'), 'Type  here');
  const real = 'See `foo` then [bar](missing.md) and [`x`](y.md) and `baz`';
  assert.equal(withoutQuotedLinks(real), real);
});

test('extracts line and block comments with 1-indexed line numbers', () => {
  const source = [
    'const a = 1;',
    '// first',
    '/* second',
    '   still second */',
    'const b = 2;',
  ].join('\n');
  const comments = extractComments(source, '.ts');
  assert.equal(comments.length, 3);
  assert.equal(comments[0].line, 2);
  assert.match(comments[0].text, /first/);
  assert.equal(comments[1].line, 3);
  assert.equal(comments[2].line, 4);
});

test('a block-comment opener inside a string or a regular expression starts no comment', () => {
  const source = [
    "requireIncludes('pkg/.ignore', '**/*.map');",
    "requireIncludes('package.json', 'node scripts/not-a-comment.mjs');",
    'const pattern = /\\/*x/;',
    '// real comment',
  ].join('\n');
  const comments = extractComments(source, '.mjs');
  assert.deepEqual(
    comments.map((comment) => comment.line),
    [4],
  );
});

test('does not treat a URL scheme as a comment', () => {
  const comments = extractComments('const u = "https://example.com/x";', '.ts');
  assert.deepEqual(comments, []);
});

test('finds a real comment that follows a URL on the same line', () => {
  const comments = extractComments('const u = "https://x.dev"; // apps/web/real.ts', '.ts');
  assert.equal(comments.length, 1);
  assert.match(comments[0].text, /apps\/web\/real\.ts/);
});

test('treats Rust doc comments as comments', () => {
  const comments = extractComments(
    ['//! module doc', '/// item doc', 'fn x() {}'].join('\n'),
    '.rs',
  );
  assert.equal(comments.length, 2);
});

test('ignores a hash inside a TOML string but reads a real comment', () => {
  const comments = extractComments(
    ['a = "value # not a comment"', 'b = 1 # real'].join('\n'),
    '.toml',
  );
  assert.equal(comments.length, 1);
  assert.match(comments[0].text, /real/);
});

test('skips fenced code blocks in markdown', () => {
  const source = ['prose one', '```', 'inside fence', '```', 'prose two'].join('\n');
  const lines = markdownProseLines(source).map((l) => l.text);
  assert.ok(lines.includes('prose one'));
  assert.ok(lines.includes('prose two'));
  assert.ok(!lines.includes('inside fence'));
});

test('a shorter or different fence cannot expose the contents of an open Markdown fence', () => {
  for (const attemptedClose of ['```', '~~~~']) {
    const source = ['before', '````md', attemptedClose, 'hidden metadata', '````', 'after'].join(
      '\n',
    );
    assert.deepEqual(
      markdownProseLines(source).map(({ text }) => text),
      ['before', 'after'],
    );
  }
});

test('a matching longer fence closes the block while a fence with trailing text does not', () => {
  const source = ['before', '~~~md', '~~~not a close', 'hidden', '~~~~', 'after'].join('\n');
  assert.deepEqual(
    markdownProseLines(source).map(({ text }) => text),
    ['before', 'after'],
  );
});

const index = buildPathIndex([
  'apps/mobile/services/streaming.ts',
  'apps/web/app/page.tsx',
  'docs/decisions/README.md',
]);

test('resolves an exact repo-root path', () => {
  assert.equal(resolveReference('apps/web/app/page.tsx', 'docs/x.md', index), true);
});

test("resolves a path written relative to the referencing file's package", () => {
  assert.equal(resolveReference('services/streaming.ts', 'apps/mobile/lib/thing.ts', index), true);
});

test('reports a genuinely missing path', () => {
  assert.equal(resolveReference('apps/web/lib/assert-quota.ts', 'docs/x.md', index), false);
});

test('resolves a directory only when directories are allowed', () => {
  assert.equal(resolveReference('docs/decisions', 'x.md', index), false);
  assert.equal(resolveReference('docs/decisions', 'x.md', index, { allowDirectory: true }), true);
});

test('normalises a trailing slash before resolving a directory', () => {
  assert.equal(resolveReference('docs/decisions/', 'x.md', index, { allowDirectory: true }), true);
});

test('joins contiguous comment lines into one block', () => {
  const comments = [
    { line: 1, text: 'The @agiworkforce/services facade' },
    { line: 2, text: 'was deleted at M8.' },
    { line: 9, text: 'unrelated' },
  ];
  const byLine = blockContext(comments);
  assert.match(byLine.get(1), /deleted/);
  assert.match(byLine.get(2), /facade/);
  assert.equal(byLine.get(9), 'unrelated');
});

test('intentional entries can be scoped by kind', () => {
  const intentional = [{ pathPrefix: 'docs/plan.md', kinds: ['package'], reason: 'x'.repeat(25) }];
  assert.equal(
    isIntentional({ file: 'docs/plan.md', kind: 'package', reference: '@a/b' }, intentional),
    true,
  );
  assert.equal(
    isIntentional({ file: 'docs/plan.md', kind: 'md-path', reference: 'apps/x.ts' }, intentional),
    false,
  );
});

test('an empty intentional entry never suppresses anything', () => {
  assert.equal(
    isIntentional({ file: 'a', kind: 'path', reference: 'b' }, [{ reason: 'x' }]),
    false,
  );
});

test('intentional entries require a substantive reason', () => {
  const errors = [];
  validateAllowlist({ intentional: [{ pathPrefix: 'a/', reason: 'too short' }] }, errors);
  assert.equal(errors.length, 1);
  assert.match(errors[0], /at least 20 characters/);
});

test('knownContradictions require an owner', () => {
  const errors = [];
  validateAllowlist({ knownContradictions: [{ key: 'path::a::b' }] }, errors);
  assert.equal(errors.length, 1);
  assert.match(errors[0], /needs an owner/);
});

test('rewriting the baseline reports new references instead of absorbing them', () => {
  const { debt, added } = ratchetBaseline(
    { debt: ['md-path::a.md::x'] },
    ['md-path::a.md::x', 'md-path::b.md::y'],
    { hasBaseline: true },
  );
  assert.deepEqual(added, ['md-path::b.md::y']);
  assert.deepEqual(debt, ['md-path::a.md::x']);
});

test('rewriting the baseline drops entries that no longer reproduce', () => {
  const { debt, added } = ratchetBaseline({ debt: ['keep', 'gone'] }, ['keep'], {
    hasBaseline: true,
  });
  assert.deepEqual(debt, ['keep']);
  assert.deepEqual(added, []);
});

test('a knownContradictions key counts as declared and never lands in debt', () => {
  const { debt, added } = ratchetBaseline(
    { debt: [], knownContradictions: [{ key: 'md-path::a.md::x', owner: 'platform' }] },
    ['md-path::a.md::x'],
    { hasBaseline: true },
  );
  assert.deepEqual(added, []);
  assert.deepEqual(debt, []);
});

test('the first seed with no baseline on disk captures every reproducing finding', () => {
  const { debt, added } = ratchetBaseline({}, ['b', 'a'], { hasBaseline: false });
  assert.deepEqual(debt, ['a', 'b']);
  assert.deepEqual(added, []);
});

test('a bare candidate is also asked as a directory', () => {
  const map = ignoreQueryMap(['apps/mobile/ios']);
  assert.deepEqual([...map.keys()], ['apps/mobile/ios', 'apps/mobile/ios/']);
  assert.equal(map.get('apps/mobile/ios/'), 'apps/mobile/ios');
});

test('a path git refuses to answer for does not unmask the other ignored paths', () => {
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), 'reference-integrity-'));
  try {
    execFileSync('git', ['init', '--quiet'], { cwd: repo });
    fs.writeFileSync(path.join(repo, '.gitignore'), '.env.local\ngenerated/\n');
    fs.writeFileSync(path.join(repo, 'real-env'), 'KEY=value\n');
    // A worktree commonly links its env file to the main checkout's; asked as a
    // directory, git dies with "beyond a symbolic link" instead of answering.
    fs.symlinkSync(path.join(repo, 'real-env'), path.join(repo, '.env.local'));
    const queries = ['.env.local', '.env.local/', 'generated/', 'tracked.md'];
    assert.throws(() =>
      execFileSync('git', ['check-ignore', '--stdin'], {
        cwd: repo,
        input: queries.join('\n'),
        stdio: ['pipe', 'pipe', 'ignore'],
      }),
    );
    assert.deepEqual(ignoredAmong(queries, repo).sort(), ['.env.local', 'generated/']);
    assert.deepEqual(ignoredAmong(['tracked.md'], repo), []);
  } finally {
    fs.rmSync(repo, { recursive: true, force: true });
  }
});

test('a candidate that already ends in a slash is not duplicated or rewritten', () => {
  const map = ignoreQueryMap(['build/']);
  assert.deepEqual([...map.keys()], ['build/']);
  assert.equal(map.get('build/'), 'build/');
});

test('each query maps back to the reference it came from', () => {
  const map = ignoreQueryMap(['a/b', 'c/']);
  assert.deepEqual(
    [...map.entries()],
    [
      ['a/b', 'a/b'],
      ['a/b/', 'a/b'],
      ['c/', 'c/'],
    ],
  );
});

test('resolves docs content links as site routes and still fails a page that does not exist', () => {
  const resolves = siteRouteResolver('apps/web/content/docs/code/approvals.md');
  assert.ok(resolves);
  assert.equal(resolves('/docs/code/cloud-sessions'), true);
  assert.equal(resolves('/docs/code/cloud-sessions#review-and-ship'), true);
  assert.equal(resolves('/docs'), true);
  assert.equal(resolves('/help/memory'), true);
  assert.equal(resolves('/pricing'), true);
  assert.equal(resolves('/openapi.json'), true);
  assert.equal(resolves('/docs/code/no-such-page'), false);
  assert.equal(resolves('/help/no-such-article'), false);
  assert.equal(resolves('/no-such-route'), false);
  assert.equal(resolves('apps/web/package.json'), false);
});

test('leaves markdown outside the docs content directory to repository path resolution', () => {
  assert.equal(siteRouteResolver('docs/development/setup.md'), null);
  assert.equal(siteRouteResolver('apps/web/content/support/memory.md'), null);
});

test('a same-named file elsewhere does not stand in for a missing root path (AUDIT-REFERENCE-CANONICAL-SUFFIX-CREDIT-01)', () => {
  const archive = buildPathIndex(['examples/archive/apps/mobile/src/guard_probe.ts', 'README.md']);
  assert.equal(resolveReference('apps/mobile/src/guard_probe.ts', 'README.md', archive), false);
  assert.equal(resolveReference('apps/mobile/src/guard_probe.ts', 'docs/x.md', archive), false);
  assert.equal(
    resolveReference('apps/mobile/src/guard_probe.ts', 'docs/x.md', archive, {
      allowDirectory: true,
    }),
    false,
  );
  assert.equal(
    resolveReference(
      'scripts/sync.mjs',
      'docs/x.md',
      buildPathIndex(['packages/a/scripts/sync.mjs']),
    ),
    false,
  );
});

test('a root path still resolves at the root or under a directory the citing file sits in', () => {
  const archive = buildPathIndex(['examples/archive/apps/mobile/src/guard_probe.ts']);
  assert.equal(
    resolveReference('apps/mobile/src/guard_probe.ts', 'examples/archive/README.md', archive),
    true,
  );
  assert.equal(
    resolveReference('examples/archive/apps/mobile/src/guard_probe.ts', 'README.md', archive),
    true,
  );
});

test('a reference below every root gets no suffix credit from an unrelated file either', () => {
  const nested = buildPathIndex([
    'apps/web/lib/server/cron-auth.ts',
    'apps/extension/native-host/install.sh',
    'apps/web/public/install.sh',
  ]);
  assert.equal(resolveReference('lib/server/cron-auth.ts', 'docs/x.md', nested), false);
  assert.equal(
    resolveReference('install.sh', 'public-repos/agiworkforce/README.md', nested),
    false,
  );
  assert.equal(resolveReference('lib/server/cron-auth.ts', 'apps/web/README.md', nested), true);
});

test('a shutdown-window exception must name an open register row and a model already in the window', () => {
  const model = (deprecationDate) => ({
    identity: { provider: 'example' },
    lifecycle: { availability: 'live', deprecated: false, deprecationDate },
  });
  const errors = shutdownWindowDeclarationErrors({
    registry: {
      models: {
        kept: model('2027-01-06'),
        rowGone: model('2027-01-06'),
        early: model('2027-06-01'),
      },
    },
    exceptions: {
      kept: { flaw: 'EXAMPLE-ROW-01', deadline: '2027-01-06' },
      rowGone: { flaw: 'EXAMPLE-ROW-02', deadline: '2027-01-06' },
      early: { flaw: 'EXAMPLE-ROW-01', deadline: '2027-06-01' },
    },
    registerText: '| EXAMPLE-ROW-01 | High | ... |',
    today: '2026-12-09',
  });
  assert.equal(errors.length, 2);
  assert.match(
    errors[0],
    /rowGone names EXAMPLE-ROW-02, which the known-flaws register no longer has/,
  );
  assert.match(errors[1], /early is declared before it enters the window/);
});
