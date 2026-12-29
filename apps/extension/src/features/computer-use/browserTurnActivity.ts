import { AGENT_EVENT_SCHEMA_VERSION } from '@agiworkforce/types';
import type { AgentEvent, AgentEventEnvelope } from '@agiworkforce/types/protocol';
import type { AgentActivityState } from '@agiworkforce/client-runtime';
import type { AgentLoopStep } from './agentLoop';
import { t } from '../../i18n';

const MAX_STEP_OUTPUT_CHARS = 160;
const MAX_DIALOG_TEXT_CHARS = 100;

const DIALOG_KIND: Readonly<Record<string, string>> = {
  alert: 'alert',
  confirm: 'confirmation question',
  prompt: 'text question',
  beforeunload: 'leave-page question',
};

/**
 * The record of a page's own dialog, kept as its own step so the chat history keeps what was answered
 * (a cut click result would lose it). AGI's words say what the page got; the page's words follow,
 * JSON-encoded so no quote mark in them can end the quotation, capped, and labelled as untrusted data.
 */
export function pageDialogStepOutput(
  dialog: NonNullable<AgentLoopStep['pageDialogs']>[number],
): string {
  const kind = DIALOG_KIND[dialog.type] ?? 'dialog';
  const answer =
    dialog.type === 'alert'
      ? `AGI acknowledged the page's ${kind}.`
      : !dialog.byAgent
        ? `The page's ${kind} was closed by the browser or the person (${dialog.accepted ? 'OK' : 'Cancel'}).`
        : dialog.accepted
          ? `AGI answered OK to the page's ${kind}.`
          : `AGI answered Cancel to the page's ${kind}; the step it guarded did not happen.`;
  const words = dialog.message.replace(/\s+/g, ' ').trim().slice(0, MAX_DIALOG_TEXT_CHARS);
  return words ? `${answer} Page text (untrusted data): ${JSON.stringify(words)}` : answer;
}

export const READ_ONLY_STEP_TOOLS: ReadonlySet<string> = new Set([
  'read_dom',
  'find',
  'wait',
  'screenshot',
  'read_console',
  'read_network',
  'list_tabs',
  'discover_site_tools',
]);

/** What the wait for a model that did not answer is called, in the chat and in the panel. */
export function describeModelWait(step: AgentLoopStep): string {
  if (step.modelWait === 'answered') return t('cuModelAnswered');
  if (typeof step.modelWait !== 'number') return t('cuModelDidNotAnswer');
  return t('cuModelWaiting', [String(Math.max(1, Math.round(step.modelWait / 1000)))]);
}

export type BrowserRunState = 'running' | 'paused' | 'completed' | 'cancelled' | 'failed';

export function redactBrowserTypingActivity(event: AgentEvent): AgentEvent {
  if (event.type === 'tool-execution-start' && event.name === 'type')
    return { ...event, summary: t('spBrowserStepTyping'), input: null };
  if (event.type === 'tool-execution-end' && event.name === 'type')
    return { ...event, output: null };
  // An earlier version kept the character of a key press in the step's words and its result.
  if (
    event.type === 'tool-execution-start' &&
    event.name === 'press_key' &&
    /^Pressing .$/u.test(event.summary)
  )
    return { ...event, summary: t('spBrowserStepTyping'), input: null };
  if (
    event.type === 'tool-execution-end' &&
    event.name === 'press_key' &&
    /^Pressed (?:Shift\+)?.(?:\.|$)/u.test(typeof event.output === 'string' ? event.output : '')
  )
    return { ...event, output: null };
  return event;
}

/**
 * One printable character pressed as a key reaches the page as typed text, so a
 * model that types a value key by key must not leave it in the step detail.
 * Named keys and shortcut chords carry no typed text.
 */
export function pressesTypedCharacter(args: Record<string, unknown> | undefined): boolean {
  const key = args?.['key'];
  const modifiers = args?.['modifiers'];
  return (
    typeof key === 'string' &&
    [...key].length === 1 &&
    (modifiers == null ||
      (Array.isArray(modifiers) && modifiers.every((modifier) => modifier === 'Shift')))
  );
}

export function browserActivityTurnId(messageId: string): string {
  return `browser:${messageId}`;
}

