import 'server-only';

import { codeModeToolDef, type CodeModeCallableTool } from '@/lib/code-execution/code-mode';
import { isGoogleUserDataToolName } from '@/lib/connectors/google-user-data';
import { isSensitiveDataToolName } from '@/lib/connectors/sensitive-data-connectors';
import { EXECUTE_CODE_TOOL, RUN_TOOL_SCRIPT_TOOL } from '@/lib/e2b/execution-tools';
import type { WebMcpToolDef } from '@/lib/mcp-tool-executor';

import type { ProcessedRequest } from './request-processor';
import { resolveToolMetadata } from './tool-metadata';
import { functionToolName } from './tool-loop-routing';

/**
 * The tools a Code Mode script may call on this turn: reads of the connectors
 * whose tools the turn is offered. Google user data and health or bank records
 * never go into a script, so their tools stay direct calls.
 */
export function codeModeCallableTools(
  connectorTools: readonly WebMcpToolDef[],
): CodeModeCallableTool[] {
  return connectorTools
    .filter(
      (tool) =>
        tool.origin === 'connector' &&
        tool.googleUserData !== true &&
        !isGoogleUserDataToolName(tool.qualifiedName) &&
        !isSensitiveDataToolName(tool.qualifiedName) &&
        resolveToolMetadata(tool.qualifiedName, tool.annotations).actionClass === 'read',
    )
    .map((tool) => ({
      name: tool.qualifiedName,
      ...(tool.description ? { description: tool.description } : {}),
    }));
}

/**
 * Offers Code Mode when the turn already runs code in the sandbox and has a
 * connector read to call. Without the sandbox tool (plan, account setting,
 * route or a turn that rules code out) nothing is added and the model calls
 * tools one at a time, as before.
 */
export function offerCodeModeToTurn(
  llmRequest: ProcessedRequest['llmRequest'],
  connectorTools: readonly WebMcpToolDef[],
): void {
  const tools = llmRequest.tools ?? [];
  const names = new Set(tools.map(functionToolName));
  if (!names.has(EXECUTE_CODE_TOOL) || names.has(RUN_TOOL_SCRIPT_TOOL)) return;
  const callable = codeModeCallableTools(connectorTools);
  if (callable.length === 0) return;
  llmRequest.tools = [...tools, codeModeToolDef(callable) as (typeof tools)[number]];
}
