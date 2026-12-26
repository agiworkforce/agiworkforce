import * as vscode from 'vscode';
import { noticeText } from '../../platform/noticeText';
import {
  borrowedSession,
  canBeginExplicitCliSignIn,
  canBeginSharedAccountSignIn,
  clearAccountToken,
  fetchAccountIdentity,
  forgetSharedCredentialRefusal,
  getAccountRefreshToken,
  getAccountToken,
  getCloudWebOrigin,
  holdsBorrowedSessionOnly,
  liftSharedAccountDisable,
  releaseBorrowedSession,
  replaceBorrowedSession,
  resolveAccountSessionOwner,
  sharedAdoptionFailedOnServiceFault,
} from '../../utils/api';
import {
  describeDeviceAuthorizationBrowser,
  deviceAuthorizationOpenTimeoutMs,
  revokeDeviceAuthorization,
  signInToAgiCloud,
  tryOpenDeviceAuthorizationUrl,
} from '../account-auth/deviceAuth';
import {
  cancelPendingSignIn,
  currentPendingSignIn,
  onDidChangePendingSignIn,
  presentDeviceCode,
} from '../account-auth/deviceCodeActions';
import { resolveConfiguredCli } from '../../platform/config';
import { settledWithin } from '../../utils/settledWithin';
import { CLI_NOT_FOUND_MARKER } from '../../integrations/localRuntimeClient';
import { t } from '../../l10n';
import {
  CLI_WORKSPACE_REQUIREMENT,
  type CliAccountStatus,
  type CliCapabilityAdapter,
} from './cliCapabilities';

export type AccountTokenSource = 'cli' | 'extension';

/** The editor's own session and the agent's (CLI) session belong to different accounts. */
export interface AccountMismatch {
  readonly editor: string;
  readonly cli: string;
}

export interface AccountPresence {
  signedIn: boolean;
  source: AccountTokenSource | 'none';
  cli?: CliAccountStatus;
  /** Set when the editor and the agent hold different accounts; `source` is then 'cli'. */
  mismatch?: AccountMismatch;
}

const accountChoiceSettled = new vscode.EventEmitter<void>();

/**
 * Fires once the person resolved an editor/agent account mismatch (either way),
 * so surfaces redraw the account that now runs and bills the turns.
 */
export const onDidSettleAccountChoice = accountChoiceSettled.event;

export async function resolveAccountPresence(
  secrets: vscode.SecretStorage,
  adapter: CliCapabilityAdapter,
): Promise<AccountPresence> {
  const stored = await getAccountToken(secrets);
  // A session borrowed from the CLI is only as good as the CLI's own: once the
  // agent is signed out (or its grant is refused for this server), the editor
  // stops showing an account no chat can run on, and says why. Once the agent
  // is signed in as someone else, the editor borrows that session instead.
  const borrowed = await borrowedSession(secrets);
  if (borrowed !== undefined) {
    const status = await adapter.accountStatus();
    if (stored && status.status === 'ok' && !status.value.signedIn) {
      if (await releaseBorrowedSession(secrets)) offerAgentSignIn();
      return { signedIn: false, source: 'none', cli: status.value };
    }
    const compared = await compareWithAgent(secrets, status, borrowed.email);
    if (compared.kind === 'mismatch') {
      await replaceBorrowedSession(secrets, borrowed.ownerId);
      return (await borrowedSession(secrets)) === undefined
        ? { signedIn: true, source: 'cli', cli: compared.cli }
        : { signedIn: true, source: 'extension' };
    }
    if (stored) return { signedIn: true, source: 'extension' };
  }
  if (stored) {
    // The editor's own session. Chats run, and bill, on the agent's (CLI)
    // account, so when that is a different account the panel shows the CLI's
    // and says so once: it never shows an account other than the one that runs.
    const compared = await compareAccounts(secrets, adapter);
    recordComparison(await resolveAccountSessionOwner(secrets), compared);
    if (compared.kind === 'mismatch') {
      offerAccountChoice(secrets, adapter, compared.mismatch);
      return { signedIn: true, source: 'cli', cli: compared.cli, mismatch: compared.mismatch };
    }
    return { signedIn: true, source: 'extension' };
  }
  if (!(await canBeginSharedAccountSignIn(secrets))) return { signedIn: false, source: 'none' };

  const status = await adapter.accountStatus();
  if (status.status === 'ok' && status.value.signedIn) {
    return { signedIn: true, source: 'cli', cli: status.value };
  }
  return { signedIn: false, source: 'none' };
}

