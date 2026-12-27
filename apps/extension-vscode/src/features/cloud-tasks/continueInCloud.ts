import * as vscode from 'vscode';
import { randomUUID } from 'crypto';
import type { CloudCodeApi } from '@agiworkforce/cloud-contracts';
import {
  CLOUD_CODE_LIMITS,
  CLOUD_CODE_STOP_REASON_LABELS,
  cloudCodeStopReasonIsFailure,
  modelDisplayNameById,
  PRODUCT_NAMES,
  resolveCloudCodeAgentModel,
} from '@agiworkforce/types';
import { noticeText } from '../../platform/noticeText';
import type { CloudUtilityModel } from '../../core/cloudModelBoundary';
import type { WorkspaceCloudSource } from '../context-handoff';
import { modelDisplayLabel } from '../model-picker/modelConstants';
import { describeCloudRunFailure } from './cloudRunApproval';
import { OPEN_CLOUD_CODE_SESSION_COMMAND } from './cloudCodeSessions';
import { t, tPlural } from '../../l10n';

export const CONTINUE_IN_CLOUD_COMMAND = 'agi-workforce.continueInCloud';

const CONTINUE_IN_CLOUD = 'Continue in the cloud';
const OPEN_SESSION = 'Open session';

/** How long a retry of the same request reuses its ids, so the cloud answers it once. */
const RETRY_WINDOW_MS = 15 * 60_000;
const recentAttempts = new Map<string, { requestId: string; turnKey: string; at: number }>();

/**
 * The ids of a Continue in the Cloud request for this repository, branch and goal: the ones a
 * recent attempt used when that attempt's outcome was not known, so running it again after a
 * timeout reaches the session and task it already started instead of a second one
 * (VSCODE-CLOUD-HANDOFF-RETRY-ID-01). The cloud deduplicates sessions by requestId and turns by
 * their idempotency key.
 */
export function attemptIds(key: string, now = Date.now()): { requestId: string; turnKey: string } {
  const recent = recentAttempts.get(key);
  if (recent !== undefined && now - recent.at < RETRY_WINDOW_MS) return recent;
  const fresh = { requestId: randomUUID(), turnKey: randomUUID(), at: now };
  recentAttempts.set(key, fresh);
  return fresh;
}

/** Ends an attempt whose outcome is known, so the next request is a new one. */
export function settleAttempt(key: string): void {
  recentAttempts.delete(key);
}

/**
 * Why the task step failed, or `undefined` when AGI Cloud may still be running it: the request
 * timed out or lost the network while the turn kept working, or a repeat found the first still
 * running (409). Those are not "the task did not start" (VSCODE-CLOUD-TURN-TIMEOUT-RECOVERY-01).
 */
export function definiteTurnFailure(error: unknown): string | undefined {
  const status = (error as { status?: unknown } | null)?.status;
  if (status === 409) return undefined;
  if (typeof status === 'number') return describeCloudRunFailure(error);
  return undefined;
}

export function describeCloudSourceRefusal(source: WorkspaceCloudSource | null): string | null {
  if (source === null) {
    return 'Open a folder whose git remote is on GitHub. The cloud session clones the repository from there.';
  }
  if (source.branch === null) {
    return 'Check out a branch first. The cloud session starts from a branch, not a detached commit.';
  }
  if (source.upstream === null) {
    return `Push ${source.branch} to GitHub first. The cloud session clones it from there.`;
  }
  return null;
}

interface CloudContinuationModel {
  id: string;
  localDefault?: string;
}

export function describeCloudContinuationReview(
  source: WorkspaceCloudSource & { branch: string },
  model: CloudContinuationModel,
): { message: string; detail: string } {
  const lines = [
    t('cloud.repository', { repository: source.repository }),
    t('cloud.branch', { branch: source.branch, upstream: source.upstream ?? 'GitHub' }),
    t('cloud.model', { model: modelDisplayNameById(model.id) ?? model.id }),
    ...(model.localDefault
      ? [t('cloud.localDefault', { model: modelDisplayLabel(model.localDefault) })]
      : []),
    t('cloud.network'),
    '',
    t('cloud.whatMoves'),
    t('cloud.whatStays'),
  ];
  if (source.unpushedCommits > 0) {
    lines.push(tPlural('cloud.unpushedCommits', source.unpushedCommits, { branch: source.branch }));
  }
  if (source.dirtyPaths.length > 0) {
    lines.push(tPlural('cloud.uncommittedFiles', source.dirtyPaths.length));
  }
  return {
    message: t('cloud.continueQuestion', { repository: source.repository }),
    detail: lines.join('\n'),
  };
}

export function cloudSessionTitle(goal: string): string {
  const firstLine = goal.split('\n')[0]?.trim() ?? '';
  return firstLine.length > CLOUD_CODE_LIMITS.title
    ? `${firstLine.slice(0, CLOUD_CODE_LIMITS.title - 1)}…`
    : firstLine;
}

