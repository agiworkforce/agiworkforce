import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  ARTICLES_WITHOUT_FEATURES,
  FREE_LAUNCH_FEATURES,
  UNDOCUMENTED_FREE_CEILING,
  UNDOCUMENTED_FREE_FEATURES,
  readArticleFeatures,
  runHelpFeatureMapCheck,
} from './check-help-feature-map.mjs';

const script = fileURLToPath(new URL('./check-help-feature-map.mjs', import.meta.url));
const tempDirs = [];
test.after(() => {
  for (const dir of tempDirs) fs.rmSync(dir, { recursive: true, force: true });
});

const owed = Object.keys(UNDOCUMENTED_FREE_FEATURES);
const documentedFree = FREE_LAUNCH_FEATURES.filter((id) => !owed.includes(id));

function metadataSource(entries) {
  const lines = Object.entries(entries).map(([doc, ids]) => {
    const options =
      ids === null ? '' : `, { featureIds: [${ids.map((i) => `'${i}'`).join(', ')}] }`;
    return `  '${doc}': metadata('ga', 'user', ALL, PLANS${options}),`;
  });
  return `export const SUPPORT_DOC_METADATA = Object.freeze({\n${lines.join('\n')}\n});\n`;
}

function makeRoot(mutate = () => {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'help-feature-map-'));
  tempDirs.push(root);
  const state = {
    catalogIds: [...FREE_LAUNCH_FEATURES, 'F999-01'],
    implementation: {},
    articles: ['alpha', 'beta', ...Object.keys(ARTICLES_WITHOUT_FEATURES)],
    entries: {
      alpha: documentedFree,
      beta: ['F999-01'],
      ...Object.fromEntries(Object.keys(ARTICLES_WITHOUT_FEATURES).map((doc) => [doc, null])),
    },
  };
  mutate(state);
  const write = (relative, contents) => {
    fs.mkdirSync(path.join(root, path.dirname(relative)), { recursive: true });
    fs.writeFileSync(path.join(root, relative), contents);
  };
  write(
    'knowledge-base/20-features/catalog.json',
    JSON.stringify({
      features: state.catalogIds.map((id) => ({
        id,
        name: id,
        ...(id in state.implementation && state.implementation[id] === undefined
          ? {}
          : { implementation: state.implementation[id] ?? { web: 'built', cli: 'n/a' } }),
      })),
    }),
  );
  for (const dir of state.directories ?? []) {
    fs.mkdirSync(path.join(root, 'apps/web/content/support', dir), { recursive: true });
  }
  for (const doc of state.articles) write(`apps/web/content/support/${doc}.md`, '# a\n');
  write('apps/web/lib/support/doc-metadata.ts', state.source ?? metadataSource(state.entries));
  return root;
}

const failuresFor = (mutate, scope) => runHelpFeatureMapCheck(makeRoot(mutate), scope);

test('a complete mapping passes', () => {
  assert.deepEqual(failuresFor(), []);
});

test('the reader keeps entries apart and tolerates nested calls and a spread option', () => {
  const map = readArticleFeatures(
    `export const SUPPORT_DOC_METADATA = Object.freeze({
  one: metadata('ga', 'user', f(a, b), P, { featureIds: ['F001-01'] }),
  'two-b': metadata(
    'ga',
    'user',
    f(X),
    P,
    { ...OPT, featureIds: ['F002-01', 'F002-02'] },
  ),
  three: metadata('ga', 'user', A, B),
});
`,
  );
  assert.deepEqual(
    [...map],
    [
      ['one', ['F001-01']],
      ['two-b', ['F002-01', 'F002-02']],
      ['three', []],
    ],
  );
});

test('an article naming a feature the catalog does not know fails', () => {
  const failures = failuresFor((s) => {
    s.entries.beta = ['F999-01', 'F123-45'];
  });
  assert.equal(failures.length, 1);
  assert.match(failures[0], /"beta" names F123-45, which .* does not know/);
});

test('a feature id that is not shaped like one fails', () => {
  const failures = failuresFor((s) => {
    s.entries.beta = ['chat-basics'];
  });
  assert.match(failures.join('\n'), /"chat-basics", which is not a feature id/);
});

test('an article with no featureIds fails', () => {
  const failures = failuresFor((s) => {
    s.entries.beta = null;
  });
  assert.match(failures.join('\n'), /"beta" names no featureIds/);
});

test('an article missing from the registry fails', () => {
  const failures = failuresFor((s) => {
    delete s.entries.beta;
  });
  assert.match(failures.join('\n'), /beta\.md: not registered/);
});

test('a registry entry without an article fails', () => {
  const failures = failuresFor((s) => {
    s.entries.gone = ['F999-01'];
  });
  assert.match(failures.join('\n'), /"gone" has no article/);
});

test('a duplicate id in one article fails', () => {
  const failures = failuresFor((s) => {
    s.entries.beta = ['F999-01', 'F999-01'];
  });
  assert.match(failures.join('\n'), /"beta" names F999-01 twice/);
});

