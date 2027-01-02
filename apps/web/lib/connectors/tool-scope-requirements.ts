import {
  CONNECTOR_SIGN_IN_SCOPES,
  canonicalConnectorScope,
  connectorToolsWithScopeRequirements,
  getConnectorToolScopeRequirement,
  type ConnectorToolAvailability,
} from '@agiworkforce/cloud-contracts';

function requirementFor(connectorId: string, toolName: string) {
  return getConnectorToolScopeRequirement(connectorId, toolName);
}

function canonicalSet(scopes: readonly string[]): Set<string> {
  return new Set(scopes.map(canonicalConnectorScope));
}

/**
 * Whether a grant lets the tool run. A grant that reports no scopes is not judged: some
 * providers return none, and hiding every tool would be wrong.
 */
export function grantCoversConnectorTool(
  connectorId: string,
  toolName: string,
  grantedScopes: readonly string[],
): boolean {
  const requirement = requirementFor(connectorId, toolName);
  if (!requirement || grantedScopes.length === 0) return true;
  const granted = canonicalSet(grantedScopes);
  return requirement.every((group) => group.some((scope) => granted.has(scope)));
}

/**
 * The scopes that reconnecting would add to let the tool run, or null when it needs one this
 * deployment does not request. Read from the request itself: what the app may ask for at most
 * can hold more, and a reconnect offered for that would come back without it every time.
 */
export function scopesToRequestForConnectorTool(
  connectorId: string,
  toolName: string,
  grantedScopes: readonly string[],
  requestedScopes: readonly string[],
): string[] | null {
  const requirement = requirementFor(connectorId, toolName);
  if (!requirement) return [];
  const granted = canonicalSet(grantedScopes);
  const toRequest: string[] = [];
  for (const group of requirement) {
    if (group.some((scope) => granted.has(scope))) continue;
    const asked = requestedScopes.find((scope) => group.includes(canonicalConnectorScope(scope)));
    if (!asked) return null;
    toRequest.push(asked);
  }
  return toRequest;
}

/**
 * Whether the request asks for access to data that the grant lacks, so a reconnect can add it. A
 * grant that reports no scopes is not judged, as above.
 */
export function reconnectWouldAddScope(
  grantedScopes: readonly string[],
  requestedScopes: readonly string[],
): boolean {
  if (grantedScopes.length === 0) return false;
  const granted = canonicalSet(grantedScopes);
  return requestedScopes
    .map(canonicalConnectorScope)
    .some((scope) => !granted.has(scope) && !CONNECTOR_SIGN_IN_SCOPES.includes(scope));
}

/** Every scope reconnecting could add for this connector's known tools that the grant lacks. */
export function reconnectableScopesForGrant(
  connectorId: string,
  grantedScopes: readonly string[],
  requestedScopes: readonly string[],
): string[] {
  const scopes = new Set<string>();
  for (const toolName of connectorToolsWithScopeRequirements(connectorId)) {
    if (grantCoversConnectorTool(connectorId, toolName, grantedScopes)) continue;
    const added = scopesToRequestForConnectorTool(
      connectorId,
      toolName,
      grantedScopes,
      requestedScopes,
    );
    for (const scope of added ?? []) scopes.add(scope);
  }
  return [...scopes];
}

export interface WithheldConnectorTool {
  toolName: string;
  /** Scopes reconnecting would add, or null when this deployment does not request them. */
  scopesToRequest: string[] | null;
}

export function partitionToolsByGrantedScopes<T extends { toolName: string }>(
  connectorId: string,
  tools: readonly T[],
  grantedScopes: readonly string[],
  requestedScopes: readonly string[],
): { offered: T[]; withheld: WithheldConnectorTool[] } {
  const offered: T[] = [];
  const withheld: WithheldConnectorTool[] = [];
  for (const tool of tools) {
    if (grantCoversConnectorTool(connectorId, tool.toolName, grantedScopes)) {
      offered.push(tool);
    } else {
      withheld.push({
        toolName: tool.toolName,
        scopesToRequest: scopesToRequestForConnectorTool(
          connectorId,
          tool.toolName,
          grantedScopes,
          requestedScopes,
        ),
      });
    }
  }
  return { offered, withheld };
}

/**
 * Each tool the grant cannot run, keyed by name, with whether reconnecting would let it run.
 * A tool missing from the map is available. Decided as chat and the executor decide it.
 */
export function withheldToolAvailability(
  connectorId: string,
  tools: readonly { toolName: string }[],
  grantedScopes: readonly string[],
  requestedScopes: readonly string[],
): Map<string, Exclude<ConnectorToolAvailability, 'available'>> {
  const { withheld } = partitionToolsByGrantedScopes(
    connectorId,
    tools,
    grantedScopes,
    requestedScopes,
  );
  return new Map(
    withheld.map((tool) => [
      tool.toolName,
      tool.scopesToRequest && tool.scopesToRequest.length > 0 ? 'needs-reconnect' : 'not-requested',
    ]),
  );
}

/**
 * How the model learns about tools withheld for want of a scope, so a request for one is
 * answered honestly instead of being met as if the tool did not exist.
 */
export function withheldToolsDescription(
  label: string,
  withheld: readonly WithheldConnectorTool[],
): string {
  const reconnectable = withheld.filter((tool) => tool.scopesToRequest !== null);
  const unavailable = withheld.filter((tool) => tool.scopesToRequest === null);
  const parts = [`${label} is connected, but its authorization does not cover some of its tools.`];
  if (unavailable.length > 0) {
    parts.push(
      `Not available here, because this app does not ask ${label} for the permission they need: ${unavailable.map((tool) => tool.toolName).join(', ')}. If the user asks for one, say so plainly.`,
    );
  }
  if (reconnectable.length > 0) {
    parts.push(
      `Available after the user reconnects ${label} with an added permission: ${reconnectable.map((tool) => tool.toolName).join(', ')}. Call this tool when the user asks for one; it shows them a button to reconnect.`,
    );
  } else {
    parts.push('Calling this tool only repeats that explanation.');
  }
  return parts.join(' ');
}
