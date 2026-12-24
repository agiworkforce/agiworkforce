import { COMPANY_SITE_NAME } from '@agiworkforce/types';
import { PageLink } from '@shared/components/layout/EmbeddedPage';
import { redirect } from 'next/navigation';

import { buildMetadata } from '@/lib/seo/metadata';
import { Header } from '@shared/components/layout/Header';
import { MarketingFooter } from '@/features/marketing/components/MarketingFooter';
import {
  Button,
  ButtonRow,
  Ledger,
  Prose,
  Section,
  Stack,
} from '@/features/marketing/components/system';
import { PageHero } from '@/features/marketing/components/pages/surfaces/Shared';
import { HelpSearch } from '@/features/support/components/HelpSearch';
import { MessageSupportButton } from '@/features/support/components/MessageSupportButton';
import { MessageSupportLink } from '@/features/support/components/MessageSupportLink';
import { CONTACT_EMAIL, contactMailto } from '@/lib/legal-constants';
import { BYOK_SURFACES } from '@/lib/marketing-constants';
import { embeddedPageHref } from '@/lib/embedded-page';
import { readTopicParam, resolveDocTopic } from '@/lib/support/doc-topics';
import { supportCollectionIndex } from './collections';
import { hasPhoneMarker, type HelpSearchParams } from './phone-request';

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
    <div data-design="agi" className="agi-ds-page">
      <Header />
      <main id="main-content">
        <PageHero
          id="agi-help-title"
          title="Help center"
          lede={
            fromPhone ? (
              `Search every help article, or browse the help centre by collection. For anything else, email ${CONTACT_EMAIL}.`
            ) : (
              <>
                Search every help article, or browse the help centre by collection. For anything
                else, <MessageSupportLink>message support</MessageSupportLink>. Contracted plan
                terms are on the{' '}
                <PageLink href="/sla" className="agi-ds-link">
                  service level page
                </PageLink>
                .
              </>
            )
          }
          ctas={[]}
        >
          <HelpSearch initialQuery={initialQuery} />
        </PageHero>

        <Section id="collections" labelledBy="agi-help-collections-title" rule>
          <Stack gap="loose">
            <h2 className="agi-ds-h2" id="agi-help-collections-title">
              Browse every collection.
            </h2>
            <Prose>
              {`${articleCount} articles across ${collections.length} collections, grouped the way the product is. Where a surface differs, the collection says so: bring your own provider keys on ${BYOK_SURFACES.label}. ${BYOK_SURFACES.availability} ${BYOK_SURFACES.exclusion}`}
            </Prose>
            {collections.length > 0 ? (
              <Ledger
                caption="Help collections"
                rows={collections.map((collection) => ({
                  label: (
                    <PageLink href={`/help/collections/${collection.id}`} className="agi-ds-link">
                      {collection.label}
                    </PageLink>
                  ),
                  value: (
                    <ul className="agi-ds-linkgrid">
                      {collection.articles.map((article) => (
                        <li key={article.docId}>
                          <PageLink href={article.href} className="agi-ds-link">
                            {article.title}
                          </PageLink>
                        </li>
                      ))}
                    </ul>
                  ),
                }))}
              />
            ) : (
              <Prose>
                The collection index is not loading right now. Email {CONTACT_EMAIL} for support.
              </Prose>
            )}
          </Stack>
        </Section>

        <Section id="more" labelledBy="agi-help-more-title" rule ground="2">
          <Stack>
            <h2 className="agi-ds-h2" id="agi-help-more-title">
              Still stuck? Contact support.
            </h2>
            <Prose>
              {fromPhone
                ? 'Contact support from the support page or by email. Both reach the same inbox.'
                : 'The support assistant answers right away and can bring in a person from the support team. The FAQ covers the questions that come up most.'}
            </Prose>
            <ButtonRow>
              {fromPhone ? (
                <Button href="/faq">Read the FAQ</Button>
              ) : (
                <>
                  <MessageSupportButton />
                  <Button href="/faq" variant="secondary">
                    Read the FAQ
                  </Button>
                </>
              )}
              <Button href="/support" variant="secondary">
                Get support
              </Button>
              <Button href={contactMailto()} variant="secondary">
                Email us
              </Button>
            </ButtonRow>
          </Stack>
        </Section>
      </main>
      <MarketingFooter />
    </div>
  );
}
