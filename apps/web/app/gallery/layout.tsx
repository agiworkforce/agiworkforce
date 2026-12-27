import AccountPageProviders from '../AccountPageProviders';
import { buildMetadata } from '@/lib/seo/metadata';

export const metadata = buildMetadata({
  title: 'Gallery',
  description:
    'See what AGI can do. Example projects showing AI automation, code generation, research, and desktop control.',
  path: '/gallery',
  ogDescription:
    'Example projects showing AGI in action - code generation, research, automation, and more.',
  imageAlt: 'AGI Gallery',
});

export default function GalleryLayout({ children }: { children: React.ReactNode }) {
  return <AccountPageProviders>{children}</AccountPageProviders>;
}
