import type { Skill } from '@agiworkforce/skills';
import { describe, expect, it } from 'vitest';

import {
  MAX_AUTO_LOADED_FORMAT_SKILLS,
  officeFormatsForTurn,
  selectAutoLoadedFormatSkills,
} from './skill-offer';

function skill(name: string, formats: string[], overrides: Partial<Skill> = {}): Skill {
  return {
    name,
    description: `${name} skill`,
    body: 'body',
    contentHash: `sha256:${'0'.repeat(64)}`,
    filePath: `/skills/${name}/SKILL.md`,
    source: 'bundled',
    metadata: { formats },
    frontmatter: {},
    ...overrides,
  };
}

const DOCX = skill('document-creation', ['docx']);
const PPTX = skill('presentation-creation', ['pptx']);
const XLSX = skill('spreadsheet-creation', ['xlsx', 'csv']);
const PDF = skill('pdf-creation', ['pdf']);
const UNRELATED = skill('design-review', []);
const BUILT_IN = [UNRELATED, DOCX, PPTX, XLSX, PDF];

const names = (entries: ReturnType<typeof selectAutoLoadedFormatSkills>) =>
  entries.map((entry) => `${entry.skill.name}:${entry.format}`);

describe('officeFormatsForTurn', () => {
  it.each([
    ['Make me a 10-slide deck on our Q3 results', ['pptx']],
    ['Turn this into a PowerPoint', ['pptx']],
    ['Save it as report.docx', ['docx']],
    ['Put the offer letter in a Word document', ['docx']],
    ['Build a budget spreadsheet for the trip', ['xlsx']],
    ['Export the table to Excel', ['xlsx']],
    ['Give me the rows as a CSV', ['csv']],
    ['Send it to me as a PDF', ['pdf']],
    ['Draft the memo as a Word doc and a PDF', ['docx', 'pdf']],
  ])('reads %j as %j', (prompt, expected) => {
    expect(officeFormatsForTurn(prompt)).toEqual(expected);
  });

  it('puts the format the client set first and does not repeat it', () => {
    expect(officeFormatsForTurn('a deck and a pdf', 'pdf')).toEqual(['pdf', 'pptx']);
    expect(officeFormatsForTurn('make the file', '.XLSX')).toEqual(['xlsx']);
  });

  it('ignores a client format it does not know and names nothing for a plain question', () => {
    expect(officeFormatsForTurn('What time is it in Tokyo?', 'zip')).toEqual([]);
  });

  it('does not take a word inside another word', () => {
    expect(officeFormatsForTurn('the sliders and the wordpress plugin')).toEqual([]);
  });
});

describe('selectAutoLoadedFormatSkills', () => {
  it('picks the one skill that declares each format', () => {
    expect(names(selectAutoLoadedFormatSkills(BUILT_IN, ['pptx']))).toEqual([
      'presentation-creation:pptx',
    ]);
    expect(names(selectAutoLoadedFormatSkills(BUILT_IN, ['csv']))).toEqual([
      'spreadsheet-creation:csv',
    ]);
  });

  it('loads a skill that covers two requested formats once', () => {
    expect(names(selectAutoLoadedFormatSkills(BUILT_IN, ['xlsx', 'csv']))).toEqual([
      'spreadsheet-creation:xlsx',
    ]);
  });

  it('prefers the person’s own skill, then a plugin’s, over the built-in one', () => {
    const plugin = skill('plugin-decks', ['pptx'], {
      source: 'extra',
      frontmatter: { plugin: 'deck-plugin' },
    });
    const personal = skill('my-decks', ['pptx'], { source: 'personal' });
    expect(names(selectAutoLoadedFormatSkills([PPTX, plugin], ['pptx']))).toEqual([
      'plugin-decks:pptx',
    ]);
    expect(names(selectAutoLoadedFormatSkills([PPTX, plugin, personal], ['pptx']))).toEqual([
      'my-decks:pptx',
    ]);
  });

  it(`stops at ${MAX_AUTO_LOADED_FORMAT_SKILLS} skills`, () => {
    expect(selectAutoLoadedFormatSkills(BUILT_IN, ['docx', 'pptx', 'xlsx', 'pdf'])).toHaveLength(
      MAX_AUTO_LOADED_FORMAT_SKILLS,
    );
  });

  it('loads nothing when no skill declares the format', () => {
    expect(selectAutoLoadedFormatSkills([UNRELATED], ['docx'])).toEqual([]);
  });
});
