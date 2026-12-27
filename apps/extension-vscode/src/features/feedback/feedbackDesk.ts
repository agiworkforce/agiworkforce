import {
  FEEDBACK_REPORT_MAX_AGE_DAYS,
  FEEDBACK_REPORT_MESSAGE_MAX,
  FEEDBACK_REPORT_QUEUE_MAX,
  FEEDBACK_REPORT_TYPES,
  keptReportSince,
  type FeedbackReportType,
} from '@agiworkforce/cloud-contracts';
import { PRODUCT_NAMES } from '@agiworkforce/types';
import { createDraftIdentity } from '@agiworkforce/utils/draft-identity';
import { randomUUID } from 'node:crypto';
import * as vscode from 'vscode';
import { noticeText } from '../../platform/noticeText';
import { getExtensionVersion } from '../../platform/version';
import { isAccountSessionKey } from '../../utils/api';
import { collectVsCodeDiagnostics, type VsCodeDiagnosticsBundle } from '../diagnostics';
import { currentSession, FeedbackQueue, type QueuedReport } from './feedbackQueue';
import { buildFeedbackReport } from './submitFeedback';

const DRAFT_KEY = 'agiWorkforce.feedbackDraft';
const TITLE = `${PRODUCT_NAMES.code}, Send Feedback`;
const SESSION_SETTLE_MS = 2_000;
const FOCUS_RETRY_MS = 15 * 60 * 1000;
const REFUSED_PREVIEW_CHARS = 120;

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
  'Sent with your AGI account, the extension and editor versions, your processor type and your operating system. No code, files or chats.';

interface FeedbackDraft {
  type: FeedbackReportType;
  message: string;
}

interface StoredDraft extends FeedbackDraft {
  /** The account session that wrote it, or null when nobody was signed in. */
  ownerId: string | null;
  writtenAt: string;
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
  private _unsavedDraft: StoredDraft | undefined;
  private readonly _identity = createDraftIdentity(randomUUID);
  private _refusedShown = false;
  private _settling: ReturnType<typeof setTimeout> | undefined;

  constructor(private readonly _context: vscode.ExtensionContext) {
    this._state = _context.globalState;
    this._queue = new FeedbackQueue(_context.secrets, _context.globalState);
  }

  /** Runs when the window opens: sends what an earlier one left. */
  async start(): Promise<void> {
    try {
      await this._endExpired();
      if (this._queue.isEmpty) return;
      this._watch();
    } catch (error) {
      console.warn(`[${PRODUCT_NAMES.code}] Kept feedback could not be read:`, error);
      return;
    }
    await this._deliver();
  }

  /** Erases what was kept for too long, and says so. */
  private async _endExpired(): Promise<void> {
    if (this._storedDraft() === undefined) await this._keepDraft(undefined);
    const expired = await this._queue.expire();
    if (expired === 0) return;
    void vscode.window.showInformationMessage(
      noticeText(
        expired === 1
          ? `${PRODUCT_NAMES.code}: feedback you wrote could not be sent. It was kept for ${FEEDBACK_REPORT_MAX_AGE_DAYS} days and is now removed from this computer.`
          : `${PRODUCT_NAMES.code}: ${expired} reports you wrote could not be sent. They were kept for ${FEEDBACK_REPORT_MAX_AGE_DAYS} days and are now removed from this computer.`,
      ),
    );
  }

  /** Whether to go on with a sign-out that erases feedback nobody has received. */
  async confirmSignOut(): Promise<boolean> {
    const count = this._queue.signedInCount;
    if (count === 0) return true;
    const choice = await vscode.window.showWarningMessage(
      count === 1
        ? `${PRODUCT_NAMES.code}: feedback you wrote has not been sent. Signing out deletes it from this computer, and it cannot be recovered.`
        : `${PRODUCT_NAMES.code}: ${count} reports you wrote have not been sent. Signing out deletes them from this computer, and they cannot be recovered.`,
      { modal: true },
      'Sign out',
    );
    return choice === 'Sign out';
  }

  /** The person signed out, so what their account had not sent goes with it. */
  async forgetSignedIn(): Promise<void> {
    await this._queue.eraseSignedIn();
    if (this._storedDraft()?.ownerId !== null) await this._keepDraft(undefined);
  }

  /** The Send Feedback command. */
  async write(): Promise<void> {
    await this._compose(await this._draft());
  }

  /** `replaces` is a refused report being written anew: it stays until the new one is kept or sent. */
  private async _compose(draft: FeedbackDraft | undefined, replaces?: string): Promise<void> {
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
    if (replaces === undefined) await this._storeDraft({ type: picked.type, message });

    const answer = await vscode.window.showQuickPick(
      [
        {
          label: 'Yes, include diagnostics',
          detail:
            'Editor language and time zone, with the extension version, editor version and operating system.',
          include: true,
        },
        {
          label: 'No, leave the diagnostics out',
          detail:
            'What is sent with every report still goes: account, versions, processor type and operating system.',
          include: false,
        },
      ],
      { title: `${TITLE}: Include diagnostics?`, ignoreFocusOut: true },
    );
    if (answer === undefined) return;
    await this._send(
      buildFeedbackReport(
        picked.type,
        message,
        this._identity.identify(picked.type, message.trim(), answer.include),
        answer.include ? hostDiagnostics() : undefined,
      ),
      replaces,
    );
  }

  /** The kept words, whoever wrote them, or nothing once they are too old or name no author. */
  private _storedDraft(): StoredDraft | undefined {
    const draft = this._unsavedDraft ?? this._state.get<Partial<StoredDraft>>(DRAFT_KEY);
    return typeof draft?.message === 'string' &&
      draft.message !== '' &&
      draft.type !== undefined &&
      draft.ownerId !== undefined &&
      typeof draft.writtenAt === 'string' &&
      keptReportSince(draft.writtenAt, Date.now()) !== null
      ? (draft as StoredDraft)
      : undefined;
  }