test('a Free launch feature no article maps fails', () => {
  const failures = failuresFor((s) => {
    s.entries.alpha = documentedFree.slice(1);
  });
  assert.match(
    failures.join('\n'),
    new RegExp(`Free launch feature ${documentedFree[0]} has no help article`),
  );
});

test('an owed Free feature that an article now documents must leave the owed set', () => {
  // Built from a documented feature, so the case holds when the real owed set is empty.
  const stillOwed = documentedFree[0];
  const failures = failuresFor(
    (s) => {
      s.entries.alpha = [...documentedFree];
    },
    { owed: { [stillOwed]: 'listed as owed for this test' }, owedCeiling: 1 },
  );
  assert.match(failures.join('\n'), new RegExp(`${stillOwed} is documented now`));
});

test('a Free launch feature the catalog dropped fails', () => {
  const failures = failuresFor((s) => {
    s.catalogIds = s.catalogIds.filter((id) => id !== 'F079-01');
    s.entries.alpha = documentedFree.filter((id) => id !== 'F079-01');
  });
  assert.match(failures.join('\n'), /FREE_LAUNCH_FEATURES names F079-01/);
});

test('an unreadable registry is a failure, not a pass', () => {
  const failures = failuresFor((s) => {
    s.source = 'export const OTHER = 1;\n';
  });
  assert.match(failures.join('\n'), /could not be read/);
});

test('a feature the catalog marks missing on every surface fails', () => {
  const failures = failuresFor((s) => {
    s.implementation['F999-01'] = { web: 'missing', cli: 'missing' };
  });
  assert.match(
    failures.join('\n'),
    /"beta" names F999-01, which .* records as built or partial on no surface/,
  );
});

test('a feature with no implementation record fails', () => {
  const failures = failuresFor((s) => {
    s.implementation['F999-01'] = undefined;
  });
  assert.match(
    failures.join('\n'),
    /"beta" names F999-01, which .* built or partial on no surface/,
  );
});

test('a feature whose states the catalog does not use fails', () => {
  const failures = failuresFor((s) => {
    s.implementation['F999-01'] = { web: 'planned', cli: 'n/a' };
  });
  assert.match(
    failures.join('\n'),
    /"beta" names F999-01, which .* built or partial on no surface/,
  );
});

test('a component row that is n/a on every surface passes', () => {
  assert.deepEqual(
    failuresFor((s) => {
      s.implementation['F999-01'] = { web: 'n/a', cli: 'n/a' };
    }),
    [],
  );
});

test('a feature built on one surface and missing on another passes', () => {
  assert.deepEqual(
    failuresFor((s) => {
      s.implementation['F999-01'] = { web: 'built', cli: 'missing' };
    }),
    [],
  );
});

test('a listed article that describes no feature may not name features', () => {
  const [exempt] = Object.keys(ARTICLES_WITHOUT_FEATURES);
  const failures = failuresFor((s) => {
    s.entries[exempt] = ['F999-01'];
  });
  assert.match(failures.join('\n'), new RegExp(`"${exempt}" names featureIds`));
});

test('an article not on the exemption list still needs ids', () => {
  const failures = failuresFor((s) => {
    s.articles.push('gamma');
    s.entries.gamma = null;
  });
  assert.match(failures.join('\n'), /"gamma" names no featureIds/);
});

test('an exemption naming an article that does not exist fails', () => {
  const [exempt] = Object.keys(ARTICLES_WITHOUT_FEATURES);
  const failures = failuresFor((s) => {
    s.articles = s.articles.filter((doc) => doc !== exempt);
    delete s.entries[exempt];
  });
  assert.match(failures.join('\n'), new RegExp(`names "${exempt}", which has no article`));
});

test('a commented-out featureIds does not count', () => {
  const failures = failuresFor((s) => {
    s.source = `export const SUPPORT_DOC_METADATA = Object.freeze({
  alpha: metadata('ga', 'user', A, P, { featureIds: ['F999-01'] }),
  beta: metadata('ga', 'user', A, P, {
    // featureIds: ['F999-01'],
    /* featureIds: ['F999-01'] */
  }),
});
`;
  });
  assert.match(failures.join('\n'), /"beta" names no featureIds/);
});

test('comments inside a real featureIds list do not change the ids read', () => {
  const failures = failuresFor((s) => {
    s.source = `export const SUPPORT_DOC_METADATA = Object.freeze({
  alpha: metadata('ga', 'user', A, P, { featureIds: ['F999-01'] }),
  beta: metadata('ga', 'user', A, P, {
    featureIds: [
      'F999-02', // retired, see F999-04 and [notes]
      /* a block, with a comma */ 'F999-03',
    ],
  }),
});
`;
  });
  const text = failures.join('\n');
  assert.match(text, /"beta" names F999-02, which/);
  assert.match(text, /"beta" names F999-03, which/);
  assert.doesNotMatch(text, /"beta" names F999-04|"beta".*(?:not an id|unreadable)/);
});

