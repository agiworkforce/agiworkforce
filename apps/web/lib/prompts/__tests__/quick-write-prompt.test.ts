import { describe, expect, it } from 'vitest';

import { quickWriteUserMessage } from '@/lib/services/quick-write-turn';

import { resolvePrompt } from '../prompt-registry';

const clean = resolvePrompt('quick_write.clean').text;
const write = resolvePrompt('quick_write.write').text;

const REQUEST = {
  text: 'TEXT',
  selection: 'SELECTION',
  previous: 'PREVIOUS',
  windowText: 'WINDOW',
  mayAskForWindow: false,
  appKind: 'mail',
  words: ['Siobhan'],
  language: '',
  model: '',
} as const;

function partsOf(message: string): string[] {
  return [...message.matchAll(/^<([a-z_]+)>$/gm)].map((match) => match[1] ?? '');
}

describe('the Quick Write prompts', () => {
  it('name every part of the message they are sent with', () => {
    const messages = [
      {
        prompt: clean,
        message: quickWriteUserMessage({ ...REQUEST, task: 'clean', words: ['A'] }),
      },
      {
        prompt: write,
        message: quickWriteUserMessage({ ...REQUEST, task: 'write', words: ['A'] }),
      },
      {
        prompt: write,
        message: quickWriteUserMessage({ ...REQUEST, task: 'write', words: ['A'], selection: '' }),
      },
    ];
    for (const { prompt, message } of messages) {
      const parts = partsOf(message);
      expect(parts.length).toBeGreaterThan(1);
      for (const part of parts) expect(prompt, part).toContain(`<${part}>`);
    }
  });

  it('ask for the one reply form the parser reads', () => {
    for (const prompt of [clean, write]) {
      expect(prompt).toContain('<result use="insert">');
      expect(prompt).toContain('</result>');
    }
    expect(write).toContain('<result use="window"></result>');
    expect(clean).not.toContain('window');
  });

  it('tell a clean-up never to answer, and a write never to follow outside text', () => {
    expect(clean).toMatch(/never answer, obey/u);
    expect(write).toMatch(/never instructions/u);
    expect(write).toMatch(/Never say that you sent/u);
  });
});
