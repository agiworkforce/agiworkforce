import { AUTOMATIC_ROUTING_EXCLUDED_PROVIDERS } from '@agiworkforce/compliance';
import { isAutoModeModelId } from '@agiworkforce/types';
import type { ToolDefinition } from '../computer-use/browserToolDefinitions';
import {
  classifyTaskLocally,
  routingTaskTypeForPageTurn,
  resolveAutoRoute,
  type AutoRouteDecision,
  type RoutingAttachment,
  type RoutingMessage,
  type RoutingTaskType,
} from '@agiworkforce/routing';

export interface ChromeManagedChatRoutingRequest {
  selection: string;
  text: string;
  subscriptionTier?: string | null;
  history?: ReadonlyArray<RoutingMessage>;
  attachments?: ReadonlyArray<RoutingAttachment>;
  currentModelKey?: string | null;
  previousTaskType?: RoutingTaskType | null;
  admittedModelKeys?: ReadonlySet<string>;
  /** The browser tools this turn offers, so a turn that acts on pages is routed as one. */
  tools?: ReadonlyArray<Pick<ToolDefinition, 'function'>>;
  /** How many pages ride on the turn, so a comparison is not routed as a light question. */
  pageCount?: number;
}

export const ROUTING_TASK_TYPES: ReadonlySet<RoutingTaskType> = new Set([
  'coding',
  'reasoning',
  'general',
  'agentic',
  'multimodal',
  'research',
  'computer-use',
  'image_generation',
  'creative_writing',
  'long_context',
  'simple_chat',
]);

export const CHROME_MANAGED_RUNTIME_PROFILE = 'chrome/managed-chat';
export const CHROME_MANAGED_BROWSER_TASK_RUNTIME_PROFILE = 'chrome/managed-browser-task';

/**
 * What a turn falls back to when the model its route prefers is not on the account. These are task types, never model ids: the routing contract names the model.
 */
export const ROUTE_FALLBACK_TASKS: readonly RoutingTaskType[] = [
  'agentic',
  'general',
  'simple_chat',
  'computer-use',
];

/** The line the user sees when no model on the account can run the request; it names no model. */
export const NO_ROUTE_MESSAGE =
  'No model on your plan can run this right now. Choose Auto or another model and try again.';

export function resolveChromeManagedChatRoute(
  request: ChromeManagedChatRoutingRequest,
): AutoRouteDecision {
  const classifier = classifyTaskLocally(request.text, request.history ?? [], request.attachments);
  const taskType = routingTaskTypeForPageTurn(classifier.type, {
    tools: request.tools ?? [],
    text: request.text,
    pageCount: request.pageCount ?? 0,
  });
  const route = (type: RoutingTaskType): AutoRouteDecision =>
    resolveAutoRoute({
      selection: request.selection,
      taskType: type,
      subscriptionTier: request.subscriptionTier,
      trustMode: 'managed_cloud',
      runtimeProfileId:
        type === 'computer-use'
          ? CHROME_MANAGED_BROWSER_TASK_RUNTIME_PROFILE
          : CHROME_MANAGED_RUNTIME_PROFILE,
      currentModelKey: request.currentModelKey,
      previousTaskType: request.previousTaskType,
      admittedModelKeys: request.admittedModelKeys,
      excludedProviders: AUTOMATIC_ROUTING_EXCLUDED_PROVIDERS,
      fallbackToAutoForCapabilityMismatch: true,
    });
  const first = route(taskType);
  // A model the user named is honoured or refused as it is; only Auto may take another route.
  if (first.status === 'selected' || !isAutoModeModelId(request.selection)) return first;
  // The model the preferred route would use is not on this account. A turn does not fail for that,
  // browser actions least of all: it takes the next task type whose ranked models the account has.
  for (const fallback of ROUTE_FALLBACK_TASKS) {
    if (fallback === taskType) continue;
    const next = route(fallback);
    if (next.status === 'selected') return next;
  }
  return first;
}
