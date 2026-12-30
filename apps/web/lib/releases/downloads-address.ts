import downloads from './downloads.json';

export const RELEASE_DOWNLOADS_BASE_URL: string = downloads.baseUrl;

/** Whether a link is a release file under the one address that people download from. */
export function isAtDownloadsAddress(rawUrl: string): boolean {
  try {
    const url = new URL(rawUrl);
    return url.protocol === 'https:' && url.href.startsWith(`${RELEASE_DOWNLOADS_BASE_URL}/v-`);
  } catch {
    return false;
  }
}
