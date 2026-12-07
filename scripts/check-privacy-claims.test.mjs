import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

import {
  CONSENT_CENTRE,
  CONSENT_SIGNALS,
  COOKIES_PAGE,
  COOKIE_CONSENT,
  STORAGE_TABLE_TEST,
  publishedCopy,
  runPrivacyClaimsCheck,
  withoutInertText,
} from './check-privacy-claims.mjs';
import { makeTempDir } from './lib/test-temp-dir.mjs';

const COOKIE_CONSENT_COMPONENT = 'apps/web/shared/components/CookieConsent.tsx';

const SENTENCES = [
  'We honour Global Privacy Control',
  'That refusal wins over an acceptance stored in this browser',
  'the analytics switch in cookie preferences is shown off and locked',
  'the product-update list in the consent centre',
  'it never touches the strictly necessary cookies in the table above',
  'Do Not Track is a separate, older header with no agreed meaning and we still do not read it',
  'A test now derives the list from the code',
];

function tree() {
  return {
    [COOKIES_PAGE]: `<Prose>
      <strong>${SENTENCES[0]}.</strong> ${SENTENCES[1]}, and ${SENTENCES[2]} with the
      reason beside it, covering analytics and ${SENTENCES[3]}.
    </Prose>
    <Prose size="sm">What it does not do: ${SENTENCES[4]}. ${SENTENCES[5]}.</Prose>
    <Prose size="sm">${SENTENCES[6]}, so the table cannot fall behind it.</Prose>
`,
    [CONSENT_SIGNALS]: `export const GLOBAL_PRIVACY_CONTROL_HEADER = 'sec-gpc';
export const NON_ESSENTIAL = PURPOSES.filter((p) => !p.necessaryForRequest);
export function readBrowserGlobalPrivacyControl() {
  return navigator.globalPrivacyControl === true;
}
export function readHeader(headers) {
  return headers.get(GLOBAL_PRIVACY_CONTROL_HEADER) === '1';
}
`,
    [COOKIE_CONSENT]: `import { readBrowserGlobalPrivacyControl } from '@/lib/consent-signals';
export function readCookiePreferences() {
  if (isAnalyticsLockedByOptOutSignal()) return NECESSARY_ONLY_PREFERENCES;
  return null;
}
`,
    [COOKIE_CONSENT_COMPONENT]: `<Switch disabled={optedOutBySignal} />`,
    [CONSENT_CENTRE]: `import { isNonEssentialConsentPurpose } from '@/lib/consent-signals';`,
    [STORAGE_TABLE_TEST]: `it('names, or covers by prefix, every key the app writes', () => {});
`,
  };
}

function write(files) {
  const root = makeTempDir('privacy-claims-');
  for (const [relative, contents] of Object.entries(files)) {
    const target = path.join(root, relative);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, contents);
  }
  return root;
}

function failuresFor(mutate) {
  const files = tree();
  mutate(files);
  return runPrivacyClaimsCheck(write(files));
}

test('a tree where copy and code agree passes', () => {
  assert.deepEqual(
    failuresFor(() => {}),
    [],
  );
});

test('published copy is read through its JSX entities', () => {
  assert.match(publishedCopy('<strong>We honour&nbsp;GPC.</strong>'), /We honour GPC\./);
});

test('removing the sentence from the page fails', () => {
  const failures = failuresFor((files) => {
    files[COOKIES_PAGE] = files[COOKIES_PAGE].replace(SENTENCES[0], 'We read no such signal');
  });
  assert.equal(failures.length, 1);
  assert.match(failures[0], /no longer states "We honour Global Privacy Control"/);
});

test('removing the code that honours the signal fails', () => {
  const failures = failuresFor((files) => {
    files[COOKIE_CONSENT] = files[COOKIE_CONSENT].replace(
      /readBrowserGlobalPrivacyControl/g,
      'alwaysFalse',
    );
  });
  assert.equal(failures.length, 1);
  assert.match(failures[0], /consent resolution consults the signal/);
});

test('letting a stored acceptance win again fails', () => {
  const failures = failuresFor((files) => {
    files[COOKIE_CONSENT] = files[COOKIE_CONSENT].replace(
      'if (isAnalyticsLockedByOptOutSignal()) return NECESSARY_ONLY_PREFERENCES;',
      '',
    );
  });
  assert.equal(failures.length, 1);
  assert.match(failures[0], /the stored record is overridden on read/);
});

test('unlocking the analytics switch while the page says it is locked fails', () => {
  const failures = failuresFor((files) => {
    files[COOKIE_CONSENT_COMPONENT] = '<Switch />';
  });
  assert.equal(failures.length, 1);
  assert.match(failures[0], /the switch is locked/);
});

test('dropping the signal from the consent centre fails', () => {
  const failures = failuresFor((files) => {
    files[CONSENT_CENTRE] = 'import nothing;';
  });
  assert.equal(failures.length, 1);
  assert.match(failures[0], /non-essential purposes/);
});

test('refusing a purpose the request needs, against what the page promises, fails', () => {
  const failures = failuresFor((files) => {
    files[CONSENT_SIGNALS] = files[CONSENT_SIGNALS].replace(/necessaryForRequest/g, 'anything');
  });
  assert.equal(failures.length, 1);
  assert.match(failures[0], /only purposes that are not necessary are refused/);
});

