import { buildMetadata } from '@/lib/seo/metadata';
import { SitePage } from '@/features/site/components/SitePage';
import { GalleryClient } from './GalleryClient';

export const metadata = buildMetadata({
  title: 'AI artifact examples to build from',
  description:
    'Example documents, pages, charts and code made as artifacts. Open one to see the result and its source, then ask for one like it.',
  path: '/gallery',
});

export default function GalleryPage() {
  return (
    <SitePage>
      <GalleryClient />
    </SitePage>
  );
}
