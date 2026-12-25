import type { CSSProperties } from 'react';
import Link from 'next/link';
import { buildMetadata } from '@/lib/seo/metadata';
import { AgiMark } from '@shared/components/agi/AgiMark';
import { SitePage } from '@/features/site/components/SitePage';
import { WriteTo } from '@/features/site/company/WriteTo';
import styles from '@/features/site/company/founder.module.css';
import {
  CONTACT_EMAIL,
  FOUNDER_NAME,
  FOUNDER_ROLE,
  LEGAL_ENTITY,
  LEGAL_ENTITY_DESCRIPTOR,
  PRODUCT_NAME,
  contactMailto,
} from '../../lib/legal-constants';

export const metadata = buildMetadata({
  title: `${FOUNDER_NAME}, ${FOUNDER_ROLE}`,
  description: `${FOUNDER_NAME} is ${FOUNDER_ROLE} of ${LEGAL_ENTITY}, the company behind ${PRODUCT_NAME}.`,
  path: '/founder',
});

const FACTS: { label: string; value: string }[] = [
  { label: 'Name', value: FOUNDER_NAME },
  { label: 'Role', value: `${FOUNDER_ROLE}, ${LEGAL_ENTITY}` },
  { label: 'Product', value: `${PRODUCT_NAME}, agiworkforce.com` },
  { label: 'Company', value: `${LEGAL_ENTITY}, ${LEGAL_ENTITY_DESCRIPTOR}` },
  { label: 'Ownership', value: 'Independent and privately held. No outside funding announced.' },
  { label: 'Contact', value: CONTACT_EMAIL },
];

const TOPICS = ['Product feedback', 'A bug', 'A partnership', 'Press'] as const;

const order = (index: number) => ({ '--s-i': index }) as CSSProperties;

export default function FounderPage() {
  return (
    <SitePage>
      <div className={`s-wrap ${styles['desk']}`}>
        <article className={`s-arrive ${styles['letter']}`}>
          <header className={styles['head']}>
            <p className={styles['letterhead']}>
              <AgiMark size={28} />
              The founder
            </p>
            <h1 className="s-hero" id="agi-founder-title">
              {`${FOUNDER_NAME}.`}
            </h1>
            <p className="s-lead">
              {`${FOUNDER_ROLE} of ${LEGAL_ENTITY}, the company behind ${PRODUCT_NAME}. It is built and led by one person. That is stated here rather than implied away with a plural "we", because it is the thing most likely to matter to someone deciding whether to depend on this product.`}
            </p>
          </header>

          <section
            id="conviction"
            className={styles['conviction']}
            aria-labelledby="agi-founder-conviction-title"
          >
            <h2 className="s-h1" id="agi-founder-conviction-title">
              &ldquo;You should own the choice of model.&rdquo;
            </h2>
            <p className="s-lead">
              {`The person doing the work should decide where it runs and which model answers, not a vendor holding the only key. Local Mode keeps your conversations on your device, your provider keys stay on your own machine, and cloud is a choice you make rather than the only door. Every design decision in ${PRODUCT_NAME} follows from that.`}
            </p>
            <p className={styles['signed']}>
              <strong>{FOUNDER_NAME}</strong>
              <span>
                {FOUNDER_ROLE}, {LEGAL_ENTITY}
              </span>
            </p>
          </section>

          <section
            id="contact"
            className={styles['inbox']}
            aria-labelledby="agi-founder-contact-title"
          >
            <h2 className="s-h2" id="agi-founder-contact-title">
              The inbox is read by a person.
            </h2>
            <p>
              Product feedback, bugs, partnership questions and press all arrive at the same
              address, and it is me reading them. If you are already in the product, the feedback
              control under the composer is faster: it carries the context with it.
            </p>
            <WriteTo topics={TOPICS} />
          </section>
        </article>

        <aside className={`s-arrive ${styles['margin']}`} style={order(2)}>
          <section id="facts" aria-labelledby="agi-founder-facts-title">
            <h2 className="s-h3" id="agi-founder-facts-title">
              Facts you can check.
            </h2>
            <dl>
              {FACTS.map((fact) => (
                <div key={fact.label}>
                  <dt>{fact.label}</dt>
                  <dd>
                    {fact.value === CONTACT_EMAIL ? (
                      <a href={contactMailto()} className="s-link">
                        {CONTACT_EMAIL}
                      </a>
                    ) : (
                      fact.value
                    )}
                  </dd>
                </div>
              ))}
            </dl>
          </section>
          <p>
            More on the company at{' '}
            <Link href="/about" className="s-link">
              About
            </Link>
            , the assets and boilerplate at{' '}
            <Link href="/press" className="s-link">
              Press
            </Link>
            , and what is deliberately not claimed at{' '}
            <Link href="/trust" className="s-link">
              Trust
            </Link>
            .
          </p>
        </aside>
      </div>
    </SitePage>
  );
}
