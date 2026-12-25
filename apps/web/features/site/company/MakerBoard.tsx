import type { CSSProperties } from 'react';
import Link from 'next/link';
import { resolveProviderDisplayId } from '@agiworkforce/types';
import { providerMarkPath } from '@agiworkforce/ui/provider-marks';
import { publicModelGroups } from '@/lib/models/public-models';
import { Arrow } from '@/features/site/components/Action';
import { CompanyMark, OWN_MARK } from '@/features/site/components/CompanyMark';
import styles from './maker-board.module.css';

/**
 * Where each logo stands, as column and row on the wide board, then on the phone's. Every two places
 * mirror each other, so the picture stays even for any even number of logos.
 */
const PLACES = [
  [3, 1, 2, 1],
  [11, 1, 4, 1],
  [5, 2, 1, 2],
  [9, 2, 5, 2],
  [3, 3, 1, 6],
  [11, 3, 5, 6],
  [1, 2, 2, 7],
  [13, 2, 4, 7],
] as const;

/** Companies with an official mark in the shared set stand first; the rest show their initial. */
const logoOrder = (id: string) =>
  providerMarkPath(resolveProviderDisplayId(id) ?? id) === undefined ? 1 : 0;

const DEVELOPERS = [
  ...new Map(
    publicModelGroups()
      .flatMap((group) => group.models)
      .map((model) => [model.developerId, model.developer]),
  ),
]
  .map(([id, name]) => ({ id, name }))
  .toSorted((one, other) => logoOrder(one.id) - logoOrder(other.id));

const MAKERS = DEVELOPERS.slice(
  0,
  Math.min(PLACES.length, DEVELOPERS.length - (DEVELOPERS.length % 2)),
);

/** The product in one picture: its own mark in the middle, and the companies whose models it runs. */
export function MakerBoard() {
  return (
    <div className={styles['stand']}>
      <div className={styles['board']}>
        <span className={styles['own']} aria-hidden="true">
          <CompanyMark company={OWN_MARK} size={88} />
        </span>
        <ul role="list" aria-label="Companies whose models you can choose">
          {MAKERS.map((maker, index) => {
            const [column, row, phoneColumn, phoneRow] = PLACES[index] ?? PLACES[0];
            return (
              <li
                key={maker.id}
                title={maker.name}
                style={
                  {
                    '--column': column,
                    '--row': row,
                    '--phone-column': phoneColumn,
                    '--phone-row': phoneRow,
                    '--s-i': index,
                  } as CSSProperties
                }
              >
                <CompanyMark company={maker.id} size={30} />
                <span className="sr-only">{maker.name}</span>
              </li>
            );
          })}
        </ul>
      </div>
      <Link href="/ai-models" className={styles['all']}>
        See every model and its price
        <Arrow />
      </Link>
    </div>
  );
}
