import type { Metadata } from 'next';
import { SitePage } from '@/features/site/components/SitePage';
import { LostWindow } from '@/features/site/company/LostWindow';
import { DesktopRouteMessage } from '@/features/desktop-host/components/DesktopRouteMessage';
import { DesktopRouteSurface } from '@/features/desktop-host/components/DesktopRouteSurface';
import { documentTitle } from '@/lib/seo/metadata';

export const metadata: Metadata = {
  title: { absolute: documentTitle('Page not found') },
  robots: { index: false, follow: false },
};

const DESKTOP_TITLE = "This page doesn't exist.";
const DESKTOP_DESCRIPTION = 'The address does not match anything in the app.';

export default function NotFound() {
  return (
    <DesktopRouteSurface
      desktop={<DesktopRouteMessage title={DESKTOP_TITLE} description={DESKTOP_DESCRIPTION} />}
    >
      <div data-route-state="not-found" data-surface="web">
        <SitePage contact={false}>
          <LostWindow title="That page is not here.">
            The address does not match a page on this site. It may have moved, or the link may have
            been mistyped. Look for it below, or start a chat with what you type.
          </LostWindow>
        </SitePage>
      </div>
    </DesktopRouteSurface>
  );
}
