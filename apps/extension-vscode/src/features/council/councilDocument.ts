import * as vscode from 'vscode';
import type { CouncilOutcome, CouncilRun } from '@agiworkforce/cloud-contracts';
import { amountText, counted } from './councilPresentation';

export const COUNCIL_DOCUMENT_SCHEME = 'agi-council';

const RELEASED_DOCUMENT =
  'This text is no longer held here. Run "AGI Code: Follow the Last Council" to read the answer again, or open it in your chats.\n';

/**
 * Text a model wrote, safe to open as a document. The editor makes links of
 * Markdown and would run a `command:` one, or hand a `vscode:` one to another
 * extension. A space after the scheme leaves the words and ends the link.
 */
export function plainModelText(text: string): string {
  return text.replace(/\b(command|vscode[\w-]*):(?=\S)/giu, '$1: ');
}

const line = (text: string): string => plainModelText(text).replace(/\s+/gu, ' ').trim();

const OUTCOME: Readonly<Record<CouncilOutcome, string>> = {
  completed: 'Finished',
  partial: 'Finished with gaps',
  failed: 'Could not finish',
  cancelled: 'Stopped',
};

function section(title: string, lines: readonly string[]): string[] {
  return lines.length > 0 ? [`### ${title}`, lines.map((entry) => `- ${entry}`).join('\n')] : [];
}

function webUrl(url: string): string | null {
  try {
    const { protocol, href } = new URL(url);
    return protocol === 'https:' || protocol === 'http:' ? href : null;
  } catch {
    return null;
  }
}

function usageLines(run: CouncilRun): string[] {
  const used = amountText(run.spent);
  return [
    used
      ? `${used}, ${Math.round(run.limitUsedPercent)}% of the council's limit`
      : 'How much of your plan it used is unavailable',
    counted(run.agents.length, 'agent', 'agents'),
    `${counted(run.tokens.input, 'input token', 'input tokens')}, ${run.tokens.output.toLocaleString()} output`,
  ];
}

/** The final answer, with a short report of how it was reached below it. */
export function councilMarkdown(run: CouncilRun): string {
  const answer = run.answer?.trim();
  // A council that failed may still have the draft its last agent was writing.
  const lead =
    run.outcome === 'failed'
      ? ['The council could not give a final answer.', ...(answer ? ['What it had written:'] : [])]
      : answer
        ? []
        : ['The council ended without an answer.'];
  const open = run.disagreements.filter(
    (item) => item.resolution === null || item.basis === 'unresolved',
  );
  const failed = run.checks.filter((check) => check.result === 'failed');
  return `${[
    ...lead,
    ...(answer ? [plainModelText(answer)] : []),
    '---',
    '## Council report',
    `Outcome: ${run.outcome ? OUTCOME[run.outcome] : 'Still working'}`,
    ...section('Limits of this answer', run.limitations.map(line)),
    ...section(
      'Still open between the answers',
      open.map((item) =>
        [
          line(item.topic),
          ...item.positions.map((entry) => `  - ${line(entry.label)}: ${line(entry.position)}`),
        ].join('\n'),
      ),
    ),
    ...section(
      'Checks that did not hold',
      failed.map((check) => `${line(check.claim)}: ${line(check.detail)}`),
    ),
    ...section(
      'Sources',
      run.sources.flatMap((source) => {
        const url = webUrl(source.url);
        return url ? [`${line(source.title) || url}: <${url}>`] : [];
      }),
    ),
    ...section('Usage', usageLines(run)),
  ].join('\n\n')}\n`;
}

export function planMarkdown(plan: NonNullable<CouncilRun['plan']>): string {
  return `${[
    '## Council plan',
    plainModelText(plan.approach),
    ...section(
      'Work',
      plan.workstreams.map((stream) =>
        [stream.title, stream.role, stream.team]
          .flatMap((part) => (part ? [line(part)] : []))
          .join(', '),
      ),
    ),
    ...section('Finished when', plan.completionCriteria.map(line)),
    ...(plan.standard ? ['The standard plan is used for this request.'] : []),
  ].join('\n\n')}\n`;
}

/** Read-only documents, so closing one never asks to save it. */
export class CouncilDocuments implements vscode.TextDocumentContentProvider, vscode.Disposable {
  private readonly contents = new Map<string, string>();

  provideTextDocumentContent(uri: vscode.Uri): string {
    return this.contents.get(uri.query) ?? RELEASED_DOCUMENT;
  }

  async open(
    id: string,
    title: string,
    markdown: string,
    options: vscode.TextDocumentShowOptions,
  ): Promise<void> {
    this.contents.set(id, markdown);
    const name = encodeURIComponent(title.replace(/[\\/]/gu, '-'));
    const document = await vscode.workspace.openTextDocument(
      vscode.Uri.parse(`${COUNCIL_DOCUMENT_SCHEME}:/${name}.md?${id}`),
    );
    await vscode.window.showTextDocument(document, options);
  }

  dispose(): void {
    this.contents.clear();
  }
}
