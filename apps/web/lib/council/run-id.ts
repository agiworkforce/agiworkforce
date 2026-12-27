/**
 * The start of the request id of every council’s run. It marks the run as a
 * council where only the run can be read, such as the check for an active turn,
 * without that check depending on the council’s own tables.
 */
export const COUNCIL_REQUEST_PREFIX = 'council:';

export function isCouncilRequestId(requestId: string): boolean {
  return requestId.startsWith(COUNCIL_REQUEST_PREFIX);
}
