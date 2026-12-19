import 'server-only';

import { createSkillToolDefinition, SKILL_TOOL_NAME } from '@agiworkforce/skills';

import { mcpSkillsNotice, type OfferedMcpSkill } from '@/lib/connectors/mcp-skills';
import type { WebMcpToolDef } from '@/lib/mcp-tool-executor';

import { placeTurnSystemNotices, type ProcessedRequest } from './request-processor';
import { functionToolName } from './tool-loop-routing';

/**
 * The skills a turn may be told about: those of connectors whose tools the
 * turn is actually offered, and a Google-served skill only on a turn that
 * routes Google user data to a model that does not train on it.
 */
export function mcpSkillsForTurn(
  published: readonly OfferedMcpSkill[] | undefined,
  offeredTools: readonly WebMcpToolDef[],
  googleUserDataRouted: boolean,
): OfferedMcpSkill[] {
  return (published ?? []).filter(
    (entry) =>
      offeredTools.some((tool) => tool.serverId === entry.connectorId) &&
      (!entry.googleUserData || googleUserDataRouted),
  );
}

/**
 * Puts the first level of disclosure in front of the model: the skills'
 * names and descriptions as a fenced notice, and the skill tool that loads one.
 * The notice rides in the request, so the durable and the request-scoped
 * transports, and every resume from a checkpoint, carry the same text.
 */
export function offerMcpSkillsToTurn(
  llmRequest: ProcessedRequest['llmRequest'],
  skills: readonly OfferedMcpSkill[],
): void {
  const notice = mcpSkillsNotice(skills);
  if (!notice) return;
  const before = llmRequest.messages.length;
  placeTurnSystemNotices(llmRequest.messages, [notice]);
  if (llmRequest.turnContext) {
    llmRequest.turnContext = {
      ...llmRequest.turnContext,
      afterMessages: llmRequest.turnContext.afterMessages + llmRequest.messages.length - before,
    };
  }
  const tools = llmRequest.tools ?? [];
  if (!tools.some((tool) => functionToolName(tool) === SKILL_TOOL_NAME)) {
    llmRequest.tools = [...tools, createSkillToolDefinition() as (typeof tools)[number]];
  }
}
