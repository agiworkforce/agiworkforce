import { estimateTokens } from '@agiworkforce/routing';
import {
  contextBudgetTokens,
  getModelMetadataById,
  isAutoModeModelId,
  getProviderOffering,
  providerOfferingDisplayName,
  resolveChatContextBudget,
  ROUTING_INPUT_BUDGET_SHARE,
} from '@agiworkforce/types';
import { freeQuotaChatOffering } from '../../lib/free-model-handoff';

export {
  CONTEXT_RESERVE_TOKENS,
  contextBudgetTokens,
  MIN_CONTEXT_BUDGET_TOKENS,
} from '@agiworkforce/types';
export const MULTIMODAL_PART_TOKENS = 800;
const PER_MESSAGE_OVERHEAD_TOKENS = 4;

export type ContextSizedMessage = {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string;
  multimodal_content?: unknown[];
  tool_calls?: unknown[];
};

export function estimateMessageTokens(message: ContextSizedMessage, model: string): number {
  const parts = Array.isArray(message.multimodal_content) ? message.multimodal_content.length : 0;
  const toolCallJson = message.tool_calls ? JSON.stringify(message.tool_calls) : '';
  return (
    estimateTokens(typeof message.content === 'string' ? message.content : '', model) +
    estimateTokens(toolCallJson, model) +
    parts * MULTIMODAL_PART_TOKENS +
    PER_MESSAGE_OVERHEAD_TOKENS
  );
}

export function estimateConversationTokens(
  messages: readonly ContextSizedMessage[],
  model: string,
): number {
  let total = 0;
  for (const message of messages) total += estimateMessageTokens(message, model);
  return total;
}

export type ModelCompatibilityCode =
  'unknown_model' | 'context_overflow' | 'no_vision' | 'no_tools' | 'no_attachments';

export interface ModelCompatibilityFinding {
  code: ModelCompatibilityCode;
  message: string;
}

export interface ModelCompatibilityRequest {
  /** Conversation history the next turn would carry, oldest first. */
  messages: readonly ContextSizedMessage[];
  /** The turn sends at least one image, so the model has to read images. */
  hasImages: boolean;
  hasAttachments?: boolean;
  hasNonImageAttachments?: boolean;
  historicalAttachments?: boolean;
  /** The turn has web search, connectors, code execution or another tool armed. */
  needsTools: boolean;
  /** What the tool controls are called in this state, for the copy. */
  toolLabel?: string;
  /**
   * The account's plan, once known. A plan may let each model hold a different
   * amount of chat, and on a plan that refuses a full chat a model the history
   * has outgrown would refuse the next turn. Absent, only the model's window
   * is checked.
   */
  planTier?: string | null;
}

export interface ModelCompatibilityResult {
  modelId: string;
  modelName: string | null;
  findings: ModelCompatibilityFinding[];
  estimatedTokens: number;
  budgetTokens: number | null;
  /**
   * The history has outgrown this model on a plan that refuses a full chat, so
   * a turn sent to it would be refused. Auto does not keep a chat on such a
   * model while another still fits.
   */
  fullOnPlan?: true;
}

function formatTokens(tokens: number): string {
  if (tokens >= 1_000_000) return `${Math.round(tokens / 100_000) / 10}M`;
  if (tokens >= 1_000) return `${Math.round(tokens / 1_000)}K`;
  return String(tokens);
}

/**
 * Everything the composer has to know before it moves a conversation onto
 * another model: whether the history still fits, and whether the model can do
 * what this turn is asking for. Capability and limit both come from the
 * catalogue, never from a provider name.
 */
