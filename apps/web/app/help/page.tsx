import { COMPANY_SITE_NAME } from '@agiworkforce/types';
import { PageLink } from '@shared/components/layout/EmbeddedPage';
import { redirect } from 'next/navigation';

import { buildMetadata } from '@/lib/seo/metadata';
import { HelpSearch } from '@/features/support/components/HelpSearch';
import { MessageSupportButton } from '@/features/support/components/MessageSupportButton';
import { MessageSupportLink } from '@/features/support/components/MessageSupportLink';
import { CONTACT_EMAIL, contactMailto } from '@/lib/legal-constants';
import { embeddedPageHref } from '@/lib/embedded-page';
import { readTopicParam, resolveDocTopic } from '@/lib/support/doc-topics';
import { supportCollectionIndex } from './collections';
import { hasPhoneMarker, type HelpSearchParams } from './phone-request';
import { SitePage } from '@/features/site/components/SitePage';
import { DocAction, DocActions } from '@/features/site/reading/Paper';
import styles from '@/features/site/reading/help.module.css';

export const metadata = buildMetadata({
  title: `${COMPANY_SITE_NAME} help center`,
  description:
    'Step-by-step answers about accounts, plans, chats, files, models, connected apps, the command line and privacy, grouped by topic.',
  path: '/help',
});

export default async function HelpPage({
  searchParams,
}: {
  searchParams: Promise<HelpSearchParams>;
}) {
  const params = await searchParams;
  const { q, topic: topicParam } = params;
  const fromPhone = hasPhoneMarker(params);
  const view = fromPhone ? 'phone' : 'web';
  const topic = readTopicParam(topicParam);
  const topicPath = topic ? resolveDocTopic(topic, view) : null;
  const topicTarget = topicPath && fromPhone ? embeddedPageHref(topicPath) : topicPath;
  if (topicTarget) redirect(topicTarget);
  const initialQuery =
    (Array.isArray(q) ? q[0] : q)?.slice(0, 200) ?? topic?.replace(/-/g, ' ') ?? '';
  const { collections, articleCount } = supportCollectionIndex(view);

  return (
    <SitePage>
      <section className={`s-wrap ${styles['ask']}`} aria-labelledby="agi-help-title">
        <div className={styles['words']}>
          <h1 className="s-hero" id="agi-help-title">
            Help center
          </h1>
          <p>
            {fromPhone ? (
              `Search every help article, or browse the help center by collection. For anything else, email ${CONTACT_EMAIL}.`
            ) : (
              <>
                Search every help article, or browse the help center by collection. For anything
                else, <MessageSupportLink>message support</MessageSupportLink>. Contracted plan
                terms are on the <PageLink href="/sla">service level page</PageLink>.
              </>
            )}
          </p>
        </div>
        <HelpSearch initialQuery={initialQuery} />
      </section>

      <section
        id="collections"
        className={`s-wrap ${styles['shelf']}`}
        aria-labelledby="agi-help-collections-title"
      >
        <div className={styles['shelfHead']}>
          <h2 className="s-h2" id="agi-help-collections-title">
            Browse every collection.
          </h2>
          <p>
            {`${articleCount} articles across ${collections.length} collections. Pick the part of the product your question is about.`}
          </p>
        </div>
        {collections.length > 0 ? (
          <ul className={styles['index']} role="list" aria-label="Help collections">
            {collections.map((collection) => (
              <li key={collection.id}>
                <h3>
                  <PageLink href={`/help/collections/${collection.id}`}>
                    {collection.label}
                  </PageLink>
                </h3>
                <ul role="list">
                  {collection.articles.map((article) => (
                    <li key={article.docId}>
                      <PageLink href={article.href}>{article.title}</PageLink>
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        ) : (
          <p>The collection index is not loading right now. Email {CONTACT_EMAIL} for support.</p>
        )}
      </section>

      <section
        id="more"
        className={`s-wrap ${styles['stuck']}`}
        aria-labelledby="agi-help-more-title"
      >
        <div>
          <h2 className="s-h2" id="agi-help-more-title">
            Still stuck? Contact support.
          </h2>
          <p>
            {fromPhone
              ? 'Contact support from the support page or by email. Both reach the same inbox.'
              : 'The support assistant answers right away and can bring in a person from the support team. The FAQ covers the questions that come up most.'}
          </p>
        </div>
        <DocActions>
          {fromPhone ? null : <MessageSupportButton />}
          <DocAction href="/faq">Read the FAQ</DocAction>
          <DocAction href="/support">Get support</DocAction>
          <DocAction href={contactMailto()}>Email us</DocAction>
        </DocActions>
      </section>
    </SitePage>
  );
}
