import {
  asksForMorePermission,
  connectorConnectExplanation,
  connectorNeedsPermission,
} from '@agiworkforce/cloud-contracts';
import { readConnectorConnectRequest, type ConnectorConnectRequest } from '@agiworkforce/types';
import { sayInChat } from '@/src/i18n/chatWords';
import type { ToolCall } from '@/types/chat';

function connectRequestIn(
  toolName: string,
  texts: readonly (string | undefined)[],
): ConnectorConnectRequest | null {
  for (const text of texts) {
    const request = readConnectorConnectRequest({
      qualifiedToolName: toolName,
      result: text,
      isError: true,
    });
    if (request) return request;
  }
  return null;
}

export function connectorStepFailureSentence(params: {
  toolName: string;
  failed: boolean;
  texts: readonly (string | undefined)[];
}): string | null {
  if (!params.failed) return null;
  const request = connectRequestIn(params.toolName, params.texts);
  return request ? connectorConnectExplanation(request, sayInChat) : null;
}

/** The line of a step that waits for a permission the person has not given; it did not fail. */
export function missingPermissionSentence(tool: ToolCall): string | null {
  if (tool.status !== 'failed') return null;
  const request = connectRequestIn(tool.name, [tool.output]);
  return request && asksForMorePermission(request)
    ? connectorNeedsPermission(request.connectorName, sayInChat)
    : null;
}
