import { buildMetadata } from '@/lib/seo/metadata';

export const metadata = buildMetadata({
  title: 'Use cases: startups, consultants, sales, and IT providers',
  description:
    'How AGI is used across startups, consulting firms, IT service providers, and sales teams: one page per job, each opening on the surface that job runs on.',
  path: '/use-cases',
  imageAlt: 'AGI use cases',
});

export default function UseCasesLayout({ children }: { children: React.ReactNode }) {
  return children;
}
