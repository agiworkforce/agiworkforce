import { randomUUID } from 'node:crypto';
import * as vscode from 'vscode';
import { councilTextSize, followCouncil, type CouncilApi } from '@agiworkforce/client-runtime';
import {
  isCouncilSettled,
  type CouncilAction,
  type CouncilAttachedText,
  type CouncilEstimateReply,
  type CouncilOverviewReply,
  type CouncilRun,
  type CouncilStartRequest,
} from '@agiworkforce/cloud-contracts';
import { PRODUCT_NAMES } from '@agiworkforce/types';
import { describeOutboundRefusal } from '../../core/outboundContentGuard';
import { noticeText } from '../../platform/noticeText';
import { boundedRefusalText } from '../../utils/accountRefusal';
import { CouncilRequestError, describeCouncilFailure, isRefusal } from './councilClient';
import { councilMarkdown, planMarkdown, type CouncilDocuments } from './councilDocument';
import {
  attachedProblem,
  councilChoices,
  councilTitle,
  counted,
  estimateText,
  limitProblem,
  progressText,
  questionProblem,
  raisableLimit,
  requestText,
  startReview,
  type CouncilChoice,
  type CouncilRequest,
} from './councilPresentation';

export const ASK_COUNCIL_COMMAND = 'agi-workforce.askCouncil';
export const FOLLOW_COUNCIL_COMMAND = 'agi-workforce.followCouncil';
export const LAST_COUNCIL_KEY = 'agiWorkforce.lastCouncilRun';

/** What the account takes as the name of an attached text. A longer path keeps its end. */
const MAX_TITLE_CHARS = 300;

const FOLLOW_AGAIN = `${PRODUCT_NAMES.code}: Follow the Last Council`;

const START = 'Start council';
const READ_REQUEST = 'Read all of it first';
const OPEN_CHAT = 'Open chat';
const STOP = 'Stop council';
const LET_IT_RUN: vscode.MessageItem = { title: 'Let it run', isCloseAffordance: true };
const SEE_PLANS = 'Upgrade your plan';
const TRY_AGAIN = 'Follow again';

const HOLD = {
  approve: 'Approve and start',
  readPlan: 'Read the plan',
  raise: 'Raise limit',
  finish: 'Finish now',
  resume: 'Resume',
} as const;

export interface CouncilHost {
  api: CouncilApi;
  /** Saves a new chat in the account and returns its id. */
  createConversation(title: string): Promise<string>;
  /** Removes the empty chat made for a council the server then refused. */
  discardConversation(conversationId: string): Promise<void>;
  documents: Pick<CouncilDocuments, 'open'>;
  /** The run this workspace started last, so it can be followed after a restart. */
  lastRun: Pick<vscode.Memento, 'get' | 'update'>;
  webOrigin: string;
}

const say = (message: string): string => `${PRODUCT_NAMES.code}: ${message}`;

function showFailure(error: unknown): void {
  void vscode.window.showErrorMessage(noticeText(say(describeCouncilFailure(error))));
}

async function openChat(host: CouncilHost, conversationId: string): Promise<void> {
  await vscode.env.openExternal(
    vscode.Uri.parse(
      `${host.webOrigin}/chat/${encodeURIComponent(conversationId)}?from=vscode-extension`,
    ),
  );
}

/** Does one request under a notification. Undefined when it failed, which was then said. */
async function attempt<T>(title: string, work: () => Promise<T>): Promise<T | undefined> {
  try {
    return await vscode.window.withProgress(
      { location: vscode.ProgressLocation.Notification, title: noticeText(say(title)) },
      work,
    );
  } catch (error) {
    showFailure(error);
    return undefined;
  }
}

