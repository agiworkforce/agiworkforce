import { readFileSync } from 'fs';
import { resolve } from 'path';
import { describe, it, expect } from 'vitest';

function readNormalized(relativePath: string): string {
  return readFileSync(resolve(__dirname, relativePath), 'utf-8').replace(/\s+/g, ' ');
}

const privacySource = readNormalized('../app/privacy/page.tsx');

const termsSource = readNormalized('../app/terms/page.tsx');

describe('Privacy Policy required disclosures (FIX-008)', () => {
  it('discloses Sentry error reporting', () => {
    expect(privacySource).toContain('Sentry');
  });

  it('discloses Google Analytics', () => {
    expect(privacySource).toContain('Google Analytics');
  });

  it('distinguishes browser consent from server operational error reporting', () => {
    expect(privacySource).toMatch(/Browser error and performance reports.*consent/i);
    expect(privacySource).toMatch(/Server and edge operational error reporting/i);
    expect(privacySource).toMatch(/free-text diagnostic messages may remain/i);
    expect(privacySource).not.toContain('Both are opt-in');
    expect(privacySource).not.toContain('No prompt content is sent');
  });

  it('states data hosting region (United States)', () => {
    expect(privacySource).toContain('United States');
  });

  it('states EU residency status', () => {
    expect(privacySource.toLowerCase()).toMatch(/eu.*residen|eea|european/i);
  });

  it('provides GDPR data-subject rights section', () => {
    expect(privacySource).toMatch(/GDPR/);
  });

  it('provides CCPA rights section', () => {
    expect(privacySource).toMatch(/CCPA/);
  });

  it('provides data export instructions', () => {
    expect(privacySource).toMatch(/[Ee]xport/);
  });

  it('provides account deletion instructions', () => {
    expect(privacySource).toMatch(/[Dd]elete.*[Aa]ccount|[Aa]ccount.*[Dd]elete/);
  });

  it('names Stripe as billing processor', () => {
    expect(privacySource).toContain('Stripe');
  });

  it('names no AI provider that is absent from the model catalog', () => {
    const retired = ['Groq', 'Mistral'];
    for (const name of retired) {
      expect(
        privacySource.includes(name),
        `${name} was removed from the model catalog and must not be disclosed as a processor`,
      ).toBe(false);
    }
  });

  it('names the managed-cloud providers that are actually reachable', () => {
    for (const name of ['Anthropic', 'OpenAI', 'Google', 'DeepSeek', 'Perplexity', 'OpenRouter']) {
      expect(
        privacySource,
        `${name} is in the managed prompt path and must be disclosed`,
      ).toContain(name);
    }
  });

  it('does not claim "no logging" of conversations', () => {
    expect(privacySource).not.toContain('We do not store, log, or use your conversations to train');
  });

  it('does not claim "zero server-side storage"', () => {
    expect(privacySource).not.toContain('zero server-side storage');
  });
});

describe('Personal data about people who hold no account (DPDP-49)', () => {
  it('says such data arrives through uploads and connectors', () => {
    expect(privacySource).toMatch(/people who never signed up/i);
    expect(privacySource).toMatch(/connector fetches when an account holder points the agent/i);
  });

  it('states our role and the lawful basis for holding it', () => {
    expect(privacySource).toMatch(/we hold it as the account holder&rsquo;s processor/i);
    expect(privacySource).toMatch(
      /rests on our contract with them rather than on any consent from you/i,
    );
  });

  it('routes a non-account-holder to the sign-in-free rights request form', () => {
    expect(privacySource).toMatch(
      /grievance request at (?:\{' '\} )?<PageLink href="\/privacy\/requests"[\s\S]{0,200}without signing in/i,
    );
  });

  it('admits the limits on acting for someone whose data sits in a customer account', () => {
    expect(privacySource).toMatch(/needs enough detail to find it/i);
    expect(privacySource).toMatch(/route your request to them rather than act on it ourselves/i);
  });
});

describe('Terms of Service required clauses (FIX-035)', () => {
  it('includes warranty disclaimer', () => {
    expect(termsSource).toMatch(/AS IS|AS-IS/);
    expect(termsSource).toMatch(/[Ww]arranty/);
  });

  it('includes limitation of liability', () => {
    expect(termsSource).toMatch(/[Ll]imitation of [Ll]iability/);
  });

  it('includes governing law clause', () => {
    expect(termsSource).toMatch(/[Gg]overning [Ll]aw/);
  });

  it('includes arbitration clause', () => {
    expect(termsSource).toMatch(/[Aa]rbitration/);
  });

  it('includes auto-renewal disclosure (Stripe)', () => {
    expect(termsSource).toMatch(/[Aa]uto.?renew/);
    expect(termsSource).toContain('Stripe');
  });

  it('includes DPA / Data Processing Agreement reference', () => {
    expect(termsSource).toMatch(/DPA|Data Processing Agreement/);
  });

  it('includes termination clause', () => {
    expect(termsSource).toMatch(/[Tt]ermination/);
  });

  it('includes indemnification clause', () => {
    expect(termsSource).toMatch(/[Ii]ndemnif/);
  });
});