type AccountComparison =
  | { kind: 'same'; editor?: string }
  | { kind: 'mismatch'; mismatch: AccountMismatch; cli: CliAccountStatus }
  | { kind: 'incomparable' }
  | { kind: 'unknown'; editorUnread?: true };

/**
 * Compares the editor's own session with the agent's. `same` covers an agent
 * that is signed out, since no other account can then run a turn.
 * `incomparable` is an agent that will not be able to say who it is: one too
 * old to report its account, or one signed in with its cloud turned off, which
 * reports no email. `unknown` is a comparison that failed for now: the agent
 * could not be reached, or it named its account and the editor's could not be
 * read (`editorUnread`).
 */
async function compareAccounts(
  secrets: vscode.SecretStorage,
  adapter: CliCapabilityAdapter,
  knownEditor?: string,
): Promise<AccountComparison> {
  return compareWithAgent(secrets, await adapter.accountStatus(), knownEditor);
}

async function compareWithAgent(
  secrets: vscode.SecretStorage,
  status: Awaited<ReturnType<CliCapabilityAdapter['accountStatus']>>,
  knownEditor?: string,
): Promise<AccountComparison> {
  if (status.status === 'unavailable' && status.reason !== CLI_WORKSPACE_REQUIREMENT) {
    return { kind: 'incomparable' };
  }
  if (status.status !== 'ok') return { kind: 'unknown' };
  if (!status.value.signedIn) return { kind: 'same' };
  if (!status.value.email) return { kind: 'incomparable' };
  const editor = knownEditor ?? (await fetchAccountIdentity(secrets).catch(() => undefined))?.email;
  if (!editor) return { kind: 'unknown', editorUnread: true };
  const cli = status.value.email;
  if (editor.trim().toLowerCase() === cli.trim().toLowerCase()) return { kind: 'same', editor };
  return { kind: 'mismatch', mismatch: { editor, cli }, cli: status.value };
}

/**
 * What is known about one editor session against the agent, and the email that
 * session was read as. A sign-in, a sign-out and a revocation each start a new
 * session name, so nothing here outlives the session it describes. `settled`
 * is false until a comparison was made for the session or the agent turned out
 * not to be comparable.
 */
interface StandingComparison {
  owner: string;
  editor?: string;
  mismatch?: AccountMismatch;
  settled: boolean;
}

let standing: StandingComparison | undefined;

const STANDING_COMPARISON_KEY = 'agiWorkforce.accountComparison';
let comparisonStore: vscode.Memento | undefined;

/**
 * Where the last settled comparison is kept between windows, with the session
 * it was made for. Without it a reloaded window knows nothing until the agent
 * answers. It holds the two emails only while they differ.
 */
export function keepAccountComparisonsIn(store: vscode.Memento): void {
  comparisonStore = store;
}

function storedComparison(): StandingComparison | undefined {
  const stored = comparisonStore?.get<unknown>(STANDING_COMPARISON_KEY);
  if (stored === null || typeof stored !== 'object') return undefined;
  const { owner, mismatch } = stored as { owner?: unknown; mismatch?: unknown };
  if (typeof owner !== 'string') return undefined;
  if (mismatch === undefined) return { owner, settled: true };
  if (mismatch === null || typeof mismatch !== 'object') return undefined;
  const { editor, cli } = mismatch as { editor?: unknown; cli?: unknown };
  if (typeof editor !== 'string' || typeof cli !== 'string') return undefined;
  return { owner, mismatch: { editor, cli }, settled: true };
}

function standingFor(owner: string): StandingComparison | undefined {
  if (standing?.owner === owner) return standing;
  const stored = storedComparison();
  return stored?.owner === owner ? stored : undefined;
}

function setStanding(next: StandingComparison | undefined): void {
  standing = next;
  // An unsettled session adds nothing to what is stored.
  if (next !== undefined && !next.settled) return;
  const stored = storedComparison();
  const unchanged =
    next === undefined
      ? stored === undefined
      : stored?.owner === next.owner &&
        stored.mismatch?.editor === next.mismatch?.editor &&
        stored.mismatch?.cli === next.mismatch?.cli;
  if (unchanged) return;
  void comparisonStore?.update(
    STANDING_COMPARISON_KEY,
    next === undefined
      ? undefined
      : { owner: next.owner, ...(next.mismatch === undefined ? {} : { mismatch: next.mismatch }) },
  );
}

