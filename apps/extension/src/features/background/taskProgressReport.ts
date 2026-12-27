import type { AgentLoopStep } from '../computer-use/agentLoop';

/** Steps that only look at the page; they change nothing, so a stopped task's report leaves them out. */
const LOOK_ONLY_TOOLS: ReadonlySet<string> = new Set([
  'read_dom',
  'find',
  'wait',
  'screenshot',
  'read_console',
  'read_network',
  'list_tabs',
  'discover_site_tools',
]);

const MAX_REPORTED_STEPS = 12;
const MAX_STEP_CHARS = 240;

function bounded(text: string): string {
  const collapsed = text.replace(/\s+/g, ' ').trim();
  return collapsed.length > MAX_STEP_CHARS
    ? `${collapsed.slice(0, MAX_STEP_CHARS - 1)}…`
    : collapsed;
}

/**
 * What a browser task did to the page before it stopped. A task can be stopped after an action that
 * already changed something (a form sent, a record created); without this account the answer only
 * knows why it stopped and reports the action as not done. Only steps that ran are listed, each with
 * what the browser said happened, and a typed value never appears.
 */
function pageLabel(url: string): string | null {
  try {
    const parsed = new URL(url);
    // The query and fragment can carry tokens; the host and path say which page it is.
    return parsed.protocol === 'http:' || parsed.protocol === 'https:'
      ? bounded(`${parsed.host}${parsed.pathname}`)
      : null;
  } catch {
    return null;
  }
}

export class TaskProgressReport {
  private readonly steps: string[] = [];
  private omitted = 0;
  private movedTo: string | null = null;

  /**
   * The task's own last action moved the tab to this page. Its step can be stopped before it reports
   * (the new page needs an approval the person then declines), so the move itself is the evidence
   * that the action ran.
   */
  notePageMovedByTask(url: string): void {
    this.movedTo = pageLabel(url) ?? this.movedTo;
  }

  /** The task went on from that page, so it is no longer where the task stopped. */
  clearPageMove(): void {
    this.movedTo = null;
  }

  note(step: AgentLoopStep): void {
    if (step.kind !== 'tool_result') return;
    const tool = step.toolName ?? '';
    if (!tool || LOOK_ONLY_TOOLS.has(tool)) return;
    const status = step.actionOutcome?.status;
    // A refused or failed step did not change the page on purpose; it is not reported as done.
    if (status === 'refused' || status === 'failed' || step.leftToPerson === true) return;
    const what = tool === 'type' ? 'Typed into a field.' : bounded(step.toolResult ?? '') || tool;
    const checked = status === 'succeeded' ? '' : ' (not checked afterwards)';
    this.steps.push(`${what}${checked}`);
    if (this.steps.length > MAX_REPORTED_STEPS) {
      this.steps.shift();
      this.omitted += 1;
    }
  }

  /** The account for the person and the model, or null when nothing on the page was changed. */
  text(): string | null {
    if (this.steps.length === 0 && !this.movedTo) return null;
    const earlier = this.omitted > 0 ? ` (${this.omitted} earlier steps not listed)` : '';
    return [
      ...(this.steps.length > 0
        ? [
            `Before it stopped, the task had already done these steps${earlier}:`,
            ...this.steps.map((step, index) => `${index + 1}. ${step}`),
          ]
        : []),
      ...(this.movedTo
        ? [
            `The task's last action had already run: it moved the tab to ${this.movedTo}, where the task stopped.`,
          ]
        : []),
      'Check the page before repeating any step.',
    ].join('\n');
  }
}
