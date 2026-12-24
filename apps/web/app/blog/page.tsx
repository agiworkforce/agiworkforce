import { buildMetadata } from '@/lib/seo/metadata';
import Link from 'next/link';
import { Action, Arrow } from '@/features/site/components/Action';
import { SitePage } from '@/features/site/components/SitePage';
import styles from '@/features/site/company/blog.module.css';
import { SUBSCRIPTION_APPROACHES } from '@/features/site/company/subscription-approaches';
import { RELEASES, releasePath } from '@/lib/changelog-entries';
import { SUBSCRIPTION_GUIDE } from '@/lib/blog-posts';
import { blogArticlePath, publishedBlogArticles } from '@/lib/blog/articles';

const RELEASE_NOTES_PATH = '/release-notes';
const LATEST_ANNOUNCEMENT_COUNT = 3;
const LATEST_ANNOUNCEMENTS = RELEASES.slice(0, LATEST_ANNOUNCEMENT_COUNT);

export const metadata = buildMetadata({
  title: 'Blog: guides to AI models, plans and workflows',
  description:
    'Practical guides to choosing AI models and plans, using your own API key and getting work done with more than one model.',
  path: '/blog',
});

const checkedOn = new Intl.DateTimeFormat('en-US', { dateStyle: 'long', timeZone: 'UTC' });

export default function BlogPage() {
  const engineering = publishedBlogArticles().filter(
    (article) => article.category === 'engineering',
  );
  return (
    <SitePage>
      <section className={`s-wrap ${styles['hero']}`} aria-labelledby="agi-blog-title">
        <h1 className="s-hero" id="agi-blog-title">
          Guides to AI models, plans and workflows
        </h1>
        <div className={styles['lead']}>
          <p className="s-lead">
            Check what a plan includes, which models and tools fit your work, and when keeping an
            official app makes sense.
          </p>
          <Action href={RELEASE_NOTES_PATH} kind="line">
            Read the release notes
          </Action>
        </div>
      </section>

      <section
        id="guides"
        className={`s-wrap ${styles['guides']}`}
        aria-labelledby="agi-blog-guides-title"
      >
        <h2 className="s-h2" id="agi-blog-guides-title">
          Buying guides
        </h2>
        <article className={styles['guide']}>
          <div className={styles['words']}>
            <h3 className="s-hero">
              <Link href={SUBSCRIPTION_GUIDE.path}>{SUBSCRIPTION_GUIDE.title}</Link>
            </h3>
            <p className="s-lead">{SUBSCRIPTION_GUIDE.summary}</p>
            <p className={styles['foot']}>
              <span>
                Facts checked{' '}
                <time dateTime={SUBSCRIPTION_GUIDE.updated}>
                  {checkedOn.format(new Date(SUBSCRIPTION_GUIDE.updated))}
                </time>
              </span>
              <span className="s-box-go" aria-hidden="true">
                <Arrow />
              </span>
            </p>
          </div>
          <div className={styles['page']} aria-hidden="true">
            <p>Compare what you pay for</p>
            <ul>
              {SUBSCRIPTION_APPROACHES.map((row) => (
                <li key={row.approach}>
                  <b>{row.approach}</b>
                  <span>{row.pays}</span>
                  <span>{row.fits}</span>
                </li>
              ))}
            </ul>
          </div>
        </article>
      </section>

      {engineering.length > 0 ? (
        <section
          id="engineering"
          className={`s-wrap ${styles['list']}`}
          aria-labelledby="agi-blog-engineering-title"
        >
          <h2 className="s-h1" id="agi-blog-engineering-title">
            Engineering
          </h2>
          <ul role="list">
            {engineering.map((article) => (
              <li key={article.slug}>
                <time dateTime={article.published ?? article.updated}>
                  {article.published ?? article.updated}
                </time>
                <h3>
                  <Link href={blogArticlePath(article)}>{article.title}</Link>
                </h3>
                <p>{article.summary}</p>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section
        id="announcements"
        className={`s-wrap ${styles['list']}`}
        aria-labelledby="agi-blog-announcements-title"
      >
        <h2 className="s-h1" id="agi-blog-announcements-title">
          The latest announcements.
        </h2>
        <ul role="list">
          {LATEST_ANNOUNCEMENTS.map((release) => (
            <li key={release.date}>
              <time dateTime={release.date}>{release.date}</time>
              <h3>
                <Link href={releasePath(release)}>{release.headline}</Link>
              </h3>
              <p>{release.body[0] ?? ''}</p>
            </li>
          ))}
        </ul>
        <div className={styles['rest']}>
          <p>
            The{' '}
            <Link href={RELEASE_NOTES_PATH} className="s-link">
              release notes
            </Link>{' '}
            hold the full archive, with the surfaces each release reached.
          </p>
          <section id="elsewhere" aria-labelledby="agi-blog-elsewhere-title">
            <h2 className="s-h3" id="agi-blog-elsewhere-title">
              Elsewhere on this site.
            </h2>{' '}
            <p>
              The{' '}
              <Link href="/about" className="s-link">
                about page
              </Link>{' '}
              says who we are, and the{' '}
              <Link href="/security" className="s-link">
                security page
              </Link>{' '}
              sets out the operational posture.
            </p>
          </section>
        </div>
      </section>
    </SitePage>
  );
}
