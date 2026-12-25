import { Check, Search } from 'lucide-react';
import { CompanyMark, OWN_MARK } from '@/features/site/components/CompanyMark';
import { publicModelGroups } from '@/lib/models/public-models';
import styles from './model-pick.module.css';

const SHOWN = 6;

/** VS Code's own picker over the file, with the first models of the catalog. */
export function ModelPick() {
  const models = publicModelGroups()
    .flatMap((group) => group.models)
    .slice(0, SHOWN);
  return (
    <div className={styles['pick']}>
      <span className={styles['search']}>
        <Search className="agi-app-icon agi-app-icon--sm" />
        Select a model
      </span>
      <span className={styles['row']} data-on="true">
        <CompanyMark company={OWN_MARK} size={14} />
        Auto
        <i>Picks for you</i>
        <Check className="agi-app-icon agi-app-icon--sm" />
      </span>
      {models.map((model) => (
        <span key={model.id} className={styles['row']}>
          <CompanyMark company={model.developerId} size={14} />
          {model.name}
          <i>{model.developer}</i>
        </span>
      ))}
    </div>
  );
}
