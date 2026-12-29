// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createScriptedAgentRun } from './fixtures/scripted-agent-run';

const run = await vi.hoisted(async () =>
  (await import('./fixtures/scripted-agent-run')).createScriptedAgentRun(),
);

import { runAgentLoop, type AgentLoopStep } from '../src/features/computer-use/agentLoop';
import {
  createDomElementReader,
  ELEMENT_LABEL_MAX_CHARS,
  shortenPageText,
} from '../src/features/content/elementReader';
import { buildComputerUsePanel } from '../src/features/side-panel/computerUsePanel';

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

  // Ten characters of a key are not known as one any more, so none of it may be left at a cut.
  const PART = KEY.slice(0, 10);
  const before = (characters: number) => 'plain words '.repeat(200).slice(0, characters - 10);

  it.each<[string, string, (document: Document) => void]>([
    [
      'a field',
      '<textarea name="notes" aria-label="Notes"></textarea>',
      (document) => {
        document.querySelector('textarea')!.value = `${before(119)}${KEY}`;
      },
    ],
    [
      'the address of a link',
      `<a href="https://example.com/${'a'.repeat(80)}/?k=${KEY}">Open</a>`,
      () => undefined,
    ],
    [
      'the name of a control',
      `<button>${before(ELEMENT_LABEL_MAX_CHARS - 1)}${KEY}</button>`,
      () => undefined,
    ],
    ['a status line', `<output>${before(159)}${KEY}</output>`, () => undefined],
  ])('leaves no part of a key that is cut in %s', async (_where, html, fill) => {
    const { document } = run.page(`<title>Notes</title>${html}`);
    fill(document);
    run.model([{ calls: [['read_dom', {}]] }, { text: 'Done.' }]);
    await runAgentLoop('What is on this page?', TAB);
    // The page's own text is redacted whole, so only the shortened line could hold a part.
    expect(sentToModel()).not.toContain(PART);
    expect(sentToModel()).toContain('…');
  });

  it('leaves no part of a key where one part of a long page ends and the next begins', async () => {
    run.page(`<title>Notes</title><p>${`word ${KEY} `.repeat(1_500)}</p>`);
    run.model([
      { calls: [['read_dom', {}]] },
      { calls: [['read_dom', { start: 25 }]] },
      { text: 'Done.' },
    ]);
    await runAgentLoop('What is on this page?', TAB);
    const reads = run.toolResults(run.requests.at(-1)!).filter((read) => read.includes('Read on'));
    expect(reads).toHaveLength(2);
    for (const read of reads)
      expect(read.replaceAll('[REDACTED]', '')).not.toMatch(/ghp_|a1B2|e5F6/u);
  });

  it('leaves no part of a key that is cut in what a field holds after typing', async () => {
    const { document } = run.page('<title>Notes</title><textarea aria-label="Notes"></textarea>');
    document.querySelector('textarea')!.value = `${before(119)}${KEY}`;
    run.model([
      { calls: [['type', { index: 1, text: ' end', commits: 'none' }]] },
      { text: 'Done.' },
    ]);
    await runAgentLoop('Add the word end', TAB);
    expect(sentToModel()).toContain('now holds');
    expect(sentToModel()).not.toContain(PART);
  });

  it('shortens words, addresses and text without spaces without losing what is whole', () => {
    expect(shortenPageText('one two three', 10)).toBe('one two …');
    expect(shortenPageText('one two', 10)).toBe('one two');
    expect(shortenPageText('漢字'.repeat(10), 10)).toBe(`${'漢字'.repeat(4)}漢…`);
    expect(shortenPageText('https://a.example/one/two/three', 28)).toBe(
      'https://a.example/one/two/…',
    );
    expect(shortenPageText('https://a.example/one?a=1&token=abcdef', 36)).toBe(
      'https://a.example/one?a=1&…',
    );
    expect(shortenPageText('https://me:secret-word@a.example/', 20)).toBe('…');
  });

  it('sends a screenshot whole, even when its text form holds the letters of a key', async () => {
    const image = `iVBORw0KGgoAIza${'B7'.repeat(20)}`;
    const send = run.chrome.debugger.sendCommand;
    run.chrome.debugger.sendCommand = (target, method, params, callback) =>
      method === 'Page.captureScreenshot'
        ? callback({ data: image })
        : send(target, method, params, callback);
    try {
      run.model([{ calls: [['screenshot', {}]] }, { text: 'Done.' }]);
      await runAgentLoop('Look at the page', TAB);
    } finally {
      run.chrome.debugger.sendCommand = send;
    }
    expect(run.toolResults(run.requests.at(-1)!).join()).not.toContain('[REDACTED]');
    expect(sentToModel()).toContain(image);
  });

  it('still lets a credential the person asked for be typed', () => {
    document.body.innerHTML = '<input name="client_secret">';
    const field = document.querySelector('input')!;
    const reader = createDomElementReader();
    expect(reader.isSensitiveField(field)).toBe(true);
    expect(reader.isProtectedToType(field)).toBe(false);
  });
});

describe('what the step list shows of typed text', () => {
  beforeEach(() => {
    vi.stubGlobal('chrome', { ...chrome, i18n: { getMessage: (key: string) => key } });
  });

  it('names neither the typed text nor a character typed as a key', async () => {
    const { document } = run.page('<title>Request</title><input name="item" aria-label="Name">');
    const steps: AgentLoopStep[] = [];
    run.model([
      { calls: [['type', { index: 1, text: 'Zebrafish', commits: 'none' }]] },
      { calls: [['press_key', { key: 'q', index: 1, commits: 'none' }]] },
      { text: 'Done.' },
    ]);
    await runAgentLoop('Fill the name', TAB, { onProgress: (step) => steps.push(step) });
    expect(document.querySelector('input')!.value).toContain('Zebrafish');
    const results = steps.filter((step) => step.kind === 'tool_result');
    expect(results.map((step) => step.toolName)).toEqual(['type', 'press_key']);
    expect(results[0]!.toolResult).toContain('retained the input');
    expect(JSON.stringify(results)).not.toContain('Zebrafish');
    expect(results[1]!.toolResult).not.toContain('Pressed q');
    // The model still reads what the field holds, so it does not type there again.
    expect(run.toolResults(run.requests.at(-1)!)[0]).toContain('now holds "Zebrafish"');

    const panel = buildComputerUsePanel();
    for (const step of steps) panel.appendStep(step);
    const shown = [...panel.panelEl.querySelectorAll('.sp-cu-step')]
      .slice(0, 4)
      .map((step) => step.textContent)
      .join('\n');
    expect(shown).not.toContain('Zebrafish');
    expect(shown).not.toMatch(/key: q|Pressed q/u);
  });
});
