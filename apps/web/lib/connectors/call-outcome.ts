import 'server-only';

import { SdkErrorCode } from '@modelcontextprotocol/client';

import { detectConnectorAuthChallenge } from '@/lib/connectors/oauth-challenge';
import { EgressPolicyError } from '@/lib/egress-policy';
import { McpEgressRefusedError } from '@/lib/mcp-egress-policy';
import type { CredentialedRefusal } from '@/lib/url-fetch/guarded-fetch';

export const UNANSWERED_CALL_NOTICE =
  'The connector did not answer, so this call may already have taken effect. If it sends, creates, changes or deletes anything, do not call it again: tell the user its outcome is unknown. A call that only reads can be repeated.';

const HTTP_CLIENT_ERROR = 400;
const HTTP_SERVER_ERROR = 500;

const POSSIBLY_DELIVERED_REFUSALS: ReadonlySet<string> = new Set<CredentialedRefusal>([
  'unreachable',
  'timeout',
  'cancelled',
]);

const RAISED_BEFORE_SENDING: ReadonlySet<unknown> = new Set([
  SdkErrorCode.NotConnected,
  SdkErrorCode.NotInitialized,
  SdkErrorCode.CapabilityNotSupported,
  SdkErrorCode.MethodNotSupportedByProtocolVersion,
]);

export function requestMayHaveBeenDelivered(refusal: string): boolean {
  return POSSIBLY_DELIVERED_REFUSALS.has(refusal);
}

/**
 * A tools/call that left this process and got no answer, so the server may have
 * run it. The message is the original error's, already fenced by the MCP client.
 */
export class UnansweredConnectorCallError extends Error {
  constructor(cause: unknown) {
    super(cause instanceof Error ? cause.message : String(cause), { cause });
    this.name = 'UnansweredConnectorCallError';
  }
}

function answeredStatus(error: object): number | null {
  const { status } = error as { status?: unknown };
  return typeof status === 'number' ? status : null;
}

/** Whether a rejected tools/call could still have run. Anything not known to be refused could. */
function mayHaveRun(error: unknown): boolean {
  if (!error || typeof error !== 'object') return true;
  if (detectConnectorAuthChallenge(error) || error instanceof EgressPolicyError) return false;
  if (error instanceof McpEgressRefusedError) return requestMayHaveBeenDelivered(error.refusal);
  const status = answeredStatus(error);
  if (status !== null) return status < HTTP_CLIENT_ERROR || status >= HTTP_SERVER_ERROR;
  return !RAISED_BEFORE_SENDING.has((error as { code?: unknown }).code);
}

/** Rejects with `UnansweredConnectorCallError` when the dispatched call's outcome is unknown. */
export async function withUnansweredCallMarked<T>(call: Promise<T>): Promise<T> {
  try {
    return await call;
  } catch (error) {
    throw mayHaveRun(error) ? new UnansweredConnectorCallError(error) : error;
  }
}