function recordComparison(owner: string | undefined, compared: AccountComparison): void {
  if (owner === undefined) {
    setStanding(undefined);
    return;
  }
  const previous = standingFor(owner);
  if (compared.kind === 'unknown') {
    setStanding(previous ?? { owner, settled: false });
    return;
  }
  if (compared.kind === 'incomparable') {
    // A mismatch seen earlier in this session still stands. With none seen, no other account is
    // known to run the chats, and waiting for this agent to say who it is would never end.
    setStanding(previous?.settled === true ? previous : { ...previous, owner, settled: true });
    return;
  }
  const editor =
    compared.kind === 'mismatch' ? compared.mismatch.editor : (compared.editor ?? previous?.editor);
  setStanding({
    owner,
    ...(editor === undefined ? {} : { editor }),
    ...(compared.kind === 'mismatch' ? { mismatch: compared.mismatch } : {}),
    settled: true,
  });
}

/**
 * Whether a turn may take what belongs to the editor's account. `mismatch`:
 * the editor's own session and the agent are different accounts. `unconfirmed`:
 * that has not been ruled out yet for this session, because no comparison
 * could be made so far.
 */
export type AccountStanding =
  { kind: 'clear' } | { kind: 'mismatch'; accounts: AccountMismatch } | { kind: 'unconfirmed' };

function standingOf(known: StandingComparison | undefined): AccountStanding {
  if (known?.mismatch !== undefined) return { kind: 'mismatch', accounts: known.mismatch };
  return known?.settled === true ? { kind: 'clear' } : { kind: 'unconfirmed' };
}

/**
 * How long a turn waits for the comparison before it goes by what is known.
 * The comparison asks the agent and, once per session, the server; neither may
 * hold a turn, least of all a Local one that needs no network.
 */
export const TURN_COMPARISON_BUDGET_MS = 3_000;

let comparing: { owner: string; done: Promise<void> } | undefined;

/**
 * Asked before every turn. A session borrowed from the agent follows it to
 * another account. A turn runs as the agent's account, so while the
 * editor's own session is another account, what belongs to the editor's
 * account (the project applied here, its instructions, that account's memory)
 * stays out of the turn. It also stays out until the first comparison for a
 * session has been made, so a turn sent before the agent answers carries
 * nothing it should not. Once a comparison is made, one that fails later, or
 * is not made within the budget, keeps it. The editor's identity is read from
 * the server once per session, not per turn.
 */
export async function accountStandingForTurns(
  secrets: vscode.SecretStorage,
  adapter: CliCapabilityAdapter,
): Promise<AccountStanding> {
  let owner: string | undefined;
  let borrowed: Awaited<ReturnType<typeof borrowedSession>>;
  try {
    owner = await resolveAccountSessionOwner(secrets);
    borrowed = await borrowedSession(secrets);
  } catch {
    // The session could not be read (a locked keychain). Nothing is known to have changed, and a
    // turn must not fail on it.
    return standingOf(standing ?? storedComparison());
  }
  if (owner === undefined) {
    setStanding(undefined);
    return { kind: 'clear' };
  }
  if (comparing?.owner !== owner) {
    const session = owner;
    const lent = borrowed;
    const done = compareAccounts(secrets, adapter, standingFor(session)?.editor ?? lent?.email)
      .then(async (compared) => {
        if (lent !== undefined && compared.kind === 'mismatch') {
          await replaceBorrowedSession(secrets, lent.ownerId);
          return;
        }
        // The agent may have signed in as someone else since. With the borrowed token gone too,
        // nothing can tell, so what was settled while it was good no longer stands.
        if (
          compared.kind === 'unknown' &&
          compared.editorUnread === true &&
          (await borrowedSession(secrets))?.current === false
        ) {
          setStanding(undefined);
        }
        recordComparison(session, compared);
      })
      .catch(() => undefined)
      .finally(() => {
        if (comparing?.done === done) comparing = undefined;
      });
    comparing = { owner: session, done };
  }
  await settledWithin(comparing.done, TURN_COMPARISON_BUDGET_MS);
  // A borrowed session that was just exchanged: what is applied here was applied by the account
  // before it, so this turn takes none of it.
  if (borrowed !== undefined && (await resolveAccountSessionOwner(secrets)) !== owner) {
    return { kind: 'unconfirmed' };
  }
  return standingOf(standingFor(owner));
}

const USE_CLI_ACCOUNT_ACTION = 'Use {cli} everywhere';
const SIGN_CHATS_IN_ACTION = 'Sign chats in as {editor}';
const offeredMismatches = new Set<string>();

