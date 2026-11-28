import { isDeviceStepTool } from '@agiworkforce/local-runtime-contract';
import { isExecutionTool } from '@/lib/e2b/execution-tools';
import type { WebMcpToolDef } from '@/lib/mcp-tool-executor';
import { isUrlFetchTool } from '@/lib/url-fetch/url-fetch-tool';
import { isWebSearchTool } from '@/lib/web-search/web-search-tool';
import { SKILL_TOOL_NAME } from '@agiworkforce/skills';
import { isManagedOfficeFileTool } from '@/lib/services/managed-office-file-service';
import { isMapSearchTool } from '@/lib/services/map-search-tool-service';
import { isAnswerUiTool } from '@/lib/services/answer-ui-tool-service';
import { isCurrencyTool } from '@/lib/services/currency-tool-service';
import { isQuizTool } from '@/lib/services/quiz-tool-service';
import { isStockQuoteTool } from '@/lib/services/stock-quote/stock-quote-tool-service';
import { isTimeTool } from '@/lib/services/time-tool-service';
import { isTranslationTool } from '@/lib/services/translation-tool-service';
import { isWeatherTool } from '@/lib/services/weather-tool-service';
import { isFileSearchTool } from '@/lib/server/tools/file-search-tool';
import { isMemoryTool } from '@/lib/server/tools/memory-tools';
import { isPluginDraftTool } from '@/lib/server/tools/plugin-draft-tool';
import { isScheduleTool } from '@/lib/server/tools/schedule-tool';
import {
  ITINERARY_TOOL_NAME,
  PLACES_SEARCH_TOOL_NAME,
  PRODUCT_COMPARISON_TOOL_NAME,
  WEB_IMAGES_TOOL_NAME,
  isImageChatToolName,
} from '@agiworkforce/types';
import {
  DEFAULT_TOOL_APPROVAL_POLICY,
  type ToolApprovalPolicy,
} from '@shared/types/toolApprovalPolicy';
import { policyAutoApprovesTool } from './tool-metadata';

export type ToolLoopApprovalMode = 'auto' | 'manual';

export interface ToolLoopInputClassification {
  hasMcpTools: boolean;
  hasExecutionTools: boolean;
  hasUrlFetchTools: boolean;
  hasWebSearchTools: boolean;
  hasSkillTools: boolean;
  hasOfficeFileTools: boolean;
  hasMapSearchTools: boolean;
  hasPlaceTools: boolean;
  hasProductComparisonTools: boolean;
  hasAnswerUiTools: boolean;
  hasCardTools: boolean;
  hasImageTools: boolean;
  hasDeviceStepTools: boolean;
  hasFileSearchTools: boolean;
  hasScheduleTools: boolean;
  hasPluginDraftTools: boolean;
  hasMemoryTools: boolean;
  shouldRun: boolean;
  approvalMode: ToolLoopApprovalMode;
}

export function functionToolName(tool: unknown): string {
  if (!tool || typeof tool !== 'object') return '';
  const candidate = tool as { function?: { name?: unknown } };
  return typeof candidate.function?.name === 'string' ? candidate.function.name : '';
}

/**
 * Which offered tools this account's policy will not run unattended.
 *
 * First-party tools are not exempt: `web_search` and `url_fetch` are both
 * declared `createsEgressPath`, and the Tool Approvals setting names web search
 * as something that "still asks first". In 'auto' mode `resolveToolCallGate`
 * returns `allow` without consulting the account policy, so the mode follows
 * the policy applied to the tools actually offered. MCP and connector tools
 * force manual on their own: they are undeclared in
 * `PLATFORM_TOOL_METADATA`, so nothing auto-approves them under either policy.
 */
function anyToolNeedsApproval(names: readonly string[], policy: ToolApprovalPolicy): boolean {
  return names.some((name) => !policyAutoApprovesTool(policy, name));
}

