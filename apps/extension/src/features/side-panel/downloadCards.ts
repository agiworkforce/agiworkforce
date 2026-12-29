import { APPROVAL_TIMEOUT_MS } from '../computer-use/agentLoop';
import type { DownloadCardOutcome } from '../browser-tools/downloadKind';
import {
  buildBrowserApprovalCard,
  type BrowserApprovalCard,
  type SettledCardWords,
} from './computerUsePanel';

export const DOWNLOAD_OUTCOME_MESSAGE = 'AGI_CU_DOWNLOAD_OUTCOME';

const PRESS_AGAIN = 'Press the button on the page again if you want the file.';

/** What the answered card says of the file, in the words of the turn it stands in. */
function outcomeWords(outcome: DownloadCardOutcome, name: string): SettledCardWords {
  switch (outcome) {
    case 'saved':
      return { title: `Saved ${name}`, text: 'It is in your downloads. AGI did not open it.' };
    case 'late':
    case 'found':
      return {
        title: `Already saved: ${name}`,
        text: 'Chrome finished this download before your answer. AGI did not open it.',
      };
    case 'asked-again':
      return {
        title: `Not saved: ${name}`,
        text: 'The site sent something else this time. AGI asks about that on a new card.',
      };
    case 'blocked':
      return { title: `Not saved: ${name}`, text: 'Its site is blocked.' };
    case 'not-again':
      return {
        title: `Not saved: ${name}`,
        text: `The download had ended before you said yes, and AGI could not fetch it again. ${PRESS_AGAIN}`,
      };
    case 'unanswered':
      return {
        title: `Not saved: ${name}`,
        text: 'The download is still paused. Resume it from your downloads if you want it.',
      };
    case 'declined':
      return { title: `Not saved: ${name}`, text: 'You said no, so AGI cancelled the download.' };
    case 'failed':
    case 'dropped':
    case 'kept':
      return {
        title: `Not saved: ${name}`,
        text: `The download did not finish. ${PRESS_AGAIN}`,
      };
  }
}

export interface DownloadCardPlace {
  /** Puts the card where the task is shown. */
  readonly show: (card: HTMLElement) => void;
  readonly onSettled?: () => void;
}

interface OpenCard {
  readonly runId: string;
  readonly name: string;
  readonly card: BrowserApprovalCard;
  waiting: boolean;
  unanswered: boolean;
}

/**
 * The questions about downloads a page started. A task that has finished can still be waiting for the
 * answer to one, so these cards do not end with it: they stay in the task's turn until they are
 * answered or expire, and then say what became of the file.
 */
export class DownloadCards {
  private readonly cards = new Map<string, OpenCard>();

  constructor(private readonly send: (message: object) => Promise<unknown>) {}

  /** Shows the question; false when the message is not one that can be answered. */
  ask(message: Record<string, unknown>, place: DownloadCardPlace): boolean {
    const { requestId, runId, runGeneration, tabId } = message;
    const words = (key: string): string => {
      const value = message[key];
      return typeof value === 'string' ? value : '';
    };
    if (
      typeof requestId !== 'string' ||
      typeof runId !== 'string' ||
      !Number.isSafeInteger(runGeneration) ||
      !Number.isSafeInteger(tabId)
    )
      return false;
    const name = words('downloadName') || 'the file';
    const card = buildBrowserApprovalCard({
      toolName: words('toolName'),
      title: words('title').slice(0, 200),
      allowLabel: words('allowLabel').slice(0, 30),
      description: words('description'),
      canAllowForTask: false,
      isCurrent: () => false,
      settled: {
        allowed: {
          title: `Downloading ${name}`,
          text: 'You said yes. Chrome puts the file in your downloads.',
        },
        denied: outcomeWords('declined', name),
        expired: {
          title: `Not saved: ${name}`,
          text: `No answer came within ${APPROVAL_TIMEOUT_MS / 60_000} minutes. ${PRESS_AGAIN}`,
        },
      },
      onSettled: () => {
        entry.waiting = false;
        place.onSettled?.();
      },
      resolve: (decision, _upload, denied) => {
        const allowed = decision !== 'skip';
        entry.unanswered = !allowed && !denied;
        void this.answer(requestId, {
          type: 'AGI_CU_APPROVE_RESPONSE',
          requestId,
          runId,
          runGeneration,
          tabId,
          allowed,
          ...(denied ? { denied: true } : {}),
        });
      },
    });
    const entry: OpenCard = { runId, name, card, waiting: true, unanswered: false };
    this.cards.set(requestId, entry);
    place.show(card.element);
    card.focus();
    return true;
  }

  /** What the worker says became of a file. */
  report(message: Record<string, unknown>): void {
    const requestId = String(message['requestId']);
    const entry = this.cards.get(requestId);
    if (!entry || entry.waiting) return;
    this.cards.delete(requestId);
    const outcome = message['outcome'] as DownloadCardOutcome;
    // An expired card already says that no answer came, which is why the file was dropped.
    if (!(entry.unanswered && outcome === 'dropped'))
      entry.card.say(outcomeWords(outcome, entry.name));
  }

  /** Whether a question of this task still waits for the person. */
  waitingFor(runId: string): boolean {
    return [...this.cards.values()].some((entry) => entry.waiting && entry.runId === runId);
  }

  /** Takes the open questions away unanswered: of one task that was stopped or failed, or all. */
  dismiss(runId?: string): void {
    for (const [requestId, entry] of [...this.cards]) {
      if (!entry.waiting || (runId !== undefined && entry.runId !== runId)) continue;
      this.cards.delete(requestId);
      entry.card.dismiss();
    }
  }

  private async answer(requestId: string, response: object): Promise<void> {
    const reply = (await this.send(response).catch(() => undefined)) as
      { success?: boolean } | undefined;
    const entry = this.cards.get(requestId);
    if (reply?.success === true || !entry || entry.unanswered) return;
    this.cards.delete(requestId);
    entry.card.say({
      title: `Not approved: ${entry.name}`,
      text: 'AGI could not take your answer any more. Look in your downloads before you press the button on the page again.',
    });
  }
}