function offerAccountChoice(
  secrets: vscode.SecretStorage,
  adapter: CliCapabilityAdapter,
  mismatch: AccountMismatch,
): void {
  const key = `${mismatch.editor}\n${mismatch.cli}`;
  if (offeredMismatches.has(key)) return;
  offeredMismatches.add(key);
  presentAccountChoice(
    secrets,
    adapter,
    mismatch,
    `The editor is signed in as ${mismatch.editor}, but chats run as ${mismatch.cli}.`,
  );
}

/**
 * Shows `message` with the two ways out of an account mismatch. Used for the
 * notice itself and wherever something is held back because of the mismatch,
 * so the person always gets the same two choices next to the reason.
 */
export function presentAccountChoice(
  secrets: vscode.SecretStorage,
  adapter: CliCapabilityAdapter,
  mismatch: AccountMismatch,
  message: string,
): void {
  const useCli = USE_CLI_ACCOUNT_ACTION.replace('{cli}', mismatch.cli);
  const signChatsIn = SIGN_CHATS_IN_ACTION.replace('{editor}', mismatch.editor);
  void vscode.window
    .showWarningMessage(noticeText(message), useCli, signChatsIn)
    .then(async (action) => {
      if (action === useCli) await useCliAccountEverywhere(secrets, mismatch);
      else if (action === signChatsIn) await signChatsInAsEditorAccount(secrets, adapter);
    });
}

/**
 * The editor gives up its own session (revoked on the server, so it does not
 * linger) and adopts the CLI's, the account chats already run on.
 */
export async function useCliAccountEverywhere(
  secrets: vscode.SecretStorage,
  mismatch: AccountMismatch,
): Promise<void> {
  const token = await getAccountToken(secrets, { renew: false, includeShared: false });
  const refreshToken = await getAccountRefreshToken(secrets);
  if (token !== undefined || refreshToken !== undefined) {
    await revokeDeviceAuthorization(getCloudWebOrigin(), {
      ...(token === undefined ? {} : { token }),
      ...(refreshToken === undefined ? {} : { refreshToken }),
    });
  }
  await clearAccountToken(secrets);
  await liftSharedAccountDisable(secrets);
  forgetSharedCredentialRefusal();
  await getAccountToken(secrets);
  accountChoiceSettled.fire();
  void vscode.window.showInformationMessage(
    noticeText(`The editor and chats now use ${mismatch.cli}.`),
  );
}

/** The CLI signs in as the editor's account, so chats run as that account too. */
export async function signChatsInAsEditorAccount(
  secrets: vscode.SecretStorage,
  adapter: CliCapabilityAdapter,
): Promise<boolean> {
  const outcome = await signInThroughCli(secrets, adapter);
  if (outcome === true) accountChoiceSettled.fire();
  return outcome === true;
}

/**
 * After the plan changed, the agent drops its own plan caches (the tier and the
 * list of models the plan admits, kept up to five minutes) and re-reads them,
 * so a model the new plan unlocks is offered and sent at once instead of being
 * refused as "Upgrade your plan" until the cache ages out.
 */
export async function refreshAgentPlan(adapter: CliCapabilityAdapter): Promise<void> {
  await adapter.call('accountStatus', true).catch(() => undefined);
}

const AGENT_SIGNED_OUT_NOTICE =
  "The agent's sign-in on this computer is no longer valid for this server, so chats cannot run on your plan. Sign in again to continue.";

function offerAgentSignIn(): void {
  void vscode.window.showWarningMessage(AGENT_SIGNED_OUT_NOTICE, 'Sign in').then((action) => {
    if (action === 'Sign in') void vscode.commands.executeCommand('agi-workforce.signIn');
  });
}

const LOOPBACK_HOSTS: ReadonlySet<string> = new Set(['localhost', '127.0.0.1', '[::1]']);

/**
 * The CLI supplies the sign-in page it asks the user to open. It is opened, and
 * its code offered, only when it is on the configured cloud origin over https,
 * or over http for a local server.
 */
function isTrustedVerificationUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return (
      url.origin === getCloudWebOrigin() &&
      (url.protocol === 'https:' || (url.protocol === 'http:' && LOOPBACK_HOSTS.has(url.hostname)))
    );
  } catch {
    return false;
  }
}

/** The sign-in a second start joins: only while its code can still be approved. */
let waitingSignIn: Promise<boolean> | undefined;

