import { readWorkWithheldSignal } from '@agiworkforce/cloud-contracts';
import { singleAnswerPlanNotice } from '@agiworkforce/types';
import type { ChatMessage } from '@/types/chat';

export function workWithheldNotice(metadata: ChatMessage['metadata']): string | null {
  return readWorkWithheldSignal(metadata?.['workWithheld']) ? singleAnswerPlanNotice() : null;
}
