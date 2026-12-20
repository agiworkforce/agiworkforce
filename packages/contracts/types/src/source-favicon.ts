export const SOURCE_FAVICON_PATH = '/api/favicon';
export const SOURCE_FAVICON_DOMAIN_PARAM = 'domain';

const SOURCE_FAVICON_HOSTNAME =
  /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;

export function sourceFaviconPathFor(domain: string): string {
  return `${SOURCE_FAVICON_PATH}?${SOURCE_FAVICON_DOMAIN_PARAM}=${encodeURIComponent(domain)}`;
}

export function parseSourceFaviconDomain(searchParams: URLSearchParams): string | null {
  const domain = searchParams.get(SOURCE_FAVICON_DOMAIN_PARAM)?.trim().toLowerCase();
  return domain && SOURCE_FAVICON_HOSTNAME.test(domain) ? domain : null;
}

export function isSourceFaviconDomain(domain: string): boolean {
  return SOURCE_FAVICON_HOSTNAME.test(domain.trim().toLowerCase());
}
