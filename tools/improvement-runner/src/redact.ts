export type Redact = (text: string) => string;

const BEARER = /\b(bearer|basic|token)\s+[A-Za-z0-9._~+/=-]{16,}/gi;
const GITHUB_TOKEN = /\bgh[a-z]_[A-Za-z0-9]{20,}\b|\bgithub_pat_[A-Za-z0-9_]{20,}\b/g;
const PROVIDER_KEY = /\bsk-[A-Za-z0-9_-]{20,}\b/g;

/** Removes known secrets, and anything shaped like one, from text that leaves this machine. */
export function createRedactor(secrets: readonly string[]): Redact {
  const known = secrets.filter((secret) => secret.length >= 8);
  return (text) => {
    let cleared = text;
    for (const secret of known) cleared = cleared.replaceAll(secret, '[removed]');
    return cleared
      .replace(GITHUB_TOKEN, '[removed]')
      .replace(PROVIDER_KEY, '[removed]')
      .replace(BEARER, '$1 [removed]');
  };
}
