import 'server-only';

import { createSkillToolDefinition, SKILL_TOOL_NAME } from '@agiworkforce/skills';

import {
  MCP_SKILLS_NOTICE_MARKER,
  MCP_SKILLS_POINTER_NOTICE,
  mcpSkillsListing,
  type OfferedMcpSkill,
} from '@/lib/connectors/mcp-skills';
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
 * Puts the first level of disclosure in front of the model. The servers'
 * names and descriptions go, fenced, into the skill tool's description, where
 * the servers' tool descriptions already are; the system message the turn gets
 * is the host's own pointer and holds no server-written text. Returns whether
 * a listing was offered: the caller counts that as outside content in the run,
 * so the injection check's ranks apply to every call after it.
 */
export function offerMcpSkillsToTurn(
  llmRequest: ProcessedRequest['llmRequest'],
  skills: readonly OfferedMcpSkill[],
): boolean {
  const listing = mcpSkillsListing(skills);
  if (!listing) return false;
  const alreadyPointed = llmRequest.messages.some(
    (message) =>
      message.role === 'system' &&
      typeof message.content === 'string' &&
      message.content.includes(MCP_SKILLS_NOTICE_MARKER),
  );
  if (!alreadyPointed) {
    const before = llmRequest.messages.length;
    placeTurnSystemNotices(llmRequest.messages, [MCP_SKILLS_POINTER_NOTICE]);
    if (llmRequest.turnContext) {
      llmRequest.turnContext = {
        ...llmRequest.turnContext,
        afterMessages: llmRequest.turnContext.afterMessages + llmRequest.messages.length - before,
      };
    }
  }
  const tools = (llmRequest.tools ?? []).filter(
    (tool) => functionToolName(tool) !== SKILL_TOOL_NAME,
  );
  llmRequest.tools = [...tools, createSkillToolDefinition(listing) as (typeof tools)[number]];
  return true;
}
