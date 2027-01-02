import type { OpenAIWireMessage, OpenAIWireToolDefinition } from '@agiworkforce/provider-protocol';
import { getModelMetadataById } from '@agiworkforce/types';
import { normalizeProviderId } from '@/lib/services/llm-cost-calculator';
import { TOOL_DIRECTORY_TOOL_NAME } from './tool-schema-state';

/** A connector tool a step declares without putting its schema in the prompt. */
export interface DeferredToolDefinition {
  definition: unknown;
  /** The turn already loaded it, so a provider without deferral is sent it as an ordinary tool. */
  loaded: boolean;
}

const PRELOADED_TOOLS_CALL_ID = 'agi_preloaded_connector_tools';
const CONNECTOR_TOOL_PREFIX = 'mcp__';

/**
 * Whether connector schemas can stay out of the prompt until they are needed.
 * The tools render ahead of everything a provider caches, so a schema chosen
 * for one question, or loaded halfway through a turn, rewrites the whole
 * prefix. Claude takes them deferred and loads one where a tool result names
 * it, after the cached part.
 */
export function loadsDeferredTools(provider: string, model: string): boolean {
  return (
    normalizeProviderId(provider) === 'anthropic' &&
    getModelMetadataById(model)?.cachePolicy?.deferredTools === true
  );
}

export function isAccountTool(name: string): boolean {
  return name === TOOL_DIRECTORY_TOOL_NAME || name.startsWith(CONNECTOR_TOOL_PREFIX);
}

/** The request as its tokens are counted: a loaded schema is prompt text wherever it is sent. */
export function withLoadedTools<
  T extends { tools?: unknown[]; deferredTools?: DeferredToolDefinition[] },
>(request: T): T {
  const loaded = (request.deferredTools ?? []).filter((tool) => tool.loaded);
  if (loaded.length === 0) return request;
  return {
    ...request,
    tools: [...(request.tools ?? []), ...loaded.map((tool) => tool.definition)],
  };
}

/** What the provider of this attempt is declared, deferred where it can be. */
export function deferredToolDefinitions(
  deferred: readonly DeferredToolDefinition[],
  native: boolean,
): OpenAIWireToolDefinition[] {
  return deferred
    .filter((tool) => native || tool.loaded)
    .map((tool) => ({
      ...(tool.definition as OpenAIWireToolDefinition),
      ...(native ? { __deferLoading: true } : {}),
    }));
}

/**
 * The call and result that load the tools this question plainly needs, as if
 * the model had asked the directory for them. They follow the question, where
 * a cached prefix has already ended, so two chats that need different tools
 * still share everything before it.
 */
export function preloadedToolMessages(names: readonly string[]): OpenAIWireMessage[] {
  if (names.length === 0) return [];
  return [
    {
      role: 'assistant',
      content: null,
      tool_calls: [
        {
          id: PRELOADED_TOOLS_CALL_ID,
          type: 'function',
          function: { name: TOOL_DIRECTORY_TOOL_NAME, arguments: JSON.stringify({ names }) },
        },
      ],
    },
    {
      role: 'tool',
      tool_call_id: PRELOADED_TOOLS_CALL_ID,
      content: '',
      __toolReferences: [...names],
    },
  ];
}
