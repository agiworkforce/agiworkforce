import 'server-only';

import {
  SupportCaseHandoverSchema,
  type SupportCaseHandover,
} from '@agiworkforce/cloud-contracts/support';

import { storedCustomerText } from '@/lib/support/stored-text';

const ISSUE_MAX_CHARS = 2_000;

/** What the case is about can be words a customer typed, a pasted key included. */
export function handoverIssue(issue: string): string {
  return storedCustomerText(issue, ISSUE_MAX_CHARS);
}

/** A stored handover. One from before the issue was cleared of secrets is cleared as it is read. */
export function readHandover(value: unknown): SupportCaseHandover {
  const parsed = SupportCaseHandoverSchema.safeParse(value ?? {});
  if (!parsed.success) return SupportCaseHandoverSchema.parse({});
  return { ...parsed.data, issue: handoverIssue(parsed.data.issue) };
}
