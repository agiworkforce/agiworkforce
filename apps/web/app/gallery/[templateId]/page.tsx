import { notFound } from 'next/navigation';

import { Action } from '@/features/site/components/Action';
import { SitePage } from '@/features/site/components/SitePage';
import styles from '@/features/site/library/gallery.module.css';
import { buildMetadata } from '@/lib/seo/metadata';
import { INSPIRATION, findInspiration, inspirationPath } from '../inspiration';
import { TemplatePreview } from './TemplatePreview';

type PageProps = { params: Promise<{ templateId: string }> };

export const dynamicParams = false;

export function generateStaticParams() {
  return INSPIRATION.map((template) => ({ templateId: template.id }));
}

export async function generateMetadata({ params }: PageProps) {
  const template = findInspiration((await params).templateId);
  if (!template) notFound();
  return buildMetadata({
    title: `${template.title}: gallery example`,
    description: template.description,
    path: inspirationPath(template.id),
    robots: { index: false, follow: true },
  });
}

export default async function GalleryTemplatePage({ params }: PageProps) {
  const template = findInspiration((await params).templateId);
  if (!template) notFound();

  const buildHref = `/chat?starterPrompt=${encodeURIComponent(
    `Build something like the "${template.title}" example from the gallery: ${template.description}`,
  )}`;

  return (
    <SitePage>
      <section
        id="template"
        className={`s-wrap ${styles['example']}`}
        aria-labelledby="agi-template-title"
      >
        <div className={styles['exampleHead']}>
          <div>
            <h1 className="s-hero" id="agi-template-title">
              {template.title}
            </h1>
            <p className="s-lead">{template.description}</p>
          </div>
          <div className="s-actions">
            <Action href={buildHref} arrow>
              Build one like it
            </Action>
            <Action href="/gallery" kind="line">
              Back to the gallery
            </Action>
          </div>
        </div>
        <div className={styles['frame']}>
          <TemplatePreview template={template} />
        </div>
      </section>
    </SitePage>
  );
}
