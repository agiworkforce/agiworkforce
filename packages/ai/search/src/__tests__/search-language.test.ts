import { describe, expect, it } from 'vitest';

import {
  detectTextLanguage,
  resolveSearchLanguage,
  sourceLanguageNamedInRequest,
  urlDeclaredLanguage,
} from '../search-language';

const ECB_QUESTION =
  'What interest-rate decision did the European Central Bank announce at its most recent monetary policy meeting? Give the date and cite your sources.';

describe('detectTextLanguage', () => {
  it.each([
    ['en', ECB_QUESTION],
    [
      'es',
      '¿Qué decidió el Banco Central Europeo sobre los tipos de interés en la última reunión?',
    ],
    ['de', 'Was hat die EZB bei der letzten Sitzung zu den Zinsen beschlossen und ist das neu?'],
    ['el', 'Ποια απόφαση για τα επιτόκια ανακοίνωσε η ΕΚΤ;'],
    ['ja', '欧州中央銀行の最新の金利決定は何ですか？'],
  ])('reads %s', (code, text) => {
    expect(detectTextLanguage(text)).toBe(code);
  });

  it('returns null when a request is too short to tell', () => {
    expect(detectTextLanguage('ECB rate')).toBeNull();
  });
});

describe('resolveSearchLanguage', () => {
  it('searches in the language the user writes in, whatever the model passed', () => {
    expect(resolveSearchLanguage({ userMessage: ECB_QUESTION, modelLanguage: 'el' })).toEqual({
      language: 'en',
      source: 'detected',
    });
    expect(resolveSearchLanguage({ userMessage: ECB_QUESTION })).toEqual({
      language: 'en',
      source: 'detected',
    });
  });

  it('lets the user name another language for the sources', () => {
    const asked = 'Find German-language press coverage of the latest ECB decision.';
    expect(sourceLanguageNamedInRequest(asked)).toBe('de');
    expect(resolveSearchLanguage({ userMessage: asked })).toEqual({
      language: 'de',
      source: 'user_named',
    });
    expect(
      resolveSearchLanguage({ userMessage: 'Search in French for reviews of the Renault 5.' }),
    ).toMatchObject({ language: 'fr' });
  });

  it('does not read a reply language as a source language', () => {
    expect(sourceLanguageNamedInRequest('Answer in French: what did the ECB decide?')).toBeNull();
  });

  it('falls back to the model only when the request cannot be read', () => {
    expect(resolveSearchLanguage({ userMessage: 'ECB rate', modelLanguage: 'EN' })).toEqual({
      language: 'en',
      source: 'model',
    });
    expect(resolveSearchLanguage({ userMessage: 'ECB rate' })).toEqual({
      language: null,
      source: 'none',
    });
  });
});

describe('urlDeclaredLanguage', () => {
  it.each([
    ['https://www.ecb.europa.eu/press/calendars/mgcgc/html/index.el.html', 'el'],
    ['https://www.ecb.europa.eu/press/accounts/2026/html/ecb.mg261126~ccf28c8071.de.html', 'de'],
    ['https://www.ecb.europa.eu/press/shared/pdf/ecb.ds261029~3abd26884e.cs.pdf', 'cs'],
    // Seen on a live English ECB search on 2026-11-30.
    ['https://www.ecb.europa.eu/home/html/index.se.html', 'se'],
    ['https://example.com/de-de/pricing', 'de'],
    ['https://example.com/page?lang=fr', 'fr'],
  ])('reads %s as %s', (url, code) => {
    expect(urlDeclaredLanguage(url)).toBe(code);
  });

  it.each([
    'https://www.ecb.europa.eu/press/pr/date/2026/html/ecb.mp261029~9a493adf17.en.html',
    'https://www.gov.uk/uk/guidance',
    'https://example.com/id/12345',
    'https://example.com/index.html',
  ])('does not invent a foreign language for %s', (url) => {
    expect(['en', null]).toContain(urlDeclaredLanguage(url));
  });
});