/**
 * The editor and the agent are one sign-in. The CLI holds the credential the
 * agent runs on, so the sign-in goes through the CLI and the editor adopts it.
 * Only when the CLI cannot start a login does the editor sign in on its own, and
 * then "Signed in." is claimed only if the agent can run too.
 */
export function signIn(
  secrets: vscode.SecretStorage,
  adapter: CliCapabilityAdapter,
): Promise<boolean> {
  if (waitingSignIn !== undefined) {
    offerWaitingSignIn();
    return waitingSignIn;
  }
  const attempt = startSignIn(secrets, adapter);
  waitingSignIn = attempt;
  const release = (): void => {
    if (waitingSignIn === attempt) waitingSignIn = undefined;
  };
  const watcher = onDidChangePendingSignIn((pending) => {
    if (pending === null) release();
    else waitingSignIn ??= attempt;
  });
  const settle = (): void => {
    watcher.dispose();
    release();
  };
  void attempt.then(settle, settle);
  return attempt;
}

function offerWaitingSignIn(): void {
  const pending = currentPendingSignIn();
  if (pending === null) return;
  const openPage = t('webview.signInPending.openPage');
  const cancel = t('webview.signInPending.cancel');
  void vscode.window
    .showInformationMessage(t('signIn.alreadyWaiting'), openPage, cancel)
    .then(async (choice) => {
      if (choice === openPage) {
        await vscode.env.openExternal(vscode.Uri.parse(pending.verificationUrl));
      } else if (choice === cancel) {
        cancelPendingSignIn();
      }
    });
}

async function startSignIn(
  secrets: vscode.SecretStorage,
  adapter: CliCapabilityAdapter,
): Promise<boolean> {
  // A session borrowed from the CLI that the CLI no longer holds is not a reason
  // to sign the editor in on its own: that would leave the agent signed out.
  // Drop it, so this sign-in goes through the CLI.
  if (await holdsBorrowedSessionOnly(secrets)) {
    const cli = await adapter.accountStatus();
    if (cli.status === 'ok' && !cli.value.signedIn) await releaseBorrowedSession(secrets);
  }
  if (!(await canBeginExplicitCliSignIn(secrets))) return signInEditorOnly(secrets, adapter);
  const outcome = await signInThroughCli(secrets, adapter);
  return outcome === 'unavailable' ? signInEditorOnly(secrets, adapter) : outcome;
}

/**
 * The CLI words a locked keychain for someone running it headless, with an
 * environment variable to set. In the editor the next step is to unlock it.
 */
export function plainSignInFailure(reason: string): string {
  return /keyring/iu.test(reason)
    ? "AGI could not save your sign-in to this computer's secure storage. Unlock your keychain or password manager, then sign in again."
    : reason;
}

const CLI_SIGNED_OUT_NOTICE =
  'Signed in to AGI Cloud, but the AGI CLI on this computer is still signed out, so the agent cannot run yet.';
const CLI_UNREACHABLE_NOTICE =
  'Signed in to AGI Cloud, but the AGI CLI could not be reached, so the agent cannot run yet.';
const SIGN_IN_AGENT_ACTION = 'Sign in the agent';
const CLI_MISSING_NOTICE =
  'Signed in to AGI Cloud. Install the AGI CLI so the agent can read files and run commands in this workspace.';
const INSTALL_CLI_ACTION = 'Install AGI CLI';
const INSTALL_CLI_COMMAND = 'agi-workforce.installCli';

/**
 * A CLI that is not installed is a different next step from one that is
 * installed and did not answer: the first needs an install, the second a retry.
 */
function cliIsMissing(reason: string): boolean {
  if (reason.startsWith(`${CLI_NOT_FOUND_MARKER}: `)) return true;
  const resolution = resolveConfiguredCli();
  return !resolution.ok && resolution.reason !== 'relative';
}

async function signInEditorOnly(
  secrets: vscode.SecretStorage,
  adapter: CliCapabilityAdapter,
): Promise<boolean> {
  if (!(await signInToAgiCloud(secrets))) return false;
  const cli = await adapter.accountStatus();
  if (cli.status === 'ok' && cli.value.signedIn) {
    vscode.window.showInformationMessage('Signed in.');
    return true;
  }
  if (cli.status === 'ok') {
    void vscode.window
      .showWarningMessage(CLI_SIGNED_OUT_NOTICE, SIGN_IN_AGENT_ACTION)
      .then(async (action) => {
        if (action === SIGN_IN_AGENT_ACTION) await signInThroughCli(secrets, adapter);
      });
  } else if (cliIsMissing(cli.reason)) {
    void vscode.window
      .showWarningMessage(CLI_MISSING_NOTICE, INSTALL_CLI_ACTION)
      .then(async (action) => {
        if (action === INSTALL_CLI_ACTION) {
          await vscode.commands.executeCommand(INSTALL_CLI_COMMAND);
        }
      });
  } else {
    void vscode.window.showWarningMessage(CLI_UNREACHABLE_NOTICE);
  }
  return true;
}

