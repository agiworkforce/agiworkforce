// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createScriptedAgentRun } from './fixtures/scripted-agent-run';

const run = await vi.hoisted(async () =>
  (await import('./fixtures/scripted-agent-run')).createScriptedAgentRun(),
);

import { runAgentLoop } from '../src/features/computer-use/agentLoop';
import { createDomElementReader } from '../src/features/content/elementReader';

type Scripted = ReturnType<typeof createScriptedAgentRun>;
const TAB = 42;
const KEY = `ghp_${'a1B2c3D4e5F6'.repeat(3)}`;

beforeEach(() => (run as Scripted).reset());
afterEach(() => document.body.replaceChildren());

function sentToModel(): string {
  return JSON.stringify(run.requests.map((request) => request.messages));
}

describe('what the model reads of a field', () => {
  it('never sends a key a person keeps in an ordinary field', async () => {
    const { document } = run.page(
      '<title>Webhook</title><input name="item" aria-label="Name"><textarea name="notes" aria-label="Notes"></textarea>',
    );
    document.querySelector('textarea')!.value = `deploy with ${KEY}`;
    run.model([
      { calls: [['type', { index: 2, text: ' today', commits: 'none' }]] },
      { calls: [['read_dom', {}]] },
      { text: 'Done.' },
    ]);
    await runAgentLoop('Add the word today to the notes', TAB);
    expect(document.querySelector('textarea')!.value).toContain(KEY);
    expect(sentToModel()).toContain('deploy with');
    expect(sentToModel()).not.toContain(KEY);
  });

  it.each([
    ['name="client_secret"', 'x91-plain-words'],
    ['aria-label="Access token"', 'x91-plain-words'],
    ['placeholder="Recovery phrase"', 'ripple cousin talent'],
  ])('says only that a field with %s is filled', async (attribute, value) => {
    const { document } = run.page(`<title>Keys</title><input ${attribute}>`);
    document.querySelector('input')!.value = value;
    run.model([{ calls: [['read_dom', {}]] }, { text: 'Done.' }]);
    await runAgentLoop('What is on this page?', TAB);
    expect(sentToModel()).toContain('filled, value hidden');
    expect(sentToModel()).not.toContain(value);
  });

  it('still lets a credential the person asked for be typed', () => {
    document.body.innerHTML = '<input name="client_secret">';
    const field = document.querySelector('input')!;
    const reader = createDomElementReader();
    expect(reader.isSensitiveField(field)).toBe(true);
    expect(reader.isProtectedToType(field)).toBe(false);
  });
});
