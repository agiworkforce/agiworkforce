import { buildMetadata } from '@/lib/seo/metadata';
import { Header } from '@shared/components/layout/Header';
import { MarketingFooter } from '@/features/marketing/components/MarketingFooter';
import { GalleryClient } from './GalleryClient';

export const metadata = buildMetadata({
  title: 'AI artifact examples to build from',
  description:
    'Example documents, pages, charts and code made as artifacts. Open one to see the result and its source, then ask for one like it.',
  path: '/gallery',
});

export default function GalleryPage() {
  return (
    <div data-design="agi" className="agi-ds-page">
      <Header />
      <main id="main-content">
        <GalleryClient />
      </main>
      <MarketingFooter />
    </div>
  );
}
