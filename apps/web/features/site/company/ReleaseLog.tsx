import { Plus } from 'lucide-react';
import { ALL_DOC_PLATFORMS, DOC_PLATFORM_LABELS } from '@/lib/support/doc-metadata';
import { PageLink } from '@shared/components/layout/EmbeddedPage';
import { releaseGroups, byMonth, releaseSurfaces, type ReleaseEntry } from './release-lines';
import styles from './release-notes.module.css';
import { RelativeDate } from '@shared/components/RelativeDate';

/** A release says this much without being opened; a longer one lists its apps and opens. */
const LINES_SHOWN = 6;
const EVERY_APP = 'all';

export interface LoggedRelease extends ReleaseEntry {
  href: string;
  state: string;
}

export function ReleaseLines({
  entry,
  as: Name = 'p',
}: {
  entry: ReleaseEntry;
  /** A heading where the release has a page to itself. */
  as?: 'p' | 'h2';
}) {
  return (
    <div className={styles['groups']}>
      {releaseGroups(entry).map((group) => (
        <div
          key={group.label ?? EVERY_APP}
          className={styles['group']}
          data-apps={group.surfaces.join(' ')}
          data-named={group.label ? '' : undefined}
        >
          {group.label ? <Name className={styles['app']}>{group.label}</Name> : null}
          <ul role="list">
            {group.lines.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

function Release({ entry }: { entry: LoggedRelease }) {
  const groups = releaseGroups(entry);
  return (
    <article className={styles['release']} data-apps={releaseSurfaces(entry).join(' ')}>
      <p className={styles['stamp']}>
        <span className={styles['date']}>
          <RelativeDate date={entry.date} />
        </span>
        <span>{entry.state}</span>
      </p>
      <h4 className={styles['headline']}>
        <PageLink href={entry.href}>
          <strong>{entry.headline}</strong>
        </PageLink>
      </h4>
      {entry.body.length > LINES_SHOWN ? (
        <details>
          <summary>
            <span className={styles['total']}>{entry.body.length} changes</span>
            {groups.map((group) =>
              group.label ? (
                <span key={group.label} className="s-chip">
                  {group.label} <b>{group.lines.length}</b>
                </span>
              ) : null,
            )}
            <Plus aria-hidden="true" strokeWidth={1.5} />
          </summary>
          <ReleaseLines entry={entry} />
        </details>
      ) : (
        <ReleaseLines entry={entry} />
      )}
    </article>
  );
}

/**
 * Every release under its month. The choice of app is made by the browser from the markup, so it
 * works before, and without, any script.
 */
export function ReleaseLog({
  entries,
  name,
}: {
  entries: readonly LoggedRelease[];
  /** Separates this log's choices from another copy on the same page. */
  name: string;
}) {
  const months = byMonth(entries);
  const apps = ALL_DOC_PLATFORMS.filter((app) =>
    entries.some((entry) => releaseSurfaces(entry).includes(app)),
  );
  return (
    <div className={styles['log']}>
      <div className={styles['tools']}>
        <div className={styles['toolsRow']}>
          <div className="s-seg" role="radiogroup" aria-label="Show changes to">
            {[EVERY_APP, ...apps].map((app) => (
              <label key={app} className="s-seg-item">
                <input type="radio" name={name} value={app} defaultChecked={app === EVERY_APP} />
                {app === EVERY_APP
                  ? 'Every app'
                  : DOC_PLATFORM_LABELS[app as keyof typeof DOC_PLATFORM_LABELS]}
              </label>
            ))}
          </div>
        </div>
      </div>
      {months.map((month) => (
        <section
          key={month.key}
          id={`${name}-${month.key}`}
          className={styles['month']}
          aria-labelledby={`${name}-${month.key}-name`}
        >
          <h3 id={`${name}-${month.key}-name`}>{month.name}</h3>
          <div className={styles['entries']}>
            {month.entries.map((entry) => (
              <Release key={entry.date} entry={entry} />
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
