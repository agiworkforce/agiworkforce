import {
  researchReportFilename,
  researchReportToMarkdown,
  type ResearchReportDocument,
} from '@agiworkforce/unified-chat/research-report';

const REPORT_MATCH_CHARS = 200;

function collapsed(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

export interface ResearchFollowUp {
  attachments?: File[];
  /** Text a model on this device reads with the question; it is not shown in the message. */
  localReference?: string;
}

/**
 * The report a follow-up question is about, as the turn carries it: a file, or its text for a
 * model on this device, which takes no files and must not have one uploaded for it. A report this
 * chat already holds as one of its answers is not sent a second time.
 */
export function researchFollowUp(
  report: ResearchReportDocument,
  messages: ReadonlyArray<{ role: string; content: string }>,
  { localModel }: { localModel: boolean },
): ResearchFollowUp {
  const opening = collapsed(report.content).slice(0, REPORT_MATCH_CHARS);
  const answeredHere =
    opening.length > 0 &&
    messages.some(
      (message) => message.role === 'assistant' && collapsed(message.content).includes(opening),
    );
  if (answeredHere) return {};
  const markdown = researchReportToMarkdown(report);
  const name = `${researchReportFilename(report)}.md`;
  return localModel
    ? { localReference: `The research report this question is about (${name}):\n\n${markdown}` }
    : { attachments: [new File([markdown], name, { type: 'text/markdown' })] };
}
