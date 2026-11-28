import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';
import { agiStreamReveal } from '@agiworkforce/design-tokens';

import { completeInlineTokens } from '../completeInlineTokens';
import { findRevealCuts, nextRevealCut } from '../streamReveal';
import { useStreamReveal } from '../useStreamReveal';
import { longStreamAnswer } from '../__fixtures__/longStreamAnswer';
import { installRevealClock } from './streamRevealClock';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const SHARE = agiStreamReveal.preferredBoundaryShare;
const HOLD = agiStreamReveal.maxHoldChars;
const FRAME_MS = 16;
const RECEIVED_CHARS_PER_SECOND = 245;
const MS_PER_SECOND = 1000;

installRevealClock();

function cutAt(text: string, from = 0): string {
  return text.slice(0, nextRevealCut(text, from, SHARE, HOLD));
}

interface Probe {
  readonly steps: { readonly at: number; readonly text: string }[];
  readonly set: (content: string, isStreaming?: boolean) => void;
  readonly shown: () => string;
  readonly unmount: () => void;
}

function mountProbe(initial = ''): Probe {
  const steps: { at: number; text: string }[] = [];
  let latest = '';
  function Reader({ content, isStreaming }: { content: string; isStreaming: boolean }) {
    const visible = useStreamReveal(content, isStreaming);
    if (visible !== latest) steps.push({ at: performance.now(), text: visible });
    latest = visible;
    return null;
  }
  const container = document.createElement('div');
  const root = createRoot(container);
  const render = (content: string, isStreaming: boolean) => {
    act(() => root.render(<Reader content={content} isStreaming={isStreaming} />));
  };
  render(initial, true);
  return {
    steps,
    set: (content, isStreaming = true) => render(content, isStreaming),
    shown: () => latest,
    unmount: () => act(() => root.unmount()),
  };
}

function frame(): void {
  act(() => {
    vi.advanceTimersByTime(FRAME_MS);
  });
}

describe('reveal boundaries', () => {
  it('prefers a sentence end, then a clause, then a word, and never splits a word', () => {
    expect(cutAt('The first sentence ends here. The second one is still arriv')).toBe(
      'The first sentence ends here.',
    );
    expect(cutAt('A long clause runs on, and then more words keep on going toward')).toBe(
      'A long clause runs on, and then more words keep on going',
    );
    expect(cutAt('Short. Then a very long run of words without any punctuation at all goes')).toBe(
      'Short. Then a very long run of words without any punctuation at all',
    );
    expect(cutAt('Unfinishedwo')).toBe('');
  });

  it('never ends inside bold, code, a link or inline math', () => {
    expect(cutAt('Plain words **bold that is still op')).toBe('Plain words');
    expect(cutAt('Run `npm install --save some thing')).toBe('Run');
    expect(cutAt('Read [the guide](https://example.com/a b')).toBe('Read');
    expect(cutAt('Area is $\\pi r^2 when')).toBe('Area is');
    expect(cutAt('Done **bold** and `code` here. Next')).toBe('Done **bold** and `code` here.');
  });

  it('shows code, table rows and display math in whole lines only', () => {
    const code = '```ts\nconst a = 1;\nconst b = 2;\nconst c = som';
    expect(cutAt(code)).toBe('```ts\nconst a = 1;\nconst b = 2;\n');
    const table = '| Part | Job |\n| --- | --- |\n| Mic | Listens |\n| Chip | Inver';
    expect(cutAt(table)).toBe('| Part | Job |\n| --- | --- |\n| Mic | Listens |\n');
    const math = 'Before.\n\n$$\n\\frac{a}{b}\n';
    expect(cutAt(math)).toBe('Before.\n\n');
    expect(cutAt(`${math}$$\nAfter`)).toBe(`${math}$$\n`);
  });

  it('does not reveal a bare list or heading marker', () => {
    expect(cutAt('Intro line.\n- ')).toBe('Intro line.\n');
    expect(cutAt('Intro line.\n## ')).toBe('Intro line.\n');
  });

  it('never leaves an open inline token at any cut of a long answer', () => {
    const answer = longStreamAnswer(1500);
    for (let received = 1; received <= answer.length; received += 7) {
      const prefix = answer.slice(0, received);
      const cut = nextRevealCut(prefix, 0, SHARE, HOLD);
      if (cut === 0) continue;
      const shown = prefix.slice(0, cut);
      expect(completeInlineTokens(shown), `cut ${cut} of ${received}`).toBe(shown);
      const endsLine = shown.endsWith('\n');
      expect(endsLine || /\s/.test(prefix[cut] ?? ''), `mid-word at ${cut}`).toBe(true);
      const lastLine = shown.slice(shown.lastIndexOf('\n') + 1);
      expect(lastLine.trimStart().startsWith('|'), `half row at ${cut}`).toBe(false);
    }
  });

  it('does not hold a long line behind a token that never closes', () => {
    for (const stray of ['2**10', '$HOME', 'a<b', '_private', '[draft']) {
      const line = `Start ${stray} ${'and the words keep coming '.repeat(12)}`;
      for (let received = 40; received <= line.length; received += 23) {
        const prefix = line.slice(0, received);
        const shown = nextRevealCut(prefix, 0, SHARE, HOLD);
        expect(received - shown, `${stray} at ${received}`).toBeLessThanOrEqual(HOLD + 30);
      }
    }
  });

  it('reports each boundary kind at the furthest point past the start', () => {
    const cuts = findRevealCuts('One, two. Three four', 0);
    expect(cuts.sentence).toBe('One, two.'.length);
    expect(cuts.clause).toBe('One,'.length);
    expect(cuts.word).toBe('One, two. Three'.length);
    expect(findRevealCuts('One, two. Three four', 'One, two. Three'.length).word).toBe(-1);
  });
});