export function withoutAnswerUiTool<T>(tools: T[] | undefined): T[] | undefined {
  if (!tools) return tools;
  const kept = tools.filter((tool) => !isAnswerUiTool(functionToolName(tool)));
  if (kept.length === tools.length) return tools;
  return kept.length > 0 ? kept : undefined;
}

export function classifyToolLoopInputs(
  mcpTools: WebMcpToolDef[],
  requestTools: unknown[] | undefined,
  toolApprovalPolicy: ToolApprovalPolicy = DEFAULT_TOOL_APPROVAL_POLICY,
  options: { requiredNativeSearch?: boolean; callerContinuation?: boolean } = {},
): ToolLoopInputClassification {
  const names = (requestTools ?? []).map(functionToolName).filter(Boolean);
  const hasMcpTools = mcpTools.length > 0;
  const hasExecutionTools = names.some(isExecutionTool);
  const hasUrlFetchTools = names.some(isUrlFetchTool);
  const hasWebSearchTools = names.some(isWebSearchTool);
  const hasSkillTools = names.includes(SKILL_TOOL_NAME);
  const hasOfficeFileTools = names.some(isManagedOfficeFileTool);
  const hasMapSearchTools = names.some(isMapSearchTool);
  const hasPlaceTools = names.some(
    (name) => name === PLACES_SEARCH_TOOL_NAME || name === ITINERARY_TOOL_NAME,
  );
  const hasProductComparisonTools = names.includes(PRODUCT_COMPARISON_TOOL_NAME);
  const hasAnswerUiTools = names.some(isAnswerUiTool);
  const hasCardTools = names.some(
    (name) =>
      isWeatherTool(name) ||
      isTimeTool(name) ||
      isTranslationTool(name) ||
      isCurrencyTool(name) ||
      isQuizTool(name) ||
      isStockQuoteTool(name) ||
      name === WEB_IMAGES_TOOL_NAME,
  );
  const hasImageTools = names.some(isImageChatToolName);
  // A device step is carried out by the user's own machine while the loop is
  // suspended. Without the loop there is nothing to suspend, and the raw tool
  // call would reach the client as a call nobody runs.
  const hasDeviceStepTools = names.some(isDeviceStepTool);
  const hasFileSearchTools = names.some(isFileSearchTool);
  const hasScheduleTools = names.some(isScheduleTool);
  const hasPluginDraftTools = names.some(isPluginDraftTool);
  const hasMemoryTools = names.some(isMemoryTool);

  return {
    hasMcpTools,
    hasExecutionTools,
    hasUrlFetchTools,
    hasWebSearchTools,
    hasSkillTools,
    hasOfficeFileTools,
    hasMapSearchTools,
    hasPlaceTools,
    hasProductComparisonTools,
    hasAnswerUiTools,
    hasCardTools,
    hasImageTools,
    hasDeviceStepTools,
    hasFileSearchTools,
    hasScheduleTools,
    hasPluginDraftTools,
    hasMemoryTools,
    shouldRun:
      options.callerContinuation === true ||
      hasMcpTools ||
      hasExecutionTools ||
      hasUrlFetchTools ||
      hasWebSearchTools ||
      hasSkillTools ||
      hasOfficeFileTools ||
      hasMapSearchTools ||
      hasPlaceTools ||
      hasProductComparisonTools ||
      hasCardTools ||
      hasImageTools ||
      hasDeviceStepTools ||
      hasFileSearchTools ||
      hasScheduleTools ||
      hasPluginDraftTools ||
      hasMemoryTools ||
      // A provider-run search is not a function tool, so nothing above sees it.
      // The loop is the only place a required search the model skipped is asked
      // for again, so a required one has to run there.
      options.requiredNativeSearch === true,
    approvalMode:
      hasMcpTools ||
      anyToolNeedsApproval(
        [...names, ...mcpTools.map((tool) => tool.qualifiedName)],
        toolApprovalPolicy,
      )
        ? 'manual'
        : 'auto',
  };
}
