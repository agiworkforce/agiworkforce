import { PageLink } from '@shared/components/layout/EmbeddedPage';
import { notFound } from 'next/navigation';

import { buildMetadata } from '@/lib/seo/metadata';
import { SitePage } from '@/features/site/components/SitePage';
import { Arrow } from '@/features/site/components/Action';
import { Paper, PaperHead } from '@/features/site/reading/Paper';
import styles from '@/features/site/reading/help.module.css';
import { supportCollectionIndex } from '../../collections';
import {
  HELP_UNAVAILABLE_ON_PHONE_BODY,
  HELP_UNAVAILABLE_ON_PHONE_LINK,
  HELP_UNAVAILABLE_ON_PHONE_TITLE,
} from '../../HelpUnavailableOnPhone';
import { openedFromPhone, type HelpSearchParams } from '../../phone-request';

type CollectionProps = {
  params: Promise<{ id: string }>;
  searchParams?: Promise<HelpSearchParams>;
};

function findCollection(id: string, fromPhone: boolean) {
  const find = (view: 'web' | 'phone') =>
    supportCollectionIndex(view).collections.find((entry) => entry.id === id);
  const collection = find(fromPhone ? 'phone' : 'web');
  if (collection) return { collection, unavailableOnPhone: false };
  return { collection: null, unavailableOnPhone: fromPhone && find('web') !== undefined };
}

export const dynamicParams = false;

export function generateStaticParams() {
  return supportCollectionIndex().collections.map((collection) => ({ id: collection.id }));
}

export async function generateMetadata({ params, searchParams }: CollectionProps) {
  const { id } = await params;
  const { collection, unavailableOnPhone } = findCollection(
    id,
    await openedFromPhone(searchParams),
  );
  if (unavailableOnPhone) {
    return buildMetadata({
      title: `${HELP_UNAVAILABLE_ON_PHONE_TITLE} | Help`,
      description: HELP_UNAVAILABLE_ON_PHONE_BODY,
      path: `/help/collections/${id}`,
      robots: { index: false },
    });
  }
  if (!collection) notFound();
  return buildMetadata({
    title: `${collection.label} | Help`,
    description: `Every help article in the ${collection.label} collection.`,
    path: `/help/collections/${collection.id}`,
  });
}

export default async function HelpCollectionPage({ params, searchParams }: CollectionProps) {
  const { id } = await params;
  const fromPhone = await openedFromPhone(searchParams);
  const { collection, unavailableOnPhone } = findCollection(id, fromPhone);
  if (unavailableOnPhone) {
    return (
      <Paper>
        <PaperHead
          id="agi-help-collection-title"
          eyebrow="Help"
          title={HELP_UNAVAILABLE_ON_PHONE_TITLE}
          lede={HELP_UNAVAILABLE_ON_PHONE_BODY}
        >
          <p>
            <PageLink href="/help">{HELP_UNAVAILABLE_ON_PHONE_LINK}</PageLink>
          </p>
        </PaperHead>
      </Paper>
    );
  }
  if (!collection) notFound();
  const count = collection.articles.length;
  const all = supportCollectionIndex(fromPhone ? 'phone' : 'web').collections;

  return (
    <SitePage>
      <div className={`s-wrap ${styles['collection']}`}>
        <nav className={styles['others']} aria-label="All collections">
          <p>
            <PageLink href="/help#collections">All collections</PageLink>
          </p>
          <ul role="list">
            {all.map((entry) => (
              <li key={entry.id}>
                <PageLink
                  href={`/help/collections/${entry.id}`}
                  aria-current={entry.id === collection.id ? 'page' : undefined}
                >
                  {entry.label}
                </PageLink>
              </li>
            ))}
          </ul>
        </nav>
        <div className={styles['articles']}>
          <h1 className="s-hero" id="agi-help-collection-title">
            {collection.label}
          </h1>
          <p>{`${count} ${count === 1 ? 'article' : 'articles'}`}</p>
          <ul
            id="articles"
            className={styles['list']}
            role="list"
            aria-label={`${collection.label} articles`}
          >
            {collection.articles.map((article) => (
              <li key={article.docId}>
                <PageLink href={article.href}>
                  <span>{article.title}</span>
                  <Arrow />
                </PageLink>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </SitePage>
  );
}
