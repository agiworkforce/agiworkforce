import { CompanyMark } from '@/features/site/components/CompanyMark';
import styles from './model-ribbon.module.css';

const COPIES = [0, 1, 2];

/** A strip of paper laid across the page, pulled through by the scroll. It says each name once. */
export function ModelRibbon({
  label,
  makers,
}: {
  label: string;
  makers: readonly { id: string; name: string }[];
}) {
  return (
    <section className={styles['ribbon']} aria-label={label}>
      <p className={styles['label']}>{label}</p>
      <div className={styles['paper']}>
        <div className={styles['pull']}>
          {COPIES.map((copy) => (
            <ul key={copy} role="list" aria-hidden={copy > 0 || undefined}>
              {makers.map((maker) => (
                <li key={maker.id}>
                  <CompanyMark company={maker.id} size={24} />
                  {maker.name}
                </li>
              ))}
            </ul>
          ))}
        </div>
      </div>
    </section>
  );
}
