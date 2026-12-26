import { ENGINE_CREDENTIALS, RUNNER_SECRETS } from './environment.ts';
import type { Environment } from './environment.ts';

/**
 * The shapes scripts/check-secrets.mjs looks for, which holds the reason for each. A test
 * compares the two lists. That guard also weighs whether a match is a documented example; here
 * every match counts, because a change by an agent can wait for a person.
 */
export const SECRET_SHAPES: readonly RegExp[] = [
  /-----BEGIN (?:RSA |EC |DSA |OPENSSH |PGP )?PRIVATE KEY-----/g,
  /sk-ant-([A-Za-z0-9_-]{20,})/g,
  /sk-proj-([A-Za-z0-9_-]{20,})/g,
  /gsk_([A-Za-z0-9]{48,})/g,
  /xai-([A-Za-z0-9]{20,})/g,
  /(?:sk|rk)_live_([A-Za-z0-9_]{16,})/g,
  /xox[baprs]-([A-Za-z0-9-]{12,})/g,
  /github_pat_([A-Za-z0-9_]{22,})/g,
  /gh[pousr]_([A-Za-z0-9]{30,})/g,
  /AIza([A-Za-z0-9_-]{35,})/g,
  /A(?:KIA|SIA)([A-Za-z0-9]{16,})/g,
  /sbp_([A-Za-z0-9]{40,})/g,
  /sk-or-v1-([A-Za-z0-9]{32,})/g,
  /pplx-([A-Za-z0-9]{32,})/g,
  /\bsk-([A-Za-z0-9]{32,})/g,
  /\bak-([A-Za-z0-9]{16,})/g,
  /\b(?:postgres|postgresql|rediss?|mongodb)(?:\+\w+)?:\/\/[^\s:@/]+:[^\s@/]{6,}@[^\s"'`?#/\\,;)\]}<>]*/gi,
  /"private_key"\s*:\s*"-----BEGIN/g,
  // What `claude setup-token` and a sign-in give out, however short a part of it is left.
  /sk-ant-o[ar]t\d{2}-[A-Za-z0-9_-]{8,}/g,
];

/** Shorter than any credential here, and long enough not to turn up in a text by chance. */
const SHORTEST = 12;

/** The exact values this process and the model program hold, which no output may ever carry. */
export function heldCredentials(source: Environment): string[] {
  const values = [...RUNNER_SECRETS, ...ENGINE_CREDENTIALS].map((name) => source[name]?.trim());
  return [...new Set(values)].filter(
    (value): value is string => value !== undefined && value.length >= SHORTEST,
  );
}

/** Only letters and digits: a value cut into pieces by quotes, signs or line ends is whole again. */
function squash(text: string): string {
  return text.replace(/[^A-Za-z0-9]+/g, '');
}

function reversed(text: string): string {
  return [...text].reverse().join('');
}

/** What a value becomes in base64, for each place it can start at inside a longer text. */
function base64Of(value: string): string[] {
  return [0, 1, 2].map((shift) => {
    const encoded = Buffer.from('\0'.repeat(shift) + value)
      .toString('base64')
      .replace(/=+$/, '');
    // The first and the last characters also depend on what is around the value.
    return encoded.slice(shift === 0 ? 0 : shift + 1, -2);
  });
}

function percentEncoded(value: string): string {
  return [...Buffer.from(value)].map((byte) => `%${byte.toString(16).padStart(2, '0')}`).join('');
}

interface Needle {
  readonly text: string;
  readonly anyCase: boolean;
}

function formsOf(value: string): Needle[] {
  const plain = [value, encodeURIComponent(value), ...base64Of(value)];
  const hex = [Buffer.from(value).toString('hex'), percentEncoded(value)];
  return [
    ...plain.map((text) => ({ text, anyCase: false })),
    ...hex.map((text) => ({ text, anyCase: true })),
  ].flatMap(({ text, anyCase }) =>
    [squash(text), reversed(squash(text))].map((form) => ({
      text: anyCase ? form.toLowerCase() : form,
      anyCase,
    })),
  );
}

export type FindsCredential = (text: string) => boolean;

/**
 * Says whether a text holds one of these values, plain, split, reversed or in a common
 * encoding, or anything with the shape of a key. A model holds its provider's credential and
 * what it can read of its own process is not known, so what it wrote is searched instead.
 */
export function createCredentialSearch(held: readonly string[]): FindsCredential {
  const needles = held.flatMap(formsOf).filter(({ text }) => text.length >= SHORTEST);
  return (text) => {
    if (SECRET_SHAPES.some((shape) => text.search(shape) !== -1)) return true;
    const exact = squash(text);
    const folded = exact.toLowerCase();
    return needles.some((needle) => (needle.anyCase ? folded : exact).includes(needle.text));
  };
}
