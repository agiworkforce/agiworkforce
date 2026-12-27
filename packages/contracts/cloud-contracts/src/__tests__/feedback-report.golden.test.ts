import { describe, expect, it } from 'vitest';
import golden from '../__fixtures__/feedback-report.golden.json';
import {
  FeedbackClientSchema,
  FeedbackReportIdSchema,
  feedbackReportBody,
  type FeedbackReportInput,
} from '../feedback-report';
import { supportDiagnosticsSchema } from '../support';

const written: Omit<FeedbackReportInput, 'type' | 'subject' | 'message'> = {
  reportId: '0d5a2f0e-6c1b-4a7e-9f57-2b1f6f1f8a11',
  source: 'cli',
  occurredAt: '2026-12-26T09:30:00.250Z',
  platform: 'linux-x86_64',
  version: '1.2.3',
  userAgent: 'agi/1.2.3 (linux-x86_64)',
  client: { appVersion: '1.2.3', os: 'linux', osVersion: 'ubuntu 24.04', arch: 'x86_64' },
};

// apps/cli/src/cloud/feedback.rs builds the same three reports against this file.
describe('the feedback report golden', () => {
  it.each([
    {
      ...written,
      type: 'bug' as const,
      subject: 'Bug report: The diff view hangs on large files.',
      message: 'The diff view hangs on large files.\nIt started after the last update.',
      diagnostics: golden.bug.diagnostics,
    },
    {
      ...written,
      type: 'feature' as const,
      subject: 'Feature request: A dark theme for the diff view',
      message: 'A dark theme for the diff view',
    },
    {
      ...written,
      type: 'general' as const,
      subject: 'Feedback: The plan view is clear',
      message: 'The plan view is clear',
    },
  ])('is the body every surface sends for a $type report', (input) => {
    expect(feedbackReportBody(input)).toEqual(golden[input.type]);
    expect(FeedbackReportIdSchema.parse(golden[input.type].report_id)).toBe(written.reportId);
    expect(FeedbackClientSchema.strict().parse(golden[input.type].metadata.client)).toEqual(
      written.client,
    );
  });

  it('carries diagnostics the server accepts', () => {
    expect(supportDiagnosticsSchema.safeParse(golden.bug.diagnostics).success).toBe(true);
  });
});
