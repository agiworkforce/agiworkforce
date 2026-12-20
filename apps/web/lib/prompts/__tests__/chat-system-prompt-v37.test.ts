import { describe, expect, it } from 'vitest';

import { chatSystemPromptSections, serializeChatSystemPrompt } from '../chat-system-prompt';
import { promptReleaseChannel } from '../prompt-release';

const v36 = chatSystemPromptSections(36);
const v37 = chatSystemPromptSections(37);

const CHANGED_KEYS = ['inline_blocks', 'inline_blocks_without_artifacts'];

function without(
  sections: Readonly<Record<string, string>>,
  keys: readonly string[],
): Readonly<Record<string, string>> {
  return Object.fromEntries(Object.entries(sections).filter(([name]) => !keys.includes(name)));
}

function mermaidLine(key: string): string {
  return (v37[key] ?? '').split('\n').find((line) => line.startsWith('- mermaid:')) ?? '';
}

describe('chat.system@37', () => {
  it('enters on internal, so the pin and customer traffic stay where they are', () => {
    expect(promptReleaseChannel('chat.system', 37)).toBe('internal');
  });

  it('is v36 with only the two mermaid lines changed', () => {
    for (const key of CHANGED_KEYS) expect(v37[key], key).not.toBe(v36[key]);
    expect(serializeChatSystemPrompt(without(v37, CHANGED_KEYS))).toBe(
      serializeChatSystemPrompt(without(v36, CHANGED_KEYS)),
    );
    for (const key of CHANGED_KEYS) {
      const others = (text: string | undefined) =>
        (text ?? '').split('\n').filter((line) => !line.startsWith('- mermaid:'));
      expect(others(v37[key]), key).toEqual(others(v36[key]));
    }
  });

  it('bounds a mind map to a centre, a few branches and short labels', () => {
    for (const key of CHANGED_KEYS) {
      expect(mermaidLine(key), key).toContain(
        'Give a mind map a centre, four to six branches and at most three leaves on each unless ' +
          'the user asks for more detail, with labels of one to three words.',
      );
    }
  });

  it('gives a decision-node example that obeys the four-word label rule', () => {
    for (const key of CHANGED_KEYS) {
      const line = mermaidLine(key);
      expect(line, key).toContain('each label four words or fewer');
      const example = /D\{([^}]*)\}/u.exec(line)?.[1] ?? '';
      expect(example, key).toBe('Solved at tier 1?');
      expect(example.split(/\s+/u).length, key).toBeLessThanOrEqual(4);
    }
  });
});
