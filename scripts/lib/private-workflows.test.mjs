import assert from 'node:assert/strict';
import test from 'node:test';

import { parse } from 'yaml';

import { readWorkflows } from './ci-runners.mjs';
import {
  PUBLIC_OR_BY_HAND,
  checkPrivateWorkflows,
  jobsThatStart,
  loadPrivateWorkflows,
  privateWorkflowErrors,
} from './private-workflows.mjs';

const config = { byHand: ['a.yml'], switchedOff: {}, unchanged: {} };
const workflow = (first, last = 'always()', dispatch = true) => `
on:
  push:
  schedule:
    - cron: '0 0 * * 1'
${dispatch ? '  workflow_dispatch:\n' : ''}
jobs:
  scope:
    ${first ? `if: ${first}` : 'name: scope'}
  lane:
    needs: scope
  verdict:
    needs: [scope, lane]
    if: ${last}
`;

test('no check of this repository starts by itself once it is private', () => {
  assert.deepEqual(checkPrivateWorkflows(), []);
});

test('the same jobs start as before while the repository is public', () => {
  const { byHand } = loadPrivateWorkflows();
  for (const { file, text } of readWorkflows().filter((entry) => byHand.includes(entry.file))) {
    const document = parse(text);
    for (const event of ['push', 'pull_request', 'schedule', 'merge_group']) {
      if (!Object.hasOwn(document.on, event)) continue;
      assert.ok(jobsThatStart(document, { event, isPrivate: false }).length, `${file} ${event}`);
    }
    assert.ok(
      jobsThatStart(document, { event: 'workflow_dispatch', isPrivate: true }).length,
      `${file} by hand`,
    );
  }
});

test('an unguarded first job and an unguarded always() job are both found', () => {
  const errors = (text) => privateWorkflowErrors([{ file: 'a.yml', text }], config);
  const closed = `always() && (${PUBLIC_OR_BY_HAND})`;
  assert.deepEqual(errors(workflow(PUBLIC_OR_BY_HAND, closed)), []);
  assert.match(errors(workflow('', closed)).join('\n'), /scope, lane would run on push/);
  assert.match(errors(workflow(PUBLIC_OR_BY_HAND)).join('\n'), /verdict would run on schedule/);
  assert.match(
    errors(workflow(PUBLIC_OR_BY_HAND, closed, false)).join('\n'),
    /cannot run it at all/,
  );
});

test('every workflow file is in exactly one list', () => {
  const files = [
    { file: 'a.yml', text: workflow(PUBLIC_OR_BY_HAND, `always() && (${PUBLIC_OR_BY_HAND})`) },
    { file: 'new.yml', text: workflow('') },
  ];
  assert.match(
    privateWorkflowErrors(files, config).join('\n'),
    /must name new\.yml in exactly one list/,
  );
  assert.match(
    privateWorkflowErrors(files.slice(0, 1), {
      ...config,
      unchanged: { 'gone.yml': 'release' },
    }).join(),
    /names gone\.yml, which is gone/,
  );
});
