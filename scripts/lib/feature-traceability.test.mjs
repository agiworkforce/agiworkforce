import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  documentErrors,
  renderFeatureTraceability,
  traceFeatures,
} from './feature-traceability.mjs';

const entry = (over = {}) => ({
  objective: 'launch',
  requirements: ['docs/product/requirements.md'],
  architecture: ['docs/architecture/chat.md#stream'],
  contracts: ['packages/contracts/chat.ts'],
  security: ['docs/security/security.md'],
  qa: ['docs/qa/chat.md'],
  runbooks: { notNeeded: 'nothing to operate' },
  events: ['first_chat'],
  ...over,
});
const sources = (over = {}) => ({
  features: [{ id: 'chat', label: 'Chat', ledgerItems: ['S1.01', 'S1.02'] }],
  documents: {
    objectives: { launch: { label: 'Free launch', what: 'Free for everyone', owner: 'PLAN.md' } },
    features: { chat: entry() },
  },
  catalog: [{ id: 'F001-01', requirement_items: ['S1.01'] }],
  articles: new Map([
    ['chats', ['F001-01']],
    ['billing', ['F002-01']],
  ]),
  events: new Set(['first_chat']),
  itemsWithCriterion: new Set(['S1.01']),
  passed: new Set(['S1.02']),
  edges: { implemented_by: new Set(['F001-01']), tested_by: new Set() },
  exists: () => true,
  ...over,
});
const withEntry = (over) => {
  const base = sources();
  base.documents.features.chat = entry(over);
  return base;
};

test('a link counts only when a file, item or article really holds it', () => {
  const [row] = traceFeatures(sources());
  assert.deepEqual(row.articles, ['chats']);
  assert.equal(row.steps.code, true);
  assert.equal(row.steps.tests, false);
  assert.equal(row.steps.evidence, true);
  assert.equal(row.steps.runbooks, null);
});

test('an empty list is a gap and a reason is not', () => {
  const page = renderFeatureTraceability(withEntry({ security: [] }));
  assert.match(page, /- Security: \*\*gap\*\*/);
  assert.match(page, /\| Security \| 1 \| Chat \|/);
  assert.match(page, /\| Runbook \| 0 \| none \|/);
  assert.match(page, /- Runbook: not needed: nothing to operate/);
});

test('a feature with no entry, and an entry for no feature, are refused', () => {
  const base = sources();
  base.documents.features = { gone: entry() };
  assert.deepEqual(documentErrors(base).length, 2);
  assert.throws(() => renderFeatureTraceability(base), /gone is not a feature/);
});

test('a missing file, an unknown event and a silent step are refused', () => {
  const missing = { ...sources(), exists: (file) => file !== 'docs/architecture/chat.md' };
  assert.match(documentErrors(missing).join(), /chat\.md#stream does not exist/);
  assert.match(documentErrors(withEntry({ events: ['nope'] })).join(), /nope does not exist/);
  assert.match(documentErrors(withEntry({ qa: undefined })).join(), /use \[\] for a gap/);
  assert.match(documentErrors(withEntry({ qa: { notNeeded: '' } })).join(), /say in notNeeded why/);
});