describe('reveal schedule', () => {
  it('shows the first words at once, without waiting for a tick', () => {
    const probe = mountProbe();
    probe.set('Hello there, ');
    expect(probe.shown()).toBe('Hello there,');
    probe.unmount();
  });

  it('steps about four to five times a second on a steady stream', () => {
    const answer = longStreamAnswer(600);
    const probe = mountProbe();
    const charsPerFrame = (RECEIVED_CHARS_PER_SECOND * FRAME_MS) / MS_PER_SECOND;
    let received = 0;
    let elapsed = 0;
    while (received < answer.length) {
      received = Math.min(answer.length, received + charsPerFrame);
      probe.set(answer.slice(0, Math.floor(received)));
      frame();
      elapsed += FRAME_MS;
    }
    const perSecond = probe.steps.length / (elapsed / MS_PER_SECOND);
    expect(perSecond).toBeGreaterThanOrEqual(3.5);
    expect(perSecond).toBeLessThanOrEqual(5);
    for (let index = 1; index < probe.steps.length; index += 1) {
      const gap = probe.steps[index]!.at - probe.steps[index - 1]!.at;
      expect(gap).toBeGreaterThanOrEqual(agiStreamReveal.stepMs - FRAME_MS);
    }
    for (const step of probe.steps) {
      const next = answer[step.text.length];
      expect(step.text.endsWith('\n') || /\s/.test(next ?? ' '), step.text.slice(-20)).toBe(true);
    }
    probe.unmount();
  });

  it('catches up with bigger steps, not faster ones, when a backlog arrives', () => {
    const answer = longStreamAnswer(300);
    const probe = mountProbe();
    probe.set(answer.slice(0, 40));
    const first = probe.shown().length;
    probe.set(answer.slice(0, 1200));
    expect(probe.shown().length).toBe(first);
    act(() => {
      vi.advanceTimersByTime(agiStreamReveal.stepMs);
    });
    expect(probe.shown().length).toBeGreaterThan(1000);
    probe.unmount();
  });

  it('shows everything at once when the stream ends', () => {
    const probe = mountProbe();
    probe.set('Some words arrive, ');
    probe.set('Some words arrive, then many more words arrive before the next tick and the en');
    expect(probe.shown()).toBe('Some words arrive,');
    probe.set(
      'Some words arrive, then many more words arrive before the next tick and the en',
      false,
    );
    expect(probe.shown()).toBe(
      'Some words arrive, then many more words arrive before the next tick and the en',
    );
    probe.unmount();
  });

  it('reveals a trailing word once the stream goes quiet', () => {
    const probe = mountProbe();
    probe.set('Let me search the web.');
    expect(probe.shown()).toBe('Let me search the');
    act(() => {
      vi.advanceTimersByTime(agiStreamReveal.idleFlushMs);
    });
    expect(probe.shown()).toBe('Let me search the web.');
    probe.unmount();
  });

  it('shows saved text at once when it mounts mid-answer', () => {
    const probe = mountProbe('A reloaded answer that was saved halfway thro');
    expect(probe.shown()).toBe('A reloaded answer that was saved halfway thro');
    probe.unmount();
  });

  it('snaps when the content is replaced rather than extended', () => {
    const probe = mountProbe('First version of the text. ');
    probe.set('A different text entirely, ');
    expect(probe.shown()).toBe('A different text entirely, ');
    probe.unmount();
  });
});
