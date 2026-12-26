import {
  researchReportFilename,
  researchReportToMarkdown,
  type ResearchReportDocument,
} from '@agiworkforce/unified-chat/research-report';

const REPORT_MATCH_CHARS = 200;

function collapsed(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

/**
 * The report a follow-up question is about, as a file the person's message carries. A report this
 * chat already holds as one of its answers is not sent a second time.
 */
export function researchFollowUpAttachments(
  report: ResearchReportDocument,
  messages: ReadonlyArray<{ role: string; content: string }>,
): File[] | undefined {
  const opening = collapsed(report.content).slice(0, REPORT_MATCH_CHARS);
  const answeredHere =
    opening.length > 0 &&
    messages.some(
      (message) => message.role === 'assistant' && collapsed(message.content).includes(opening),
    );
  if (answeredHere) return undefined;
  return [
    new File([researchReportToMarkdown(report)], `${researchReportFilename(report)}.md`, {
      type: 'text/markdown',
    }),
  ];
}
