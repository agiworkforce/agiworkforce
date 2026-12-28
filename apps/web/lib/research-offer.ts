export const RESEARCH_OFFER_HEADER = 'X-AGI-Research-Offer';
export const RESEARCH_OFFER_METADATA_KEY = 'researchOffer';

export function researchOfferEnabled(): boolean {
  return process.env['AGI_RESEARCH_OFFER'] !== '0';
}

/** Tells the page that this answer offers Deep Research; `processRequest` decided whether it does. */
export function addResearchOfferHeader(
  headers: Record<string, string>,
  processed: { researchOffer?: boolean },
): void {
  if (processed.researchOffer) headers[RESEARCH_OFFER_HEADER] = '1';
}

export function readResearchOfferHeader(value: string | null): boolean {
  return value === '1';
}
