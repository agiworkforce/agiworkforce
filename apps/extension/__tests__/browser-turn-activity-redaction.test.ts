/**
 * EXT-TYPED-SECRET-IN-ACTIVITY-01. Browser activity is stored with the chat, so
 * nothing a run types into a page may reach it, whichever tool enters the text.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  BrowserRunActivityTranslator,
  describeBrowserStep,
  redactBrowserTypingActivity,
} from '../src/features/computer-use/browserTurnActivity';
import type { AgentLoopStep } from '../src/features/computer-use/agentLoop';

const catalog = JSON.parse(
  readFileSync(
    join(dirname(fileURLToPath(import.meta.url)), '..', '_locales', 'en', 'messages.json'),
    'utf8',
  ),
) as Record<string, { message: string; placeholders?: Record<string, { content: string }> }>;

function getMessage(key: string, substitutions: string[] = []): string {
  const entry = catalog[key];
  if (!entry) return '';
  return entry.message.replace(/\$([A-Za-z0-9_]+)\$/g, (_match, name: string) =>
    (entry.placeholders?.[name.toLowerCase()]?.content ?? '').replace(
      /\$(\d)/g,
      (_digit, index: string) => substitutions[Number(index) - 1] ?? '',
    ),
  );
}

beforeEach(() => {
  (globalThis as { chrome?: unknown }).chrome = {
    i18n: { getMessage, getUILanguage: () => 'en' },
  };
});
afterEach(() => {
  delete (globalThis as { chrome?: unknown }).chrome;
});

function run(toolName: string, toolArgs: Record<string, unknown>, toolResult: string) {
  const translator = new BrowserRunActivityTranslator('run-1');
  const call: AgentLoopStep = { kind: 'tool_call', stepNumber: 1, toolName, toolArgs };
  const result: AgentLoopStep = {
    kind: 'tool_result',
    stepNumber: 1,
    toolName,
    toolResult,
    actionOutcome: { status: 'succeeded' },
  } as AgentLoopStep;
  return [...translator.step(call), ...translator.step(result)];
}

describe('browser activity never keeps what a run typed', () => {
  it('drops the text of a type step from its start and its result', () => {
    const events = run('type', { index: 3, text: 'hunter2-secret' }, 'Typed: "hunter2-secret"');

    expect(JSON.stringify(events)).not.toContain('hunter2-secret');
    expect(events[0]).toMatchObject({ summary: 'Typing', input: null });
    expect(events[1]).toMatchObject({ output: null });
  });

  it.each([
    ['a letter', { key: 'p' }],
    ['a digit', { key: '7' }],
    ['a capital with Shift', { key: 'Q', modifiers: ['Shift'] }],
    ['a symbol', { key: '#' }],
    ['a letter with null modifiers', { key: 'p', modifiers: null }],
  ])('treats pressing %s as typing and keeps the character out of the activity', (_label, args) => {
    const events = run('press_key', args, `Pressed ${String(args.key)}`);

    expect(JSON.stringify(events)).not.toMatch(/Press(ing|ed) [^"]*\b/);
    expect(events[0]).toMatchObject({ summary: 'Typing', input: null });
    expect(events[1]).toMatchObject({ output: null });
    expect(describeBrowserStep('press_key', args)).toBe('Typing');
  });

  it.each([
    ['Enter', { key: 'Enter' }, 'Pressing Enter'],
    ['Tab', { key: 'Tab' }, 'Pressing Tab'],
    ['a function key', { key: 'F5' }, 'Pressing F5'],
  ])('still names the %s key a run presses', (_label, args, summary) => {
    const events = run('press_key', args, `Pressed ${String(args.key)}`);

    expect(events[0]).toMatchObject({ summary });
    expect(events[1]).toMatchObject({ output: `Pressed ${String(args.key)}` });
  });

  it('does not let one typed key hide the output of a later named key', () => {
    const translator = new BrowserRunActivityTranslator('run-2');
    translator.step({
      kind: 'tool_call',
      stepNumber: 1,
      toolName: 'press_key',
      toolArgs: { key: 'x' },
    });
    translator.step({
      kind: 'tool_result',
      stepNumber: 1,
      toolName: 'press_key',
      toolResult: 'Pressed x',
    });
    translator.step({
      kind: 'tool_call',
      stepNumber: 2,
      toolName: 'press_key',
      toolArgs: { key: 'Enter' },
    });
    const end = translator.step({
      kind: 'tool_result',
      stepNumber: 2,
      toolName: 'press_key',
      toolResult: 'Pressed Enter',
    });

    expect(end[0]).toMatchObject({ output: 'Pressed Enter' });
  });

  describe('a run the panel takes over', () => {
    const pressStart = (toolCallId: string, summary: string) => ({
      type: 'tool-execution-start' as const,
      toolCallId,
      name: 'press_key',
      category: 'computer-use' as const,
      summary,
      input: null,
    });
    const pressResult = (stepNumber: number, toolResult: string): AgentLoopStep => ({
      kind: 'tool_result',
      stepNumber,
      toolName: 'press_key',
      toolResult,
    });

    it.each([
      ['a typed character', 'Typing'],
      ['a named key', 'Pressing Enter'],
      ['other words', 'Appuyer sur Entrée'],
    ])(
      'drops the output of a key press still open at takeover whose start says %s',
      (_label, summary) => {
        const translator = BrowserRunActivityTranslator.resuming('run-3', [
          pressStart('run-3:1', summary),
        ]);

        const end = translator.step(pressResult(1, 'Pressed p'));

        expect(end[0]).toMatchObject({ toolCallId: 'run-3:1', output: null });
        expect(JSON.stringify(end)).not.toContain('Pressed');
      },
    );

    it('drops the output of a named key the resumed translator starts, keeping what its start says', () => {
      const translator = BrowserRunActivityTranslator.resuming('run-4', [
        pressStart('run-4:1', 'Typing'),
        {
          type: 'tool-execution-end',
          toolCallId: 'run-4:1',
          name: 'press_key',
          output: null,
          isError: false,
        },
      ]);

      const start = translator.step({
        kind: 'tool_call',
        stepNumber: 2,
        toolName: 'press_key',
        toolArgs: { key: 'Enter' },
      });
      const end = translator.step(pressResult(2, 'Pressed Enter'));

      expect(start[0]).toMatchObject({ toolCallId: 'run-4:2', summary: 'Pressing Enter' });
      expect(end[0]).toMatchObject({ toolCallId: 'run-4:2', output: null, isError: false });
    });

    it('never saves a typed character when a press it took over as open had already ended', () => {
      const translator = BrowserRunActivityTranslator.resuming('run-9', [
        pressStart('run-9:1', 'Pressing Enter'),
      ]);

      const saved = [
        ...translator.step({
          kind: 'tool_call',
          stepNumber: 2,
          toolName: 'press_key',
          toolArgs: { key: 'Enter' },
        }),
        ...translator.step(pressResult(2, 'Pressed Enter')),
        ...translator.step({
          kind: 'tool_call',
          stepNumber: 3,
          toolName: 'press_key',
          toolArgs: { key: 'x' },
        }),
        ...translator.step(pressResult(3, 'Pressed x')),
      ];

      expect(JSON.stringify(saved)).not.toContain('Pressed');
      expect(saved.filter((event) => event.type === 'tool-execution-end')).toEqual([
        expect.objectContaining({ toolCallId: 'run-9:1', output: null }),
        expect.objectContaining({ toolCallId: 'run-9:2', output: null }),
        expect.objectContaining({ toolCallId: 'run-9:3', output: null }),
      ]);
    });

    it('gives each result to its own step when a step it took over as open had already ended', () => {
      const click = (stepNumber: number) =>
        ({ kind: 'tool_call', stepNumber, toolName: 'click', toolArgs: { index: 1 } }) as const;
      const translator = BrowserRunActivityTranslator.resuming('run-12', [
        {
          type: 'tool-execution-start',
          toolCallId: 'run-12:1',
          name: 'click',
          category: 'computer-use',
          summary: 'Clicking',
          input: null,
        },
      ]);

      const ends = [
        ...translator.step(click(2)),
        ...translator.step({
          kind: 'tool_result',
          stepNumber: 2,
          toolName: 'click',
          toolResult: 'Clicked Save',
        }),
        ...translator.step(click(3)),
        ...translator.step({
          kind: 'error',
          stepNumber: 3,
          toolName: 'click',
          errorMessage: 'Nothing there',
        }),
      ].filter((event) => event.type === 'tool-execution-end');

      expect(ends).toEqual([
        expect.objectContaining({ toolCallId: 'run-12:1', output: null, isError: false }),
        expect.objectContaining({
          toolCallId: 'run-12:2',
          output: 'Clicked Save',
          isError: false,
        }),
        expect.objectContaining({
          toolCallId: 'run-12:3',
          output: 'Nothing there',
          isError: true,
        }),
      ]);
    });

    it('never saves a typed character when it took over the same open press twice', () => {
      const translator = BrowserRunActivityTranslator.resuming('run-10', [
        pressStart('run-10:1', 'Pressing Enter'),
        pressStart('run-10:1', 'Pressing Enter'),
      ]);

      const saved = [
        ...translator.step(pressResult(1, 'Pressed a')),
        ...translator.step({
          kind: 'tool_call',
          stepNumber: 2,
          toolName: 'press_key',
          toolArgs: { key: 'x' },
        }),
        ...translator.step(pressResult(2, 'Pressed x')),
      ];

      expect(JSON.stringify(saved)).not.toContain('Pressed');
      expect(saved.filter((event) => event.type === 'tool-execution-end')).toEqual([
        expect.objectContaining({ toolCallId: 'run-10:1', output: null }),
        expect.objectContaining({ toolCallId: 'run-10:2', output: null }),
      ]);
    });

    it('still marks a key press that failed after a takeover, without its error text', () => {
      const translator = BrowserRunActivityTranslator.resuming('run-11', []);
      translator.step({
        kind: 'tool_call',
        stepNumber: 1,
        toolName: 'press_key',
        toolArgs: { key: 'Enter' },
      });

      const end = translator.step({
        kind: 'error',
        stepNumber: 1,
        toolName: 'press_key',
        errorMessage: 'No element accepts x',
      });

      expect(end[0]).toMatchObject({ toolCallId: 'run-11:1', output: null, isError: true });
    });

    it('ends a second open key press under its own id, also without output', () => {
      const translator = BrowserRunActivityTranslator.resuming('run-5', [
        pressStart('run-5:1', 'Typing'),
        pressStart('run-5:2', 'Pressing Enter'),
      ]);

      const first = translator.step(pressResult(1, 'Pressed k'));
      const second = translator.step(pressResult(2, 'Pressed Enter'));

      expect(first[0]).toMatchObject({ toolCallId: 'run-5:1', output: null });
      expect(second[0]).toMatchObject({ toolCallId: 'run-5:2', output: null });
    });

    it('drops the output of a key press whose start is missing from what it took over', () => {
      const translator = BrowserRunActivityTranslator.resuming('run-6', [
        {
          type: 'tool-execution-start',
          toolCallId: 'run-6:1',
          name: 'click',
          category: 'computer-use',
          summary: 'Clicking',
          input: null,
        },
        {
          type: 'tool-execution-end',
          toolCallId: 'run-6:1',
          name: 'click',
          output: 'Clicked button',
          isError: false,
        },
      ]);

      const end = translator.step(pressResult(2, 'Pressed x'));

      expect(end[0]).toMatchObject({ toolCallId: 'run-6:2', output: null });
      expect(JSON.stringify(end)).not.toContain('Pressed');
    });

    it('drops the output of a key press that arrives with nothing taken over', () => {
      const end = BrowserRunActivityTranslator.resuming('run-7', []).step(
        pressResult(1, 'Pressed x'),
      );

      expect(end[0]).toMatchObject({ toolCallId: 'run-7:1', output: null });
    });

    it('leaves a translator that took nothing over as it was', () => {
      const end = new BrowserRunActivityTranslator('run-8').step(pressResult(1, 'Pressed Enter'));

      expect(end[0]).toMatchObject({ toolCallId: 'run-8:1', output: 'Pressed Enter' });
    });
  });

  it('redacts a saved typing step on restore', () => {
    expect(
      redactBrowserTypingActivity({
        type: 'tool-execution-start',
        toolCallId: 't1',
        name: 'type',
        category: 'computer-use',
        summary: 'Typing hunter2-secret',
        input: { text: 'hunter2-secret' },
      } as never),
    ).toMatchObject({ summary: 'Typing', input: null });
  });

  it.each([
    ['q', 'Pressed q. Native input accepted.'],
    ['Q', 'Pressed Shift+Q. Native input accepted.'],
  ])('redacts the character %s of a key press that an earlier version saved', (key, output) => {
    const start = {
      type: 'tool-execution-start',
      toolCallId: 'k1',
      name: 'press_key',
      category: 'computer-use',
      summary: `Pressing ${key}`,
      input: null,
    };
    const end = {
      type: 'tool-execution-end',
      toolCallId: 'k1',
      name: 'press_key',
      output,
      isError: false,
    };
    expect(redactBrowserTypingActivity(start as never)).toMatchObject({ summary: 'Typing' });
    expect(redactBrowserTypingActivity(end as never)).toMatchObject({ output: null });
  });

  it('keeps a named key of a saved step', () => {
    const end = {
      type: 'tool-execution-end',
      toolCallId: 'k2',
      name: 'press_key',
      output: 'Pressed Enter. Native input accepted.',
      isError: false,
    };
    expect(redactBrowserTypingActivity(end as never)).toEqual(end);
  });
});