test('starting to read Do Not Track while the page says it is not read fails', () => {
  const failures = failuresFor((files) => {
    files[CONSENT_SIGNALS] += `export const DNT = 'dnt';\n`;
  });
  assert.equal(failures.length, 1);
  assert.match(failures[0], /says the "dnt" signal is not read/);
});

test('a missing file is reported rather than silently passing', () => {
  const files = tree();
  delete files[CONSENT_SIGNALS];
  const failures = runPrivacyClaimsCheck(write(files));
  assert.ok(failures.some((failure) => failure.includes('does not exist')));
});

test('claiming a derived storage table with no such test fails', () => {
  const failures = failuresFor((files) => {
    files[STORAGE_TABLE_TEST] = "it('something else entirely', () => {});\n";
  });
  assert.equal(failures.length, 1);
  assert.match(failures[0], /the device-storage table is derived from the keys the app writes/);
});

// AUDIT-PRIVACY-CLAIM-INERT-BACKING-01: a sentence is published only when the page
// renders it, and a code path backs it only when the code, not a comment, has it.
const BACKED_FILES = [
  CONSENT_SIGNALS,
  COOKIE_CONSENT,
  COOKIE_CONSENT_COMPONENT,
  CONSENT_CENTRE,
  STORAGE_TABLE_TEST,
];

test('backing that survives only as a comment is not backing', () => {
  for (const file of BACKED_FILES) {
    for (const comment of [
      (source) => source.replace(/^/gm, '// '),
      (source) => `/*\n${source}\n*/\nexport {};\n`,
    ]) {
      const failures = failuresFor((files) => {
        files[file] = file.endsWith('.tsx') ? `{/* ${files[file]} */}` : comment(files[file]);
      });
      assert.ok(failures.length > 0, `${file} backed the page from a comment`);
      assert.ok(
        failures.every((failure) => failure.includes(file)),
        failures.join('\n'),
      );
    }
  }
});

test('a sentence the page carries only in a comment is not published', () => {
  const failures = failuresFor((files) => {
    files[COOKIES_PAGE] = files[COOKIES_PAGE].replace(
      `<strong>${SENTENCES[0]}.</strong>`,
      `{/* <strong>${SENTENCES[0]}.</strong> */}`,
    );
  });
  assert.equal(failures.length, 1);
  assert.match(failures[0], /no longer states "We honour Global Privacy Control"/);
});

test('a comment on the page does not hide a published sentence', () => {
  assert.deepEqual(
    failuresFor((files) => {
      files[COOKIES_PAGE] = `{/* reviewed with legal */}\n${files[COOKIES_PAGE]}`;
    }),
    [],
  );
});

// AUDIT-PRIVACY-CLAIM-INERT-BACKING-01: a string that runs nothing is not behaviour.
test('a backing file reduced to one dead string literal backs nothing', () => {
  for (const file of [
    CONSENT_SIGNALS,
    COOKIE_CONSENT,
    COOKIE_CONSENT_COMPONENT,
    CONSENT_CENTRE,
    STORAGE_TABLE_TEST,
  ]) {
    const failures = failuresFor((files) => {
      files[file] = `'${files[file].replace(/'/g, '').replace(/\s+/g, ' ')}';\n`;
    });
    assert.ok(failures.length > 0, `${file} backed the page from a dead string`);
    assert.ok(
      failures.every((failure) => failure.includes(file)),
      failures.join('\n'),
    );
  }
});

test('a needle held only by a local constant nothing reads backs nothing', () => {
  const failures = failuresFor((files) => {
    files[COOKIE_CONSENT] =
      `const dead = 'isAnalyticsLockedByOptOutSignal()) return NECESSARY_ONLY_PREFERENCES readBrowserGlobalPrivacyControl';\n`;
  });
  assert.ok(failures.length > 0);
});

test('a string a program actually reads still counts', () => {
  assert.match(
    withoutInertText(`const header = 'sec-gpc';\nexport const get = () => header;\n`, 'x.ts'),
    /sec-gpc/,
  );
  assert.doesNotMatch(withoutInertText(`'sec-gpc';\nconst dead = 'sec-gpc';\n`, 'x.ts'), /sec-gpc/);
});

test('an exported constant holding every needle that nothing in the file reads backs nothing', () => {
  const failures = failuresFor((files) => {
    files[CONSENT_SIGNALS] =
      `export const note = 'sec-gpc globalPrivacyControl necessaryForRequest';\n`;
  });
  assert.ok(failures.some((failure) => failure.includes('the header name is read')));
});

test('a needle written as void, a property read or an unread data constant backs nothing', () => {
  for (const dead of [
    `void 'sec-gpc';`,
    `'sec-gpc'.length;`,
    `const dead = ['sec-gpc'];`,
    `const dead = { header: 'sec-gpc' };`,
    `(('sec-gpc'));`,
    `export const dead = ['sec-gpc'].map;`,
  ]) {
    assert.doesNotMatch(withoutInertText(`${dead}\n`, 'x.ts'), /sec-gpc/, dead);
  }
});

test('a needle inside code that runs is kept', () => {
  for (const live of [
    `export function read(r) { return r.headers.get('sec-gpc'); }`,
    `const header = ['sec-gpc'];\nexport const get = () => header;`,
    `register('sec-gpc');`,
    `export const handler = () => 'sec-gpc';`,
  ]) {
    assert.match(withoutInertText(`${live}\n`, 'x.ts'), /sec-gpc/, live);
  }
});
