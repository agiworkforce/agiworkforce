import { buildMetadata } from '@/lib/seo/metadata';
import { SitePage } from '@/features/site/components/SitePage';
import { Application } from '@/features/site/apps/lists/ListSections';
import { BetaApplicationForm } from './BetaApplicationForm';

export const metadata = buildMetadata({
  title: 'Apply to test',
  description:
    'Apply to test AGI before a surface ships. Tell us which surfaces you would exercise and what you would use them for.',
  path: '/beta',
});

export default function BetaPage() {
  return (
    <SitePage>
      <Application
        id="agi-beta-title"
        title="Apply to test."
        lead="Managed cloud is already open to everyone. The beta programme is for people who want builds before they ship and are willing to tell us when they break. We read every application and pick for a spread of surfaces, not a queue position."
      >
        <BetaApplicationForm />
      </Application>
    </SitePage>
  );
}
