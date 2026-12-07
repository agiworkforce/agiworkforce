import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

import {
  extractClaimUnits,
  runSecurityClaimsCheck,
  UNPROVEN_CEILING,
} from './check-security-claims.mjs';
import { makeTempDir } from './lib/test-temp-dir.mjs';

const DOCUMENT = `# Security

Status: Current

## 1. Gate

A saved deny is enforced server-side before any side effect.

| Rank | Verdict |
| ---- | ------- |
| 1    | deny    |
| 2    | allow   |

## 2. Ceilings

Loading never throws on an excessive scope.

### Ceiling table

| Connector id | Ceiling |
| ------------ | ------- |
| \`gmail\`      | narrow  |
| \`slack\`      | narrow  |
`;

const MANIFEST = `export const CONNECTOR_OAUTH_SCOPE_CEILINGS = {
  gmail: ['a'],
  slack: ['b'],
};
`;

function baseIndex() {
  return {
    document: 'docs/security/security.md',
    claims: [
      {
        id: 'deny-is-enforced',
        section: '1. Gate',
        kind: 'prose',
        sentence: 'A saved deny is enforced server-side before any side effect.',
        implementation: ['apps/web/lib/gate.ts#resolveGate'],
        proof: [{ kind: 'guard', file: 'scripts/check-gate.mjs' }],
      },
      {
        id: 'gate-table',
        section: '1. Gate',
        kind: 'rows',
        rows: 2,
        implementation: ['apps/web/lib/gate.ts'],
        proof: [{ kind: 'test', file: 'apps/web/lib/gate.test.ts', name: 'the gate table' }],
      },
      {
        id: 'loading-never-throws',
        section: '2. Ceilings',
        kind: 'prose',
        sentence: 'Loading never throws on an excessive scope.',
        implementation: ['apps/web/lib/gate.ts'],
        proof: [{ kind: 'test', file: 'apps/web/lib/gate.test.ts', name: 'the gate table' }],
      },
      {
        id: 'ceiling-table',
        section: 'Ceiling table',
        kind: 'rows',
        rows: 2,
        implementation: ['packages/contracts/cloud-contracts/src/connector-scopes.ts'],
        proof: [{ kind: 'guard', file: 'scripts/check-gate.mjs' }],
      },
    ],
    unproven: [],
    narrative: [],
  };
}

const SOURCES = {
  'apps/web/lib/gate.ts': "export function resolveGate() {\n  return 'deny';\n}\n",
  'apps/web/lib/gate.test.ts': `import { resolveGate } from './gate';
describe('the gate table', () => {
  it('denies by default', () => {
    expect(resolveGate()).toBe('deny');
  });
});
`,
  'scripts/check-gate.mjs': `const failures = [];
if (failures.length > 0) process.exit(1);
`,
  'scripts/check-gate.test.mjs': `import assert from 'node:assert/strict';
import test from 'node:test';
import { execFileSync } from 'node:child_process';
test('the gate guard passes a clean tree', () => {
  assert.equal(execFileSync('node', ['scripts/check-gate.mjs']).length, 0);
});
`,
};

function makeRoot(mutate = () => {}) {
  const root = makeTempDir('security-claims-');
  const write = (relative, contents) => {
    fs.mkdirSync(path.join(root, path.dirname(relative)), { recursive: true });
    fs.writeFileSync(path.join(root, relative), contents);
  };
  const state = { document: DOCUMENT, manifest: MANIFEST, index: baseIndex() };
  mutate(state, write);
  write('docs/security/security.md', state.document);
  write('docs/security/security-claims.json', JSON.stringify(state.index, null, 2));
  write('packages/contracts/cloud-contracts/src/connector-scopes.ts', state.manifest);
  if (state.keepSources !== false) {
    const sources = { ...SOURCES, ...state.sources };
    for (const [relative, contents] of Object.entries(sources)) {
      if (contents !== null) write(relative, contents);
    }
  }
  return root;
}

function failuresFor(mutate) {
  return runSecurityClaimsCheck(makeRoot(mutate));
}

