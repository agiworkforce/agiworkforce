import {
  CLOUD_CODE_SESSION_READY_POLL_INTERVAL_MS,
  CLOUD_CODE_SESSION_READY_POLLS,
  type CloudCodeSession,
} from '@agiworkforce/types';
import {
  beginCloudCodeRequest,
  cloudCodeSendFingerprint,
  cloudCodeSendKey,
  cloudCodeSendLanded,
  cloudCodeSendMayHaveLanded,
  isCloudCodeTurnStillRunning,
  releaseCloudCodeSendKey,
} from './cloudCodeRequests';
import {
  CLOUD_CODE_SEND_ERROR,
  cloudCodeApi,
  describeCloudCodeError,
  newCloudCodeIdempotencyKey,
} from './service';

export async function startBackgroundCloudCodeGoal(
  session: CloudCodeSession,
  goal: string,
  model: string,
): Promise<void> {
  const operation = beginCloudCodeRequest(session.id, { kind: 'send', goal, baseline: null });
  if (!operation) return;

  let refused: { goal: string; message: string } | undefined;
  const fingerprint = cloudCodeSendFingerprint(goal, model);
  const idempotencyKey = cloudCodeSendKey(session.id, fingerprint, newCloudCodeIdempotencyKey);
  try {
    let current = session;
    for (
      let attempt = 0;
      current.state === 'provisioning' && attempt < CLOUD_CODE_SESSION_READY_POLLS;
      attempt += 1
    ) {
      if (attempt > 0) {
        await new Promise((resolve) =>
          setTimeout(resolve, CLOUD_CODE_SESSION_READY_POLL_INTERVAL_MS),
        );
      }
      if (operation.signal.aborted) return;
      current = (await cloudCodeApi.get(session.id, operation.signal)).session;
    }
    if (operation.signal.aborted) return;
    if (current.state !== 'ready') {
      releaseCloudCodeSendKey(session.id, fingerprint);
      refused = { goal, message: current.lastError || 'The Cloud workspace is not ready.' };
      return;
    }
    try {
      await cloudCodeApi.startAgentTurn(
        session.id,
        { goal, model, idempotencyKey },
        operation.signal,
      );
      releaseCloudCodeSendKey(session.id, fingerprint);
    } catch (error) {
      if (operation.signal.aborted) return;
      const uncertain = cloudCodeSendMayHaveLanded(error);
      const landed =
        isCloudCodeTurnStillRunning(error) ||
        (uncertain &&
          (await cloudCodeSendLanded(
            async () => (await cloudCodeApi.get(session.id, operation.signal)).turns,
            goal,
            null,
          )));
      if (landed || !uncertain) releaseCloudCodeSendKey(session.id, fingerprint);
      if (!landed && !operation.signal.aborted) {
        refused = { goal, message: describeCloudCodeError(error, CLOUD_CODE_SEND_ERROR) };
      }
    }
  } catch (error) {
    if (!operation.signal.aborted) {
      refused = { goal, message: describeCloudCodeError(error, CLOUD_CODE_SEND_ERROR) };
    }
  } finally {
    operation.finish(refused);
  }
}
