import { buildMetadata } from '@/lib/seo/metadata';
import { Header } from '@shared/components/layout/Header';
import { MarketingFooter } from '@/features/marketing/components/system';
import { DesktopWindow, WebWindow } from '@/features/marketing/components/DeviceMockups';
import { DownloadSurfaces } from './DownloadSurfaces';
import { ScrollToHashTarget } from './ScrollToHashTarget';
import { PRODUCT_NAMES } from '@agiworkforce/types';
import './download.css';

export const metadata = buildMetadata({
  title: 'Download the apps',
  description: `Use ${PRODUCT_NAMES.chat} in any current browser, install the command line, VS Code or Chrome extension, and see when the Mac and phone apps are ready.`,
  path: '/download',
});

export default function DownloadPage() {
  return (
    <div data-design="agi" data-public-reference="download" className="agi-dl">
      <Header />
      <main id="main-content" tabIndex={-1}>
        <DownloadSurfaces
          webPreview={<WebWindow view="new-chat" />}
          desktopPreview={<DesktopWindow view="new-chat" />}
        />
      </main>
      <MarketingFooter />
      <ScrollToHashTarget />
    </div>
  );
}