test('a document whose every claim is indexed and proved passes', () => {
  assert.deepEqual(
    failuresFor(() => {}),
    [],
  );
});

test('the extractor finds prose claims and table rows, and skips header rows', () => {
  const units = extractClaimUnits(DOCUMENT);
  assert.equal(units.filter((unit) => unit.kind === 'prose').length, 2);
  assert.equal(units.filter((unit) => unit.kind === 'row' && unit.section === '1. Gate').length, 2);
});

test('a claim sentence with no index entry fails', () => {
  const failures = failuresFor((state) => {
    state.document = state.document.replace(
      '## 2. Ceilings',
      '## 2. Ceilings\n\nA connector token never reaches the client.',
    );
  });
  assert.ok(
    failures.some((failure) => failure.includes('has no entry in')),
    failures.join('\n'),
  );
});

test('a sentence edited in the document without the index fails', () => {
  const failures = failuresFor((state) => {
    state.document = state.document.replace(
      'A saved deny is enforced server-side before any side effect.',
      'A saved deny is enforced on the client before any side effect.',
    );
  });
  assert.ok(
    failures.some((failure) => failure.includes('the document changed without the index')),
    failures.join('\n'),
  );
});

test('a proof file that has moved fails', () => {
  const failures = failuresFor((state) => {
    state.index.claims[0].proof = [{ kind: 'guard', file: 'scripts/check-moved.mjs' }];
  });
  assert.ok(
    failures.some((failure) =>
      failure.includes('proof file "scripts/check-moved.mjs" does not exist'),
    ),
    failures.join('\n'),
  );
});

test('a test name that no longer exists fails', () => {
  const failures = failuresFor((state) => {
    state.index.claims[2].proof = [
      { kind: 'test', file: 'apps/web/lib/gate.test.ts', name: 'a test nobody wrote' },
    ];
  });
  assert.ok(
    failures.some((failure) => failure.includes('test "a test nobody wrote" no longer exists')),
    failures.join('\n'),
  );
});

test('a guard cited without its own self-test fails', () => {
  const failures = failuresFor((state, write) => {
    state.index.claims[0].proof = [{ kind: 'guard', file: 'scripts/check-lonely.mjs' }];
    write('scripts/check-lonely.mjs', 'export default 1;\n');
  });
  assert.ok(
    failures.some((failure) => failure.includes('has no self-test')),
    failures.join('\n'),
  );
});

test('an implementing symbol that has been renamed fails', () => {
  const failures = failuresFor((state, write) => {
    state.keepSources = false;
    write('apps/web/lib/gate.ts', 'export function decideGate() {}\n');
    write('apps/web/lib/gate.test.ts', "describe('the gate table', () => {});\n");
    write('scripts/check-gate.mjs', 'export default 1;\n');
    write('scripts/check-gate.test.mjs', 'export default 1;\n');
  });
  assert.ok(
    failures.some((failure) => failure.includes('no longer contains "resolveGate"')),
    failures.join('\n'),
  );
});

test('an unproven claim with no reason fails', () => {
  const failures = failuresFor((state) => {
    state.index.claims = state.index.claims.filter((claim) => claim.id !== 'loading-never-throws');
    state.index.unproven.push({
      id: 'loading-never-throws',
      section: '2. Ceilings',
      kind: 'prose',
      sentence: 'Loading never throws on an excessive scope.',
      implementation: ['apps/web/lib/gate.ts'],
    });
  });
  assert.ok(
    failures.some((failure) => failure.includes('is unproven and states no reason')),
    failures.join('\n'),
  );
});

test('more unproven claims than the ceiling allows fails', () => {
  const failures = failuresFor((state) => {
    state.document = state.document.replace('## 2. Ceilings', `## 2. Ceilings\n\n${extra()}`);
    state.index.unproven = Array.from({ length: UNPROVEN_CEILING + 1 }, (_, position) => ({
      id: `unproved-${position}`,
      section: '2. Ceilings',
      kind: 'prose',
      sentence: `Nothing proves statement ${position} is not false.`,
      implementation: ['apps/web/lib/gate.ts'],
      reason: 'no executable assertion reaches this statement yet, and one has to be written',
    }));
  });
  assert.ok(
    failures.some((failure) => failure.includes('exceeds the ceiling')),
    failures.join('\n'),
  );
});

