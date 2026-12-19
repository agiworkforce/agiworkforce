import type {
  DeveloperApprovalDecision,
  DeveloperSessionEvent,
} from '@agiworkforce/local-runtime-contract';

/** Who sent an allow that has to be confirmed at this computer. */
export type ApprovalRequester = 'page' | 'phone';

export interface ApprovalIdentity {
  rootId: string;
  threadId: string;
  requestId: string;
}

const REMEMBERED_LIMIT = 500;

const open = new Map<string, AbortController>();
const declined = new Map<string, Set<ApprovalRequester>>();
const answered = new Map<string, DeveloperApprovalDecision>();
const answering = new Map<
  string,
  { decision: DeveloperApprovalDecision; result: Promise<boolean> }
>();

function remember<T>(map: Map<string, T>, key: string, value: T): void {
  map.delete(key);
  map.set(key, value);
  for (const oldest of map.keys()) {
    if (map.size <= REMEMBERED_LIMIT) break;
    map.delete(oldest);
  }
}

function keyOf({ rootId, threadId, requestId }: ApprovalIdentity): string {
  return JSON.stringify([rootId, threadId, requestId]);
}

/**
 * Claims the one native dialog an approval may have open, whoever asked for
 * it. The page and a paired phone used to keep a list each, so both could put
 * a dialog up for one request. False when one is already open.
 */
export function beginApprovalConfirmation(approval: ApprovalIdentity): boolean {
  const key = keyOf(approval);
  if (open.has(key)) return false;
  open.set(key, new AbortController());
  return true;
}

export function endApprovalConfirmation(approval: ApprovalIdentity): void {
  open.delete(keyOf(approval));
}

/**
 * Aborts when the request stops waiting while its dialog is open: it was
 * answered some other way, or its turn or runtime ended. A dialog left up for
 * a request nobody is waiting on any more would ask a question whose answer
 * goes nowhere.
 */
export function approvalConfirmationSignal(approval: ApprovalIdentity): AbortSignal | undefined {
  return open.get(keyOf(approval))?.signal;
}

/** The answer this app sent, or saw sent, for a request, if any. */
export function approvalAnswer(approval: ApprovalIdentity): DeveloperApprovalDecision | undefined {
  return answered.get(keyOf(approval));
}

/**
 * Sends one answer to one request once. A page that sends the same answer
 * again, because it was double-clicked or reloaded while the first was still
 * being confirmed, joins the answer already on its way, and one sent after it
 * arrived is already done. A different answer is sent on its own: the agent
 * takes the first that reaches it.
 */
export function answerApprovalOnce(
  approval: ApprovalIdentity,
  decision: DeveloperApprovalDecision,
  send: () => Promise<boolean>,
  onJoin: () => void = () => undefined,
): Promise<boolean> {
  const key = keyOf(approval);
  if (answered.get(key) === decision) return Promise.resolve(true);
  const inFlight = answering.get(key);
  if (inFlight?.decision === decision) {
    onJoin();
    return inFlight.result;
  }
  const result = send().then((sent) => {
    remember(answered, key, decision);
    return sent;
  });
  const entry = { decision, result };
  answering.set(key, entry);
  void result
    .finally(() => {
      if (answering.get(key) === entry) answering.delete(key);
    })
    .catch(() => undefined);
  return result;
}

/**
 * The person at this computer chose Cancel for this request from this
 * requester. It stays declined for that requester for as long as the request
 * waits, so sending the allow again raises no window and no second dialog.
 */
export function noteApprovalDeclined(
  approval: ApprovalIdentity,
  requester: ApprovalRequester,
): void {
  const key = keyOf(approval);
  const requesters = declined.get(key) ?? new Set<ApprovalRequester>();
  requesters.add(requester);
  remember(declined, key, requesters);
}

export function approvalWasDeclined(
  approval: ApprovalIdentity,
  requester: ApprovalRequester,
): boolean {
  return declined.get(keyOf(approval))?.has(requester) ?? false;
}

/** A request that is answered, or whose turn or runtime ended, is no longer waiting. */
export function noteApprovalSessionEvent(rootId: string, event: DeveloperSessionEvent): void {
  if (event.type === 'approval-answered') {
    const key = keyOf({ rootId, threadId: event.threadId, requestId: event.requestId });
    declined.delete(key);
    remember(answered, key, event.decision);
    open.get(key)?.abort();
    return;
  }
  if (event.type !== 'turn-finished' && event.type !== 'runtime-stopped') return;
  const ended = (key: string) => {
    const [root, thread] = JSON.parse(key) as [string, string, string];
    return root === rootId && (event.type === 'runtime-stopped' || thread === event.threadId);
  };
  for (const key of [...declined.keys()]) if (ended(key)) declined.delete(key);
  for (const [key, closer] of open) if (ended(key)) closer.abort();
}

export function resetApprovalConfirmations(): void {
  open.clear();
  declined.clear();
  answered.clear();
  answering.clear();
}