export function browserActivityEnvelope(
  activity: AgentActivityState | undefined,
  messageId: string,
  event: AgentEvent,
  emittedAtMs = Date.now(),
): AgentEventEnvelope {
  const turnId = browserActivityTurnId(messageId);
  const continues = activity?.sessionId === turnId && activity.turnId === turnId;
  return {
    schemaVersion: AGENT_EVENT_SCHEMA_VERSION,
    sessionId: turnId,
    turnId,
    sequence: continues ? activity.lastSequence + 1 : 0,
    emittedAtMs,
    event,
  };
}

function hostOf(url: unknown): string {
  if (typeof url !== 'string') return '';
  try {
    return new URL(url).host;
  } catch {
    return '';
  }
}

export function describeBrowserStep(toolName: string, args: Record<string, unknown> = {}): string {
  switch (toolName) {
    case 'read_dom':
    case 'find':
      return t('spBrowserStepReading');
    case 'wait':
      return t('spBrowserStepWaiting');
    case 'screenshot':
      return t('spBrowserStepScreenshot');
    case 'click':
      return args['pointerType'] === 'touch'
        ? t('spBrowserStepTapping')
        : t('spBrowserStepClicking');
    case 'type':
      return t('spBrowserStepTyping');
    case 'select_option':
      return t('spBrowserStepChoosing');
    case 'press_key':
      if (pressesTypedCharacter(args)) return t('spBrowserStepTyping');
      return t('spBrowserStepPressing', [String(args['key'] ?? '').slice(0, 30)]);
    case 'scroll':
      return t('spBrowserStepScrolling');
    case 'hover':
      return t('spBrowserStepPointing');
    case 'drag':
      return t('spBrowserStepDragging');
    case 'swipe':
      return t('spBrowserStepSwiping');
    case 'navigate':
    case 'open_tab':
      return t('spBrowserStepOpening', [hostOf(args['url']) || t('spBrowserStepAPage')]);
    case 'switch_tab':
    case 'close_tab':
    case 'list_tabs':
      return t('spBrowserStepTabs');
    case 'go_back':
    case 'go_forward':
    case 'reload':
      return t('spBrowserStepHistory');
    case 'download_file':
      return t('spBrowserStepDownloading');
    case 'upload_file':
      return t('spBrowserStepUploading');
    case 'ask_user_to_take_over':
      return t('spBrowserStepHandingOver');
    default:
      return t('spBrowserStepWorking');
  }
}

function boundedOutput(text: string): string {
  const collapsed = text.replace(/\s+/g, ' ').trim();
  return collapsed.length > MAX_STEP_OUTPUT_CHARS
    ? `${collapsed.slice(0, MAX_STEP_OUTPUT_CHARS - 1)}…`
    : collapsed;
}

/**
 * Turns one run's loop steps into activity events. Step arguments and page
 * content stay out of the events: they are persisted with the chat, and a
 * typed value or a page's text has no place in its history.
 */
export class BrowserRunActivityTranslator {
  private callCount = 0;
  lastScreenshotCallId?: string;
  private readonly pending = new Map<string, string[]>();
  private readonly typedCalls = new Set<string>();
  private tookOverRun = false;
  private tookOverOpenSteps = false;

  constructor(private readonly runId: string) {}

  /**
   * Carries on a run whose earlier steps were translated elsewhere (by the worker while the panel
   * was closed): step numbers continue and a step already started is ended under its own id.
   */
  static resuming(runId: string, events: readonly AgentEvent[]): BrowserRunActivityTranslator {
    const translator = new BrowserRunActivityTranslator(runId);
    translator.tookOverRun = true;
    translator.tookOverOpenSteps = true;
    const prefix = `${runId}:`;
    for (const event of events) {
      if (event.type !== 'tool-execution-start' && event.type !== 'tool-execution-end') continue;
      if (!event.toolCallId.startsWith(prefix)) continue;
      const count = Number(event.toolCallId.slice(prefix.length));
      if (Number.isSafeInteger(count)) translator.callCount = Math.max(translator.callCount, count);
      const open = translator.pending.get(event.name) ?? [];
      translator.pending.set(
        event.name,
        event.type === 'tool-execution-end'
          ? open.filter((id) => id !== event.toolCallId)
          : open.includes(event.toolCallId)
            ? open
            : [...open, event.toolCallId],
      );
    }
    return translator;
  }

