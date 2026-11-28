import { formatSkillIndex, type Skill } from '@agiworkforce/skills';
import type { ModelCapabilities } from '@agiworkforce/types';

import { TEXT_FILE_FORMATS } from '@/lib/services/managed-office-file-service';
import { isPluginOwnedSkill } from '@/lib/services/skill-catalog-service';
import { classifyToolLoopInputs } from './tool-loop-routing';

const PERSONAL_SKILL_SOURCE = 'personal' satisfies Skill['source'];

function alwaysListedRank(skill: Skill): number | null {
  if (skill.source === PERSONAL_SKILL_SOURCE) return 0;
  if (isPluginOwnedSkill(skill)) return 1;
  return null;
}

function codePointOrder(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}

/**
 * Every skill the person can load, in an order that depends only on the
 * catalog: their own skills, then plugin skills, then built-in ones, each by
 * name in code-point order. The prompt plays no part, so two turns of one
 * conversation get the same bytes and the index stays in the cached prefix.
 * When the budget runs out, the later skills are left to action=list.
 */
export function selectSkillIndex(catalog: readonly Skill[]): { text: string; listed: Skill[] } {
  const ordered = [...catalog].sort(
    (left, right) =>
      formatSkillRank(left) - formatSkillRank(right) || codePointOrder(left.name, right.name),
  );
  return formatSkillIndex(ordered);
}

/**
 * Whether this turn offers the skill index and the skill tool. An ordinary
 * turn is answered inline, without the tool loop, so the skills ride only on a
 * turn whose other tools already start the loop. Flip this one predicate when
 * the inline path can run a skill load.
 */
export function skillIndexRidesOnTurn(turnTools: readonly unknown[] | undefined): boolean {
  return classifyToolLoopInputs([], turnTools ? [...turnTools] : undefined).shouldRun;
}

/**
 * The model can be offered tools but is not trusted to chain them, so a turn
 * that creates a file puts the format skill's body in front of it instead of
 * waiting for a skill tool call that may not come.
 */
export function modelNeedsPreloadedFormatSkill(
  capabilities: Pick<ModelCapabilities, 'tools' | 'agentic'> | undefined,
): boolean {
  return capabilities?.tools === true && capabilities.agentic === false;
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

const TEXT_FILE_FORMAT_SET: ReadonlySet<string> = new Set(TEXT_FILE_FORMATS);

/**
 * A skill whose declared output includes a file the turn's file tool cannot
 * make on a text-files-only plan, so offering or loading it only steers the
 * model toward a format it will be refused.
 */
export function skillNeedsPaidFileFormat(skill: Skill): boolean {
  return (skill.metadata.formats ?? []).some((format) => !TEXT_FILE_FORMAT_SET.has(format));
}

export function skillsForPlanFormats(catalog: readonly Skill[], textFilesOnly: boolean): Skill[] {
  return textFilesOnly ? catalog.filter((skill) => !skillNeedsPaidFileFormat(skill)) : [...catalog];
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
