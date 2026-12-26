import { normalizeText } from '../retrieval/tokenize';

/** A customer message lowercased and cleared of punctuation, as the turn's patterns read it. */
export function prepareTurnText(text: string): string {
  return normalizeText(text)
    .replace(/[’']/g, "'")
    .replace(/[^a-z0-9+'$.\s]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}
