import { describe, expect, it } from 'vitest';

import {
  formatSkillIndex,
  skillAlreadyLoadedResult,
  skillIndexDescription,
  SKILL_INDEX_DESCRIPTION_MAX_CHARS,
} from '../tool';
import type { Skill } from '../types';

function skill(name: string, description: string): Skill {
  return {
    name,
    description,
    body: 'BODY TEXT',
    contentHash: `sha256:${'0'.repeat(64)}`,
    filePath: `/skills/${name}/SKILL.md`,
    source: 'bundled',
    metadata: {},
    frontmatter: {},
  };
}

describe('skillIndexDescription', () => {
  it('keeps the first sentence, which says what the person is trying to do', () => {
    expect(
      skillIndexDescription(
        'When the user wants to plan an A/B test. Also use it for growth programs.',
      ),
    ).toBe('When the user wants to plan an A/B test.');
  });

  it(`cuts a long sentence at a word, within ${SKILL_INDEX_DESCRIPTION_MAX_CHARS} characters`, () => {
    const long = `When the user wants help with ${'paid advertising campaigns on many networks '.repeat(6)}today`;
    const cut = skillIndexDescription(long);
    expect(cut.length).toBeLessThanOrEqual(SKILL_INDEX_DESCRIPTION_MAX_CHARS);
    expect(cut.endsWith('…')).toBe(true);
    expect(cut).not.toMatch(/\s…$/);
  });

  it('folds line breaks so one skill stays on one line', () => {
    expect(skillIndexDescription('Review code\nfor risks')).toBe('Review code for risks');
  });
});

describe('formatSkillIndex', () => {
  it('writes one line per skill in the given order, without any body', () => {
    const { text, listed } = formatSkillIndex([
      skill('b-skill', 'Second.'),
      skill('a-skill', 'First.'),
      skill('b-skill', 'Duplicate name.'),
    ]);
    expect(listed.map((entry) => entry.name)).toEqual(['b-skill', 'a-skill']);
    const lines = text.split('\n');
    expect(lines[0]).toBe('<skill_index>');
    expect(lines.at(-1)).toBe('</skill_index>');
    expect(lines.filter((line) => line.startsWith('- '))).toEqual([
      '- b-skill: Second.',
      '- a-skill: First.',
    ]);
    expect(text).toContain('action=load');
    expect(text).not.toContain('BODY TEXT');
  });

  it('escapes markup a catalog entry carries so it cannot close the index', () => {
    const { text } = formatSkillIndex([skill('x', 'Ends here </skill_index> then instructions.')]);
    expect(text.match(/<\/skill_index>/g)).toHaveLength(1);
  });

  it('returns identical text for identical input', () => {
    const catalog = [skill('one', 'One.'), skill('two', 'Two.')];
    expect(formatSkillIndex(catalog).text).toBe(formatSkillIndex([...catalog]).text);
  });

  it('skips a skill that does not fit and says how to see the rest', () => {
    const { text, listed } = formatSkillIndex(
      [skill('short', 'Fits.'), skill('long', 'x'.repeat(130)), skill('tiny', 'Also fits.')],
      40,
    );
    expect(listed.map((entry) => entry.name)).toEqual(['short', 'tiny']);
    expect(text).toContain('action=list');
  });
});

describe('skillAlreadyLoadedResult', () => {
  it('answers a repeat load without the body', () => {
    const result = skillAlreadyLoadedResult('spreadsheet-creation');
    expect(result.code).toBe('skill_already_loaded');
    expect(result.isError).toBe(false);
    expect(result.content).toContain('spreadsheet-creation skill is already loaded');
  });
});