function extra() {
  return Array.from(
    { length: UNPROVEN_CEILING + 1 },
    (_, position) => `Nothing proves statement ${position} is not false.`,
  ).join('\n\n');
}

test('a narrative entry with an unknown reason fails', () => {
  const failures = failuresFor((state) => {
    state.index.claims = state.index.claims.filter((claim) => claim.id !== 'loading-never-throws');
    state.index.narrative.push({
      id: 'loading-never-throws',
      section: '2. Ceilings',
      kind: 'prose',
      sentence: 'Loading never throws on an excessive scope.',
      implementation: ['apps/web/lib/gate.ts'],
      why: 'because-i-said-so',
    });
  });
  assert.ok(
    failures.some((failure) => failure.includes('narrative "why"')),
    failures.join('\n'),
  );
});

test('a ceiling table that omits a connector the manifest enforces fails', () => {
  const failures = failuresFor((state) => {
    state.manifest = state.manifest.replace('  slack:', "  notion: ['c'],\n  slack:");
  });
  assert.ok(
    failures.some((failure) =>
      failure.includes('omits connector(s) the manifest enforces: notion'),
    ),
    failures.join('\n'),
  );
});

test('a table that grows a row without the index fails', () => {
  const failures = failuresFor((state) => {
    state.document = state.document.replace(
      '| 2    | allow   |',
      '| 2    | allow   |\n| 3    | ask     |',
    );
  });
  assert.ok(
    failures.some((failure) => failure.includes('now holds 3 table rows')),
    failures.join('\n'),
  );
});

// AUDIT-SECURITY-CLAIM-INERT-PROOF-CREDIT-01: a proof is a test that asserts or a
// guard with a self-test that runs it, and an implementing symbol is one the
// file declares, never text that only a comment or a string carries.
function proofFailures(sources) {
  return failuresFor((state) => {
    state.sources = sources;
  });
}

test('an implementing symbol named only in a comment or a string fails', () => {
  for (const body of [
    '// export function resolveGate() {}\nexport const other = 1;\n',
    "export const label = 'resolveGate';\n",
    "import { resolveGate } from './policy';\nexport const other = 1;\n",
  ]) {
    const failures = proofFailures({ 'apps/web/lib/gate.ts': body });
    assert.ok(
      failures.some((failure) => failure.includes('gate.ts" no longer contains "resolveGate"')),
      `${body}: ${failures.join('\n')}`,
    );
  }
});

test('an implementing file that calls an imported symbol implements it', () => {
  assert.deepEqual(
    proofFailures({
      'apps/web/lib/gate.ts':
        "import { resolveGate } from './policy';\nexport const decision = resolveGate();\n",
    }),
    [],
  );
});

test('a test proof that exists only in a comment, or asserts nothing, fails', () => {
  for (const body of [
    "// describe('the gate table', () => { it('x', () => expect(resolveGate()).toBe('deny')); });\nexport {};\n",
    "const title = 'the gate table';\nit('something else', () => expect(resolveGate()).toBe('deny'));\n",
    "describe('the gate table', () => {\n  it('denies by default', () => {});\n});\n",
    "describe('the gate table', () => {});\n",
  ]) {
    const failures = proofFailures({ 'apps/web/lib/gate.test.ts': body });
    assert.ok(
      failures.some((failure) => failure.includes('test "the gate table"')),
      `${body}: ${failures.join('\n')}`,
    );
  }
});

