import { describe, expect, it } from 'vitest';
import { LOCAL_OUTPUT_LIMITS, RunawayOutputGuard, runawayKeepLength } from '../runaway.js';

const SOUND_ANSWER = [
  'Here are three quick tips for a focused morning.',
  '',
  '1. Drink a glass of water first. It wakes you up before any screen does.',
  '2. Write down the one task that matters most today. Starting there keeps the morning from drifting.',
  '3. Leave your phone in another room for the first hour. Fewer alerts mean longer stretches of focus.',
].join('\n');

function pseudoRandomDigits(count: number): string {
  let seed = 7;
  let digits = '';
  for (let i = 0; i < count; i += 1) {
    seed = (seed * 48_271) % 2_147_483_647;
    digits += String(seed % 10);
  }
  return digits;
}

function streamThroughGuard(text: string, chunkSize: number): { shown: string; final: string } {
  const guard = new RunawayOutputGuard();
  let shown = '';
  for (let i = 0; i < text.length; i += chunkSize) {
    const chunk = text.slice(i, i + chunkSize);
    if (guard.accept(chunk)) shown += chunk;
  }
  return { shown, final: guard.finalText(text) };
}

const CHUNK_SIZES = [1, 3, 7, 64, Number.MAX_SAFE_INTEGER];

describe('runaway detector: degenerate output', () => {
  const RECORDED_SHAPE = `I can't give you a list, but start with one task at a time. ${'1'.repeat(400)}`;

  it.each([
    [
      'the recorded shape: one sentence, then hundreds of one digit',
      RECORDED_SHAPE,
      "I can't give you a list, but start with one task at a time.",
    ],
    [
      'a repeating group of digits',
      `Focus on the first task. ${'2024'.repeat(80)}`,
      'Focus on the first task.',
    ],
    [
      'a digit flood that never repeats exactly',
      `Focus on the first task. ${pseudoRandomDigits(300)}`,
      'Focus on the first task.',
    ],
    [
      'a digit flood that starts with a different digit',
      `Set the limit to 1${'0'.repeat(400)}`,
      'Set the limit to',
    ],
    ['spaced digits', `Start early. ${'7 '.repeat(150)}`, 'Start early.'],
    ['a repeated phrase with decimals', `A 7.14${' and 3.14'.repeat(40)}`, 'A 7.14 and 3.14'],
    [
      'a repeated phrase',
      `Drink water first. ${'Stay focused. '.repeat(40)}`,
      'Drink water first. Stay focused.',
    ],
    [
      'a repeated sentence',
      `${SOUND_ANSWER}\n${'Leave your phone in another room for the first hour. '.repeat(8)}`,
      `${SOUND_ANSWER}\nLeave your phone in another room for the first hour.`,
    ],
    ['a flood of blank lines', `Start early.${'\n'.repeat(300)}`, 'Start early.'],
    ['a repeated line', `Tips:\n${'- Stay focused.\n'.repeat(200)}`, 'Tips:\n- Stay focused.'],
    [
      'a repeated sentence with no spaces',
      `\u597D\u7684\u3002${'\u8C22\u8C22\u4F60\u3002'.repeat(60)}`,
      '\u597D\u7684\u3002\u8C22\u8C22\u4F60\u3002',
    ],
    [
      'a loop inside a code block, closing the block',
      `Set it like this:\n\n\`\`\`python\nlimits = [${'0, '.repeat(200)}`,
      'Set it like this:\n\n```python\nlimits = [\n```',
    ],
    [
      'a code block that repeats one row far past any real matrix',
      `\`\`\`python\nmatrix = [\n${'    [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],\n'.repeat(80)}`,
      '```python\nmatrix = [\n```',
    ],
  ])('cuts %s back to the sound answer, however it is streamed', (_name, text, expected) => {
    for (const chunkSize of CHUNK_SIZES) {
      const { shown, final } = streamThroughGuard(text, chunkSize);
      expect(final).toBe(expected);
      expect(shown.length).toBeLessThan(text.length);
    }
  });

  it('keeps one copy instead of nothing when the answer is only the loop', () => {
    expect(streamThroughGuard('9'.repeat(300), 1).final).toBe('9');
    expect(streamThroughGuard('Okay. '.repeat(60), 5).final).toBe('Okay.');
  });

  it('stops an answer that passes the output cap at a word boundary', () => {
    const words = Array.from({ length: 4_000 }, (_, i) => `step${i}`).join(' ');
    expect(words.length).toBeGreaterThan(LOCAL_OUTPUT_LIMITS.maxOutputChars);
    for (const chunkSize of [1, 64, Number.MAX_SAFE_INTEGER]) {
      const { final } = streamThroughGuard(words, chunkSize);
      expect(final.length).toBeLessThanOrEqual(LOCAL_OUTPUT_LIMITS.maxOutputChars);
      expect(final.length).toBeGreaterThan(LOCAL_OUTPUT_LIMITS.maxOutputChars - 200);
      expect(words.startsWith(final)).toBe(true);
      expect(words[final.length]).toBe(' ');
    }
  });

  it('stops a repeated line well before the output cap', () => {
    const line = '- Stay focused.\n';
    const text = `Tips:\n${line.repeat(1_000)}`;
    for (const chunkSize of CHUNK_SIZES) {
      const { shown } = streamThroughGuard(text, chunkSize);
      expect(shown.length).toBeLessThanOrEqual(
        'Tips:\n'.length + line.length * (LOCAL_OUTPUT_LIMITS.minLineRepeats + 1),
      );
    }
  });

  it('closes a code block that the output cap cuts', () => {
    const words = Array.from({ length: 4_000 }, (_, i) => `step${i}`).join(' ');
    const text = `~~~~text\n${words}`;
    const { final } = streamThroughGuard(text, 64);
    const kept = final.slice(0, -'\n~~~~'.length);
    expect(final).toBe(`${kept}\n~~~~`);
    expect(text.startsWith(kept)).toBe(true);
    expect(kept.length).toBeLessThanOrEqual(LOCAL_OUTPUT_LIMITS.maxOutputChars);
    expect(text[kept.length]).toBe(' ');
  });

  it('refuses every chunk after it trips and keeps what it decided', () => {
    const guard = new RunawayOutputGuard();
    expect(guard.accept('Plan the day. ')).toBe(true);
    expect(guard.accept('0'.repeat(250))).toBe(false);
    expect(guard.accept('More text that should never show.')).toBe(false);
    expect(guard.finalText(`Plan the day. ${'0'.repeat(900)}`)).toBe('Plan the day.');
  });
});

