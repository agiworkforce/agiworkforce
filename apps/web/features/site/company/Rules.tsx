import { Plus } from 'lucide-react';
import styles from './about.module.css';

/** Three sentences the product answers to. One is open at a time, by the browser alone. */
export function Rules({ rules }: { rules: readonly { title: string; body: string }[] }) {
  return (
    <div className={styles['rules']}>
      {rules.map((rule, index) => (
        <details key={rule.title} name="company-rule" open={index === 0}>
          <summary>
            <h3>{rule.title}</h3>
            <Plus aria-hidden="true" strokeWidth={1.5} />
          </summary>
          <p>{rule.body}</p>
        </details>
      ))}
    </div>
  );
}
