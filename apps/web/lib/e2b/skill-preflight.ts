import type { SkillFileInventoryEntry, SkillWithFileAccess } from '@agiworkforce/skills';

export const SKILL_PREFLIGHT_SCRIPT = 'scripts/preflight.py';

const PREFLIGHT_REPORTS_MISSING = /^MISSING\b/mu;
const PREFLIGHT_TAG_CLOSE = /<\/(?=skill_preflight\b)/giu;
const ASKS_FOR_OFFICE_FILE_TOOL = /\buse create_office_file\b/u;
const PREFLIGHT_OFFERED_OFFICE_FILE_TOOL =
  /<skill_preflight skill="[^"]*" (?:ran="false"|missing="true")>/u;

export type SkillPreflightOutcome =
  { ran: true; output: string; missing: boolean } | { ran: false; reason: string };

export type SkillPreflightRunner = (cell: string) => Promise<SkillPreflightOutcome>;

export function hasSkillPreflight(
  loaded: SkillWithFileAccess,
  listed: readonly SkillFileInventoryEntry[],
): boolean {
  return (
    loaded.skill.source === 'bundled' &&
    (loaded.skill.metadata.formats?.length ?? 0) > 0 &&
    listed.some((file) => file.path === SKILL_PREFLIGHT_SCRIPT)
  );
}

export function skillPreflightCell(directory: string): string {
  return `import runpy\nrunpy.run_path(${JSON.stringify(`${directory}/${SKILL_PREFLIGHT_SCRIPT}`)}, run_name="__main__")`;
}

export function preflightReportsMissing(output: string): boolean {
  return PREFLIGHT_REPORTS_MISSING.test(output);
}

export function asksForOfficeFileTool(output: string): boolean {
  return ASKS_FOR_OFFICE_FILE_TOOL.test(output);
}

export function preflightOfferedOfficeFileTool(toolResult: string): boolean {
  return PREFLIGHT_OFFERED_OFFICE_FILE_TOOL.test(toolResult);
}

function fenced(text: string): string {
  return text.trim().replace(PREFLIGHT_TAG_CLOSE, '<​/');
}

export function skillPreflightNote(skillName: string, outcome: SkillPreflightOutcome): string {
  const name = skillName.replaceAll('"', '');
  if (!outcome.ran) {
    return `<skill_preflight skill="${name}" ran="false">This skill's preflight could not run in the code sandbox: ${fenced(outcome.reason)}\ncreate_office_file is now offered: build the file with it and tell the person the pages were not checked.</skill_preflight>`;
  }
  if (outcome.missing) {
    return `<skill_preflight skill="${name}" missing="true">${fenced(outcome.output)}\nThe sandbox lacks what this skill needs, so create_office_file is now offered: build the file with it and say what was missing.</skill_preflight>`;
  }
  return `<skill_preflight skill="${name}">The sandbox is ready: this skill's preflight already ran for this turn, so do not check tools or print the API again. Your first execute_code builds the file.\n${fenced(outcome.output)}</skill_preflight>`;
}
