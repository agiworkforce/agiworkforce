import Link from 'next/link';
import { redirect } from 'next/navigation';

import { DocsShell } from '@/features/docs/components/DocsShell';
import { UpdatedLabel } from '@/features/docs/components/UpdatedLabel';
import {
  DOCS_BASE_PATH,
  DOCS_LLMS_FULL_PATH,
  DOCS_LLMS_PATH,
  docsAbsoluteUrl,
  docsMarkdownPath,
} from '@/features/docs/site/docs-paths';
import {
  docsSections,
  docsShellNavigation,
  newestDocsUpdate,
} from '@/features/docs/site/docs-site';
import { buildMetadata } from '@/lib/seo/metadata';
import { SURFACE_STATUS, surfaceAvailabilitySummary } from '@/lib/surface-status';
import { readTopicParam, resolveDocTopic } from '@/lib/support/doc-topics';

export const metadata = buildMetadata({
  title: 'Documentation',
  description:
    'How the AGI apps, models, data routes and API work: get started on each app, then build with the OpenAI-compatible API.',
  path: DOCS_BASE_PATH,
  feeds: { 'text/markdown': docsAbsoluteUrl(docsMarkdownPath(DOCS_BASE_PATH)) },
});

const CARD_NOTES: Readonly<Record<string, string>> = {
  '/docs/get-started/chrome': `Answers come back from Cloud; pairing Desktop is an optional local road for approved handoffs, and Desktop is ${SURFACE_STATUS.desktop.toLowerCase()}.`,
};

export default async function DocsPage({
  searchParams,
}: {
  searchParams: Promise<{ topic?: string | string[] }>;
}) {
  const topic = readTopicParam((await searchParams).topic);
  const topicPath = topic ? resolveDocTopic(topic) : null;
  if (topicPath) redirect(topicPath);
  const sections = docsSections();
  const newest = newestDocsUpdate();

  return (
    <DocsShell navigation={docsShellNavigation()}>
      <h1 className="dx-title" id="agi-docs-title">
        Documentation
      </h1>
      <p className="dx-desc">
        How the apps, models and API work. Start with the app you use, then go deeper.{' '}
        {surfaceAvailabilitySummary()}
      </p>
      <ul className="dx-meta">
        {newest ? (
          <li>
            <UpdatedLabel date={newest} initialNow={Date.now()} />
          </li>
        ) : null}
        <li>
          <Link href="/help">Account or billing problem? Go to the help centre</Link>
        </li>
      </ul>

      {topic ? (
        <section className="dx-section" aria-labelledby="agi-docs-topic-title">
          <h2 className="dx-h2" id="agi-docs-topic-title">
            {`No page covers “${topic.replace(/-/g, ' ')}” yet.`}
          </h2>
          <p className="dx-section-note">
            Every page is listed below.{' '}
            <Link href={`/help?q=${encodeURIComponent(topic.replace(/-/g, ' '))}`}>
              Search the help centre for it
            </Link>{' '}
            to find the closest answer.
          </p>
        </section>
      ) : null}

      {sections.map((section) => (
        <section
          key={section.id}
          className="dx-section"
          aria-labelledby={`agi-docs-${section.id}-title`}
        >
          <h2 className="dx-h2" id={`agi-docs-${section.id}-title`}>
            {section.label}
          </h2>
          <div className="dx-cards" data-cols={2}>
            {section.pages.slice(0, section.id === 'api' ? 2 : undefined).map((page) => (
              <Link key={page.path} href={page.path} className="dx-card">
                <span className="dx-card-title">{page.title}</span>{' '}
                <span className="dx-card-body">
                  {CARD_NOTES[page.path]
                    ? `${page.description} ${CARD_NOTES[page.path]}`
                    : page.description}
                </span>
              </Link>
            ))}
          </div>
        </section>
      ))}

      <section className="dx-section" aria-labelledby="agi-docs-agents-title">
        <h2 className="dx-h2" id="agi-docs-agents-title">
          For coding agents
        </h2>
        <p className="dx-section-note">
          Every page is also served as Markdown: add <code>.md</code> to its address.{' '}
          <a href={DOCS_LLMS_PATH}>llms.txt</a> lists every page, and{' '}
          <a href={DOCS_LLMS_FULL_PATH}>llms-full.txt</a> holds them all in one file.
        </p>
      </section>
    </DocsShell>
  );
}
