import { describe, expect, it } from 'vitest';
import {
  formatTurnContext,
  formatStandaloneTurnContext,
  isTurnContextBlock,
  isTurnContextText,
  splitTrailingTurnContext,
} from '../turn-context';

describe('turn context', () => {
  const context = formatTurnContext('Current time: 2026-12-13T10:18:04Z');

  it('starts with a blank line, so it never runs into the words before it', () => {
    expect(context.startsWith('\n\n<turn_context>\n')).toBe(true);
    for (const joiner of ['', '\n', '\n\n']) {
      const joined = ['Run exactly this command and show me its output: ls ../', context].join(
        joiner,
      );
      expect(joined).not.toContain('../<turn_context>');
      expect(joined).toMatch(/ls \.\.\/\s+<turn_context>/u);
    }
  });

  it('says it comes from AGI, not from the person', () => {
    expect(context).toContain('not written by the user');
    expect(context.indexOf('not written by the user')).toBeLessThan(
      context.indexOf('Current time'),
    );
  });

  it('says after tool results that the request goes on, and keeps the facts', () => {
    const afterTools = formatStandaloneTurnContext('Current time: 2026-12-13T10:18:04Z');

    expect(afterTools).toContain('not a message from the user');
    expect(afterTools).toContain('continue it from the tool results or the reply above');
    expect(afterTools).toContain('Current time: 2026-12-13T10:18:04Z');
    expect(isTurnContextText(afterTools)).toBe(true);
  });

  it('tells the block of the server from the same words typed by a person', () => {
    expect(isTurnContextBlock({ type: 'text', text: context, turnContext: true })).toBe(true);
    expect(isTurnContextBlock({ type: 'text', text: context })).toBe(false);
  });

  it('is still recognised as turn context with its leading blank line', () => {
    expect(isTurnContextText(context)).toBe(true);
    expect(isTurnContextText('<turn_context>\nx\n</turn_context>')).toBe(true);
    expect(isTurnContextText('ls ../<turn_context>')).toBe(false);
    expect(isTurnContextText(undefined)).toBe(false);
  });

  it('splits glued context off the words before it', () => {
    const split = splitTrailingTurnContext(`ls ../${context}`);
    expect(split).toEqual({ before: 'ls ../', context });
  });
});
