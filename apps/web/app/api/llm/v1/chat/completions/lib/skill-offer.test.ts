import { SKILL_INDEX_CHARACTER_BUDGET, type Skill } from '@agiworkforce/skills';
import { describe, expect, it } from 'vitest';

import { selectSkillIndex, skillNeedsPaidFileFormat, skillsForPlanFormats } from './skill-offer';

function skill(name: string, description: string, overrides: Partial<Skill> = {}): Skill {
  return {
    name,
    description,
    body: 'body',
    contentHash: `sha256:${'0'.repeat(64)}`,
    filePath: `/skills/${name}/SKILL.md`,
    source: 'bundled',
    metadata: {},
    frontmatter: {},
    ...overrides,
  };
}

const BUILT_IN = [
  skill('sales-forecast', 'Model quarterly pipeline revenue.'),
  skill('Zeta-notes', 'Keep zeta notes.'),
  skill('design-review', 'Review interface polish before a release.'),
];
const PERSONAL = skill('weekly-digest', 'Summarize my week.', { source: 'personal' });
const PLUGIN = skill('plugin-review', 'Review plugin output.', {
  source: 'extra',
  frontmatter: { plugin: 'demo-plugin' },
});

const names = (skills: readonly Skill[]) => skills.map((entry) => entry.name);

describe('selectSkillIndex', () => {
  it('lists every skill: personal, then plugin, then built-in, each in code-point name order', () => {
    expect(names(selectSkillIndex([...BUILT_IN, PLUGIN, PERSONAL]).listed)).toEqual([
      'weekly-digest',
      'plugin-review',
      'Zeta-notes',
      'design-review',
      'sales-forecast',
    ]);
  });

  it('gives the same bytes whatever order the catalog arrives in', () => {
    const forward = selectSkillIndex([...BUILT_IN, PLUGIN, PERSONAL]).text;
    const reversed = selectSkillIndex([PERSONAL, PLUGIN, ...BUILT_IN].reverse()).text;
    expect(reversed).toBe(forward);
    expect(forward.startsWith('<skill_index>')).toBe(true);
  });

  it('offers nothing for an empty catalog', () => {
    expect(selectSkillIndex([])).toEqual({ text: '', listed: [] });
  });

  it('stays inside its budget and says the rest are reachable with action=list', () => {
    const many = Array.from({ length: 400 }, (_, index) =>
      skill(`skill-${String(index).padStart(3, '0')}`, `${'plan the work '.repeat(12)}${index}.`),
    );
    const index = selectSkillIndex(many);
    expect(index.listed.length).toBeLessThan(many.length);
    expect(index.text).toContain('action=list');
    const lines = index.text.split('\n').filter((line) => line.startsWith('- '));
    expect(lines.reduce((sum, line) => sum + line.length + 1, 0)).toBeLessThanOrEqual(
      SKILL_INDEX_CHARACTER_BUDGET,
    );
    expect(index.listed[0]?.name).toBe('skill-000');
  });
});

describe('skillsForPlanFormats', () => {
  const withFormats = (name: string, formats: string[]) =>
    skill(name, `Make ${name}.`, { metadata: { formats } as Skill['metadata'] });
  const OFFICE = [
    withFormats('document-creation', ['docx']),
    withFormats('presentation-creation', ['pptx']),
    withFormats('spreadsheet-creation', ['xlsx', 'csv']),
    withFormats('pdf-creation', ['pdf']),
  ];
  const TEXT_ONLY = withFormats('csv-cleanup', ['csv']);
  const catalog = [...BUILT_IN, TEXT_ONLY, ...OFFICE];

  it('leaves the Word, Excel, PowerPoint and PDF skills out of a text-files-only catalog', () => {
    const offered = names(skillsForPlanFormats(catalog, true));
    for (const entry of OFFICE) expect(offered).not.toContain(entry.name);
    expect(offered).toEqual(expect.arrayContaining([...names(BUILT_IN), 'csv-cleanup']));
    expect(selectSkillIndex(skillsForPlanFormats(catalog, true)).text).not.toContain(
      'document-creation',
    );
  });

  it('keeps every skill for a plan that makes Office files', () => {
    expect(names(skillsForPlanFormats(catalog, false))).toEqual(names(catalog));
  });

  it('flags a skill by the formats it declares', () => {
    expect(OFFICE.every(skillNeedsPaidFileFormat)).toBe(true);
    expect(skillNeedsPaidFileFormat(TEXT_ONLY)).toBe(false);
    expect(skillNeedsPaidFileFormat(BUILT_IN[0] as Skill)).toBe(false);
  });
});
