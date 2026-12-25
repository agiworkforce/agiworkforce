import { Cloud, Download, KeyRound, MonitorDown, Trash2 } from 'lucide-react';
import { CompanyMark } from '../components/CompanyMark';
import styles from './faq.module.css';

const MAKERS_SHOWN = 8;

/** Small pieces of the product, one for each kind of question. They are pictures; the names say it. */
export function MakersPiece({ makers }: { makers: readonly string[] }) {
  return (
    <span className={styles['makers']}>
      {makers.slice(0, MAKERS_SHOWN).map((maker) => (
        <span className="s-tile" key={maker}>
          <CompanyMark company={maker} size={24} />
        </span>
      ))}
    </span>
  );
}

const ROUTES = [
  { icon: MonitorDown, name: 'Local', where: 'your computer' },
  { icon: KeyRound, name: 'Your key', where: 'your provider' },
  { icon: Cloud, name: 'Cloud', where: 'our servers' },
] as const;

export function WherePiece() {
  return (
    <span className={styles['rows']}>
      {ROUTES.map((route) => (
        <span key={route.name}>
          <route.icon />
          <b>{route.name}</b>
          <i>{route.where}</i>
        </span>
      ))}
    </span>
  );
}

export function PlansPiece({
  plans,
}: {
  plans: readonly { readonly name: string; readonly price: string }[];
}) {
  return (
    <span className={styles['rows']} data-plans="">
      {plans.map((plan) => (
        <span key={plan.name}>
          <b>{plan.name}</b>
          <i>{plan.price}</i>
        </span>
      ))}
    </span>
  );
}

export function DataPiece() {
  return (
    <span className={styles['controls']}>
      <span>
        <b>Export data</b>
        <em>
          <Download /> Export
        </em>
      </span>
      <span>
        <b>Delete account</b>
        <em data-danger="">
          <Trash2 /> Delete
        </em>
      </span>
    </span>
  );
}
