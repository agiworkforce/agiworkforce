import { describe, expect, it } from 'vitest';
import {
  RESEARCH_OFFER_HEADER,
  addResearchOfferHeader,
  readResearchOfferHeader,
} from './research-offer';

describe('research offer header', () => {
  it('names the offer of a turn that makes one, and nothing otherwise', () => {
    const offered: Record<string, string> = {};
    addResearchOfferHeader(offered, { researchOffer: true });
    expect(readResearchOfferHeader(offered[RESEARCH_OFFER_HEADER] ?? null)).toBe(true);

    const plain: Record<string, string> = {};
    addResearchOfferHeader(plain, {});
    expect(readResearchOfferHeader(plain[RESEARCH_OFFER_HEADER] ?? null)).toBe(false);
  });
});
