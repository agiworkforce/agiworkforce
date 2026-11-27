import { CLOUD_WORK_MODE_AUTO } from '@agiworkforce/types';

import { ChatCompletionRequestSchema, type ChatCompletionRequest } from '../request-processor';

export function parseChatRequest(body: unknown): ChatCompletionRequest {
  const { work_mode: requested, ...request } = ChatCompletionRequestSchema.parse(body);
  return requested && requested !== CLOUD_WORK_MODE_AUTO
    ? { ...request, work_mode: requested }
    : request;
}
