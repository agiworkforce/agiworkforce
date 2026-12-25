import { AppMark, CONNECTED_APPS } from '@/features/site/components/AppMark';
import styles from './connectors.module.css';

const MARKS = new Map(CONNECTED_APPS.map((app) => [app.name, app.mark]));

/** One key per app, each with its own logo. An app without an official mark gets its initial. */
export function OfferedApps({ names }: { names: readonly string[] }) {
  return (
    <ul className={styles['apps']} role="list">
      {names.map((name) => {
        const mark = MARKS.get(name);
        return (
          <li key={name}>
            <span className="s-tile" aria-hidden="true">
              {mark ? <AppMark mark={mark} /> : <b>{name.charAt(0)}</b>}
            </span>
            {name}
          </li>
        );
      })}
    </ul>
  );
}