describe('runaway detector: sound output', () => {
  it.each([
    ['a normal three-tip answer', SOUND_ANSWER],
    ['a long horizontal rule', `${SOUND_ANSWER}\n\n${'-'.repeat(120)}\n\nThat is all.`],
    ['a code banner', `\`\`\`python\n# ${'='.repeat(78)}\nprint("ready")\n\`\`\``],
    [
      'a markdown table',
      '| Tip | Why |\n|---|---|\n| Water | Wakes you up |\n| One task | Keeps focus |',
    ],
    [
      'a large number',
      'A billion is 1,000,000,000 and a googol has 100 zeros: 1 followed by 100 zeros.',
    ],
    ['a long run of digits under the limit', `The code is ${pseudoRandomDigits(120)}.`],
    [
      'a code block of identical rows',
      `Here is a 10x10 zero matrix:\n\n\`\`\`python\nmatrix = [\n${'    [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],\n'.repeat(10)}]\n\`\`\`\n\nEach row has ten zeros.`,
    ],
    [
      'a list of identical lines',
      `\`\`\`html\n<ul>\n${'  <li></li>\n'.repeat(20)}</ul>\n\`\`\`\n\nFill in each item.`,
    ],
    ['an answer that ends inside a code block', '```js\nconsole.log("ready");'],
    [
      'a code block that shows a fence line',
      '````md\n```js\nconsole.log("ready");\n```\n````\n\nThat is the snippet.',
    ],
    [
      'a table of blank rows',
      `| Day | Task |\n|---|---|\n${'|     |      |\n'.repeat(20)}\nFill in one task per day.`,
    ],
  ])('leaves %s untouched', (_name, text) => {
    expect(runawayKeepLength(text)).toBeNull();
    for (const chunkSize of CHUNK_SIZES) {
      const { shown, final } = streamThroughGuard(text, chunkSize);
      expect(shown).toBe(text);
      expect(final).toBe(text);
    }
  });

  it('leaves a long answer with numbered, varied steps untouched', () => {
    const steps = Array.from(
      { length: 120 },
      (_, i) => `${i + 1}. Spend ${i + 2} minutes on part ${i + 1} before moving on.`,
    ).join('\n');
    expect(steps.length).toBeLessThan(LOCAL_OUTPUT_LIMITS.maxOutputChars);
    expect(runawayKeepLength(steps)).toBeNull();
    expect(streamThroughGuard(steps, 5).final).toBe(steps);
  });
});
