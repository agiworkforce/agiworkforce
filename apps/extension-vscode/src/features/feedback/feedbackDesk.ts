import {
  FEEDBACK_REPORT_MESSAGE_MAX,
  FEEDBACK_REPORT_QUEUE_MAX,
  FEEDBACK_REPORT_TYPES,
  type FeedbackReportType,
} from '@agiworkforce/cloud-contracts';
import { PRODUCT_NAMES } from '@agiworkforce/types';
import * as vscode from 'vscode';
import { getExtensionVersion } from '../../platform/version';
import { isAccountSessionKey } from '../../utils/api';
import { collectVsCodeDiagnostics, type VsCodeDiagnosticsBundle } from '../diagnostics';
import { FeedbackQueue } from './feedbackQueue';
import { buildFeedbackReport } from './submitFeedback';

const DRAFT_KEY = 'agiWorkforce.feedbackDraft';
const TITLE = `${PRODUCT_NAMES.code}, Send Feedback`;
const SESSION_SETTLE_MS = 2_000;
const FOCUS_RETRY_MS = 15 * 60 * 1000;

const KINDS: Record<FeedbackReportType, { label: string; name: string; description: string }> = {
  bug: {
    label: '$(bug) Report a Bug',
    name: 'Report a Bug',
    description: 'Something is broken or not working as expected',
  },
  feature: {
    label: '$(lightbulb) Feature Request',
    name: 'Feature Request',
    description: 'Suggest a new feature or improvement',
  },
  general: {
    label: '$(comment) General Feedback',
    name: 'General Feedback',
    description: 'Share thoughts about the extension',
  },
};

const ALWAYS_SENT =
  'Sent with your AGI account, the extension and editor versions and your operating system. No code, files or chats.';

interface FeedbackDraft {
  type: FeedbackReportType;
  message: string;
}

function hostDiagnostics(): VsCodeDiagnosticsBundle {
  return collectVsCodeDiagnostics({
    extensionVersion: getExtensionVersion(),
    hostName: vscode.env.appName,
    hostVersion: vscode.version,
    language: vscode.env.language,
    osPlatform: process.platform,
  });
}

function validateMessage(value: string): string | undefined {
  if (value.trim() === '') return 'Feedback cannot be empty.';
  return value.length > FEEDBACK_REPORT_MESSAGE_MAX
    ? `Feedback can be up to ${FEEDBACK_REPORT_MESSAGE_MAX.toLocaleString()} characters.`
    : undefined;
}

/** Send Feedback, and what happens to a report that could not be sent at once. */
export class FeedbackDesk {
  private readonly _queue: FeedbackQueue;
  private readonly _state: vscode.Memento;
  private _watching = false;
  private _offered = false;
  private _signingIn = false;
  private _lastAttempt = 0;
  /** Words the editor could not store, kept for as long as this window is open. */
  private _unsavedDraft: FeedbackDraft | undefined;
  private _settling: ReturnType<typeof setTimeout> | undefined;

  constructor(private readonly _context: vscode.ExtensionContext) {
    this._state = _context.globalState;
    this._queue = new FeedbackQueue(_context.secrets, _context.globalState);
  }

  /** Runs when the window opens: sends what an earlier one left. */
  async start(): Promise<void> {
    try {
      if (this._queue.isEmpty) return;
      this._watch();
    } catch (error) {
      console.warn(`[${PRODUCT_NAMES.code}] Kept feedback could not be read:`, error);
      return;
    }
    await this._deliver();
  }

  /** The Send Feedback command. */
  async write(): Promise<void> {
    const draft = this._draft();
    const picked = await vscode.window.showQuickPick(
      FEEDBACK_REPORT_TYPES.map((type) => ({ ...KINDS[type], type })),
      {
        title: TITLE,
        placeHolder:
          draft === undefined
            ? 'What kind of feedback?'
            : 'What kind of feedback? The words you wrote last time are kept.',
      },
    );
    if (picked === undefined) return;

    const message = await vscode.window.showInputBox({
      title: `${TITLE}: ${picked.name}`,
      prompt: ALWAYS_SENT,
      placeHolder: 'Your feedback here…',
      ...(draft === undefined ? {} : { value: draft.message }),
      ignoreFocusOut: true,
      validateInput: validateMessage,
    });
    if (message === undefined) return;
    await this._keepDraft({ type: picked.type, message });

    const answer = await vscode.window.showQuickPick(
      [
        {
          label: 'Yes, include diagnostics',
          detail:
            'Editor language and time zone, with the extension version, editor version and operating system.',
          include: true,
        },
        { label: 'No, send only my words', include: false },
      ],
      { title: `${TITLE}: Include diagnostics?`, ignoreFocusOut: true },
    );
    if (answer === undefined) return;
    await this._send(
      buildFeedbackReport(picked.type, message, answer.include ? hostDiagnostics() : undefined),
    );
  }

  private _draft(): FeedbackDraft | undefined {
    const draft = this._unsavedDraft ?? this._state.get<Partial<FeedbackDraft>>(DRAFT_KEY);
    return typeof draft?.message === 'string' && draft.message !== '' && draft.type !== undefined
      ? { type: draft.type, message: draft.message }
      : undefined;
  }

