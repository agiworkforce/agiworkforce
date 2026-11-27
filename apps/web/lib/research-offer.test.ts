import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  RESEARCH_OFFER_HEADER,
  addResearchOfferHeader,
  readResearchOfferHeader,
} from './research-offer';

describe('research offer', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('offers Deep Research when the router reads the turn as research', () => {
    const headers: Record<string, string> = {};
    addResearchOfferHeader(headers, { resolvedTaskType: 'research', chatRequest: {} });
    expect(readResearchOfferHeader(headers[RESEARCH_OFFER_HEADER] ?? null)).toBe(true);
  });

  it('does not offer it on a research turn or on any other kind of turn', () => {
    const headers: Record<string, string> = {};
    addResearchOfferHeader(headers, {
      resolvedTaskType: 'research',
      chatRequest: { research: true },
    });
    addResearchOfferHeader(headers, { resolvedTaskType: 'general', chatRequest: {} });
    expect(headers[RESEARCH_OFFER_HEADER]).toBeUndefined();
  });

  it('can be switched off', () => {
    vi.stubEnv('AGI_RESEARCH_OFFER', '0');
    const headers: Record<string, string> = {};
    addResearchOfferHeader(headers, { resolvedTaskType: 'research', chatRequest: {} });
    expect(headers[RESEARCH_OFFER_HEADER]).toBeUndefined();
  });
});
