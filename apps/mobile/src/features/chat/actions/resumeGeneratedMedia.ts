import { useChatCloudMessageStore } from '@/stores/chat/chatCloudMessageStore';
import { useChatMessageStore } from '@/stores/chat/chatMessageStore';
import {
  captureCloudAccountEpoch,
  isCloudAccountEpochCurrent,
} from '@/src/features/auth/services/cloudAccountSession';
import { isImageGenerationStopped } from '@/src/features/image/services/imageGenerationStops';
import {
  ImageGenerationStoppedError,
  followImageJob,
  getGeneratedImageUri,
  isImageJobRunning,
  readImageJob,
} from '@/src/features/image/services/imagegen';
import {
  MediaJobStillRunningError,
  claimMediaJobWatch,
  isMediaJobWatched,
  isUnansweredJobRead,
} from '@/src/features/media/watchMediaJob';
import {
  VideoGenerationFailedError,
  followVideoJob,
  getVideoStatus,
  isVideoJobRunning,
} from '@/src/features/video';
import type { ChatMessage } from '@/types/chat';
import { mediaGenerationFailureMessage } from './mediaGenerationError';
import { settleImageJob } from './runImageGenerationTurn';

const NOT_STARTED_MESSAGE = 'This image was not started. Retry to generate it.';

export const MEDIA_JOB_UNREACHABLE_MESSAGE =
  'Could not reach the server to check on it. Check your connection and try again.';

async function followImage(
  conversationId: string,
  message: ChatMessage,
  checks?: number,
): Promise<void> {
  const chat = useChatMessageStore.getState();
  const fail = (sentence: string) => chat.failImageGeneration(conversationId, message.id, sentence);
  const job = await followImageJob(message.id, checks);
  if (!job) {
    fail(NOT_STARTED_MESSAGE);
    return;
  }
  settleImageJob(
    {
      conversationId,
      complete: chat.completeImageGeneration,
      fail: chat.failImageGeneration,
    },
    message.id,
    job,
    { getUri: getGeneratedImageUri },
  );
}

async function followVideo(
  conversationId: string,
  message: ChatMessage,
  checks?: number,
): Promise<void> {
  const chat = useChatMessageStore.getState();
  const account = captureCloudAccountEpoch();
  const isWanted = () =>
    isCloudAccountEpochCurrent(account) &&
    !chat.isVideoGenerationCancelRequested(conversationId, message.id);
  const video = await followVideoJob(
    message.videoTaskId!,
    {
      onProgress: (progress, status) => {
        if (isWanted()) {
          chat.updateVideoGenerationProgress(conversationId, message.id, progress, status);
        }
      },
      shouldCancel: () => !isWanted(),
    },
    checks,
  );
  if (isWanted()) chat.completeVideoGeneration(conversationId, message.id, video);
}

/** Watches the job a message left behind and writes its end onto the message. */
async function follow(
  conversationId: string,
  message: ChatMessage,
  checks?: number,
): Promise<void> {
  if (isMediaJobWatched(message.id)) return;
  const account = captureCloudAccountEpoch();
  if (!account) return;
  const isVideo = message.isGeneratingVideo === true;
  const release = claimMediaJobWatch(message.id);
  try {
    await (isVideo ? followVideo : followImage)(conversationId, message, checks);
  } catch (error) {
    const chat = useChatMessageStore.getState();
    if (
      error instanceof MediaJobStillRunningError ||
      error instanceof ImageGenerationStoppedError ||
      !isCloudAccountEpochCurrent(account) ||
      (isVideo && chat.isVideoGenerationCancelRequested(conversationId, message.id))
    ) {
      return;
    }
    if (isVideo) {
      const said = error instanceof VideoGenerationFailedError ? error.publicMessage : null;
      chat.failVideoGeneration(
        conversationId,
        message.id,
        said ?? mediaGenerationFailureMessage('video'),
      );
    } else {
      chat.failImageGeneration(conversationId, message.id, mediaGenerationFailureMessage('image'));
    }
  } finally {
    release();
  }
}

/**
 * Asks how the pictures and videos ended that no turn waits for any more: those being made when the
 * app was left, and, with one check each, those that took longer than their turn waited.
 */
export function resumeGeneratedMedia({ checkOnce = false }: { checkOnce?: boolean } = {}): void {
  const { messages } = useChatCloudMessageStore.getState();
  for (const [conversationId, rows] of Object.entries(messages)) {
    for (const message of rows) {
      if (message.isGeneratingImage || (message.isGeneratingVideo && message.videoTaskId)) {
        void follow(conversationId, message, checkOnce ? 1 : undefined);
      }
    }
  }
}

/**
 * Before Retry pays for another picture or video: `found` when the first one is finished or still
 * being made, which its message then shows; `none` when a new one is the only way.
 */
export async function recoverGeneratedMedia(
  conversationId: string,
  message: ChatMessage,
): Promise<'found' | 'none' | 'unreachable'> {
  const failedVideo = message.videoGenStatus === 'failed' || message.videoGenStatus === 'timeout';
  const failedImage = message.imageGenStatus === 'failed' && !isImageGenerationStopped(message.id);
  if (!captureCloudAccountEpoch() || (!failedImage && !(failedVideo && message.videoTaskId))) {
    return 'none';
  }
  try {
    const alive = failedImage
      ? await readImageJob(message.id).then(
          (job) => isImageJobRunning(job) || job?.status === 'completed',
        )
      : await getVideoStatus(message.videoTaskId!).then(
          (job) => isVideoJobRunning(job) || job.status === 'completed',
        );
    if (!alive) return 'none';
  } catch (error) {
    return isUnansweredJobRead(error) ? 'unreachable' : 'none';
  }
  useChatMessageStore.getState().reopenMediaGeneration(conversationId, message.id);
  void follow(conversationId, { ...message, isGeneratingVideo: !failedImage });
  return 'found';
}
