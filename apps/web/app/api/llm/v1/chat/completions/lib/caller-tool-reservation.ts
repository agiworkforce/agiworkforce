// Which tool names a caller may declare in its own `tools`. On the CLI and the
// API the caller runs its own loop and owns every name it declares. Everywhere
// else a name the platform runs itself is the server's alone: a caller copy of
// it would make the tool count as offered after the server withheld it for
// that turn (a workspace switch, an operator kill switch), and the server
// would then run it.

import { isBrowserCommand } from '@agiworkforce/types';
import { PLATFORM_TOOL_METADATA } from './tool-metadata';
import { functionToolName } from './tool-loop-routing';

const CALLER_OWNED_SURFACES: ReadonlySet<string> = new Set(['cli', 'api']);

export function callerOwnsDeclaredTools(surface: string | null | undefined): boolean {
  return typeof surface === 'string' && CALLER_OWNED_SURFACES.has(surface);
}

/** A browser command stays the caller's: the extension carries it out in the person's browser. */
export function isReservedCallerToolName(
  name: string,
  surface: string | null | undefined,
): boolean {
  return (
    !callerOwnsDeclaredTools(surface) &&
    Object.hasOwn(PLATFORM_TOOL_METADATA, name) &&
    !isBrowserCommand(name)
  );
}

function forcedFunctionName(toolChoice: unknown): string | null {
  if (!toolChoice || typeof toolChoice !== 'object') return null;
  const name = (toolChoice as { function?: { name?: unknown } }).function?.name;
  return typeof name === 'string' ? name : null;
}

/**
 * Drops every reserved declaration from the request, before its caller fields
 * are captured, so neither this turn nor a checkpoint resumed from it carries
 * one. A `tool_choice` that forces a dropped name goes too. Returns the
 * dropped names.
 */
export function stripReservedCallerTools(
  request: { tools?: readonly unknown[] | undefined; tool_choice?: unknown },
  surface: string | null | undefined,
): string[] {
  if (!Array.isArray(request.tools) || callerOwnsDeclaredTools(surface)) return [];
  const stripped: string[] = [];
  const kept = request.tools.filter((tool) => {
    const name = functionToolName(tool);
    if (!isReservedCallerToolName(name, surface)) return true;
    stripped.push(name);
    return false;
  });
  if (stripped.length === 0) return [];
  request.tools = kept;
  const forced = forcedFunctionName(request.tool_choice);
  if (forced !== null && stripped.includes(forced)) delete request.tool_choice;
  return stripped;
}
