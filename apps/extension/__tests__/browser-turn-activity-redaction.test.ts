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
});