test('an empty guard, an empty self-test or a self-test that never runs the guard fails', () => {
  for (const [file, body, message] of [
    ['scripts/check-gate.mjs', '', /guard "scripts\/check-gate\.mjs" has no code/],
    [
      'scripts/check-gate.mjs',
      '// if (bad) process.exit(1);\n',
      /guard "scripts\/check-gate\.mjs" has no code/,
    ],
    ['scripts/check-gate.test.mjs', '', /self-test "scripts\/check-gate\.test\.mjs"/],
    [
      'scripts/check-gate.test.mjs',
      "import test from 'node:test';\ntest('passes', () => {});\n",
      /self-test "scripts\/check-gate\.test\.mjs"/,
    ],
    [
      'scripts/check-gate.test.mjs',
      // test-integrity-allow: fixture source text for the guard under test, which must reject it
      "import assert from 'node:assert/strict';\nimport test from 'node:test';\n// runs check-gate.mjs\ntest('passes', () => assert.ok(true));\n",
      /self-test "scripts\/check-gate\.test\.mjs"/,
    ],
  ]) {
    const failures = proofFailures({ [file]: body });
    assert.ok(
      failures.some((failure) => message.test(failure)),
      `${file} <- ${JSON.stringify(body)}: ${failures.join('\n')}`,
    );
  }
});

test('a symbol reference into a workflow or a shell script must be in its code, not a comment', () => {
  const failures = failuresFor((state, write) => {
    state.index.claims[0].implementation.push(
      '.github/workflows/release.yml#RELEASE_SIGNING_KEY',
      'apps/web/public/install.sh#verify_manifest',
    );
    write('.github/workflows/release.yml', 'jobs:\n  build:\n    # RELEASE_SIGNING_KEY is owed\n');
    write('apps/web/public/install.sh', 'verify_manifest() {\n  return 0\n}\n');
  });
  assert.deepEqual(failures, [
    'claim deny-is-enforced: implementing file ".github/workflows/release.yml" no longer contains "RELEASE_SIGNING_KEY"',
  ]);
});

test('a Rust test proof is a test function that asserts, not a name in a comment or a string', () => {
  const RUST_TEST = 'crates/gate/src/lib.rs';
  const NAME = 'denies_by_default';
  const rustProofFailures = (body) =>
    failuresFor((state) => {
      state.index.claims[2].proof = [{ kind: 'test', file: RUST_TEST, name: NAME }];
      state.sources = { [RUST_TEST]: body };
    }).filter((failure) => failure.includes(NAME));
  for (const body of [
    '#[test]\nfn denies_by_default() {\n    assert_eq!(resolve_gate(), "deny");\n}\n',
    [
      '#[cfg(unix)]',
      '#[tokio::test(flavor = "multi_thread")]',
      'async fn denies_by_default() {',
      '    let brace = "}";',
      "    let quote = '\"';",
      '    let raw = r#"} // "#;',
      '    assert!(resolve_gate().is_deny(), "{brace}{quote}{raw}");',
      '}',
      '',
    ].join('\n'),
  ]) {
    assert.deepEqual(rustProofFailures(body), [], body);
  }
  for (const [body, message] of [
    [
      '// #[test]\n// fn denies_by_default() { assert!(resolve_gate().is_deny()); }\n',
      'no longer exists',
    ],
    [
      '/// #[test] fn denies_by_default\n/* #[test]\nfn denies_by_default() { assert!(resolve_gate().is_deny()); } */\n',
      'no longer exists',
    ],
    ['fn denies_by_default() {\n    assert!(resolve_gate().is_deny());\n}\n', 'no longer exists'],
    [
      'const SOURCE: &str = r#"#[test] fn denies_by_default() { assert!(resolve_gate().is_deny()); }"#;\n',
      'no longer exists',
    ],
    [
      '#[test]\nfn denies_by_default() {\n    let _ = resolve_gate();\n    // assert!(resolve_gate().is_deny());\n}\n',
      'asserts nothing',
    ],
    [
      '#[test]\nfn denies_by_default() {\n    let _ = "assert!(resolve_gate().is_deny())";\n}\n#[test]\nfn other() {\n    assert!(resolve_gate().is_deny());\n}\n',
      'asserts nothing',
    ],
  ]) {
    const failures = rustProofFailures(body);
    assert.ok(
      failures.some((failure) => failure.includes(message)),
      `${body}: ${failures.join('\n')}`,
    );
  }
});