async function showUnavailable(unavailable: CouncilOverviewReply['unavailable']): Promise<void> {
  const message = say(
    boundedRefusalText(unavailable?.message ?? '') ?? 'Council is not available for your account.',
  );
  const upgrade = unavailable?.reason === 'plan' ? [SEE_PLANS] : [];
  if ((await vscode.window.showWarningMessage(noticeText(message), ...upgrade)) === SEE_PLANS) {
    await vscode.commands.executeCommand('agi-workforce.openUpgrade');
  }
}

function readSelection(): CouncilAttachedText | null {
  const editor = vscode.window.activeTextEditor;
  if (editor === undefined || editor.selection.isEmpty) return null;
  const text = editor.document.getText(editor.selection);
  if (text.trim() === '') return null;
  const refusal = describeOutboundRefusal(editor.document);
  if (refusal !== null) {
    void vscode.window.showInformationMessage(
      noticeText(
        say(
          vscode.workspace.isTrusted
            ? `the selected text is not offered to the council. ${refusal}`
            : 'the selected text is not offered to the council, because this workspace is not trusted.',
        ),
      ),
    );
    return null;
  }
  return {
    title: vscode.workspace.asRelativePath(editor.document.uri).slice(-MAX_TITLE_CHARS),
    text,
  };
}

/** Whether the selection goes along. Undefined when the person left the question. */
async function chooseAttached(
  selection: CouncilAttachedText | null,
): Promise<CouncilAttachedText | null | undefined> {
  if (!selection) return null;
  const lines = selection.text.split('\n');
  const picked = await vscode.window.showQuickPick(
    [
      { label: 'Ask without the selected text', attached: null },
      {
        label: 'Send the selected text with the question',
        description: `${selection.title}, ${counted(lines.length, 'line', 'lines')}`,
        detail: lines.find((entry) => entry.trim() !== '')?.trim() ?? '',
        attached: selection,
      },
    ],
    {
      title: 'Ask a council',
      placeHolder: 'You read everything that is sent before the council starts',
      ignoreFocusOut: true,
    },
  );
  return picked?.attached;
}

const GROUP_LABEL = { starter: 'Ready-made', preset: 'Your councils' } as const;

async function pickCouncil(overview: CouncilOverviewReply): Promise<CouncilChoice | undefined> {
  const items: Array<vscode.QuickPickItem & { choice?: CouncilChoice }> = [];
  let group: CouncilChoice['group'] = 'default';
  for (const choice of councilChoices(overview)) {
    if (choice.group !== group && choice.group !== 'default') {
      items.push({ label: GROUP_LABEL[choice.group], kind: vscode.QuickPickItemKind.Separator });
      group = choice.group;
    }
    items.push({
      label: choice.name,
      description: choice.description,
      detail: choice.lineup,
      choice,
    });
  }
  const picked = await vscode.window.showQuickPick(items, {
    title: 'Which council?',
    placeHolder: 'Councils are set up on the web. The next step shows what this one will use',
    matchOnDetail: true,
    ignoreFocusOut: true,
  });
  return picked?.choice;
}

/** Nothing starts and nothing is saved before this answers yes. */
async function confirmStart(
  host: CouncilHost,
  choice: CouncilChoice,
  request: CouncilRequest,
  reply: CouncilEstimateReply,
): Promise<boolean> {
  const review = startReview(choice, request, reply);
  const answer = await vscode.window.showWarningMessage(
    'Start this council?',
    { modal: true, detail: review.detail },
    START,
    ...(review.complete ? [] : [READ_REQUEST]),
  );
  if (answer !== READ_REQUEST) return answer === START;
  await host.documents.open(`request-${randomUUID()}`, 'Council request', requestText(request), {
    preview: true,
  });
  // Not a dialog this time, so the request can be scrolled before the answer.
  const afterReading = await vscode.window.showWarningMessage(
    noticeText(say(`start this council? It is very high cost. ${estimateText(reply)}`)),
    START,
    'Cancel',
  );
  return afterReading === START;
}

