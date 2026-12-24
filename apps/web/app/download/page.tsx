import { buildMetadata } from '@/lib/seo/metadata';
import { SitePage } from '@/features/site/components/SitePage';
import {
  ChromeAppPreview,
  DesktopAppPreview,
  EditorAppPreview,
  PhoneAppPreview,
  TerminalAppPreview,
  WebAppPreview,
} from '@/features/marketing/components/app-preview/AppPreviews';
import { DownloadSurfaces } from './DownloadSurfaces';
import { ScrollToHashTarget } from './ScrollToHashTarget';
import { PRODUCT_NAMES } from '@agiworkforce/types';

export const metadata = buildMetadata({
  title: 'Download the apps',
  description: `Use ${PRODUCT_NAMES.chat} in any current browser, install the command line, VS Code or Chrome extension, and see when the Mac and phone apps are ready.`,
  path: '/download',
});

export default function DownloadPage() {
  return (
    <SitePage>
      <DownloadSurfaces
        windows={{
          web: <WebAppPreview view="new-chat" />,
          desktop: <DesktopAppPreview view="new-chat" />,
          cli: <TerminalAppPreview />,
          mobile: <PhoneAppPreview />,
          vscode: <EditorAppPreview />,
          chrome: <ChromeAppPreview />,
        }}
      />
      <ScrollToHashTarget />
    </SitePage>
  );
}
