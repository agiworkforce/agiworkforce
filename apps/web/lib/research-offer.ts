import type { RoutingTaskType } from '@agiworkforce/types';

export const RESEARCH_OFFER_HEADER = 'X-AGI-Research-Offer';

export function researchOfferEnabled(): boolean {
  return process.env['AGI_RESEARCH_OFFER'] !== '0';
}

export function addResearchOfferHeader(
  headers: Record<string, string>,
  processed: { resolvedTaskType?: RoutingTaskType; chatRequest: { research?: boolean } },
): void {
  if (!researchOfferEnabled()) return;
  if (processed.resolvedTaskType !== 'research' || processed.chatRequest.research === true) return;
  headers[RESEARCH_OFFER_HEADER] = '1';
}

export function readResearchOfferHeader(value: string | null): boolean {
  return value === '1';
}
