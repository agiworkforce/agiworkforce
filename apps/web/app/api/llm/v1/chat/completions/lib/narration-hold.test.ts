import { describe, expect, it } from 'vitest';

import { createNarrationHold } from './narration-hold';
import type { CollectedProviderLine } from './tool-loop';

function wire(content: string): string {
  return `data: ${JSON.stringify({ choices: [{ index: 0, delta: { content } }] })}\n\n`;
}

function reasoningLine(content: string, reasoningDelta?: string): CollectedProviderLine {
  return { line: wire(content), ...(reasoningDelta ? { reasoningDelta } : {}) };
}

function textLine(content: string): CollectedProviderLine {
  return { line: wire(content), publicTextDelta: content };
}

describe('createNarrationHold, reasoning before the answer', () => {
  it('lets inline reasoning out as it arrives instead of holding it with the answer', () => {
    const hold = createNarrationHold(true);

    const opened = hold.accept(reasoningLine('<thinking>'));
    const reasoned = hold.accept(reasoningLine('Planning the menu grid', 'Planning the menu grid'));
    const closed = hold.accept(reasoningLine('</thinking>'));

    expect(opened.emit).toHaveLength(1);
    expect(reasoned.emit).toHaveLength(1);
    expect(reasoned.emit[0]?.reasoningDelta).toBe('Planning the menu grid');
    expect(closed.emit).toHaveLength(1);
  });

  it('still holds short leading text, and keeps lines in order once text is held', () => {
    const hold = createNarrationHold(true);

    const lead = hold.accept(textLine('Checking the guide'));
    const later = hold.accept(reasoningLine('<thinking>'));

    expect(lead.emit).toEqual([]);
    expect(later.emit).toEqual([]);
    const released = hold.finish(false);
    expect(released.emit.map((entry) => entry.line)).toEqual([
      wire('Checking the guide'),
      wire('<thinking>'),
    ]);
  });
});