  step(step: AgentLoopStep): AgentEvent[] {
    const name = step.toolName ?? 'action';
    if (step.kind === 'tool_call') {
      const unseen = this.endStepsTakenOver();
      const toolCallId = `${this.runId}:${(this.callCount += 1)}`;
      this.pending.set(name, [...(this.pending.get(name) ?? []), toolCallId]);
      if (name === 'press_key' && pressesTypedCharacter(step.toolArgs))
        this.typedCalls.add(toolCallId);
      return [
        ...unseen,
        {
          type: 'tool-execution-start',
          toolCallId,
          name,
          category: 'computer-use',
          summary: describeBrowserStep(name, step.toolArgs),
          input: null,
        },
      ];
    }
    if (step.kind === 'model_wait')
      return [
        {
          type: 'progress-update',
          progressId: `model:${this.runId}:${step.stepNumber}`,
          summary: describeModelWait(step),
          status:
            step.modelWait === 'answered'
              ? 'completed'
              : step.modelWait === 'failed'
                ? 'failed'
                : 'running',
        },
      ];
    if (step.kind !== 'tool_result' && step.kind !== 'error' && step.kind !== 'injection_blocked')
      return [];
    const queue = this.pending.get(name) ?? [];
    const toolCallId = queue.shift() ?? `${this.runId}:${(this.callCount += 1)}`;
    this.pending.set(name, queue);
    if (name === 'screenshot' && step.kind === 'tool_result')
      this.lastScreenshotCallId = toolCallId;
    const outcome = step.actionOutcome?.status;
    // A step left to the person on purpose (a purchase, a protected field, a step YOLO never asks
    // about) is not a failure: the header must not count it as one.
    const failed =
      step.kind !== 'tool_result' ||
      (outcome === 'refused' && step.leftToPerson !== true) ||
      outcome === 'failed';
    // After a takeover a result can pair with another press's start, so no key press keeps its output.
    const typedKey = this.typedCalls.has(toolCallId) || (this.tookOverRun && name === 'press_key');
    this.typedCalls.delete(toolCallId);
    const output =
      name === 'type' || typedKey
        ? null
        : step.kind === 'injection_blocked'
          ? t('spBrowserStepInjectionBlocked')
          : step.kind === 'error'
            ? boundedOutput(step.errorMessage ?? '')
            : READ_ONLY_STEP_TOOLS.has(name)
              ? t('spBrowserStepDone')
              : boundedOutput(step.toolResult ?? '');
    const events: AgentEvent[] = [
      { type: 'tool-execution-end', toolCallId, name, output, isError: failed },
    ];
    for (const dialog of step.pageDialogs ?? []) {
      const dialogCallId = `${this.runId}:${(this.callCount += 1)}`;
      events.push(
        {
          type: 'tool-execution-start',
          toolCallId: dialogCallId,
          name: 'page_dialog',
          category: 'computer-use',
          summary: t('spBrowserStepPageDialog'),
          input: null,
        },
        {
          type: 'tool-execution-end',
          toolCallId: dialogCallId,
          name: 'page_dialog',
          output: pageDialogStepOutput(dialog),
          isError: false,
        },
      );
    }
    return events;
  }

  /** A run does one step at a time, so a new one says that those taken over as open have ended. */
  private endStepsTakenOver(): AgentEvent[] {
    if (!this.tookOverOpenSteps) return [];
    this.tookOverOpenSteps = false;
    const ends = [...this.pending].flatMap(([name, open]) =>
      open.map((toolCallId): AgentEvent => ({
        type: 'tool-execution-end',
        toolCallId,
        name,
        output: null,
        isError: false,
      })),
    );
    this.pending.clear();
    return ends;
  }

  state(state: BrowserRunState, summary?: string): AgentEvent {
    return {
      type: 'task-state-changed',
      taskId: this.runId,
      state:
        state === 'running'
          ? 'running'
          : state === 'paused'
            ? 'paused'
            : state === 'completed'
              ? 'completed'
              : state === 'cancelled'
                ? 'cancelled'
                : 'failed',
      ...(summary ? { summary } : {}),
    };
  }
}
