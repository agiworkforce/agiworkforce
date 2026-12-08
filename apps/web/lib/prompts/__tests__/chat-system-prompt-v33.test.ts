import { describe, expect, it } from 'vitest';

import { chatSystemPromptSections, serializeChatSystemPrompt } from '../chat-system-prompt';
import { assembleChatSystemPrompt, type ChatTurnState } from '../chat-system-prompt-assembly';
import { promptReleaseChannel } from '../prompt-release';

const v32 = chatSystemPromptSections(32);
const v33 = chatSystemPromptSections(33);

const CHANGED_KEYS = [
  'inline_blocks',
  'inline_blocks_without_artifacts',
  'inline_blocks_without_visualizations',
  'inline_blocks_without_artifacts_or_visualizations',
];
const WITH_MERMAID = ['inline_blocks', 'inline_blocks_without_artifacts'];

function without(
  sections: Readonly<Record<string, string>>,
  keys: readonly string[],
): Readonly<Record<string, string>> {
  return Object.fromEntries(Object.entries(sections).filter(([name]) => !keys.includes(name)));
}

function turn(text: string): ChatTurnState {
  return {
    toolNames: [],
    settingsGuidance: 'web',
    artifactMarkers: { html: '', react: '', mermaid: '' },
    conversation: { userTexts: [text], assistantTexts: [], attachments: false },
  };
}

const NOW = { utc: '2026-12-07T12:00:00.000Z' };

describe('chat.system@33', () => {
  it('enters on internal, so the pin and customer traffic stay where they are', () => {
    expect(promptReleaseChannel('chat.system', 33)).toBe('internal');
  });

  it('is v32 with only the four inline fence lists changed', () => {
    for (const key of CHANGED_KEYS) expect(v33[key], key).not.toBe(v32[key]);
    expect(serializeChatSystemPrompt(without(v33, CHANGED_KEYS))).toBe(
      serializeChatSystemPrompt(without(v32, CHANGED_KEYS)),
    );
  });

  it('gives each mermaid line the flowchart rule the renderer reads', () => {
    for (const key of WITH_MERMAID) {
      const mermaid = (v33[key] ?? '').split('\n').find((line) => line.startsWith('- mermaid:'));
      expect(mermaid, key).toContain('Keep a flowchart to about ten nodes');
      expect(mermaid, key).toContain('D{Can tier 1 solve it?} with Yes and No on its edges');
      expect(mermaid, key).toContain('class F,G escalation');
      expect(mermaid, key).toContain('escalation, exception, error or resolved');
      expect(mermaid, key).toContain('never write classDef or colours');
    }
  });

  it('starts each stop note of a multi-day map with its day and keeps every other fence', () => {
    for (const key of CHANGED_KEYS) {
      const lines = (v33[key] ?? '').split('\n');
      const map = lines.find((line) => line.startsWith('- map:'));
      expect(map, key).toContain("start each stop's note with its day, in order");
      expect(map, key).toContain('an itinerary card takes the day in its own field instead');
      expect(lines, key).toContain(
        '- followups: one suggested next message per line; files: name | kind | note rows for ' +
          'real files; transcript: time | speaker | text rows.',
      );
    }
  });

  it('sends both rules on a turn that asks for a drawing or a map', () => {
    for (const ask of [
      'Draw a flowchart of a support ticket lifecycle.',
      'Plan a two-day trip to Lisbon with a map.',
    ]) {
      const { body, guidance } = assembleChatSystemPrompt(v33, turn(ask), NOW);
      const sent = `${body}\n${guidance}`;
      expect(sent, ask).toContain('Keep a flowchart to about ten nodes');
      expect(sent, ask).toContain("start each stop's note with its day");
    }
  });
});