export function evaluateModelCompatibility(
  modelId: string | null | undefined,
  request: ModelCompatibilityRequest,
): ModelCompatibilityResult {
  const offering = modelId ? getProviderOffering(modelId) : undefined;
  if (offering?.quotaProbeProtocol) {
    const handsOver = freeQuotaChatOffering(modelId) !== null;
    return {
      modelId: modelId!,
      modelName: providerOfferingDisplayName(modelId!) ?? offering.displayName,
      findings: [
        ...(request.hasAttachments &&
        (!offering.quotaChatImageInput || request.hasNonImageAttachments)
          ? [
              {
                code: 'no_attachments' as const,
                message: handsOver
                  ? offering.quotaChatImageInput
                    ? 'This free model reads images only. Free Auto answers a message that carries other files.'
                    : 'This free model reads text only. Free Auto answers a message that carries attached files.'
                  : offering.quotaChatImageInput
                    ? 'This free model accepts images only. Remove other files or use Free Auto.'
                    : 'This free model accepts text only. Remove attached files or use Free Auto.',
              },
            ]
          : []),
        ...(request.historicalAttachments
          ? [
              {
                code: 'no_vision' as const,
                message:
                  'Earlier attachments will not be sent to this promotional free model. Use Free Auto if your next answer depends on them.',
              },
            ]
          : []),
        ...(request.needsTools
          ? [
              {
                code: 'no_tools' as const,
                message: handsOver
                  ? 'This free model has no tools. Free Auto answers a message that uses them.'
                  : 'Turn off tools to use this free model.',
              },
            ]
          : []),
      ],
      estimatedTokens: 0,
      budgetTokens: null,
    };
  }
  if (isAutoModeModelId(modelId)) {
    return {
      modelId: modelId ?? '',
      modelName: null,
      findings: [],
      estimatedTokens: 0,
      budgetTokens: null,
    };
  }
  const metadata = getModelMetadataById(modelId);
  const resolvedId = metadata?.id ?? modelId ?? '';
  if (!metadata) {
    return {
      modelId: resolvedId,
      modelName: null,
      findings: modelId
        ? [
            {
              code: 'unknown_model',
              message: 'This model is not in the catalogue, so its limits cannot be checked.',
            },
          ]
        : [],
      estimatedTokens: 0,
      budgetTokens: null,
    };
  }

  const estimatedTokens = estimateConversationTokens(request.messages, metadata.id);
  const contextWindow = metadata.contextWindow ?? 0;
  const modelBudgetTokens =
    contextWindow > 0 ? contextBudgetTokens(contextWindow, metadata.maxOutputTokens ?? 0) : null;
  const planBudget = request.planTier
    ? resolveChatContextBudget({
        planTier: request.planTier,
        modelId: metadata.id,
        maxOutputTokens: metadata.maxOutputTokens ?? 0,
      })
    : null;
  // Only a plan that refuses a full chat bounds the switch: there the chat
  // would stop on the target model. A plan that summarises in place keeps the
  // window check it always had (D-2026-12-07-01 leaves paid plans unchanged).
  // The server also counts the system prompt and tool schemas, which this
  // estimate of the messages alone does not, so the check stops short of the
  // budget by the share routing uses.
  const refusesWhenFull = planBudget?.whenFull === 'new-chat';
  const planBudgetTokens =
    planBudget && refusesWhenFull
      ? Math.floor(planBudget.budgetTokens * ROUTING_INPUT_BUDGET_SHARE)
      : null;
  const budgetTokens =
    planBudgetTokens !== null &&
    (modelBudgetTokens === null || planBudgetTokens < modelBudgetTokens)
      ? planBudgetTokens
      : modelBudgetTokens;

  const findings: ModelCompatibilityFinding[] = [];
  const overflows = budgetTokens !== null && estimatedTokens > budgetTokens;
  const fullOnPlan = overflows && refusesWhenFull && budgetTokens === planBudgetTokens;
  if (overflows) {
    findings.push({
      code: 'context_overflow',
      message: fullOnPlan
        ? `This chat is too long for ${metadata.name} on your plan. It would be full there.`
        : `This conversation is about ${formatTokens(estimatedTokens)} tokens and ${metadata.name} holds ${formatTokens(budgetTokens)}. Older messages will be left out of the next reply.`,
    });
  }
  if (request.hasImages && !metadata.capabilities.vision) {
    findings.push({
      code: 'no_vision',
      message: `${metadata.name} cannot read images, so the images in this conversation will be ignored.`,
    });
  }
  if (request.needsTools && !metadata.capabilities.tools) {
    findings.push({
      code: 'no_tools',
      message: `${metadata.name} cannot call tools, so ${request.toolLabel ?? 'the tools you switched on'} will be off for this turn.`,
    });
  }

  return {
    modelId: metadata.id,
    modelName: metadata.name,
    findings,
    estimatedTokens,
    budgetTokens,
    ...(fullOnPlan ? { fullOnPlan: true as const } : {}),
  };
}