/** A start lost on the way is asked for once more: the same request id gives the same council. */
async function startCouncil(
  host: CouncilHost,
  choice: CouncilChoice,
  request: CouncilRequest,
  { config, estimate }: CouncilEstimateReply,
): Promise<CouncilRun | undefined> {
  const { question, attached } = request;
  const title = say('starting the council');
  const conversationId = await attempt(title, () =>
    host.createConversation(councilTitle(question)),
  );
  if (conversationId === undefined) return undefined;
  const start: CouncilStartRequest = {
    requestId: randomUUID(),
    conversationId,
    userMessageId: randomUUID(),
    assistantMessageId: randomUUID(),
    objective: question,
    ...(attached ? { attached: [attached] } : {}),
    ...(choice.config ? { config: choice.config } : {}),
    ...(config.limits.spend === null && estimate.suggestedLimit
      ? { limit: estimate.suggestedLimit }
      : {}),
    surface: 'vscode',
  };
  let refused = false;
  try {
    const reply = await vscode.window.withProgress(
      { location: vscode.ProgressLocation.Notification, title: noticeText(title) },
      () =>
        host.api.start(start).catch((error: unknown) => {
          refused = isRefusal(error);
          if (refused) throw error;
          return host.api.start(start);
        }),
    );
    return reply.run;
  } catch (error) {
    if (refused) {
      const outdated = error instanceof CouncilRequestError && error.limitOutdated;
      if (outdated) {
        void vscode.window.showInformationMessage(
          noticeText(
            say('the limit you saw no longer fits this request, so here is a new estimate.'),
          ),
        );
      } else showFailure(error);
      // An empty chat left behind is untidy, not wrong, so failing here is not said.
      await host.discardConversation(conversationId).catch(() => undefined);
      return outdated ? estimateAndStart(host, choice, request) : undefined;
    }
    const choiceMade = await vscode.window.showErrorMessage(
      noticeText(
        say(
          `${describeCouncilFailure(error)} The council may have started, so look in its chat before you ask again.`,
        ),
      ),
      OPEN_CHAT,
    );
    if (choiceMade === OPEN_CHAT) await openChat(host, conversationId);
    return undefined;
  }
}

/** Shows how far the council is until it ends, waits for the person, or the notification is cancelled. */
async function watch(
  host: CouncilHost,
  runId: string,
): Promise<{ run: CouncilRun | null; cancelled: boolean }> {
  return vscode.window.withProgress(
    {
      location: vscode.ProgressLocation.Notification,
      title: noticeText(say('council')),
      cancellable: true,
    },
    async (progress, token) => {
      const stop = new AbortController();
      const listener = token.onCancellationRequested(() => stop.abort());
      try {
        const run = await followCouncil(host.api, runId, {
          signal: stop.signal,
          onChange: (next) => progress.report({ message: noticeText(progressText(next)) }),
        });
        return { run, cancelled: token.isCancellationRequested };
      } finally {
        listener.dispose();
      }
    },
  );
}

async function act(
  host: CouncilHost,
  runId: string,
  action: CouncilAction,
): Promise<CouncilRun | undefined> {
  try {
    return await host.api.act(runId, action);
  } catch (error) {
    showFailure(error);
    return undefined;
  }
}

function sayItGoesOn(waiting: boolean): void {
  void vscode.window.showInformationMessage(
    noticeText(
      say(
        waiting
          ? `the council waits for you. Run "${FOLLOW_AGAIN}" to answer it.`
          : `the council goes on without this window. Its answer comes in your chats, or run "${FOLLOW_AGAIN}".`,
      ),
    ),
  );
}

/** What became of a council the person was asked about. */
type Next = 'follow' | 'left' | 'ended';

