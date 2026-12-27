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

  it.each([
    ['en', 'How do I renew my passport?'],
    ['fr', 'Quel est le prix du gaz dans les grandes villes ?'],
    ['it', 'Qual è il prezzo della benzina oggi?'],
    ['pt', 'Qual é o preço da gasolina em São Paulo?'],
    ['nl', 'Wat zijn de regels voor het parkeren van een camper?'],
    ['es', '¿Cuál es el mejor restaurante de La Habana para una cena?'],
    ['de', 'Wie ist das Wetter in den Alpen und was kostet der Skipass?'],
  ])('reads a short %s question', (code, text) => {
    expect(detectTextLanguage(text)).toBe(code);
  });

  it.each([
    'Los Angeles rent prices 2026',
    'Los Angeles vs Las Vegas hotel prices',
    'La Liga results tonight',
    'Le Creuset dutch oven review',
    'El Salvador travel advisory',
    'Rio de Janeiro carnival dates',
  ])('does not take a name for the language of %s', (text) => {
    expect(detectTextLanguage(text)).toBeNull();
  });

  it.each([
    ['Swedish', 'Vad är den senaste nyheten om räntan i Sverige?'],
    ['Swedish', 'Vilka är de bästa hotellen i den gamla delen av Stockholm, och är det dyrt?'],
    ['Danish', 'Hvad er den bedste by at bo i for studerende?'],
    ['Norwegian', 'Hva er den nye renten, og når gjelder den for lånet mitt?'],
    ['Polish', 'Jakie są ceny gazu w Polsce i co o tym mówi rząd?'],
    ['Czech', 'Jaké jsou ceny plynu a co se o tom píše?'],
    ['Romanian', 'Care este prețul la benzină și unde e mai ieftin?'],
    ['Polish', 'Ile kosztuje przejazd do centrum i na lotnisko o północy'],
    ['Polish', 'Do kiedy można złożyć wniosek na 800 plus i o jakie dokumenty mnie poproszą'],
    ['Czech', 'Kolik stojí vlak do Brna na víkend a o kolik je dražší autobus'],
    ['Slovak', 'Koľko stojí vlak do Košíc na víkend a o koľkej ide'],
    ['Slovak', 'Ako sa dostať do Bratislavy na letisko a o koľkej ide vlak'],
    ['Croatian', 'Koliko košta autobus do Splita i da li vozi na praznik'],
  ])('reads no other language into a %s question', (_language, text) => {
    expect(detectTextLanguage(text)).toBeNull();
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

  it.each([
    'Latest news about Los Angeles wildfires',
    'Compare Los Angeles and Las Vegas hotel prices',
    'Find me a cheap flight from Boston',
    'How do I renew my passport?',
    'What do cats eat?',
  ])('searches in English for %s', (userMessage) => {
    expect(resolveSearchLanguage({ userMessage, modelLanguage: 'en' }).language).toBe('en');
  });

  it('keeps the model’s language for a question in a language it cannot read', () => {
    expect(
      resolveSearchLanguage({
        userMessage: 'Vad är den senaste nyheten om räntan i Sverige?',
        modelLanguage: 'sv',
      }),
    ).toEqual({ language: 'sv', source: 'model' });
  });

  it.each([
    ['pl', 'Ile kosztuje przejazd do centrum i na lotnisko o północy'],
    ['cs', 'Kolik stojí vlak do Brna na víkend a o kolik je dražší autobus'],
    ['sk', 'Koľko stojí vlak do Košíc na víkend a o koľkej ide'],
    ['hr', 'Koliko košta autobus do Splita i da li vozi na praznik'],
  ])('keeps the model’s %s for a question a listed language shares words with', (code, text) => {
    expect(resolveSearchLanguage({ userMessage: text, modelLanguage: code })).toEqual({
      language: code,
      source: 'model',
    });
  });

  it.each([
    ['gl', 'pt', 'Cal é o mellor restaurante da cidade para comer'],
    ['af', 'nl', 'Wat is die beste plek om te bly in Kaapstad en hoe duur is dit'],
  ])(
    'sets no language when the model says %s and the words look like %s',
    (modelLanguage, lookalike, userMessage) => {
      expect(detectTextLanguage(userMessage)).toBe(lookalike);
      expect(resolveSearchLanguage({ userMessage, modelLanguage })).toEqual({
        language: null,
        source: 'none',
      });
    },
  );

  it.each([
    ['af', 'Is my paspoort geldig in Namibië of nie?'],
    ['af', 'Kan ek my geld in of by die bank kry?'],
  ])('does not search a %s question in English for the short words they share', (code, text) => {
    expect(resolveSearchLanguage({ userMessage: text, modelLanguage: code })).toEqual({
      language: null,
      source: 'none',
    });
  });

  it('keeps English for an English question the model tagged with a local language', () => {
    expect(
      resolveSearchLanguage({
        userMessage: 'What is the price of a train to Brno and how long does it take?',
        modelLanguage: 'cs',
      }),
    ).toEqual({ language: 'en', source: 'detected' });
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