  private async _draft(): Promise<FeedbackDraft | undefined> {
    const draft = this._storedDraft();
    const ownerId = (await currentSession(this._context.secrets)) ?? null;
    return draft?.ownerId === ownerId ? draft : undefined;
  }

  private async _storeDraft(draft: FeedbackDraft): Promise<void> {
    const ownerId = (await currentSession(this._context.secrets)) ?? null;
    await this._keepDraft({ ...draft, ownerId, writtenAt: new Date().toISOString() });
  }

  private async _keepDraft(draft: StoredDraft | undefined): Promise<void> {
    this._unsavedDraft = draft;
    try {
      await this._state.update(DRAFT_KEY, draft);
      this._unsavedDraft = undefined;
    } catch (error) {
      console.warn(`[${PRODUCT_NAMES.code}] The feedback draft was not saved:`, error);
    }
  }

  private async _send(
    body: ReturnType<typeof buildFeedbackReport>,
    replaces: string | undefined,
  ): Promise<void> {
    const words = { type: body.metadata.type, message: body.message };
    const outcome = await vscode.window.withProgress(
      {
        location: vscode.ProgressLocation.Notification,
        title: `${PRODUCT_NAMES.code}: sending feedback`,
      },
      () => this._queue.submit(body, replaces === undefined),
    );
    const settled = outcome.status !== 'full' && (outcome.status === 'sent' || outcome.kept);
    if (replaces !== undefined) {
      // The rewritten words were in no draft: they wait in the queue now, or go into the draft.
      if (!settled) await this._storeDraft(words);
      else if (replaces !== body.report_id) await this._queue.remove(replaces);
    }
    if (outcome.status === 'full') {
      void vscode.window.showErrorMessage(
        `${PRODUCT_NAMES.code}: ${FEEDBACK_REPORT_QUEUE_MAX} unsent reports are already kept on this computer. Get online so they can go out, then send this one again. Your words are kept.`,
      );
      return;
    }
    if (outcome.status === 'refused') {
      const choice = await vscode.window.showErrorMessage(
        noticeText(
          `${PRODUCT_NAMES.code}: your feedback was not accepted, ${outcome.reason}. Your words are kept.`,
        ),
        'Edit and send again',
      );
      if (choice === 'Edit and send again') {
        await this._compose(words, replaces !== undefined && settled ? body.report_id : undefined);
      }
      return;
    }
    if (!settled) {
      void vscode.window.showErrorMessage(
        `${PRODUCT_NAMES.code}: your feedback was not sent. Your words are kept, so run Send feedback again in a moment.`,
      );
      return;
    }

    this._identity.settle();
    if (replaces === undefined) await this._keepDraft(undefined);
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
      noticeText(
        `${PRODUCT_NAMES.code}: your feedback was not sent, ${outcome.reason}. It is kept on this computer and is sent later.`,
      ),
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
      this._refusedShown = false;
      await this._offerRefused();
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
      await this._endExpired();
      await this._queue.flush();
      await this._offerRefused();
      await this._offerUnclaimed();
    } catch (error) {
      console.warn(`[${PRODUCT_NAMES.code}] Kept feedback was not sent:`, error);
    }
  }

  /** Asked once a window. An unanswered question leaves the report, and the next window asks. */
  private async _offerRefused(): Promise<void> {
    if (this._refusedShown) return;
    for (const report of await this._queue.refused()) {
      this._refusedShown = true;
      await this._offerRefusedReport(report);
    }
  }

  private async _offerRefusedReport({ body, refused }: QueuedReport): Promise<void> {
    const choice = await vscode.window.showErrorMessage(
      noticeText(
        `${PRODUCT_NAMES.code}: feedback you wrote earlier was not accepted, ${refused?.reason}. Your words are kept: "${body.message.slice(0, REFUSED_PREVIEW_CHARS)}"`,
      ),
      'Edit and send again',
      'Delete',
    );
    if (choice === 'Edit and send again') {
      await this._compose({ type: body.metadata.type, message: body.message }, body.report_id);
      return;
    }
    if (choice !== 'Delete') return;
    const sure = await vscode.window.showWarningMessage(
      `${PRODUCT_NAMES.code}: delete this feedback? It has not reached the team, and what you wrote cannot be recovered.`,
      { modal: true },
      'Delete',
    );
    if (sure === 'Delete') await this._queue.remove(body.report_id);
  }

  /** A report from another sign-in is the person's to give to this one, never ours. */
  private async _offerUnclaimed(): Promise<void> {
    if (this._offered) return;
    const reports = await this._queue.unclaimed();
    const count = reports.length;
    if (count === 0) return;
    this._offered = true;
    const secondCopy = reports.some((report) => report.unconfirmed)
      ? ` The team may already have ${count === 1 ? 'it' : 'some of them'}, so sending can leave a second copy.`
      : '';
    const choice = await vscode.window.showInformationMessage(
      noticeText(
        count === 1
          ? `${PRODUCT_NAMES.code}: feedback you wrote before this sign-in was not sent.${secondCopy} Send it from this account?`
          : `${PRODUCT_NAMES.code}: ${count} reports you wrote before this sign-in were not sent.${secondCopy} Send them from this account?`,
      ),
      'Send',
      'Discard',
    );
    if (choice === 'Discard') await this._queue.discardUnclaimed();
    if (choice !== 'Send') return;
    await this._queue.claim('all');
    await this._flushAndTell();
  }
}
