import Link from 'next/link';
import { ChevronRight, Search, Send } from 'lucide-react';
import { COMPANY_SITE_NAME } from '@agiworkforce/types';
import { MessageSupportLink } from '@/features/support/components/MessageSupportLink';
import { SUPPORT_SUGGESTED_QUESTIONS } from '@/features/support/lib/suggested-questions';
import { AgiMark } from '@shared/components/agi/AgiMark';
import { Window } from '../components/Window';
import styles from './support-panel.module.css';

const helpHref = (question: string) => `/help?q=${encodeURIComponent(question)}`;

/** The support messenger's first screen, laid open on the page: every control on it works. */
export function SupportPanel() {
  return (
    <Window kind="panel">
      <div className={styles['panel']}>
        <div className={styles['welcome']}>
          <AgiMark size={28} />
          <p>How can we help?</p>
          <span>{`The ${COMPANY_SITE_NAME} Support assistant answers right away, and you can ask for a person from the support team at any point.`}</span>
        </div>
        <div className={styles['body']}>
          <form action="/help" role="search">
            <Search aria-hidden="true" />
            <label className="sr-only" htmlFor="support-panel-search">
              Search help articles
            </label>
            <input
              id="support-panel-search"
              name="q"
              type="search"
              placeholder="Search help articles"
              autoComplete="off"
            />
          </form>
          <MessageSupportLink className={styles['start']}>
            <span>
              <strong>Send us a message</strong>
              <span>Describe the problem in your own words</span>
            </span>
            <i aria-hidden="true">
              <Send />
            </i>
          </MessageSupportLink>
          <p className={styles['label']} id="support-panel-questions">
            Common questions
          </p>
          <ul role="list" aria-labelledby="support-panel-questions">
            {SUPPORT_SUGGESTED_QUESTIONS.map((question) => (
              <li key={question}>
                <Link href={helpHref(question)}>
                  {question}
                  <ChevronRight aria-hidden="true" />
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </Window>
  );
}