function validateCloudTask(value: string): string | null {
  const task = value.trim();
  if (task === '') return 'Describe the task to run.';
  if (task.length > CLOUD_CODE_LIMITS.task) {
    return `Keep the task under ${CLOUD_CODE_LIMITS.task.toLocaleString()} characters.`;
  }
  return null;
}

export interface ContinueInCloudHost {
  readSource: () => Promise<WorkspaceCloudSource | null>;
  resolveApi: () => Promise<Pick<CloudCodeApi, 'create' | 'startAgentTurn'> | null>;
  configuredModel: () => CloudUtilityModel;
  planTier: () => string;
}

export async function continueInCloud(host: ContinueInCloudHost): Promise<void> {
  const source = await host.readSource();
  const refusal = describeCloudSourceRefusal(source);
  if (source === null || source.branch === null || refusal !== null) {
    void vscode.window.showWarningMessage(noticeText(`${PRODUCT_NAMES.code}: ${refusal}`));
    return;
  }
  const api = await host.resolveApi();
  if (api === null) {
    void vscode.window.showWarningMessage(
      `${PRODUCT_NAMES.code}: sign in to AGI Cloud to continue work in the cloud.`,
    );
    return;
  }

  const goal = (
    await vscode.window.showInputBox({
      title: CONTINUE_IN_CLOUD,
      prompt: `What should the cloud session do on ${source.branch}?`,
      ignoreFocusOut: true,
      validateInput: validateCloudTask,
    })
  )?.trim();
  if (!goal) return;

  const configured = host.configuredModel();
  const model: CloudContinuationModel = {
    id: resolveCloudCodeAgentModel(
      configured.route === 'cloud' ? configured.model : null,
      host.planTier(),
    ),
    ...(configured.route === 'local' ? { localDefault: configured.model } : {}),
  };
  const review = describeCloudContinuationReview({ ...source, branch: source.branch }, model);
  const choice = await vscode.window.showInformationMessage(
    review.message,
    { modal: true, detail: review.detail },
    CONTINUE_IN_CLOUD,
  );
  if (choice !== CONTINUE_IN_CLOUD) return;

  const attemptKey = `${source.repositoryUrl}\u0000${source.branch}\u0000${goal}`;
  const ids = attemptIds(attemptKey);
  let sessionId: string;
  try {
    const created = await vscode.window.withProgress(
      {
        location: vscode.ProgressLocation.Notification,
        title: `${PRODUCT_NAMES.code}: starting a cloud session`,
      },
      () =>
        api.create({
          requestId: ids.requestId,
          title: cloudSessionTitle(goal),
          repositoryUrl: source.repositoryUrl,
          repositoryBranch: source.branch,
          networkAccess: 'trusted',
        }),
    );
    sessionId = created.session.id;
  } catch (error) {
    if (typeof (error as { status?: unknown } | null)?.status === 'number') {
      settleAttempt(attemptKey);
    }
    void vscode.window.showErrorMessage(
      noticeText(
        `${PRODUCT_NAMES.code}: the cloud session could not start, ${describeCloudRunFailure(error)}`,
      ),
    );
    return;
  }

  try {
    const turn = await vscode.window.withProgress(
      {
        location: vscode.ProgressLocation.Notification,
        title: `${PRODUCT_NAMES.code}: the cloud session is working`,
      },
      () => api.startAgentTurn(sessionId, { goal, model: model.id, idempotencyKey: ids.turnKey }),
    );
    settleAttempt(attemptKey);
    const label = CLOUD_CODE_STOP_REASON_LABELS[turn.stopReason];
    const shown = cloudCodeStopReasonIsFailure(turn.stopReason)
      ? vscode.window.showWarningMessage(
          noticeText(`${PRODUCT_NAMES.code}: ${label}`),
          OPEN_SESSION,
        )
      : vscode.window.showInformationMessage(
          noticeText(`${PRODUCT_NAMES.code}: ${label}`),
          OPEN_SESSION,
        );
    if ((await shown) === OPEN_SESSION) {
      await vscode.commands.executeCommand(OPEN_CLOUD_CODE_SESSION_COMMAND, sessionId);
    }
  } catch (error) {
    const failure = definiteTurnFailure(error);
    if (failure !== undefined) settleAttempt(attemptKey);
    const choice =
      failure === undefined
        ? await vscode.window.showWarningMessage(
            `${PRODUCT_NAMES.code}: stopped waiting for the cloud session, which may still be working on the task. Open it to follow its progress; running this again with the same task reaches the same session.`,
            OPEN_SESSION,
          )
        : await vscode.window.showErrorMessage(
            noticeText(
              `${PRODUCT_NAMES.code}: the cloud session started but its task did not, ${failure}`,
            ),
            OPEN_SESSION,
          );
    if (choice === OPEN_SESSION) {
      await vscode.commands.executeCommand(OPEN_CLOUD_CODE_SESSION_COMMAND, sessionId);
    }
  }
}
