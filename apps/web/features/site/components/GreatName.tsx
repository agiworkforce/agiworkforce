import { COMPANY_SITE_NAME } from '@agiworkforce/types';
import styles from './great-name.module.css';

/** The company's name at the full width of the page, fading into the footer's ground. */
export function GreatName() {
  return (
    <div className={`s-coal ${styles['band']}`} data-site="part" aria-hidden="true">
      <p className={styles['name']}>{COMPANY_SITE_NAME}</p>
    </div>
  );
}
