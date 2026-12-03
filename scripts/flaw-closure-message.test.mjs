import assert from 'node:assert/strict';
import { test } from 'node:test';
import { closedFlawIds, idsMissingFromMessage } from './flaw-closure-message.mjs';

const diff = [
  '--- a/audit/registers/known-flaws.md',
  '+++ b/audit/registers/known-flaws.md',
  '@@ -20 +19,0 @@',
  '-| WEB-CLOSED-ROW-01 | High | fixed |',
  '@@ -30 +29 @@',
  '-| WEB-EDITED-ROW-02 | Medium | old wording |',
  '+| WEB-EDITED-ROW-02 | Medium | new wording |',
  '-| id | severity | summary |',
].join('\n');

test('a deleted row is a closure; an edited or moved row is not', () => {
  assert.deepEqual(closedFlawIds(diff), ['WEB-CLOSED-ROW-01']);
});

test('the message must name every closed ID outside comment lines', () => {
  assert.deepEqual(idsMissingFromMessage(['WEB-CLOSED-ROW-01'], 'fix(web): close it\n'), [
    'WEB-CLOSED-ROW-01',
  ]);
  assert.deepEqual(
    idsMissingFromMessage(['WEB-CLOSED-ROW-01'], '# WEB-CLOSED-ROW-01\nfix(web): close it\n'),
    ['WEB-CLOSED-ROW-01'],
  );
  assert.deepEqual(
    idsMissingFromMessage(['WEB-CLOSED-ROW-01'], 'fix(web): close it\n\nCloses WEB-CLOSED-ROW-01.'),
    [],
  );
});

test('a diff that touches no row closes nothing', () => {
  assert.deepEqual(closedFlawIds(''), []);
});
