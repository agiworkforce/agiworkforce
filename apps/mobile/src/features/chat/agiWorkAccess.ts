import { readWorkWithheldSignal } from '@agiworkforce/cloud-contracts';
import { PRODUCT_NAMES, billingPlanCapabilityPlanLabels } from '@agiworkforce/types';
import type { ChatMessage } from '@/types/chat';

export function agiWorkPlanNotice(): string {
  return `${PRODUCT_NAMES.work} is included in ${billingPlanCapabilityPlanLabels('agi_work')}.`;
}

export function workWithheldNotice(metadata: ChatMessage['metadata']): string | null {
  if (!readWorkWithheldSignal(metadata?.['workWithheld'])) return null;
  return `This reply ran as chat. ${agiWorkPlanNotice()}`;
}