async function askToStop(host: CouncilHost, runId: string): Promise<Next> {
  const answer = await vscode.window.showWarningMessage<vscode.MessageItem>(
    'Stop this council?',
    {
      modal: true,
      detail:
        'Answers still being written are lost and no final answer is written. What it already used stays used.',
    },
    { title: STOP },
    LET_IT_RUN,
  );
  if (answer?.title !== STOP) return 'left';
  const run = await act(host, runId, { action: 'cancel' });
  if (!run) return 'follow';
  if (isCouncilSettled(run)) await showResult(host, run);
  else {
    void vscode.window.showInformationMessage(
      noticeText(say('the council was asked to stop. What it already used stays used.')),
    );
  }
  return 'ended';
}

async function raiseLimit(host: CouncilHost, run: CouncilRun): Promise<Next> {
  const limit = raisableLimit(run);
  if (!limit) return 'follow';
  const text = await vscode.window.showInputBox({
    title: 'Raise the council’s limit',
    prompt:
      limit.unit === 'credits'
        ? `New limit in credits. It is ${limit.now.toLocaleString()} now.`
        : `New limit, in % of your week. It is ${limit.now.toLocaleString()} now.`,
    value: String(limit.suggested),
    ignoreFocusOut: true,
    validateInput: (value) => limitProblem(limit, value),
  });
  if (text === undefined || limitProblem(limit, text)) return 'follow';
  await act(host, run.id, {
    action: 'set_limit',
    spend: { unit: limit.unit, value: Number(text) },
  });
  return 'follow';
}

async function finishNow(host: CouncilHost, runId: string): Promise<Next> {
  const answer = await vscode.window.showWarningMessage(
    'Finish now?',
    {
      modal: true,
      detail:
        'No new task starts, and the final answer is written from what is there. Reviews and checks still open are skipped.',
    },
    HOLD.finish,
  );
  if (answer === HOLD.finish) await act(host, runId, { action: 'finish' });
  return 'follow';
}

function holdButtons(run: CouncilRun): string[] {
  switch (run.hold?.reason) {
    case 'plan_approval':
      return [HOLD.approve, ...(run.plan ? [HOLD.readPlan] : [])];
    case 'spend_limit':
      return [...(raisableLimit(run) ? [HOLD.raise] : []), HOLD.finish];
    default:
      return [HOLD.resume];
  }
}

/** Shows what a held council waits for and does what the person chose. */
async function answerHold(host: CouncilHost, run: CouncilRun): Promise<Next> {
  const answer = await vscode.window.showWarningMessage(
    noticeText(say(boundedRefusalText(run.hold?.message ?? '') ?? 'the council waits for you.')),
    ...holdButtons(run),
    STOP,
  );
  switch (answer) {
    case HOLD.approve:
      await act(host, run.id, { action: 'approve_plan' });
      return 'follow';
    case HOLD.readPlan:
      if (run.plan) {
        await host.documents.open(`plan-${run.id}`, 'Council plan', planMarkdown(run.plan), {
          preview: true,
        });
      }
      return 'follow';
    case HOLD.raise:
      return raiseLimit(host, run);
    case HOLD.finish:
      return finishNow(host, run.id);
    case HOLD.resume:
      await act(host, run.id, { action: 'resume' });
      return 'follow';
    case STOP: {
      const next = await askToStop(host, run.id);
      return next === 'left' ? 'follow' : next;
    }
    default:
      return 'left';
  }
}

async function showResult(host: CouncilHost, run: CouncilRun): Promise<void> {
  if (run.outcome === 'cancelled') {
    void vscode.window.showInformationMessage(
      noticeText(
        say('the council was stopped and has no final answer. What it already used stays used.'),
      ),
    );
    return;
  }
  // Beside and without focus: a council ends minutes later, while the person types elsewhere.
  await host.documents.open(run.id, councilTitle(run.objective), councilMarkdown(run), {
    viewColumn: vscode.ViewColumn.Beside,
    preserveFocus: true,
    preview: false,
  });
  const { conversationId } = run;
  const buttons = conversationId ? [OPEN_CHAT] : [];
  const answer = await (run.outcome === 'completed'
    ? vscode.window.showInformationMessage(
        noticeText(say('your council has an answer.')),
        ...buttons,
      )
    : vscode.window.showWarningMessage(
        noticeText(
          say(
            run.outcome === 'partial'
              ? 'your council finished with gaps. Its report says what is missing.'
              : 'the council could not finish. Its report says why.',
          ),
        ),
        ...buttons,
      ));
  if (answer === OPEN_CHAT && conversationId) await openChat(host, conversationId);
}

