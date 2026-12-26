/** The audit events a finished tool call is recorded under, whichever tool ran. */
export const TOOL_AUDIT_EVENT_TYPES: readonly string[] = [
  'tool_executed',
  'browser_action',
  'computer_use_action',
];
