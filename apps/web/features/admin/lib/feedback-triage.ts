export const FEEDBACK_TRIAGE_STATUSES = ['new', 'read', 'resolved'] as const;

export type FeedbackTriageStatus = (typeof FEEDBACK_TRIAGE_STATUSES)[number];

export function isFeedbackTriageStatus(value: unknown): value is FeedbackTriageStatus {
  return (
    typeof value === 'string' && (FEEDBACK_TRIAGE_STATUSES as readonly string[]).includes(value)
  );
}