/** Follows a council to its end, asking the person whenever it waits for them. */
export async function followToEnd(host: CouncilHost, runId: string): Promise<void> {
  for (;;) {
    let seen: Awaited<ReturnType<typeof watch>>;
    try {
      seen = await watch(host, runId);
    } catch (error) {
      const again = await vscode.window.showErrorMessage(
        noticeText(
          say(
            isRefusal(error)
              ? describeCouncilFailure(error)
              : `${describeCouncilFailure(error)} The council goes on without this window.`,
          ),
        ),
        TRY_AGAIN,
      );
      if (again === TRY_AGAIN) continue;
      return;
    }
    const { run, cancelled } = seen;
    if (run && isCouncilSettled(run)) return showResult(host, run);
    let next: Next = 'follow';
    if (cancelled) next = await askToStop(host, runId);
    else if (run?.hold) next = await answerHold(host, run);
    if (next === 'left') sayItGoesOn(!cancelled);
    if (next !== 'follow') return;
  }
}

/** Shows what the council would use and starts it once the person agrees. Undefined when none started. */
async function estimateAndStart(
  host: CouncilHost,
  choice: CouncilChoice,
  request: CouncilRequest,
): Promise<CouncilRun | undefined> {
  const read = `${request.question}${request.attached?.text ?? ''}`;
  const reply = await attempt('estimating what the council will use', () =>
    host.api.estimate({
      ...councilTextSize(read),
      ...(choice.config ? { config: choice.config } : {}),
    }),
  );
  if (!reply) return undefined;
  if (!reply.ready) {
    void vscode.window.showWarningMessage(
      noticeText(
        say(
          boundedRefusalText(reply.estimate.shortfall ?? '') ??
            'this council cannot start right now.',
        ),
      ),
    );
    return undefined;
  }
  if (!(await confirmStart(host, choice, request, reply))) return undefined;
  return startCouncil(host, choice, request, reply);
}

/** Asks, shows and follows. The server plans the council, runs it and keeps its limits. */
export async function askCouncil(host: CouncilHost): Promise<void> {
  const overview = await attempt('reading your councils', () => host.api.overview());
  if (!overview) return;
  if (!overview.available) return showUnavailable(overview.unavailable);

  const selection = readSelection();
  const question = (
    await vscode.window.showInputBox({
      title: 'Ask a council',
      prompt: 'What should the council work on? Several models answer, review and decide.',
      ignoreFocusOut: true,
      validateInput: (value) => questionProblem(value.trim()),
    })
  )?.trim();
  if (!question) return;
  const attached = await chooseAttached(selection);
  if (attached === undefined) return;
  const request: CouncilRequest = { question, attached };
  const problem = attached ? attachedProblem(attached.text) : undefined;
  if (problem) {
    void vscode.window.showWarningMessage(
      noticeText(say(`${problem} Select less, or ask without it.`)),
    );
    return;
  }

  const choice = await pickCouncil(overview);
  if (!choice) return;
  const run = await estimateAndStart(host, choice, request);
  if (!run) return;
  await host.lastRun.update(LAST_COUNCIL_KEY, run.id);
  await followToEnd(host, run.id);
}

export async function followLastCouncil(host: CouncilHost): Promise<void> {
  const runId = host.lastRun.get<unknown>(LAST_COUNCIL_KEY);
  if (typeof runId !== 'string' || runId === '') {
    void vscode.window.showInformationMessage(
      noticeText(say('no council was started from this workspace. Your chats show the others.')),
    );
    return;
  }
  await followToEnd(host, runId);
}