test('a spread or constant inside featureIds fails as a non-id', () => {
  const failures = failuresFor((s) => {
    s.source = `export const SUPPORT_DOC_METADATA = Object.freeze({
  alpha: metadata('ga', 'user', A, P, { featureIds: [...OTHER, 'F999-01'] }),
  beta: metadata('ga', 'user', A, P, { featureIds: ["F999-01"] }),
});
`;
  });
  const text = failures.join('\n');
  assert.match(text, /"alpha" names "...OTHER", which is not a feature id/);
  assert.match(text, /"beta" names "\\?"F999-01\\?"", which is not a feature id/);
});

test('a nested directory under the support content fails', () => {
  const failures = failuresFor((s) => {
    s.directories = ['nested'];
  });
  assert.match(failures.join('\n'), /support\/nested: articles live directly/);
});

const readerCases = {
  'an options constant': [`beta: metadata('ga', 'user', A, P, OPTS),`, /OPTS/],
  'a spread after the list': [
    `beta: metadata('ga', 'user', A, P, { featureIds: ['F999-01'], ...OPTS }),`,
    /\.\.\.OPTS/,
  ],
  'a list built with concat': [
    `beta: metadata('ga', 'user', A, P, { featureIds: ['F999-01'].concat(OTHER) }),`,
    /concat/,
  ],
  'a list held in a constant': [`beta: metadata('ga', 'user', A, P, { featureIds: IDS }),`, /IDS/],
  'a shorthand featureIds': [`beta: metadata('ga', 'user', A, P, { featureIds }),`, /featureIds/],
  'a spread with no list beside it': [`beta: metadata('ga', 'user', A, P, { ...OPTS }),`, /OPTS/],
  'a sixth argument': [`beta: metadata('ga', 'user', A, P, {}, OPTS),`, /OPTS/],
};
for (const [label, [entry, pattern]] of Object.entries(readerCases)) {
  test(`${label} on a registered article fails as unreadable`, () => {
    const failures = failuresFor((s) => {
      s.source = `export const SUPPORT_DOC_METADATA = Object.freeze({
  alpha: metadata('ga', 'user', A, P, { featureIds: ['F999-01'] }),
  ${entry}
});
`;
    });
    assert.match(failures.join('\n'), new RegExp(`"beta" names "[^"]*${pattern.source}[^"]*"`));
  });
}

test('an exempt article cannot hide ids in an options constant', () => {
  const [exempt] = Object.keys(ARTICLES_WITHOUT_FEATURES);
  const failures = failuresFor((s) => {
    s.source = `export const SUPPORT_DOC_METADATA = Object.freeze({
  alpha: metadata('ga', 'user', A, P, { featureIds: ['F999-01'] }),
  beta: metadata('ga', 'user', A, P, { featureIds: ['F999-01'] }),
  '${exempt}': metadata('ga', 'user', A, P, OPTS),
});
`;
  });
  assert.match(failures.join('\n'), new RegExp(`"${exempt}" names featureIds`));
});

test('a spread before the list is the pattern the registry uses and passes the reader', () => {
  const map = readArticleFeatures(`export const SUPPORT_DOC_METADATA = Object.freeze({
  one: metadata('ga', 'user', A, P, { ...CONNECTOR_DOC, featureIds: ['F001-01', 'F001-02'] }),
});
`);
  assert.deepEqual([...map], [['one', ['F001-01', 'F001-02']]]);
});

test('an owed feature that is not a Free launch feature fails', () => {
  const failures = failuresFor(() => {}, {
    owed: { ...UNDOCUMENTED_FREE_FEATURES, 'F999-01': 'not in the Free list' },
    owedCeiling: 99,
  });
  assert.match(
    failures.join('\n'),
    /UNDOCUMENTED_FREE_FEATURES names F999-01, which is not a Free/,
  );
});

test('an owed set over its ceiling fails', () => {
  const failures = failuresFor(() => {}, { owedCeiling: owed.length - 1 });
  assert.match(failures.join('\n'), /holds \d+ features, over its ceiling of/);
});

test('the ceiling holds the set the guard ships with', () => {
  assert.ok(owed.length <= UNDOCUMENTED_FREE_CEILING);
});

test('a missing catalog, registry or content directory is a failure, not a pass', () => {
  for (const relative of [
    'knowledge-base/20-features/catalog.json',
    'apps/web/lib/support/doc-metadata.ts',
    'apps/web/content/support',
  ]) {
    const root = makeRoot();
    fs.rmSync(path.join(root, relative), { recursive: true, force: true });
    const failures = runHelpFeatureMapCheck(root);
    assert.equal(failures.length, 1, relative);
    assert.match(failures[0], /does not exist/);
  }
});

test('the command exits 1 with the problems on a bad tree and 0 on a good one', () => {
  const good = spawnSync(process.execPath, [script, '--root', makeRoot()], { encoding: 'utf8' });
  assert.equal(good.status, 0, good.stderr);
  assert.match(good.stdout, /Free launch features documented/);
  const bad = spawnSync(
    process.execPath,
    [script, '--root', makeRoot((s) => delete s.entries.beta)],
    { encoding: 'utf8' },
  );
  assert.equal(bad.status, 1);
  assert.match(bad.stderr, /beta\.md: not registered/);
});

test('the real tree passes', () => {
  assert.deepEqual(runHelpFeatureMapCheck(), []);
});
