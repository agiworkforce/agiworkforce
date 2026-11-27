import { matchSkillsForPrompt, skillCatalogEntryLength, type Skill } from '@agiworkforce/skills';

import { isPluginOwnedSkill } from '@/lib/services/skill-catalog-service';

/**
 * Characters of catalog entries the always-listed skills may spend on a turn,
 * about 2,000 tokens. A skill past it is not dropped; it competes in the
 * relevance match with the built-in catalog instead.
 */
export const ALWAYS_LISTED_SKILL_CHARACTER_BUDGET = 8_000;

const PERSONAL_SKILL_SOURCE = 'personal' satisfies Skill['source'];

function alwaysListedRank(skill: Skill): number | null {
  if (skill.source === PERSONAL_SKILL_SOURCE) return 0;
  if (isPluginOwnedSkill(skill)) return 1;
  return null;
}

export function selectOfferedSkills(catalog: readonly Skill[], prompt: string): Skill[] {
  const candidates = catalog
    .map((skill, index) => ({ skill, index, rank: alwaysListedRank(skill) }))
    .filter((entry): entry is { skill: Skill; index: number; rank: number } => entry.rank !== null)
    .sort((left, right) => left.rank - right.rank || left.index - right.index);

  const listed = new Set<Skill>();
  let remaining = ALWAYS_LISTED_SKILL_CHARACTER_BUDGET;
  for (const { skill } of candidates) {
    const cost = skillCatalogEntryLength(skill);
    if (cost > remaining) continue;
    listed.add(skill);
    remaining -= cost;
  }

  const matched = matchSkillsForPrompt(
    catalog.filter((skill) => !listed.has(skill)),
    prompt,
  ).map((match) => match.skill);
  return [...listed, ...matched];
}

/** File formats a skill can declare in its `formats` frontmatter. */
export const OFFICE_SKILL_FORMATS = ['docx', 'pptx', 'xlsx', 'csv', 'pdf'] as const;
export type OfficeSkillFormat = (typeof OFFICE_SKILL_FORMATS)[number];

/**
 * Names a person uses for each format. Only consulted on a turn that already
 * creates an office file, so a loose word like "slides" picks the format there
 * and never turns file creation on by itself.
 */
const OFFICE_FORMAT_PATTERNS: Readonly<Record<OfficeSkillFormat, RegExp>> = {
  docx: /\b(?:docx|dotx)\b|\b(?:ms|microsoft)\s+word\b|\bword\s+(?:doc|docs|document|documents|file|files|format|version)\b/iu,
  pptx: /\b(?:pptx|potx)\b|\bpower\s?point\b|\bdecks?\b|\bslides?\b|\bpresentations?\b/iu,
  xlsx: /\b(?:xlsx|xlsm)\b|\bexcel\b|\bspreadsheets?\b|\bworkbooks?\b/iu,
  csv: /\b(?:csv|tsv)\b/iu,
  pdf: /\bpdf\b/iu,
};

/** At most this many skills load before the first call; each can run to a few thousand tokens. */
export const MAX_AUTO_LOADED_FORMAT_SKILLS = 2;

/**
 * The formats a file-creating turn asks for, in the order they matter: the
 * format the client set first, then those the prompt names.
 */
export function officeFormatsForTurn(
  prompt: string,
  requestedFormat?: string | null,
): OfficeSkillFormat[] {
  const formats: OfficeSkillFormat[] = [];
  const requested = requestedFormat?.trim().toLowerCase().replace(/^\./u, '');
  if (requested && (OFFICE_SKILL_FORMATS as readonly string[]).includes(requested)) {
    formats.push(requested as OfficeSkillFormat);
  }
  for (const format of OFFICE_SKILL_FORMATS) {
    if (!formats.includes(format) && OFFICE_FORMAT_PATTERNS[format].test(prompt)) {
      formats.push(format);
    }
  }
  return formats;
}

export type AutoLoadedFormatSkill = { skill: Skill; format: OfficeSkillFormat };

function formatSkillRank(skill: Skill): number {
  return alwaysListedRank(skill) ?? 2;
}

/**
 * One skill per requested format, from the skills whose frontmatter declares
 * it. The person's own skill wins over a plugin's, and a plugin's over a
 * built-in one, so a custom deck skill replaces ours rather than competing
 * with it. A skill that covers two requested formats loads once.
 */
export function selectAutoLoadedFormatSkills(
  catalog: readonly Skill[],
  formats: readonly OfficeSkillFormat[],
): AutoLoadedFormatSkill[] {
  const chosen: AutoLoadedFormatSkill[] = [];
  for (const format of formats) {
    if (chosen.length >= MAX_AUTO_LOADED_FORMAT_SKILLS) break;
    const best = catalog
      .map((skill, index) => ({ skill, index }))
      .filter(({ skill }) => skill.metadata.formats?.includes(format))
      .sort(
        (left, right) =>
          formatSkillRank(left.skill) - formatSkillRank(right.skill) || left.index - right.index,
      )[0]?.skill;
    if (!best || chosen.some((entry) => entry.skill === best)) continue;
    chosen.push({ skill: best, format });
  }
  return chosen;
}
