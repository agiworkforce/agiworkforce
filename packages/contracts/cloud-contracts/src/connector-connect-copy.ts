import type { ConnectorConnectRequest } from '@agiworkforce/types';

import { describeConnectorScope } from './connector-scopes';
import { sayToolApprovalInEnglish, type ToolApprovalSay } from './tool-approval-presentation';

/** A person withheld a permission, or never gave it: the step waits for them, nothing broke. */
export function asksForMorePermission(request: Pick<ConnectorConnectRequest, 'reason'>): boolean {
  return request.reason === 'insufficient_scope';
}

export function connectorNeedsPermission(
  connectorName: string,
  say: ToolApprovalSay = sayToolApprovalInEnglish,
): string {
  return say('connectorConnect.needsPermission', '{{app}} needs more permission', {
    app: connectorName,
  });
}

export function connectorConnectHeadline(
  request: ConnectorConnectRequest,
  say: ToolApprovalSay = sayToolApprovalInEnglish,
): string {
  const app = request.connectorName;
  if (request.connectUrl === null) {
    return say('connectorConnect.cannotConnect', '{{app}} can’t be connected here', { app });
  }
  if (asksForMorePermission(request)) return connectorNeedsPermission(app, say);
  return connectorConnectAction(request, say);
}

export function connectorConnectAction(
  request: ConnectorConnectRequest,
  say: ToolApprovalSay = sayToolApprovalInEnglish,
): string {
  const app = request.connectorName;
  return request.reason === 'not_connected'
    ? say('connectorConnect.connect', 'Connect {{app}}', { app })
    : say('connectorConnect.reconnect', 'Reconnect {{app}}', { app });
}

export function connectorConnectExplanation(
  request: ConnectorConnectRequest,
  say: ToolApprovalSay = sayToolApprovalInEnglish,
): string {
  const values = { app: request.connectorName };
  if (request.connectUrl === null) {
    return say('connectorConnect.notSetUp', 'Sign-in to {{app}} is not set up here.', values);
  }
  switch (request.reason) {
    case 'not_connected':
      return say(
        'connectorConnect.notConnected',
        'This needs your {{app}} account, which isn’t connected yet.',
        values,
      );
    case 'authorization_expired':
      return say(
        'connectorConnect.expired',
        'Your {{app}} sign-in expired or was revoked.',
        values,
      );
    case 'insufficient_scope':
      return say(
        'connectorConnect.missingPermission',
        '{{app}} is connected, but without a permission this needs.',
        values,
      );
    case 'authorization_unavailable':
      return say(
        'connectorConnect.rejected',
        '{{app}} no longer accepts the saved sign-in.',
        values,
      );
  }
}

/**
 * What connecting asks for, in the sentences the connect dialog shows, each once. A permission
 * nobody has described yet keeps its own name.
 */
export function connectorRequestedAccess(scopes: readonly string[]): string[] {
  return [...new Set(scopes.map((scope) => describeConnectorScope(scope)?.sentence ?? scope))];
}