const SERVICE_FAULT_NOTICE =
  'The CLI signed in, but AGI Cloud did not answer when the editor checked the account. Try again in a moment.';
const TRY_AGAIN_ACTION = 'Try again';

/**
 * The CLI finished its sign-in; the editor now adopts that session after the
 * server confirms the account. An outage during that check is not a reason to
 * start a second sign-in, which would meet the same outage: it offers a retry.
 */
async function confirmAdoptedSession(
  secrets: vscode.SecretStorage,
  adapter: CliCapabilityAdapter,
): Promise<boolean> {
  if (await getAccountToken(secrets)) {
    vscode.window.showInformationMessage('Signed in.');
    return true;
  }
  if (sharedAdoptionFailedOnServiceFault()) {
    const action = await vscode.window.showWarningMessage(SERVICE_FAULT_NOTICE, TRY_AGAIN_ACTION);
    if (action !== TRY_AGAIN_ACTION) return false;
    forgetSharedCredentialRefusal();
    return confirmAdoptedSession(secrets, adapter);
  }
  const action = await vscode.window.showWarningMessage(
    'The CLI signed in, but the editor could not confirm that session.',
    'Sign in to the editor',
  );
  return action === 'Sign in to the editor' ? signInEditorOnly(secrets, adapter) : false;
}

async function signInThroughCli(
  secrets: vscode.SecretStorage,
  adapter: CliCapabilityAdapter,
): Promise<boolean | 'unavailable'> {
  const challenge = await adapter.login();
  if (challenge.status === 'failed' && challenge.signInUnavailable) {
    vscode.window.showErrorMessage(noticeText(challenge.reason));
    return false;
  }
  if (challenge.status !== 'ok') return 'unavailable';
  const { loginId, verificationUrl, userCode } = challenge.value;
  if (!isTrustedVerificationUrl(verificationUrl)) return 'unavailable';
  // A remote window forwards the open to the person's own computer, which is
  // slower and opens the page there, not on the remote: say so, and wait for it.
  const opened =
    (await tryOpenDeviceAuthorizationUrl(
      verificationUrl,
      undefined,
      deviceAuthorizationOpenTimeoutMs(vscode.env.remoteName),
    )) === 'opened';
  const prompt = presentDeviceCode(
    userCode,
    verificationUrl,
    opened ? 'opened' : 'not-opened',
    vscode.env.remoteName === undefined
      ? undefined
      : describeDeviceAuthorizationBrowser(vscode.env.remoteName),
  );
  let approved: boolean;
  try {
    approved = await vscode.window.withProgress<boolean>(
      {
        location: vscode.ProgressLocation.Notification,
        title: 'Signing in…',
        cancellable: true,
      },
      async (progress, cancelToken) => {
        progress.report({ message: prompt.message });
        const grant = await Promise.race([
          adapter.loginWait(loginId),
          new Promise<undefined>((resolve) => {
            cancelToken.onCancellationRequested(() => resolve(undefined));
            prompt.onCancel(() => resolve(undefined));
          }),
        ]);
        if (grant === undefined) {
          // The wait is still pending in the CLI; end it so a later approval of the
          // code signs nothing in, and say so, since the browser page may still be open.
          const cancelled = await adapter.cancelLogin(loginId);
          vscode.window.showInformationMessage(
            cancelled.status === 'ok'
              ? 'Sign-in cancelled. The code no longer signs you in.'
              : 'Sign-in cancelled.',
          );
          return false;
        }
        if (grant.status !== 'ok') {
          vscode.window.showErrorMessage(noticeText(plainSignInFailure(grant.reason)));
          return false;
        }
        if (grant.value.outcome === 'completed') return true;
        vscode.window.showWarningMessage(
          noticeText(plainSignInFailure(grant.value.message ?? 'Sign-in expired. Start again.')),
        );
        return false;
      },
    );
  } finally {
    prompt.settle();
  }
  if (!approved) return false;
  await liftSharedAccountDisable(secrets);
  forgetSharedCredentialRefusal();
  return confirmAdoptedSession(secrets, adapter);
}
