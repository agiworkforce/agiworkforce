import type * as vscode from 'vscode';
import type { SkillListResponse } from '@agiworkforce/types/protocol';
import { resolveProjectsWorkspace } from '../projects/projectsClient';
import { projectTitle } from '../projects/projectPresentation';
import { resolveConnectorsClient } from '../connectors/connectorsClient';
import { connectorHealth, connectorTitle } from '../connectors/connectorPresentation';
import type { CliCapabilityAdapter } from '../surfaces/cliCapabilities';

const START_SUGGESTION_LIMIT = 3;

export interface StartSuggestions {
  projects: Array<{ id: string; name: string }>;
  skills: Array<{ name: string; description: string }>;
  connectors: Array<{ name: string }>;
}

async function recentProjects(
  secrets: vscode.SecretStorage,
): Promise<StartSuggestions['projects']> {
  const resolution = await resolveProjectsWorkspace(secrets);
  if (resolution.status === 'signed-out') return [];
  const projects = await resolution.workspace.projects
    .listProjects({ limit: START_SUGGESTION_LIMIT, offset: 0 })
    .catch(() => []);
  return projects.map((project) => ({ id: project.id, name: projectTitle(project) }));
}

/**
 * A skill's description is written for the model ("When the user wants to...")
 * and can run to paragraphs. The row shows its first sentence, so the skill's
 * name stays readable beside it.
 */
export function oneLine(description: string, limit = 60): string {
  const first =
    description
      .replace(/\s+/gu, ' ')
      .trim()
      .split(/(?<=[.!?])\s/u)[0] ?? '';
  return first.length <= limit ? first : `${first.slice(0, limit - 1).trimEnd()}…`;
}

/**
 * The empty state offers only skills this repository supplies. User and plugin
 * skills are installed once for every workspace (writing, marketing, research),
 * so listing the first three alphabetically put "ab-testing, ads, ai-seo" in
 * front of a developer opening a code repository. The leaders' coding panels
 * start from recent work, not from a catalog.
 */
export function projectSkillSuggestions(
  skills: SkillListResponse['skills'],
): StartSuggestions['skills'] {
  return skills
    .filter((skill) => skill.scope === 'project' && skill.enabled && skill.consented)
    .slice(0, START_SUGGESTION_LIMIT)
    .map((skill) => ({ name: skill.name, description: oneLine(skill.description) }));
}

async function enabledSkills(adapter: CliCapabilityAdapter): Promise<StartSuggestions['skills']> {
  const result = await adapter.call<SkillListResponse>('skills');
  if (result.status !== 'ok') return [];
  return projectSkillSuggestions(result.value.skills);
}

async function connectedApps(
  secrets: vscode.SecretStorage,
): Promise<StartSuggestions['connectors']> {
  const resolution = await resolveConnectorsClient(secrets);
  if (resolution.status === 'signed-out') return [];
  const directory = await resolution.client.listConnectors().catch(() => ({ connectors: [] }));
  return directory.connectors
    .filter((connector) => connectorHealth(connector) === 'connected')
    .slice(0, START_SUGGESTION_LIMIT)
    .map((connector) => ({ name: connectorTitle(connector) }));
}

export async function resolveStartSuggestions(
  secrets: vscode.SecretStorage,
  adapter: CliCapabilityAdapter,
  allowed: { connectors: boolean },
): Promise<StartSuggestions> {
  const [projects, skills, connectors] = await Promise.all([
    recentProjects(secrets),
    enabledSkills(adapter),
    allowed.connectors ? connectedApps(secrets) : [],
  ]);
  return { projects, skills, connectors };
}
