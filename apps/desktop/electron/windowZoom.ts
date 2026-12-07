import { HOST_ZOOM_CHANNELS } from '@agiworkforce/local-runtime-contract';
import { showsTrustedPage } from './permissionPolicy';

/** The part of a window's page that holds its zoom. */
export interface ZoomablePage {
  isDestroyed(): boolean;
  getURL(): string;
  setZoomLevel(level: number): void;
  getZoomFactor(): number;
  send(channel: string, ...args: unknown[]): void;
}

/**
 * Sets a window's zoom and tells its page the factor that resulted.
 *
 * The page lays its title strip out around this factor and cannot measure it
 * reliably: the ratio of two window sizes read at different moments is stale
 * after a resize. So every zoom change is told to the page, not left for it to
 * infer. Only the app's own page is told; a sign-in provider's page is not.
 */
export function applyZoomLevelToPage(page: ZoomablePage, level: number): void {
  page.setZoomLevel(level);
  if (showsTrustedPage(page)) page.send(HOST_ZOOM_CHANNELS.changed, page.getZoomFactor());
}
