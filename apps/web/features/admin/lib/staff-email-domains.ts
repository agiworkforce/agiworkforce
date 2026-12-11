/**
 * The company email domains whose verified addresses may hold a staff role. The
 * domain alone grants nothing: a role the CEO granted is still required. An unset
 * or empty variable means no staff at all.
 */

export const STAFF_EMAIL_DOMAINS_ENV_VAR = 'AGI_STAFF_EMAIL_DOMAINS';

/**
 * Lower-casing is not ASCII-only: the Kelvin sign (U+212A) becomes `k`, so
 * `\u212A.example` would read as `k.example` and pass a plain comparison. A domain
 * with any non-ASCII character is refused before it is lower-cased; an
 * internationalised domain is listed and presented in its ASCII (punycode) form.
 */
function isAscii(value: string): boolean {
  for (let index = 0; index < value.length; index += 1) {
    if (value.charCodeAt(index) > 0x7f) return false;
  }
  return true;
}

export function parseStaffEmailDomains(raw: string | undefined | null): string[] {
  if (!raw) return [];
  return [
    ...new Set(
      raw
        .split(',')
        .map((entry) => entry.trim())
        .filter(isAscii)
        .map((entry) => entry.toLowerCase().replace(/^@/, ''))
        .filter((entry) => entry.length > 0),
    ),
  ];
}

/**
 * An exact match on what follows the last `@`, lower-cased. A suffix match would
 * admit `evil-company.com` for `company.com`, and a subdomain is a different
 * domain unless it is listed.
 */
export function emailDomainIsAllowed(
  email: string | null | undefined,
  domains: readonly string[],
): boolean {
  if (!email || domains.length === 0) return false;
  const at = email.lastIndexOf('@');
  if (at <= 0 || at === email.length - 1) return false;
  const raw = email.slice(at + 1).trim();
  if (!isAscii(raw)) return false;
  return domains.includes(raw.toLowerCase());
}