  private async _keepDraft(draft: FeedbackDraft | undefined): Promise<void> {
    this._unsavedDraft = draft;
    try {
      await this._state.update(DRAFT_KEY, draft);
      this._unsavedDraft = undefined;
    } catch (error) {
      console.warn(`[${PRODUCT_NAMES.code}] The feedback draft was not saved:`, error);
    }
  }

  private async _send(body: ReturnType<typeof buildFeedbackReport>): Promise<void> {
    const outcome = await vscode.window.withProgress(
      {
        location: vscode.ProgressLocation.Notification,
        title: `${PRODUCT_NAMES.code}: sending feedback`,
      },
      () => this._queue.submit(body),
    );
    if (outcome.status === 'full') {
      void vscode.window.showErrorMessage(
        `${PRODUCT_NAMES.code}: ${FEEDBACK_REPORT_QUEUE_MAX} unsent reports are already kept on this computer. Get online so they can go out, then send this one again. Your words are kept.`,
      );
      return;
    }
    if (outcome.status === 'refused') {
      const choice = await vscode.window.showErrorMessage(
        `${PRODUCT_NAMES.code}: your feedback was not accepted, ${outcome.reason}. Your words are kept.`,
        'Edit and send again',
      );
      if (choice === 'Edit and send again') await this.write();
      return;
    }
    if (outcome.status !== 'sent' && !outcome.kept) {
      void vscode.window.showErrorMessage(
        `${PRODUCT_NAMES.code}: your feedback was not sent. Your words are kept, so run Send feedback again in a moment.`,
      );
      return;
    }

    await this._keepDraft(undefined);
    if (outcome.status === 'sent') {
      this._thank();
      return;
    }
    this._watch();
    if (outcome.status === 'signed-out') {
      await this._offerSignIn();
      return;
    }
    if (outcome.status === 'rate-limited') {
      void vscode.window.showWarningMessage(
        `${PRODUCT_NAMES.code}: you have sent a lot of feedback in the last hour. This report is kept on this computer and is sent later.`,
      );
      return;
    }
    const choice = await vscode.window.showWarningMessage(
      `${PRODUCT_NAMES.code}: your feedback was not sent, ${outcome.reason}. It is kept on this computer and is sent later.`,
      'Try again',
    );
    if (choice === 'Try again') await this._flushAndTell();
  }

  private _thank(): void {
    void vscode.window.showInformationMessage(
      `${PRODUCT_NAMES.code}: thanks, your feedback reached the team.`,
    );
  }

  private async _flushAndTell(): Promise<void> {
    const outcome = await this._queue.flush({ now: true });
    if (outcome === undefined) return;
    if (outcome.status === 'sent') {
      this._thank();
      return;
    }
    if (outcome.status === 'refused') {
      void vscode.window.showErrorMessage(
        `${PRODUCT_NAMES.code}: your feedback was not accepted, ${outcome.reason}.`,
      );
      return;
    }
    void vscode.window.showWarningMessage(
      `${PRODUCT_NAMES.code}: your feedback is still waiting. It is kept on this computer and is sent later.`,
    );
  }

  private async _offerSignIn(): Promise<void> {
    const choice = await vscode.window.showWarningMessage(
      `${PRODUCT_NAMES.code}: sign in to AGI Cloud to send your feedback. It is kept on this computer until then.`,
      'Sign in',
    );
    if (choice !== 'Sign in') return;
    this._signingIn = true;
    try {
      await vscode.commands.executeCommand('agi-workforce.signIn');
      await this._queue.claim('signed-out');
      await this._flushAndTell();
    } finally {
      this._signingIn = false;
    }
  }

  /** Only a window with something waiting needs to follow the account and the focus. */
  private _watch(): void {
    if (this._watching) return;
    this._watching = true;
    this._context.subscriptions.push(
      this._context.secrets.onDidChange(({ key }) => {
        if (!isAccountSessionKey(key)) return;
        // A sign-in writes several secrets, so wait until they have all landed.
        clearTimeout(this._settling);
        this._settling = setTimeout(() => void this._deliver(), SESSION_SETTLE_MS);
      }),
      vscode.window.onDidChangeWindowState(({ focused }) => {
        if (focused && Date.now() - this._lastAttempt > FOCUS_RETRY_MS) void this._deliver();
      }),
      { dispose: () => clearTimeout(this._settling) },
    );
  }

  private async _deliver(): Promise<void> {
    if (this._queue.isEmpty || this._signingIn) return;
    this._lastAttempt = Date.now();
    try {
      await this._queue.flush();
      await this._offerUnclaimed();
    } catch (error) {
      console.warn(`[${PRODUCT_NAMES.code}] Kept feedback was not sent:`, error);
    }
  }

  /** A report from another sign-in is the person's to give to this one, never ours. */
  private async _offerUnclaimed(): Promise<void> {
    if (this._offered) return;
    const count = await this._queue.unclaimed();
    if (count === 0) return;
    this._offered = true;
    const choice = await vscode.window.showInformationMessage(
      count === 1
        ? `${PRODUCT_NAMES.code}: feedback you wrote before this sign-in was not sent. Send it from this account?`
        : `${PRODUCT_NAMES.code}: ${count} reports you wrote before this sign-in were not sent. Send them from this account?`,
      'Send',
      'Discard',
    );
    if (choice === 'Discard') await this._queue.discardUnclaimed();
    if (choice !== 'Send') return;
    await this._queue.claim('all');
    await this._flushAndTell();
  }
}
